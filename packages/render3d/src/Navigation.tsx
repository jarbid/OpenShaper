// SPDX-License-Identifier: GPL-3.0-or-later
import { OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useRef, type ComponentRef } from 'react';
import { MOUSE, OrthographicCamera, Vector3 } from 'three';
import {
  DEFAULT_ZOOM_LIMITS,
  EMPTY_HISTORY,
  NO_INSETS,
  add,
  fitBox,
  historyReducer,
  keyboardAction,
  levelUp,
  orbitBoardUp,
  orbitFree,
  rightOf,
  scale as vscale,
  stepInertia,
  trueUpOf,
  zoomAbout,
  type Box,
  type Insets,
  type Pose,
  type V3,
  type ViewEntry,
  type ViewHistory,
} from './navigation';
import { orthographicZoomFor } from './view-framing';

/** How a drag turns the board: about the vertical axis (never rolls), or freely. */
export type NavMode = 'boardUp' | 'free';

/** A camera pose with its orthographic zoom, as persisted and as saved views. */
export interface NavView {
  position: [number, number, number];
  target: [number, number, number];
  up: [number, number, number];
  /** Zoom relative to the default framing of the board (1 = 100%), so it survives a pane resize. */
  zoom: number;
}

export interface NavCommand {
  id: number;
  type: 'fit' | 'fitSelection' | 'level' | 'back' | 'forward' | 'resetPivot' | 'restore';
  /** The view to fly to for `restore`. */
  view?: NavView;
}

export interface NavState {
  /** Zoom as a percentage of the default framing of the whole board. */
  percent: number;
  canBack: boolean;
  canForward: boolean;
  pivotSet: boolean;
  /** The live view, for "save this view". */
  view: NavView;
}

/** Radians of turn per viewport width / height of drag. */
const AZIMUTH_PER_WIDTH = 2 * Math.PI;
const ELEVATION_PER_HEIGHT = Math.PI;
/** A release is a throw only if the last move was this recent (ms) and this fast (rad/s). */
const THROW_WINDOW_MS = 80;
const MIN_THROW_SPEED = 0.3;
const FLIGHT_MS = 300;
const SETTLE_MS = 250;

const reducedMotion = (): boolean =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const tuple = (v: Vector3): V3 => [v.x, v.y, v.z];

/** The zoom range, as a multiple of `referenceZoom`. */
export const zoomRange = (referenceZoom: number): { min: number; max: number } => ({
  min: DEFAULT_ZOOM_LIMITS.min * referenceZoom,
  max: DEFAULT_ZOOM_LIMITS.max * referenceZoom,
});

/**
 * Viewer navigation (Part B): board-up or free orbit about a pivot, inertia, keyboard,
 * fit/level, view history and restore — all through the pure maths in `./navigation`.
 * OrbitControls still owns wheel/pinch zoom-to-cursor and panning, clamped to the zoom
 * limits; everything that rotates goes through here.
 */
export function Navigation({
  initialView,
  onViewChange,
  flipViewSequence,
  mode,
  inertia,
  suspended,
  pivot,
  span,
  boxes,
  getInsets,
  command,
  onState,
}: {
  initialView?: Partial<NavView> & { target?: [number, number, number] };
  onViewChange?: (view: NavView) => void;
  flipViewSequence: number;
  mode: NavMode;
  inertia: boolean;
  suspended: boolean;
  pivot: V3 | null;
  /** Board size (cm), for the clip planes. */
  span: number;
  boxes: { board: Box | null; selection: Box | null };
  getInsets?: () => Insets;
  command: NavCommand | null;
  onState?: (s: NavState) => void;
}) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, gl, size, invalidate, performance: renderPerf } = useThree();
  const history = useRef<ViewHistory>(EMPTY_HISTORY);
  const settleTimer = useRef<number | undefined>(undefined);
  const animation = useRef<number | undefined>(undefined);
  const throwFrame = useRef<number | undefined>(undefined);

  // Everything the long-lived listeners read lives in one ref, refreshed each render.
  const referenceZoom = orthographicZoomFor(size.width, span);
  const live = useRef({
    span,
    mode,
    inertia,
    suspended,
    pivot,
    referenceZoom,
    boxes,
    getInsets,
    size,
  });
  live.current = { span, mode, inertia, suspended, pivot, referenceZoom, boxes, getInsets, size };
  const callbacks = useRef({ onViewChange, onState });
  callbacks.current = { onViewChange, onState };

  const ortho = camera as OrthographicCamera;
  const readEntry = (): ViewEntry => {
    const controls = controlsRef.current!;
    return {
      pose: {
        position: tuple(camera.position),
        target: tuple(controls.target),
        up: tuple(camera.up),
      },
      scale: ortho.zoom,
    };
  };
  const toView = (e: ViewEntry): NavView => ({
    position: [...e.pose.position],
    target: [...e.pose.target],
    up: [...e.pose.up],
    zoom: e.scale / refApplied.current,
  });

  const emit = () => {
    const controls = controlsRef.current;
    if (!controls) return;
    const entry = readEntry();
    const view = toView(entry);
    callbacks.current.onViewChange?.(view);
    percent.current = (ortho.zoom / refApplied.current) * 100;
    const state: NavState = {
      percent: Math.round((ortho.zoom / refApplied.current) * 100),
      canBack: history.current.past.length > 0,
      canForward: history.current.future.length > 0,
      pivotSet: live.current.pivot !== null,
      view,
    };
    // The live view changes every frame; the consumer keeps it out of React state.
    callbacks.current.onState?.(state);
  };

  /** Sets the camera from `entry` and refreshes everything derived from it. */
  const apply = (entry: ViewEntry) => {
    const controls = controlsRef.current;
    if (!controls) return;
    camera.position.set(...entry.pose.position);
    camera.up.set(...entry.pose.up);
    controls.target.set(...entry.pose.target);
    ortho.zoom = Math.max(1e-3, entry.scale);
    camera.lookAt(controls.target);
    // Clip planes follow the board: they bracket it around the target, so nothing is cut
    // off mid-orbit whatever the pivot or pan.
    const dist = camera.position.distanceTo(controls.target);
    ortho.near = Math.max(0.1, dist - live.current.span * 1.5);
    ortho.far = dist + live.current.span * 3;
    ortho.updateProjectionMatrix();
    controls.update();
    // Moving: let AdaptiveDpr drop the pixel ratio until the camera settles (render tier).
    renderPerf.regress();
    invalidate();
    emit();
  };

  const settle = () => {
    navigated.current = true;
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => {
      if (!controlsRef.current) return;
      history.current = historyReducer(history.current, { type: 'push', entry: readEntry() });
      emit();
    }, SETTLE_MS);
  };

  const cancelMotion = () => {
    if (animation.current !== undefined) cancelAnimationFrame(animation.current);
    if (throwFrame.current !== undefined) cancelAnimationFrame(throwFrame.current);
    animation.current = undefined;
    throwFrame.current = undefined;
  };

  /** Fly (or, for reduced motion, jump) to `to`. */
  const flyTo = (to: ViewEntry) => {
    cancelMotion();
    if (reducedMotion()) {
      apply(to);
      settle();
      return;
    }
    const from = readEntry();
    const t0 = performance.now();
    const step = (now: number) => {
      const raw = Math.min(1, (now - t0) / FLIGHT_MS);
      const t = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
      const mix = (a: V3, b: V3): V3 => add(vscale(a, 1 - t), vscale(b, t));
      apply({
        pose: {
          position: mix(from.pose.position, to.pose.position),
          target: mix(from.pose.target, to.pose.target),
          up: mix(from.pose.up, to.pose.up),
        },
        scale: from.scale * Math.pow(to.scale / from.scale, t),
      });
      if (raw < 1) animation.current = requestAnimationFrame(step);
      else {
        animation.current = undefined;
        settle();
      }
    };
    animation.current = requestAnimationFrame(step);
  };

  const orbitBy = (dAz: number, dEl: number) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const e = readEntry();
    const p = live.current.pivot ?? [0, 0, 0];
    const pose: Pose =
      live.current.mode === 'boardUp'
        ? orbitBoardUp(e.pose, p, dAz, dEl)
        : orbitFree(e.pose, p, dAz, dEl);
    apply({ pose, scale: e.scale });
  };

  const fit = (selection: boolean) => {
    const box = (selection ? live.current.boxes.selection : null) ?? live.current.boxes.board;
    if (!box) return;
    const e = readEntry();
    const s = live.current.size;
    const f = fitBox(
      e.pose,
      box,
      { width: s.width, height: s.height },
      live.current.getInsets?.() ?? NO_INSETS,
    );
    flyTo({ pose: f.pose, scale: Math.max(f.scale, 1e-3) });
  };

  // Commands from outside (toolbar, keyboard shortcuts from the app, saved views).
  const lastCommand = useRef<number | null>(command?.id ?? null);
  useEffect(() => {
    if (!command || command.id === lastCommand.current) return;
    lastCommand.current = command.id;
    const e = readEntry();
    switch (command.type) {
      case 'fit':
        fit(false);
        break;
      case 'fitSelection':
        fit(true);
        break;
      case 'level':
        flyTo({ pose: levelUp(e.pose), scale: e.scale });
        break;
      case 'back':
      case 'forward': {
        history.current = historyReducer(history.current, { type: command.type });
        if (history.current.present) flyTo(history.current.present);
        break;
      }
      case 'restore':
        if (command.view)
          flyTo({
            pose: {
              position: command.view.position,
              target: command.view.target,
              up: command.view.up,
            },
            scale: command.view.zoom * live.current.referenceZoom,
          });
        break;
      case 'resetPivot':
        emit();
        break;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command]);

  // Flip view: 180° about the board length axis, through the pivot.
  useEffect(() => {
    if (flipViewSequence === 0) return;
    const e = readEntry();
    const p = live.current.pivot ?? [0, 0, 0];
    // A half-turn about +x: (y, z) → (−y, −z), about the pivot.
    const turn = (v: V3): V3 => [v[0], 2 * p[1] - v[1], 2 * p[2] - v[2]];
    apply({
      pose: {
        position: turn(e.pose.position),
        target: turn(e.pose.target),
        up: [e.pose.up[0], -e.pose.up[1], -e.pose.up[2]],
      },
      scale: e.scale,
    });
    settle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flipViewSequence]);

  // Restored pose at mount.
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || !initialView) return;
    if (initialView.up) camera.up.set(...initialView.up);
    camera.lookAt(controls.target);
    ortho.updateProjectionMatrix();
    controls.update();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pointer orbit, keyboard, context loss.
  useEffect(() => {
    const element = gl.domElement;
    const host = (element.closest('[data-board3d-host]') as HTMLElement | null) ?? element;
    let pointerId: number | null = null;
    let previousX = 0;
    let previousY = 0;
    let lastMoveAt = 0;
    let vAz = 0;
    let vEl = 0;

    const pointerDown = (event: PointerEvent) => {
      if (live.current.suspended) return;
      // A second finger hands the gesture to OrbitControls' pinch-zoom/pan.
      if (!event.isPrimary) pointerId = null;
      cancelMotion();
      if (
        !(
          event.isPrimary &&
          event.button === 0 &&
          !event.shiftKey &&
          !event.ctrlKey &&
          !event.metaKey
        )
      )
        return;
      // The view cube snaps on its own pointerdown; a drag must not also orbit.
      if (
        event.offsetX > element.clientWidth - VIEWCUBE_EXTENT &&
        event.offsetY > element.clientHeight - VIEWCUBE_EXTENT
      )
        return;
      pointerId = event.pointerId;
      previousX = event.clientX;
      previousY = event.clientY;
      vAz = 0;
      vEl = 0;
      lastMoveAt = performance.now();
      element.setPointerCapture(pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (pointerId !== event.pointerId || !(event.buttons & 1)) return;
      const now = performance.now();
      const dx = event.clientX - previousX;
      const dy = event.clientY - previousY;
      previousX = event.clientX;
      previousY = event.clientY;
      const dAz = (-dx / Math.max(1, element.clientWidth)) * AZIMUTH_PER_WIDTH;
      const dEl = (dy / Math.max(1, element.clientHeight)) * ELEVATION_PER_HEIGHT;
      const dt = Math.max(1, now - lastMoveAt) / 1000;
      // Smoothed release velocity.
      vAz = 0.5 * vAz + 0.5 * (dAz / dt);
      vEl = 0.5 * vEl + 0.5 * (dEl / dt);
      lastMoveAt = now;
      orbitBy(dAz, dEl);
    };
    const pointerUp = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) return;
      if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
      pointerId = null;
      const fresh = performance.now() - lastMoveAt < THROW_WINDOW_MS;
      if (
        live.current.inertia &&
        !reducedMotion() &&
        fresh &&
        Math.hypot(vAz, vEl) > MIN_THROW_SPEED
      ) {
        let v = { vx: vAz, vy: vEl };
        let last = performance.now();
        const tick = (now: number) => {
          const dt = Math.min(0.05, (now - last) / 1000);
          last = now;
          const s = stepInertia(v, dt);
          orbitBy(s.dAzimuth, s.dElevation);
          v = s.next;
          if (s.settled) {
            throwFrame.current = undefined;
            settle();
          } else throwFrame.current = requestAnimationFrame(tick);
        };
        throwFrame.current = requestAnimationFrame(tick);
      } else settle();
    };
    const wheel = () => {
      cancelMotion();
      settle();
    };

    const keyDown = (event: KeyboardEvent) => {
      if (live.current.suspended) return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const action = keyboardAction(event);
      if (!action) return;
      event.preventDefault();
      cancelMotion();
      const e = readEntry();
      switch (action.type) {
        case 'orbit':
          orbitBy(-action.dx, action.dy);
          settle();
          break;
        case 'pan': {
          const s = live.current.size;
          const world = (frac: number, px: number) => (frac * px) / e.scale;
          const shift = add(
            vscale(rightOf(e.pose), -world(action.dx, s.width)),
            vscale(trueUpOf(e.pose), -world(action.dy, s.height)),
          );
          apply({
            pose: {
              position: add(e.pose.position, shift),
              target: add(e.pose.target, shift),
              up: e.pose.up,
            },
            scale: e.scale,
          });
          settle();
          break;
        }
        case 'zoom': {
          const s = live.current.size;
          const z = zoomAbout(
            { pose: e.pose, scale: e.scale },
            { width: s.width, height: s.height },
            { x: s.width / 2, y: s.height / 2 },
            action.factor,
            live.current.referenceZoom,
          );
          apply({ pose: z.pose, scale: z.scale });
          settle();
          break;
        }
        case 'fit':
          fit(false);
          break;
        case 'fitSelection':
          fit(true);
          break;
        case 'level':
          flyTo({ pose: levelUp(e.pose), scale: e.scale });
          break;
        case 'back':
        case 'forward':
          history.current = historyReducer(history.current, { type: action.type });
          if (history.current.present) flyTo(history.current.present);
          break;
      }
    };

    // Context loss: stop the browser discarding the context for good, and redraw on return.
    const lost = (event: Event) => event.preventDefault();
    const restored = () => invalidate();

    element.addEventListener('pointerdown', pointerDown);
    element.addEventListener('pointermove', pointerMove);
    element.addEventListener('pointerup', pointerUp);
    element.addEventListener('pointercancel', pointerUp);
    element.addEventListener('wheel', wheel, { passive: true });
    element.addEventListener('webglcontextlost', lost);
    element.addEventListener('webglcontextrestored', restored);
    host.addEventListener('keydown', keyDown);
    return () => {
      cancelMotion();
      window.clearTimeout(settleTimer.current);
      element.removeEventListener('pointerdown', pointerDown);
      element.removeEventListener('pointermove', pointerMove);
      element.removeEventListener('pointerup', pointerUp);
      element.removeEventListener('pointercancel', pointerUp);
      element.removeEventListener('wheel', wheel);
      element.removeEventListener('webglcontextlost', lost);
      element.removeEventListener('webglcontextrestored', restored);
      host.removeEventListener('keydown', keyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, gl, invalidate]);

  // A pane resize changes the default framing. Keep the zoom *percentage* through it, so a
  // user who has zoomed in stays zoomed in, and one who has not stays framed (OrthographicFit
  // alone would stand down, leaving the board at the old pane's scale).
  const percent = useRef(100);
  // The reference the live zoom is currently expressed against (it lags a resize by one effect).
  const refApplied = useRef(referenceZoom);
  const restored = useRef(false);
  const navigated = useRef(false);
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    // A restored zoom is absolute; apply it once the pane has a real size to compare with.
    if (!restored.current && size.width > 0) {
      restored.current = true;
      if (initialView?.zoom && Number.isFinite(initialView.zoom)) {
        percent.current = initialView.zoom * 100;
        navigated.current = true;
      }
    }
    refApplied.current = referenceZoom;
    // Until the person has navigated (or a zoom was restored) the framing is the default
    // fit, whatever the camera held before the pane had its real size.
    const kept = navigated.current ? percent.current / 100 : 1;
    ortho.zoom = Math.max(1e-3, kept * referenceZoom);
    ortho.updateProjectionMatrix();
    controls.update();
    invalidate();
    if (history.current.past.length === 0)
      history.current = { past: [], present: readEntry(), future: [] };
    emit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referenceZoom]);

  // The pivot changing is a state change the readout shows, though the camera did not move.
  useEffect(() => {
    if (controlsRef.current) emit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pivot]);

  // Seed history with the first settled view and report the starting state.
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (!controlsRef.current) return;
      history.current = historyReducer(history.current, { type: 'push', entry: readEntry() });
      emit();
    }, SETTLE_MS);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const range = zoomRange(referenceZoom);
  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!suspended}
      enableRotate={false}
      enableDamping={false}
      screenSpacePanning
      zoomToCursor
      mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN }}
      minZoom={range.min}
      maxZoom={range.max}
      target={initialView?.target}
      onChange={() => {
        emit();
        settle();
      }}
    />
  );
}

/** Twice `GIZMO_MARGIN` in Board3DView: a press this close to the bottom-right corner is the view cube's, not an orbit. */
const VIEWCUBE_EXTENT = 112;
