// SPDX-License-Identifier: GPL-3.0-or-later
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isDecal,
  isStripe,
  type BezierBoard,
  type Decal,
  type GraphicsSettings,
  type Layer,
} from '@openshaper/kernel';
import {
  apexLinesOf,
  graphicsPlanRect,
  onDecalImageLoaded,
  outlineLoop,
  paintGraphicsSide,
  planMap,
  smoothPolyline,
} from '@openshaper/render3d/graphics';
import { graphicsStore, useGraphics } from './graphics-store';

const FOAM = '#ece6d6';
const MARGIN = 16;

/**
 * The flat designer canvas: the board seen from above (Deck) or below (Bottom), nose to
 * the right, with the design painted by the same painter the 3D view uses. It is where
 * precise work happens: dragging a decal, drawing a pinline, seeing the whole face at once.
 *
 * Positions on it are board centimetres through `planMap` and its exact inverse, so what is
 * drawn here is what lands on the board.
 */
export function GraphicsCanvas({
  board,
  design,
  length,
}: {
  board: BezierBoard;
  design: GraphicsSettings;
  length: number;
}) {
  const { side, tool, selected, placing, draft } = useGraphics();
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [imageTick, setImageTick] = useState(0);
  useEffect(() => onDecalImageLoaded(() => setImageTick((t) => t + 1)), []);

  useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setBox({ w: e.contentRect.width, h: e.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rect = useMemo(() => graphicsPlanRect(board), [board]);
  const spanX = rect.maxX - rect.minX;
  const spanY = rect.maxY - rect.minY;
  // The canvas fills the host, keeping the board's aspect.
  const cssW = Math.max(0, Math.min(box.w - 2 * MARGIN, (box.h - 2 * MARGIN) * (spanX / spanY)));
  const cssH = cssW * (spanY / spanX);
  const dpr = typeof devicePixelRatio === 'number' ? Math.min(2, devicePixelRatio) : 1;
  const pxW = Math.max(1, Math.round(cssW * dpr));
  const map = useMemo(() => planMap(rect, pxW, side), [rect, pxW, side]);

  // The painted design: repainted when the layers, face colours, board, face or size change.
  // A design is immutable, so these are compared by reference, never by content.
  const { layers, deck: deckZone, bottom: bottomZone } = design;
  const painted = useMemo(
    () => {
      if (typeof document === 'undefined' || cssW < 8) return null;
      return paintGraphicsSide(board, design, side, rect, undefined, pxW);
    },
    // `design` also holds settings the painter does not read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board, layers, deckZone, bottomZone, side, rect, pxW, imageTick, cssW < 8],
  );

  // Draw everything above the painted design.
  useEffect(() => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || !painted) return;
    c.width = map.width;
    c.height = map.height;
    ctx.clearRect(0, 0, c.width, c.height);
    const apex = apexLinesOf(board);
    const loop = outlineLoop(apex.map((l) => l.points));
    const path = () => {
      ctx.beginPath();
      loop.forEach((p, i) => {
        const q = map.toPx(p.x, p.y);
        if (i === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      });
      ctx.closePath();
    };
    // The board, in its zone colour (or bare foam).
    const zone = side === 'deck' ? design.deck : design.bottom;
    ctx.save();
    path();
    ctx.fillStyle = design.enabled && zone.enabled ? zone.color : FOAM;
    ctx.fill();
    ctx.clip();
    // Rail colour: a band along the outline, an approximation of the 3D rail zone.
    if (design.enabled && design.rails.enabled) {
      path();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = design.rails.color;
      // Clipped to the board, so half the stroke shows: the band is ~8 cm per unit of width.
      ctx.lineWidth = 2 * design.railWidth * 8 * map.pxPerCm;
      ctx.stroke();
    }
    if (design.enabled) {
      ctx.globalAlpha = design.opacity / 100;
      ctx.drawImage(painted, 0, 0, map.width, map.height);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // Outline and stringer.
    path();
    ctx.strokeStyle = 'rgba(40,40,40,0.85)';
    ctx.lineWidth = Math.max(1, dpr);
    ctx.stroke();
    const a = map.toPx(rect.minX, 0);
    const b = map.toPx(rect.maxX, 0);
    ctx.setLineDash([6 * dpr, 6 * dpr]);
    ctx.strokeStyle = 'rgba(40,40,40,0.35)';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // The selection: a box round the decal, or a thick ghost over the stripe.
    const accent = '#2563eb';
    ctx.lineWidth = 1.5 * dpr;
    ctx.strokeStyle = accent;
    const sel = selected ? layers.find((l) => l.id === selected && l.side === side) : undefined;
    if (sel && isDecal(sel)) {
      const box = decalBox(sel);
      const c0 = map.toPx(sel.x, sel.y);
      ctx.save();
      ctx.translate(c0.x, c0.y);
      ctx.rotate((-sel.rotation * Math.PI) / 180);
      ctx.setLineDash([5 * dpr, 4 * dpr]);
      ctx.strokeRect(
        (-box.w / 2) * map.pxPerCm,
        (-box.h / 2) * map.pxPerCm,
        box.w * map.pxPerCm,
        box.h * map.pxPerCm,
      );
      ctx.restore();
    }
    if (sel && isStripe(sel)) {
      if (sel.guide === 'custom') {
        ctx.fillStyle = accent;
        for (const p of sel.points) {
          const q = map.toPx(p.x, p.y);
          ctx.beginPath();
          ctx.arc(q.x, q.y, 3 * dpr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // The pinline being drawn: the smooth line through the points so far and a rubber band.
    if (tool === 'pinline' && draft.length > 0) {
      const pts = hover ? [...draft, hover] : draft;
      const line = smoothPolyline(pts);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      line.forEach((p, i) => {
        const q = map.toPx(p.x, p.y);
        if (i === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      });
      ctx.stroke();
      ctx.fillStyle = '#fff';
      for (const p of draft) {
        const q = map.toPx(p.x, p.y);
        ctx.beginPath();
        ctx.arc(q.x, q.y, 3.5 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }, [painted, map, board, design, layers, side, selected, tool, draft, hover, rect, dpr]);

  const toBoard = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const r = canvasRef.current!.getBoundingClientRect();
      const k = map.width / Math.max(1, r.width);
      return map.fromPx((e.clientX - r.left) * k, (e.clientY - r.top) * k);
    },
    [map],
  );

  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent) => {
    hostRef.current?.focus();
    const p = toBoard(e);
    // An armed decal takes the click first, whatever the tool.
    if (placing) {
      graphicsStore.place({ ...p, side });
      return;
    }
    if (tool === 'pinline') {
      graphicsStore.addDraftPoint(p);
      return;
    }
    const hit = hitDecal(layers, side, p);
    if (hit) {
      graphicsStore.select(hit.id);
      drag.current = { id: hit.id, dx: hit.x - p.x, dy: hit.y - p.y };
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } else {
      graphicsStore.select(null);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = toBoard(e);
    if (tool === 'pinline') setHover(p);
    if (drag.current)
      graphicsStore.moveDecal(drag.current.id, p.x + drag.current.dx, p.y + drag.current.dy);
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) graphicsStore.redo();
      else graphicsStore.undo();
    } else if (tool === 'pinline') {
      if (e.key === 'Enter') graphicsStore.commitDraft();
      else if (e.key === 'Escape') graphicsStore.cancelDraft();
      else if (e.key === 'Backspace') {
        e.preventDefault();
        graphicsStore.undoDraftPoint();
      }
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
      e.preventDefault();
      graphicsStore.removeLayer(selected);
    } else if (e.key === 'Escape') {
      graphicsStore.arm(null);
      graphicsStore.select(null);
    }
  };

  const hint = placing
    ? 'Click the board where the decal should go'
    : tool === 'pinline'
      ? draft.length === 0
        ? 'Click to start a pinline'
        : 'Click to add points · double-click or Enter to finish · Backspace removes the last · Esc cancels'
      : 'Click a decal to select it, drag to move';

  return (
    <div
      ref={hostRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-md bg-muted/40 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="graphics-canvas-host"
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`${side === 'deck' ? 'Deck' : 'Bottom'} graphics, flat view of ${Math.round(length)} cm board`}
        style={{
          width: cssW,
          height: cssH,
          touchAction: 'none',
          cursor: tool === 'pinline' ? 'crosshair' : placing ? 'copy' : 'default',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={() => {
          if (tool !== 'pinline') return;
          // The two clicks of the double-click each added a point: drop the repeat.
          graphicsStore.undoDraftPoint();
          graphicsStore.commitDraft();
        }}
      />
      <div className="pointer-events-none absolute bottom-2 left-3 right-3 text-xs text-muted-foreground">
        {hint}
      </div>
    </div>
  );
}

/** A decal's box in board cm (width, height), before rotation. */
export function decalBox(d: Decal): { w: number; h: number } {
  if (d.shape === 'circle') return { w: d.size, h: d.size };
  if (d.shape === 'text') return { w: Math.max(d.size, d.size * 0.6 * d.text.length), h: d.size };
  return { w: d.size, h: d.size * d.aspect };
}

/** The top-most visible decal on this face containing board point `p`, or undefined. */
export function hitDecal(
  layers: readonly Layer[],
  side: 'deck' | 'bottom',
  p: { x: number; y: number },
): Decal | undefined {
  for (let i = layers.length - 1; i >= 0; i--) {
    const d = layers[i]!;
    // A hidden layer cannot be hit; a locked one can (it is selected, but not moved).
    if (!isDecal(d) || d.side !== side || !d.visible) continue;
    // Into the decal's own frame: undo its rotation (the texture is rotated by −rotation).
    // The deck is seen from above and the bottom from below, so the same angle turns the
    // other way in board coordinates.
    const a = ((side === 'deck' ? d.rotation : -d.rotation) * Math.PI) / 180;
    const dx = p.x - d.x;
    const dy = p.y - d.y;
    const lx = dx * Math.cos(a) + dy * Math.sin(a);
    const ly = -dx * Math.sin(a) + dy * Math.cos(a);
    const box = decalBox(d);
    const inside =
      d.shape === 'circle'
        ? Math.hypot(lx, ly) <= d.size / 2
        : Math.abs(lx) <= box.w / 2 && Math.abs(ly) <= box.h / 2;
    if (inside) return d;
  }
  return undefined;
}
