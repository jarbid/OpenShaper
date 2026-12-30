import {
  curvatureCombReference,
  curvatureCombRuns,
  curvatureCombSide,
  curvatureInflections,
  curvatureSteps,
  NEAR_STRAIGHT_CURVATURE,
  value,
  type CombSample,
  type Knot,
  type ResolvedFin,
  type Spline,
  type Vec2,
} from '@openshaper/kernel';
import type { LockedAxes } from '@openshaper/store';
import { boundsOf } from './sample';
import { screenToWorld, worldToScreen, type Viewport } from './viewport';
import type { Hit } from './hit';

export interface DrawStyle {
  curve: string;
  curveWidth: number;
  handleLine: string;
  point: string;
  pointCorner: string;
  pointSelected: string;
  tangent: string;
  tangentSelected: string;
}

export const defaultStyle: DrawStyle = {
  curve: '#22D3EE',
  curveWidth: 2,
  handleLine: 'rgba(138,155,179,0.55)',
  point: '#C7D2E0',
  pointCorner: '#22C55E',
  pointSelected: '#F97316',
  tangent: '#8A9BB3',
  tangentSelected: '#F97316',
};

/** Reflection options: outline mirrors across y=0; cross-sections across x=0. */
export interface Mirror {
  mirrorX?: boolean;
  mirrorY?: boolean;
}

const reflections = (m: Mirror): ((p: Vec2) => Vec2)[] => {
  const fns: ((p: Vec2) => Vec2)[] = [(p) => p];
  if (m.mirrorY) fns.push((p) => ({ x: p.x, y: -p.y }));
  if (m.mirrorX) fns.push((p) => ({ x: -p.x, y: p.y }));
  return fns;
};

/** Trace the exact cubic segments in screen coordinates, including reflections. */
const traceSpline = (
  ctx: CanvasRenderingContext2D,
  spline: Spline,
  vp: Viewport,
  reflect: (p: Vec2) => Vec2,
): void => {
  ctx.beginPath();
  const first = worldToScreen(vp, reflect(spline.curves[0]!.p0));
  ctx.moveTo(first.x, first.y);
  for (const curve of spline.curves) {
    const c1 = worldToScreen(vp, reflect(curve.c1));
    const c2 = worldToScreen(vp, reflect(curve.c2));
    const end = worldToScreen(vp, reflect(curve.p3));
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
  }
};

/** Stroke a spline with native Canvas Bézier curves and any requested reflections. */
export const drawSpline = (
  ctx: CanvasRenderingContext2D,
  spline: Spline,
  vp: Viewport,
  style: DrawStyle,
  mirror: Mirror = {},
): void => {
  if (spline.curves.length === 0) return;
  ctx.strokeStyle = style.curve;
  ctx.lineWidth = style.curveWidth;
  for (const f of reflections(mirror)) {
    traceSpline(ctx, spline, vp, f);
    ctx.stroke();
  }
};

/** Stroke a ghost/reference spline (dashed, muted, no handles) under the live curves. */
export const drawGhostSpline = (
  ctx: CanvasRenderingContext2D,
  spline: Spline,
  vp: Viewport,
  mirror: Mirror = {},
  color?: string,
): void => {
  if (spline.curves.length === 0) return;
  ctx.save();
  // If a custom color is supplied use it at 55% opacity; otherwise fall back to
  // the original semi-transparent silver so callers that pass nothing are unchanged.
  ctx.strokeStyle = color ? `${color}8c` : 'rgba(180,184,196,0.55)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  for (const f of reflections(mirror)) {
    traceSpline(ctx, spline, vp, f);
    ctx.stroke();
  }
  ctx.restore();
};

const dot = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
};

const square = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) => {
  ctx.fillStyle = fill;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
};

/** How far out from its point a locked handle's bar sits, and half its length (px). */
const LOCK_BAR_AT = 12;
const LOCK_BAR_HALF = 4;

/**
 * Mark a locked knot: a short bar across each locked handle's line, a fixed distance
 * out from the point. It is drawn along the lock rather than the handle, joined to
 * the point when the handle is shorter than that, so a collapsed handle still shows
 * which way it will come out.
 */
const drawLockBars = (
  ctx: CanvasRenderingContext2D,
  k: Knot,
  vp: Viewport,
  style: DrawStyle,
): void => {
  const end = worldToScreen(vp, k.end);
  ctx.lineWidth = 1.5;
  for (const [dir, handle] of [
    [k.lock?.prev, k.tangentToPrev],
    [k.lock?.next, k.tangentToNext],
  ] as const) {
    if (!dir) continue;
    const along = worldToScreen(vp, { x: k.end.x + dir.x, y: k.end.y + dir.y });
    const len = Math.hypot(along.x - end.x, along.y - end.y);
    if (len <= 1e-9) continue;
    const ux = (along.x - end.x) / len;
    const uy = (along.y - end.y) / len;
    const cx = end.x + ux * LOCK_BAR_AT;
    const cy = end.y + uy * LOCK_BAR_AT;
    const tip = worldToScreen(vp, handle);
    ctx.strokeStyle = style.tangent;
    ctx.beginPath();
    if (Math.hypot(tip.x - end.x, tip.y - end.y) < LOCK_BAR_AT) {
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(cx, cy);
    }
    ctx.moveTo(cx - uy * LOCK_BAR_HALF, cy + ux * LOCK_BAR_HALF);
    ctx.lineTo(cx + uy * LOCK_BAR_HALF, cy - ux * LOCK_BAR_HALF);
    ctx.stroke();
  }
  ctx.lineWidth = 1;
};

/**
 * The radius of the ring round a fixed point, how far out a free axis's chevrons sit, and
 * the chevrons' size (px). Each is a least: the ring stays `HELD_GAP` clear of the point as
 * drawn (which the control-point size setting and a hover enlarge), and the chevrons stay
 * clear of the point and of a locked handle's bar, which would otherwise cap them.
 */
const HELD_RING = 9;
const HELD_CHEVRON_AT = 11;
const HELD_CHEVRON = 3;
const HELD_GAP = 3;

/**
 * Mark a point the blank holds, in the same strokes as the lock bars. A point fixed in
 * both coordinates (a slice's centre point) gets a ring round it. A point held in one
 * (a slice's apex, which keeps its x) gets a chevron either side along the axis it is
 * still free on, pointing the two ways it can move.
 */
const drawHeldPoint = (
  ctx: CanvasRenderingContext2D,
  k: Knot,
  held: LockedAxes,
  vp: Viewport,
  style: DrawStyle,
  /** How far the point's own mark reaches from its centre (px). */
  pointReach: number,
): void => {
  const end = worldToScreen(vp, k.end);
  ctx.strokeStyle = style.tangent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (held.x && held.y) {
    const ring = Math.max(HELD_RING, pointReach + HELD_GAP);
    ctx.moveTo(end.x + ring, end.y);
    ctx.arc(end.x, end.y, ring, 0, Math.PI * 2);
  } else {
    const tipAt = Math.max(
      HELD_CHEVRON_AT,
      pointReach + HELD_GAP + HELD_CHEVRON,
      k.lock ? LOCK_BAR_AT + HELD_GAP + HELD_CHEVRON : 0,
    );
    // The free axis on screen: a pane may turn its canvas, never the splines' own axes.
    const free = held.x ? { x: k.end.x, y: k.end.y + 1 } : { x: k.end.x + 1, y: k.end.y };
    const along = worldToScreen(vp, free);
    const len = Math.hypot(along.x - end.x, along.y - end.y);
    if (len > 1e-9) {
      const ux = (along.x - end.x) / len;
      const uy = (along.y - end.y) / len;
      for (const side of [1, -1]) {
        const tipX = end.x + side * ux * tipAt;
        const tipY = end.y + side * uy * tipAt;
        const baseX = tipX - side * ux * HELD_CHEVRON;
        const baseY = tipY - side * uy * HELD_CHEVRON;
        ctx.moveTo(baseX - uy * HELD_CHEVRON, baseY + ux * HELD_CHEVRON);
        ctx.lineTo(tipX, tipY);
        ctx.lineTo(baseX + uy * HELD_CHEVRON, baseY - ux * HELD_CHEVRON);
      }
    }
  }
  ctx.stroke();
  ctx.lineWidth = 1;
};

/**
 * Draw control points + tangent handles for a spline. Smooth (continuous) knots
 * render as circles; corner knots as squares — mirroring the legacy editor so the
 * continuity of a point is readable at a glance. A locked knot adds a bar across
 * each locked handle's line, and a point the blank holds its own mark
 * (`drawHeldPoint`).
 */
export const drawControlPoints = (
  ctx: CanvasRenderingContext2D,
  spline: Spline,
  vp: Viewport,
  style: DrawStyle,
  selectedIndex: number | null,
  /** Override the control-point radius (px). Defaults to 5 for circles / 4 for squares. */
  pointSize?: number,
  /** Which part of the selected knot is active. */
  selectedKind: Hit['kind'] = 'end',
  /** The individual point currently under the cursor. */
  hovered: Hit | null = null,
  /** What the blank holds of each point, by knot index (`blankLocks`); null for none. */
  held: readonly LockedAxes[] | null = null,
): void => {
  const r = pointSize ?? 5;
  const rSq = pointSize != null ? Math.max(1, pointSize - 1) : 4;
  spline.knots.forEach((k, i) => {
    const end = worldToScreen(vp, k.end);
    const prev = worldToScreen(vp, k.tangentToPrev);
    const next = worldToScreen(vp, k.tangentToNext);

    ctx.strokeStyle = style.handleLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(end.x, end.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    if (k.lock) drawLockBars(ctx, k, vp, style);

    const endActive =
      (i === selectedIndex && selectedKind === 'end') ||
      (hovered?.index === i && hovered.kind === 'end');
    const endScale = endActive ? 1.55 : 1;
    const hold = held?.[i];
    if (hold && (hold.x || hold.y)) {
      // A square reaches furthest at its corners.
      const reach = k.continuous ? r * endScale : rSq * endScale * Math.SQRT2;
      drawHeldPoint(ctx, k, hold, vp, style, reach);
    }
    const prevActive =
      (i === selectedIndex && selectedKind === 'prev') ||
      (hovered?.index === i && hovered.kind === 'prev');
    const nextActive =
      (i === selectedIndex && selectedKind === 'next') ||
      (hovered?.index === i && hovered.kind === 'next');
    const endFill =
      i === selectedIndex && selectedKind === 'end'
        ? style.pointSelected
        : k.continuous
          ? style.point
          : style.pointCorner;

    // Draw the endpoint first and handles last. A selected zero-length handle then
    // remains visible on top of the endpoint and can be dragged out again.
    if (k.continuous) dot(ctx, end.x, end.y, r * endScale, endFill);
    else square(ctx, end.x, end.y, rSq * endScale, endFill);
    dot(
      ctx,
      prev.x,
      prev.y,
      3 * (prevActive ? 1.65 : 1),
      i === selectedIndex && selectedKind === 'prev' ? style.tangentSelected : style.tangent,
    );
    dot(
      ctx,
      next.x,
      next.y,
      3 * (nextActive ? 1.65 : 1),
      i === selectedIndex && selectedKind === 'next' ? style.tangentSelected : style.tangent,
    );
  });
};

/**
 * Round a target spacing (cm) up to a "nice" 1 / 2 / 5 × 10ᵏ value, so the grid
 * lands on round centimeters at any zoom. Returns 0 for non-finite/≤0 input.
 */
export const gridStep = (rawCm: number): number => {
  if (!Number.isFinite(rawCm) || rawCm <= 0) return 0;
  const pow = Math.pow(10, Math.floor(Math.log10(rawCm)));
  const n = rawCm / pow;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return nice * pow;
};

/**
 * A faint reference grid with emphasized world axes — the legacy View ▸ Show Grid
 * + Show Baseline + Show Center Line, unified into one overlay. The cell size is an
 * adaptive "nice" number of centimeters (≈ a target pixel spacing), so the grid
 * stays legible and lands on round values at any zoom. The world x = 0 axis (tail
 * station / cross-section centerline) and y = 0 axis (rocker baseline / outline
 * stringer) are drawn slightly stronger so they read as datum lines.
 */
/**
 * Parse a 6-digit CSS hex color (#rrggbb) into an rgba() string with the given
 * alpha, falling back to the provided `fallback` if parsing fails.
 */
const hexToRgba = (hex: string, alpha: number, fallback: string): string => {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex);
  if (!m) return fallback;
  return `rgba(${parseInt(m[1]!, 16)},${parseInt(m[2]!, 16)},${parseInt(m[3]!, 16)},${alpha})`;
};

export const drawGrid = (
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  w: number,
  h: number,
  /** Override grid color (6-digit hex). Defaults to the built-in muted-blue-grey. */
  color?: string,
): void => {
  const TARGET_PX = 64;
  const step = gridStep(TARGET_PX / vp.scale);
  if (step <= 0) return;

  const tl = screenToWorld(vp, { x: 0, y: 0 });
  const br = screenToWorld(vp, { x: w, y: h });
  const minX = Math.min(tl.x, br.x);
  const maxX = Math.max(tl.x, br.x);
  const minY = Math.min(tl.y, br.y);
  const maxY = Math.max(tl.y, br.y);

  // Derive minor / axis colors: minor at 12% opacity, axes at 40%.
  const minorColor = color
    ? hexToRgba(color, 0.12, 'rgba(138,155,179,0.12)')
    : 'rgba(138,155,179,0.12)';
  const axisColor = color
    ? hexToRgba(color, 0.4, 'rgba(138,155,179,0.4)')
    : 'rgba(138,155,179,0.4)';

  ctx.save();
  // Minor grid lines.
  ctx.strokeStyle = minorColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.ceil(minX / step) * step; x <= maxX; x += step) {
    const sx = worldToScreen(vp, { x, y: 0 }).x;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, h);
  }
  for (let y = Math.ceil(minY / step) * step; y <= maxY; y += step) {
    const sy = worldToScreen(vp, { x: 0, y }).y;
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
  }
  ctx.stroke();

  // Emphasized zero-axes (baseline / centerline), only when in view.
  ctx.strokeStyle = axisColor;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  if (minX <= 0 && maxX >= 0) {
    const sx = worldToScreen(vp, { x: 0, y: 0 }).x;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, h);
  }
  if (minY <= 0 && maxY >= 0) {
    const sy = worldToScreen(vp, { x: 0, y: 0 }).y;
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
  }
  ctx.stroke();
  ctx.restore();
};

/** One feature's depth over x for {@link drawFeatureDepth}. */
export interface DepthSeries {
  readonly color: string;
  /** Written beside the line's deepest point, already formatted (this package has no unit preferences). */
  readonly label?: string;
  readonly points: readonly { readonly x: number; readonly depth: number }[];
}

/** Toggleable analysis overlays drawn on a 2D editor pane. */
export interface EditorOverlays {
  /** Faint reference grid + emphasized baseline/centerline axes. */
  grid?: boolean;
  /**
   * Board-x of the cross-pane "sliding location" line, drawn as a vertical probe
   * (solid inside the board, dashed outside). Length-axis panes only.
   */
  scrubProbe?: number;
  /** Curvature comb on the edited spline(s). */
  curvatureComb?: boolean;
  /** Comb quill length as a multiple of the default (the comb size control). Default 1. */
  combScale?: number;
  /** Tunni line + point on every segment of the edited spline(s), draggable. */
  tunni?: boolean;
  /** Vertical reference lines (e.g. center of mass). */
  verticalMarkers?: { x: number; color: string; label?: string }[];
  /** Longitudinal distribution strip (e.g. cross-sectional area vs. length). */
  distribution?: { x: number; value: number }[];
  /**
   * Height of the rail apex along the board (side view: `x` along the length, `z` the
   * board height of each station's widest point), drawn dashed. Rocker pane only.
   */
  apexHeight?: readonly { x: number; z: number }[];
  /**
   * Depth of the bottom features along the board (NURBS engine), drawn as a strip across the top of the
   * pane, one line per feature on a shared scale. Rocker pane only; read-only.
   */
  featureDepth?: readonly DepthSeries[];
  /** Resolved fins to draw on this pane (placement + box/blade geometry). */
  fins?: readonly ResolvedFin[];
  /** How to draw fins: `'plan'` (footprint + box, default) or `'profile'` (blade silhouette). */
  finView?: 'plan' | 'profile';
  /**
   * Show this pane's reference points. `'locked'` (the default when shown) selects them
   * on click but never drags them; `'unlocked'` lets them be dragged. Omitted = hidden.
   */
  referencePoints?: 'locked' | 'unlocked';
  /**
   * Colour reference points by how far the board is from each (cm): green within this
   * tolerance, red beyond it. Omitted: they are all drawn yellow.
   */
  refTolerance?: number;
  /** Stations (board x) where cross-section reference points were measured; length-wise panes. */
  measuredStations?: readonly number[];
}

/** A cross-section's longitudinal position, shown as a pickable line on the outline. */
export interface SectionMarker {
  /** Board length position (world x). */
  pos: number;
  /** Cross-section index, passed back on pick. */
  index: number;
  active: boolean;
}

/** Vertical inset for the two pick handles on a cross-section marker. */
export const SECTION_MARKER_HANDLE_OFFSET = 28;

/** Base half-size of a cross-section marker's diamond handle. */
const SECTION_MARKER_HANDLE_RADIUS = 5;

/**
 * Draw vertical section-position markers across the outline/rocker view (legacy
 * "cross-section positions"). Dashed and cyan/teal so they read as *stations*,
 * clearly distinct from the solid neutral-grey reference grid: the active section
 * is a solid cyan line, the rest are faint teal dashes.
 */
/** Which of a marker's two diamond grips a pointer is working with. */
export type SectionHandle = 'top' | 'bottom';

export interface SectionMarkerLabel {
  index: number;
  /** The grip being dragged — the chip rides it rather than a fixed corner. */
  handle: SectionHandle;
  /** Already formatted by the caller — `render2d` has no unit preferences. */
  text: string;
}

export const drawSectionMarkers = (
  ctx: CanvasRenderingContext2D,
  markers: readonly SectionMarker[],
  vp: Viewport,
  height: number,
  hoveredIndex: number | null = null,
  focusedIndex: number | null = null,
  label: SectionMarkerLabel | null = null,
  turned = false,
): void => {
  ctx.save();
  for (const m of markers) {
    const x = worldToScreen(vp, { x: m.pos, y: 0 }).x;
    const highlighted = m.active || m.index === hoveredIndex || m.index === focusedIndex;
    const color = highlighted ? '#22D3EE' : 'rgba(45,212,191,0.65)';
    ctx.strokeStyle = color;
    ctx.fillStyle = m.index === focusedIndex ? '#F97316' : color;
    ctx.lineWidth = 1;
    ctx.setLineDash(highlighted ? [] : [3, 4]);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();

    const radius = highlighted ? SECTION_MARKER_HANDLE_RADIUS + 2 : SECTION_MARKER_HANDLE_RADIUS;
    for (const y of [SECTION_MARKER_HANDLE_OFFSET, height - SECTION_MARKER_HANDLE_OFFSET]) {
      ctx.beginPath();
      ctx.moveTo(x, y - radius);
      ctx.lineTo(x + radius, y);
      ctx.lineTo(x, y + radius);
      ctx.lineTo(x - radius, y);
      ctx.closePath();
      ctx.fill();
    }

    if (label && label.index === m.index)
      drawMarkerLabel(ctx, x, radius, height, label.handle, label.text, turned);
  }
  ctx.restore();
};

/**
 * The dragged station's position, in a chip beside the grip being dragged — put it
 * anywhere else and the eye, which is on the handle, misses it. Flips to the left
 * of the line near the right edge so it never runs off the pane.
 *
 * The top grip shares its corner with the hover HUD; `SplineEditor` drops that HUD
 * for the duration of a station drag, so the two cannot overlap.
 */
const drawMarkerLabel = (
  ctx: CanvasRenderingContext2D,
  x: number,
  radius: number,
  height: number,
  handle: SectionHandle,
  text: string,
  turned: boolean,
): void => {
  const padX = 5;
  const boxH = 17;
  ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const boxW = ctx.measureText(text).width + padX * 2;
  const flip = x + radius + 4 + boxW > ctx.canvas.width;
  const boxX = flip ? x - radius - 4 - boxW : x + radius + 4;
  const cy =
    handle === 'top' ? SECTION_MARKER_HANDLE_OFFSET : height - SECTION_MARKER_HANDLE_OFFSET;

  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(15,23,42,0.92)';
  ctx.strokeStyle = '#F97316';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(boxX, cy - boxH / 2, boxW, boxH);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  fillTextUpright(ctx, text, boxX + padX, cy, turned);
};

/**
 * Draw text the right way up, even when the canvas ELEMENT has been turned.
 *
 * The board turn is a CSS rotation on the canvas, which is what leaves every
 * geometry routine in this file working in an ordinary unrotated space. The one
 * thing that does not survive a rotated element is text: a station label would
 * come out reading sideways. Counter-rotating it here cancels the element's turn
 * exactly, so the label stays horizontal while the board it annotates does not.
 *
 * `ctx.rotate` is clockwise-positive in canvas coordinates (y grows downward), and
 * the element turns -90°, so +90° here is the inverse.
 *
 * There are exactly two text draws in this file, which is the main reason turning
 * the element is so much cheaper than turning the transform.
 */
export const fillTextUpright = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  turned: boolean,
): void => {
  if (!turned) {
    ctx.fillText(text, x, y);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 2);
  ctx.fillText(text, 0, 0);
  ctx.restore();
};

/** Section marker whose top or bottom diamond contains `screen`, or null. */
export const hitSectionMarker = (
  markers: readonly SectionMarker[],
  vp: Viewport,
  screen: { x: number; y: number },
  height: number,
  tolPx = 10,
): SectionMarker | null => {
  let best: { marker: SectionMarker; d: number } | null = null;
  for (const m of markers) {
    const x = worldToScreen(vp, { x: m.pos, y: 0 }).x;
    const d = Math.min(
      Math.hypot(x - screen.x, SECTION_MARKER_HANDLE_OFFSET - screen.y),
      Math.hypot(x - screen.x, height - SECTION_MARKER_HANDLE_OFFSET - screen.y),
    );
    if (d <= tolPx && (!best || d < best.d)) best = { marker: m, d };
  }
  return best?.marker ?? null;
};

/**
 * Per-segment sample counts that space quills evenly on screen: one about every
 * `COMB_PX_PER_QUILL` pixels of each segment's on-screen length (so a short tail segment
 * no longer gets as many quills as a long rail), clamped per segment, and scaled down
 * together so a pane never draws more than `MAX_TOTAL` for perf.
 */
const adaptiveCombSamples = (spline: Spline, vp: Viewport): number[] => {
  const MIN = 4;
  const MAX = 40;
  const MAX_TOTAL = 400;
  const lengths = spline.coeffs.map((k) => {
    // A short polyline, not the chord: a full segment bends too much for its chord.
    let len = 0;
    let prev = value(k, 0);
    for (let i = 1; i <= 8; i++) {
      const p = value(k, i / 8);
      len += Math.hypot(p.x - prev.x, p.y - prev.y);
      prev = p;
    }
    return len * vp.scale;
  });
  const wanted = lengths.map((l) =>
    Math.max(MIN, Math.min(MAX, Math.round(l / COMB_PX_PER_QUILL))),
  );
  const total = wanted.reduce((a, b) => a + b, 0);
  const f = total > MAX_TOTAL ? MAX_TOTAL / total : 1;
  return wanted.map((n) => Math.max(2, Math.floor(n * f)));
};

/** On-screen spacing (px) the comb aims for between quills. */
const COMB_PX_PER_QUILL = 7;
/** World length of a quill at the reference curvature, as a fraction of the pane's extent. */
const COMB_LENGTH = 0.06;
/** Quills are capped at this multiple of the reference length (a flat-topped envelope). */
const COMB_CAP = 3;
/**
 * Curvature steps at a point smaller than this fraction of the larger side are not
 * marked (nor any between two near-straight bends, `NEAR_STRAIGHT_CURVATURE`).
 */
export const COMB_STEP_RELATIVE = 0.1;
/** Colour of a curvature-step mark: amber, apart from the comb and every curve colour. */
export const COMB_STEP_COLOR = '#F59E0B';
/** The comb size control's range, as a multiple of the default quill length. */
export const COMB_SCALE_MIN = 0.25;
export const COMB_SCALE_MAX = 4;

/**
 * Draw curvature combs ("porcupines") for every spline a pane edits: at samples along
 * each segment, a quill normal to the curve whose length is the curvature, with the
 * quill tips joined into an envelope and the area between curve and envelope lightly
 * filled, so the comb reads as one shape — a flat spot is a pinch in it, a bump a swell.
 *
 * - **Outside the board.** Each curve's comb stays on the side facing away from the
 *   pane's other curves (or, alone, from its own middle) — deck quills up, bottom quills
 *   down, outline quills away from the stringer — and never cuts through the foam. Where the curve turns from
 *   convex to concave (a nose kick, a concave into the rail) a small ring marks the
 *   inflection instead of the comb crossing over.
 * - **Continuity.** A smooth envelope means curvature-continuous (G2); a quill dropping
 *   to the curve is a flat spot. Where the envelope steps at a smooth point (the curve
 *   is tangent there but its curvature jumps), an amber bar spans the step, so the
 *   breaks worth fairing stand out from the comb's ordinary rise and fall. Real corners
 *   are not marked: they are meant.
 * - **One scale per pane.** All splines share it, so deck and bottom quills in the rocker
 *   compare directly. A quill at the 95th-percentile curvature is `COMB_LENGTH` of the
 *   pane's extent times `scale` (the comb size control); tighter spots are capped at
 *   `COMB_CAP` times that.
 * - **Even spacing.** Quills come about every `COMB_PX_PER_QUILL` screen pixels, segment
 *   by segment.
 *
 * `samplesPerSegment` defaults to the on-screen-length-adaptive counts.
 */
export const drawCurvatureComb = (
  ctx: CanvasRenderingContext2D,
  splines: readonly Spline[],
  vp: Viewport,
  color = '#38BDF8',
  samplesPerSegment?: number,
  scale = 1,
): void => {
  const drawn = splines.filter((s) => s.coeffs.length > 0);
  const combs = drawn.map((s) =>
    curvatureCombRuns(s, samplesPerSegment ?? adaptiveCombSamples(s, vp)),
  );
  const ref = curvatureCombReference(combs.flat());
  if (!(ref > 1e-9)) return;
  const b = boundsOf(combs.flat(2).map((c) => c.p));
  const centre = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  // What each comb stands away from: the pane's other curves (every 4th sample is plenty
  // for a vote), or the centre when it is the only curve.
  const insideOf = (i: number): Vec2[] => {
    const others = combs.flatMap((runs, j) =>
      j === i
        ? []
        : runs
            .flat()
            .filter((_, n) => n % 4 === 0)
            .map((c) => c.p),
    );
    return others.length ? others : [centre];
  };
  const clampedScale = Math.min(COMB_SCALE_MAX, Math.max(COMB_SCALE_MIN, scale || 1));
  const length = (Math.hypot(b.maxX - b.minX, b.maxY - b.minY) || 1) * COMB_LENGTH * clampedScale;
  const quillOf = (k: number): number => Math.min(COMB_CAP, Math.abs(k) / ref) * length;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  combs.forEach((runs, i) => {
    const side = curvatureCombSide(runs, insideOf(i));
    const tipOf = (c: CombSample): Vec2 => {
      const d = side * quillOf(c.k);
      return { x: c.p.x + c.normal.x * d, y: c.p.y + c.normal.y * d };
    };
    // Quills: light, so the envelope and the shape it closes carry the reading.
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    for (const c of runs.flat()) {
      const a = worldToScreen(vp, c.p);
      const tip = worldToScreen(vp, tipOf(c));
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(tip.x, tip.y);
    }
    ctx.stroke();
    // The comb's area: along the curve, back along the tips.
    ctx.globalAlpha = 0.12;
    for (const run of runs) {
      if (run.length < 2) continue;
      ctx.beginPath();
      run.forEach((c, n) => {
        const s = worldToScreen(vp, c.p);
        if (n === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      for (let n = run.length - 1; n >= 0; n--) {
        const tip = worldToScreen(vp, tipOf(run[n]!));
        ctx.lineTo(tip.x, tip.y);
      }
      ctx.closePath();
      ctx.fill();
    }
    // Envelope joining the tips, broken where a degenerate segment left no samples.
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const run of runs) {
      run.forEach((c, n) => {
        const tip = worldToScreen(vp, tipOf(c));
        if (n === 0) ctx.moveTo(tip.x, tip.y);
        else ctx.lineTo(tip.x, tip.y);
      });
    }
    ctx.stroke();
    // Inflections: rings on the curve where the curvature changes sign.
    ctx.lineWidth = 1;
    for (const p of curvatureInflections(runs, ref * 1e-3)) {
      const s = worldToScreen(vp, p);
      ctx.beginPath();
      ctx.arc(s.x, s.y, 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Curvature steps at smooth points: an amber bar along the knot's normal across the
    // envelope's step. It keeps `CLEAR` px off the curve so the control point drawn on top
    // does not hide it, and is at least `MIN_BAR` px long so a step between two short (or
    // two capped) quills still shows.
    const CLEAR = 6;
    const MIN_BAR = 7;
    ctx.strokeStyle = COMB_STEP_COLOR;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const step of curvatureSteps(drawn[i]!, COMB_STEP_RELATIVE, NEAR_STRAIGHT_CURVATURE)) {
      const base = worldToScreen(vp, step.p);
      const out = worldToScreen(vp, {
        x: step.p.x + step.normal.x * side,
        y: step.p.y + step.normal.y * side,
      });
      const ol = Math.hypot(out.x - base.x, out.y - base.y) || 1;
      const ux = (out.x - base.x) / ol,
        uy = (out.y - base.y) / ol;
      const a = quillOf(step.before) * vp.scale;
      const z = quillOf(step.after) * vp.scale;
      const from = Math.max(Math.min(a, z), CLEAR);
      const to = Math.max(Math.max(a, z), from + MIN_BAR);
      ctx.beginPath();
      ctx.moveTo(base.x + ux * from, base.y + uy * from);
      ctx.lineTo(base.x + ux * to, base.y + uy * to);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  });
  ctx.restore();
};

/** Labeled vertical reference lines at world-x positions (e.g. center of mass). */
export const drawVerticalMarkers = (
  ctx: CanvasRenderingContext2D,
  markers: readonly { x: number; color: string; label?: string }[],
  vp: Viewport,
  height: number,
  turned = false,
): void => {
  for (const m of markers) {
    const x = worldToScreen(vp, { x: m.x, y: 0 }).x;
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
    ctx.setLineDash([]);
    if (m.label) {
      ctx.fillStyle = m.color;
      ctx.font = '10px ui-monospace, monospace';
      fillTextUpright(ctx, m.label, x + 3, 12, turned);
    }
  }
};

/**
 * Longitudinal distribution strip (e.g. cross-sectional area vs. length) drawn
 * along the bottom of the view: normalized to its own max, filled translucent.
 */
export const drawDistribution = (
  ctx: CanvasRenderingContext2D,
  data: readonly { x: number; value: number }[],
  vp: Viewport,
  height: number,
  color = '#2DD4BF',
): void => {
  if (data.length < 2) return;
  const maxV = data.reduce((m, d) => Math.max(m, d.value), 1e-9);
  const stripH = Math.min(70, height * 0.25);
  const base = height - 6;
  const sx = (x: number) => worldToScreen(vp, { x, y: 0 }).x;
  ctx.beginPath();
  data.forEach((d, i) => {
    const x = sx(d.x);
    const y = base - (d.value / maxV) * stripH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.lineTo(sx(data[data.length - 1]!.x), base);
  ctx.lineTo(sx(data[0]!.x), base);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.15;
  ctx.fill();
  ctx.globalAlpha = 1;
};

/** Space above the depth strip for the labels (px), the strip's tallest height and its top margin. */
const DEPTH_LABEL_ROOM = 14;
const DEPTH_STRIP_MAX = 36;
/** Height of one label row, and the gap kept between two labels in a row (px). */
const DEPTH_LABEL_ROW = 12;
const DEPTH_LABEL_GAP = 6;

/**
 * The depth of bottom features over the board's length as a strip across the top of the pane: depth grows
 * downward from a baseline, one filled line per feature, all on the scale of the deepest. Read-only.
 */
export const drawFeatureDepth = (
  ctx: CanvasRenderingContext2D,
  series: readonly DepthSeries[],
  vp: Viewport,
  height: number,
): void => {
  const drawn = series.filter((s) => s.points.length >= 2);
  const deepest = drawn.reduce((m, s) => Math.max(m, ...s.points.map((p) => p.depth)), 0);
  if (drawn.length === 0 || !(deepest > 0)) return;
  const stripH = Math.min(DEPTH_STRIP_MAX, height * 0.18);
  const sx = (x: number) => worldToScreen(vp, { x, y: 0 }).x;
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.font = '10px sans-serif';
  // Each label sits over its feature's deepest point. Two features that overlap along the board would
  // print their labels on top of each other, so a label that would touch an earlier one in its row
  // goes to the next row up, and the strip makes room for the rows.
  const rowEnds: number[] = [];
  const labelRow = new Map<DepthSeries, { x: number; row: number }>();
  for (const s of drawn) {
    if (!s.label) continue;
    const deep = s.points.reduce((a, p) => (p.depth > a.depth ? p : a), s.points[0]!);
    const x = sx(deep.x);
    let row = rowEnds.findIndex((end) => x >= end + DEPTH_LABEL_GAP);
    if (row < 0) row = rowEnds.length;
    rowEnds[row] = x + ctx.measureText(s.label).width;
    labelRow.set(s, { x, row });
  }
  const base = DEPTH_LABEL_ROOM + DEPTH_LABEL_ROW * Math.max(0, rowEnds.length - 1);
  for (const s of drawn) {
    const pts = s.points;
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const x = sx(p.x);
      const y = base + (p.depth / deepest) * stripH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.lineTo(sx(pts[pts.length - 1]!.x), base);
    ctx.lineTo(sx(pts[0]!.x), base);
    ctx.closePath();
    ctx.globalAlpha = 0.15;
    ctx.fill();
    ctx.globalAlpha = 1;
    const at = labelRow.get(s);
    if (s.label && at) ctx.fillText(s.label, at.x, base - 3 - DEPTH_LABEL_ROW * at.row);
  }
  ctx.restore();
};

/** The 3D apex guide's lime (render3d `Guides3D`), so the two read as one line. */
const APEX_COLOR = '#84CC16';

/**
 * The rail apex height in the side view: a dashed line through each station's widest
 * point, between the deck and bottom curves. It is the line a CNC flips the blank on.
 */
export const drawApexHeight = (
  ctx: CanvasRenderingContext2D,
  pts: readonly { x: number; z: number }[],
  vp: Viewport,
  color = APEX_COLOR,
): void => {
  if (pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  pts.forEach((p, i) => {
    const s = worldToScreen(vp, { x: p.x, y: p.z });
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.stroke();
  ctx.restore();
};

const FIN_COLOR = '#A78BFA';
const FIN_COLOR_SELECTED = '#22D3EE';

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
const len2 = (a: Vec2): number => Math.hypot(a.x, a.y);
const unit2 = (a: Vec2): Vec2 => {
  const l = len2(a);
  return l < 1e-9 ? { x: 1, y: 0 } : { x: a.x / l, y: a.y / l };
};
const mid = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Draw fins in PLAN view (bottom, looking up): each fin reads edge-on as its toed
 * base footprint, with the system box/plugs routed along it. The selected fin is
 * highlighted. Plan world coords: x = length, y = lateral (stringer at 0).
 */
export const drawFinsPlan = (
  ctx: CanvasRenderingContext2D,
  fins: readonly ResolvedFin[],
  vp: Viewport,
  selectedIndex: number | null = null,
): void => {
  ctx.save();
  ctx.lineCap = 'round';
  fins.forEach((f, i) => {
    const selected = i === selectedIndex;
    const color = selected ? FIN_COLOR_SELECTED : FIN_COLOR;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    const fore = worldToScreen(vp, f.baseLine.fore);
    const aft = worldToScreen(vp, f.baseLine.aft);

    // Footprint (the toed base line), trailing→leading.
    ctx.lineWidth = selected ? 4 : 3;
    ctx.beginPath();
    ctx.moveTo(aft.x, aft.y);
    ctx.lineTo(fore.x, fore.y);
    ctx.stroke();
    // Leading-edge tick.
    ctx.beginPath();
    ctx.arc(fore.x, fore.y, selected ? 3.5 : 2.5, 0, Math.PI * 2);
    ctx.fill();

    // System box / plugs, centred on the base line.
    drawFinBox(ctx, f, vp, color, selected);
  });
  ctx.restore();
};

/** Draw the routed box/plug footprints (rect slots / round plugs) for one fin. */
const drawFinBox = (
  ctx: CanvasRenderingContext2D,
  f: ResolvedFin,
  vp: Viewport,
  color: string,
  selected: boolean,
): void => {
  if (f.box.kind !== 'shapes') return;
  const center = mid(f.baseLine.fore, f.baseLine.aft);
  const along = unit2(sub(f.baseLine.fore, f.baseLine.aft)); // toward nose
  const normal = { x: -along.y, y: along.x };
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = selected ? 0.9 : 0.6;
  ctx.lineWidth = 1.5;
  for (const fp of f.box.footprints) {
    const cx = center.x + along.x * fp.along;
    const cy = center.y + along.y * fp.along;
    if (fp.shape.kind === 'rect') {
      const hl = fp.shape.length / 2;
      const hw = fp.shape.width / 2;
      const corner = (sa: number, sn: number): Vec2 =>
        worldToScreen(vp, {
          x: cx + along.x * hl * sa + normal.x * hw * sn,
          y: cy + along.y * hl * sa + normal.y * hw * sn,
        });
      const c = [corner(1, 1), corner(1, -1), corner(-1, -1), corner(-1, 1)];
      ctx.beginPath();
      ctx.moveTo(c[0]!.x, c[0]!.y);
      for (let k = 1; k < 4; k++) ctx.lineTo(c[k]!.x, c[k]!.y);
      ctx.closePath();
      ctx.stroke();
    } else {
      const r = (fp.shape.diameter / 2) * vp.scale;
      const p = worldToScreen(vp, { x: cx, y: cy });
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.5, r), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
};

/**
 * Draw fins in PROFILE/rail view (side elevation): the blade silhouette hangs from
 * the bottom surface. Profile world coords: x = length, y = height (rocker).
 */
export const drawFinsProfile = (
  ctx: CanvasRenderingContext2D,
  fins: readonly ResolvedFin[],
  vp: Viewport,
  selectedIndex: number | null = null,
): void => {
  ctx.save();
  ctx.lineJoin = 'round';
  fins.forEach((f, i) => {
    if (f.template.length < 3) return;
    const selected = i === selectedIndex;
    const color = selected ? FIN_COLOR_SELECTED : FIN_COLOR;
    // Trailing-edge root (template local x=0) sits at the aft base point; local x runs
    // toward the nose (+x — the tail is always at x=0), local y is depth downward.
    const rootX = f.baseLine.aft.x;
    const toScreen = (p: Vec2) => worldToScreen(vp, { x: rootX + p.x, y: f.surfaceZ - p.y });
    ctx.beginPath();
    const p0 = toScreen(f.template[0]!);
    ctx.moveTo(p0.x, p0.y);
    for (let k = 1; k < f.template.length; k++) {
      const p = toScreen(f.template[k]!);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.globalAlpha = selected ? 0.28 : 0.16;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = selected ? 2 : 1.4;
    ctx.stroke();
  });
  ctx.restore();
};

/** Distance (px) from a screen point to a segment a→b. */
const segDistPx = (p: Vec2, a: Vec2, b: Vec2): number => {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const l2 = abx * abx + aby * aby;
  if (l2 < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t));
};

/**
 * Index of the fin whose plan base line is nearest `screen` within `tolPx`, or null.
 * Used to pick / drag fins in the plan (outline) pane.
 */
export const hitFin = (
  fins: readonly ResolvedFin[],
  vp: Viewport,
  screen: Vec2,
  tolPx = 8,
): number | null => {
  let bestIndex: number | null = null;
  let bestDist = tolPx;
  for (let i = 0; i < fins.length; i++) {
    const f = fins[i]!;
    const d = segDistPx(
      screen,
      worldToScreen(vp, f.baseLine.fore),
      worldToScreen(vp, f.baseLine.aft),
    );
    if (d <= bestDist) {
      bestDist = d;
      bestIndex = i;
    }
  }
  return bestIndex;
};

/**
 * Colours for the cross-section measurement cursor, shared with the readout HUD so
 * the line and its number are colour-coded together (legacy BoardCAD "sliding info").
 */
export const MEASURE_COLORS = {
  /** Vertical probe at the cursor x — pairs with the "From CL" readout. */
  fromCl: '#22D3EE',
  /** Horizontal probe at the cursor y — pairs with the "Height" readout. */
  height: '#FBBF24',
} as const;

/** Sorted y-values where the vertical line x=X crosses the closed polyline. */
const vCrossings = (poly: readonly Vec2[], X: number): number[] => {
  const ys: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    if (a.x <= X === b.x <= X) continue; // both the same side → no straddle
    ys.push(a.y + ((X - a.x) / (b.x - a.x)) * (b.y - a.y));
  }
  return ys.sort((p, q) => p - q);
};

/** Sorted x-values where the horizontal line y=Y crosses the closed polyline. */
const hCrossings = (poly: readonly Vec2[], Y: number): number[] => {
  const xs: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    if (a.y <= Y === b.y <= Y) continue;
    xs.push(a.x + ((Y - a.y) / (b.y - a.y)) * (b.x - a.x));
  }
  return xs.sort((p, q) => p - q);
};

/**
 * Vertical "sliding location" probe at world x: a dashed full-height guide with
 * the segment(s) *inside* the board profile overdrawn solid — so the local span
 * (width in plan view, thickness in side/section view) reads straight off the
 * board. Used for the cross-pane scrub line in every 2D pane (legacy "sliding
 * info"). `profile` is the closed board outline for the pane.
 */
export const drawVProbe = (
  ctx: CanvasRenderingContext2D,
  profile: readonly Vec2[],
  vp: Viewport,
  h: number,
  x: number,
  color: string,
): void => {
  if (profile.length < 3) return;
  const sx = worldToScreen(vp, { x, y: 0 }).x;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.4;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(sx, 0);
  ctx.lineTo(sx, h);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  const ys = vCrossings(profile, x);
  for (let i = 0; i + 1 < ys.length; i += 2) {
    ctx.moveTo(sx, worldToScreen(vp, { x, y: ys[i]! }).y);
    ctx.lineTo(sx, worldToScreen(vp, { x, y: ys[i + 1]! }).y);
  }
  ctx.stroke();
  ctx.restore();
};

/** Horizontal "sliding location" probe at world y — the orthogonal partner of {@link drawVProbe}. */
export const drawHProbe = (
  ctx: CanvasRenderingContext2D,
  profile: readonly Vec2[],
  vp: Viewport,
  w: number,
  y: number,
  color: string,
): void => {
  if (profile.length < 3) return;
  const sy = worldToScreen(vp, { x: 0, y }).y;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.4;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(0, sy);
  ctx.lineTo(w, sy);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  const xs = hCrossings(profile, y);
  for (let i = 0; i + 1 < xs.length; i += 2) {
    ctx.moveTo(worldToScreen(vp, { x: xs[i]!, y }).x, sy);
    ctx.lineTo(worldToScreen(vp, { x: xs[i + 1]!, y }).x, sy);
  }
  ctx.stroke();
  ctx.restore();
};

/**
 * Cross-section measurement cursor (legacy "sliding info"): a full crosshair at
 * the hovered point — vertical + horizontal probes, each solid inside the section
 * profile and dashed outside — colour-coded to match the readout HUD rows.
 */
export const drawMeasureCursor = (
  ctx: CanvasRenderingContext2D,
  profile: readonly Vec2[],
  vp: Viewport,
  w: number,
  h: number,
  cursor: Vec2,
): void => {
  drawVProbe(ctx, profile, vp, h, cursor.x, MEASURE_COLORS.fromCl);
  drawHProbe(ctx, profile, vp, w, cursor.y, MEASURE_COLORS.height);
};

export const clear = (ctx: CanvasRenderingContext2D, w: number, h: number, bg = '#0A1424') => {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
};

export type { Hit };
