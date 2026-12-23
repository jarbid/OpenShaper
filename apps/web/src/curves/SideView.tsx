// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The side view: the rocker and the deck along the stringer, each through its points. Drag a point; double-click a line
 * for one more; drag beside them to move the drawing; the wheel zooms. It follows the store by itself and paints once a
 * frame, so a drag renders nothing in React.
 */
import type { CurvesStore } from '@openshaper/store/curves';
import {
  fitToBounds,
  pan,
  reframeForSize,
  screenToWorld,
  zoomAt,
} from '@openshaper/render2d/viewport';
import type { ScreenPoint, Viewport } from '@openshaper/render2d/viewport';
import { Button } from '@openshaper/ui';
import { memo, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import type { LengthUnit } from '../lengths';
import { useElementSize } from '../use-element-size';
import {
  drawSideView,
  lineAt,
  pointAt,
  sideBounds,
  type SideCurve,
  type SidePoint,
} from './side-view';

/** How near a pointer must be to a point to take it, px. */
const REACH = { mouse: 12, touch: 24 } as const;
const PADDING = 36;
const ZOOM = 1.25;

interface Gesture {
  readonly id: number;
  /** The point dragged, or null: the drawing is. */
  readonly point: SidePoint | null;
  /** From the pointer to the point, so that a point does not jump to the finger. */
  readonly off: ScreenPoint;
  at: ScreenPoint;
}

export const SideView = memo(function SideView({
  store,
  units,
  editable,
  chosen,
  comb,
  onChoose,
  onAdd,
}: {
  store: CurvesStore;
  units: LengthUnit;
  editable: boolean;
  chosen: SidePoint | null;
  /** The curve whose curvature is shown, or null. */
  comb: SideCurve | null;
  onChoose: (point: SidePoint | null) => void;
  /** One more point on `curve`, at a place along the board, 0 to 1. */
  onAdd: (curve: SideCurve, at: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { width, height } = useElementSize(box, { width: 600, height: 200 });
  const view = useRef<{ vp: Viewport; width: number; height: number; fitted: boolean } | null>(
    null,
  );
  const gesture = useRef<Gesture | null>(null);
  const queued = useRef(0);

  const fit = (): Viewport =>
    fitToBounds(sideBounds(store.getState().board), width, height, PADDING);
  const viewport = (): Viewport => {
    const v = view.current;
    if (!v || (v.width !== width && v.fitted) || (v.height !== height && v.fitted))
      view.current = { vp: fit(), width, height, fitted: true };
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
    const { board } = store.getState();
    drawSideView(ctx, { board, vp: viewport(), width, height, chosen, units, editable, comb });
  };
  const repaint = useRef(() => {
    cancelAnimationFrame(queued.current);
    queued.current = requestAnimationFrame(() => paint.current());
  }).current;
  useEffect(repaint, [repaint, width, height, chosen, units, editable, comb]);
  useEffect(() => {
    let { name } = store.getState();
    const stop = store.subscribe((s) => {
      // another board: seen whole, whatever was zoomed to on the last
      if (s.name !== name) view.current = null;
      name = s.name;
      repaint();
    });
    return () => {
      stop();
      cancelAnimationFrame(queued.current);
    };
  }, [store, repaint]);

  const show = (vp: Viewport, fitted = false): void => {
    view.current = { vp, width, height, fitted };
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

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || !e.isPrimary || gesture.current) return;
    const at = place(e);
    const { board, beginEdit } = store.getState();
    const reach = e.pointerType === 'mouse' ? REACH.mouse : REACH.touch;
    const point = editable ? pointAt(board, viewport(), at, reach) : null;
    onChoose(point);
    let off = { x: 0, y: 0 };
    if (point) {
      const [share, y] = board[point.curve][point.i]!;
      const w = screenToWorld(viewport(), at);
      off = { x: share * board.length - w.x, y: y - w.y };
      beginEdit();
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { id: e.pointerId, point, off, at };
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    const at = place(e);
    if (!g || g.id !== e.pointerId) {
      if (editable && e.pointerType === 'mouse')
        e.currentTarget.style.cursor = pointAt(store.getState().board, viewport(), at, REACH.mouse)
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
    const { board, moveRocker, moveDeck } = store.getState();
    const w = screenToWorld(viewport(), at);
    const height = w.y + g.off.y;
    if (g.point.curve === 'rocker') moveRocker(g.point.i, [(w.x + g.off.x) / board.length, height]);
    else moveDeck(g.point.i, height);
  };
  const add = (e: MouseEvent<HTMLCanvasElement>) => {
    const { board } = store.getState();
    const at = place(e);
    if (!editable || pointAt(board, viewport(), at, REACH.mouse)) return;
    const on = lineAt(board, viewport(), at, REACH.mouse);
    if (on) onAdd(on.curve, on.at);
  };
  const end = (e: PointerEvent<HTMLCanvasElement>) => {
    const g = gesture.current;
    if (g?.id !== e.pointerId) return;
    gesture.current = null;
    if (g.point) store.getState().endEdit();
  };

  return (
    <div ref={box} className="relative h-full min-h-0 w-full overflow-hidden">
      <canvas
        ref={canvas}
        role="img"
        aria-label="Side view of the board: its rocker and its deck along the stringer"
        data-testid="side-view"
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
      </div>
    </div>
  );
});
