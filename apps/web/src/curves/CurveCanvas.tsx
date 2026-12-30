// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A drawing of the board to take hold of: drag a point; double-click a line for one more; drag beside them to move the
 * drawing; the wheel zooms. What is drawn and what is under the pointer is the view's to say (`SideView`, `OutlineView`,
 * `SectionView`).
 * It follows the store by itself and paints once a frame, so a drag renders nothing in React.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import {
  fitToBounds,
  pan,
  reframeForSize,
  screenToWorld,
  zoomAt,
} from '@openshaper/render2d/viewport';
import type { Bounds, ScreenPoint, Viewport } from '@openshaper/render2d/viewport';
import type { CurvesStore } from '@openshaper/store/curves';
import { Button } from '@openshaper/ui';
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { useElementSize } from '../use-element-size';
import { useIsCoarsePointer } from '../useMediaQuery';
import { LifeSize } from './LifeSize';
import { movePoint, placeOf, type BoardPoint } from './board-points';
import { lookStore } from './paper';

/** How near a pointer must be to a point to take it, px. */
const REACH = { mouse: 12, touch: 24 } as const;
const PADDING = 36;
/** What a fitted drawing leaves free above it, px: the buttons there are taller under a finger. */
const ABOVE = { mouse: PADDING, touch: 52 } as const;
const ZOOM = 1.25;
/** A pointer that moved less than this, px, was a tap and not a drag of the drawing. */
const TAP = 6;

interface Gesture {
  readonly id: number;
  /** The point dragged, or null: the drawing is. */
  readonly point: BoardPoint | null;
  /** From the pointer to the point, so that a point does not jump to the finger. */
  readonly off: ScreenPoint;
  at: ScreenPoint;
  readonly from: ScreenPoint;
}

export interface CurveCanvasProps {
  store: CurvesStore;
  label: string;
  testId: string;
  editable: boolean;
  /** What the drawing shows when it is fitted. */
  bounds: (board: CurvesBoard) => Bounds;
  /** What it is fitted for besides the board's length: seen whole, it is fitted again when this changes. */
  frame?: number;
  /** Paints it; a new function is a new painting. */
  draw: (ctx: CanvasRenderingContext2D, vp: Viewport, width: number, height: number) => void;
  /** The point within `reach` px of a place on the screen. */
  pointAt: (board: CurvesBoard, vp: Viewport, at: ScreenPoint, reach: number) => BoardPoint | null;
  /** A point under the hand as the drawing has it now, where that changes with what is drawn. */
  pointNow?: (point: BoardPoint) => BoardPoint;
  /** A place that is on no point was clicked twice. */
  onAdd: (board: CurvesBoard, vp: Viewport, at: ScreenPoint, reach: number) => void;
  onChoose: (point: BoardPoint | null) => void;
  /** With this the drawing is only tapped on: no point is taken hold of or added. The place is in the drawing's cm. */
  onTap?: ((place: { x: number; y: number }, vp: Viewport) => void) | undefined;
  /** The board whose points are drawn, where that is not the store's own: one side of it. */
  held?: ((board: CurvesBoard) => CurvesBoard) | undefined;
  /** They are drawn mirrored: under the stringer of a board from above (`y`), or right of it in a cut (`x`). */
  flip?: 'x' | 'y' | undefined;
  /** A tap that is on no point, on a drawing whose points are taken hold of. The place is in the drawing's cm. */
  onEmptyTap?: ((place: { x: number; y: number }) => void) | undefined;
}

export function CurveCanvas({
  store,
  label,
  testId,
  editable,
  bounds,
  frame = 0,
  draw,
  pointAt,
  pointNow = (point) => point,
  onAdd,
  onChoose,
  onTap,
  held = (board) => board,
  flip,
  onEmptyTap,
}: CurveCanvasProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { width, height } = useElementSize(box, { width: 600, height: 200 });
  const view = useRef<{
    vp: Viewport;
    width: number;
    height: number;
    length: number;
    frame: number;
    fitted: boolean;
  } | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const queued = useRef(0);
  const [atLife, setAtLife] = useState(false);

  const lower = ABOVE[useIsCoarsePointer() ? 'touch' : 'mouse'] - PADDING;
  const fit = (): Viewport =>
    pan(fitToBounds(bounds(store.getState().board), width, height - lower, PADDING), 0, lower);
  const viewport = (): Viewport => {
    const v = view.current;
    const { length } = store.getState().board;
    const now = { width, height, length, frame };
    // seen whole, it stays so in another pane, at another length and for another place
    const other = v && Object.entries(now).some(([k, value]) => v[k as keyof typeof now] !== value);
    if (!v || (v.fitted && other)) view.current = { vp: fit(), ...now, fitted: true };
    else if (v.width !== width || v.height !== height)
      view.current = {
        ...v,
        vp: reframeForSize(v.vp, v.width, v.height, width, height),
        width,
        height,
      };
    return view.current!.vp;
  };
  const paint = useRef(() => {});
  paint.current = () => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(width * dpr), Math.round(height * dpr)];
    if (el.width !== w) el.width = w;
    if (el.height !== h) el.height = h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const vp = viewport();
    el.dataset.scale = String(vp.scale);
    draw(ctx, vp, width, height);
  };
  const repaint = useRef(() => {
    cancelAnimationFrame(queued.current);
    queued.current = requestAnimationFrame(() => paint.current());
  }).current;
  useEffect(repaint, [repaint, width, height, draw]);
  useEffect(() => lookStore.subscribe(repaint), [repaint]);
  useEffect(() => {
    let { name } = store.getState();
    const stop = store.subscribe((s) => {
      // another board: seen whole, whatever was zoomed to on the last
      if (s.name !== name) {
        view.current = null;
        setAtLife(false);
      }
      name = s.name;
      repaint();
    });
    return () => {
      stop();
      cancelAnimationFrame(queued.current);
    };
  }, [store, repaint]);

  const show = (vp: Viewport, fitted = false): void => {
    setAtLife(false);
    view.current = { vp, width, height, length: store.getState().board.length, frame, fitted };
    repaint();
  };
  const place = (e: { clientX: number; clientY: number }): ScreenPoint => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const zoom = (by: number, about: ScreenPoint = { x: width / 2, y: height / 2 }): void =>
    show(zoomAt(viewport(), about, by));

  // React's own wheel listener is passive: the page would scroll too
  const wheel = useRef((_: WheelEvent) => {});
  wheel.current = (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0015), place(e));
  };
  useEffect(() => {
    const el = canvas.current;
    const on = (e: WheelEvent) => wheel.current(e);
    el?.addEventListener('wheel', on, { passive: false });
    return () => el?.removeEventListener('wheel', on);
  }, []);

  /** A place of the drawing across from itself, where its points are drawn mirrored. */
  const mirror = ({ x, y }: { x: number; y: number }) => ({
    x: flip === 'x' ? -x : x,
    y: flip === 'y' ? -y : y,
  });

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || !e.isPrimary || gesture.current) return;
    const at = place(e);
    const { beginEdit } = store.getState();
    const board = held(store.getState().board);
    const reach = e.pointerType === 'mouse' ? REACH.mouse : REACH.touch;
    const point = editable && !onTap ? pointAt(board, viewport(), at, reach) : null;
    onChoose(point);
    let off = { x: 0, y: 0 };
    if (point) {
      const p = mirror(placeOf(board, point));
      const w = screenToWorld(viewport(), at);
      off = { x: p.x - w.x, y: p.y - w.y };
      beginEdit();
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { id: e.pointerId, point, off, at, from: at };
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    const at = place(e);
    if (!g || g.id !== e.pointerId) {
      if (editable && e.pointerType === 'mouse')
        e.currentTarget.style.cursor = onTap
          ? 'crosshair'
          : pointAt(held(store.getState().board), viewport(), at, REACH.mouse)
            ? 'pointer'
            : 'grab';
      return;
    }
    if (!g.point) {
      show(pan(viewport(), at.x - g.at.x, at.y - g.at.y));
      g.at = at;
      return;
    }
    if (at.x === g.at.x && at.y === g.at.y) return;
    g.at = at;
    const w = screenToWorld(viewport(), at);
    const to = mirror({ x: w.x + g.off.x, y: w.y + g.off.y });
    movePoint(store.getState(), pointNow(g.point), to.x, to.y);
  };
  const add = (e: MouseEvent<HTMLCanvasElement>) => {
    const board = held(store.getState().board);
    const at = place(e);
    if (!editable || onTap || pointAt(board, viewport(), at, REACH.mouse)) return;
    onAdd(board, viewport(), at, REACH.mouse);
  };
  const end = (e: PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    if (g?.id !== e.pointerId) return;
    gesture.current = null;
    if (g.point) store.getState().endEdit();
    const at = place(e);
    const tapped = e.type === 'pointerup' && Math.hypot(at.x - g.from.x, at.y - g.from.y) < TAP;
    if (tapped && onTap) onTap(screenToWorld(viewport(), at), viewport());
    else if (tapped && !g.point) onEmptyTap?.(screenToWorld(viewport(), at));
  };

  return (
    <div ref={box} className="relative h-full min-h-0 w-full overflow-hidden">
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        data-testid={testId}
        className="absolute inset-0 size-full touch-none"
        onDoubleClick={add}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      />
      <div className="absolute right-2 top-2 flex gap-1">
        <Button size="sm" variant="secondary" aria-label="Zoom out" onClick={() => zoom(1 / ZOOM)}>
          −
        </Button>
        <Button size="sm" variant="secondary" aria-label="Zoom in" onClick={() => zoom(ZOOM)}>
          +
        </Button>
        <Button size="sm" variant="secondary" onClick={() => show(fit(), true)}>
          Fit
        </Button>
        {/* a drawing that is only tapped on is a picture: it has no size in cm */}
        {!onTap && (
          <LifeSize
            atLife={atLife}
            onShow={(pxPerCm) => {
              const vp = viewport();
              show(zoomAt(vp, { x: width / 2, y: height / 2 }, pxPerCm / vp.scale));
              setAtLife(true);
            }}
          />
        )}
      </div>
    </div>
  );
}
