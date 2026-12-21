// SPDX-License-Identifier: GPL-3.0-or-later
import { getLength, shapingLines, type BezierBoard } from '@openshaper/kernel';
import {
  isStripe,
  type Decal,
  type GraphicsSettings,
  type GraphicsSide,
  type Layer,
  type Stripe,
} from '@openshaper/kernel';
import {
  outlineLoop,
  planMap,
  smoothPolyline,
  stripeLine,
  type PlanMap,
  type Rect,
} from './graphics-geometry';
import { getDecalImage } from './graphics-images';

/** Texture width (px) along the board: ~20 px/cm on a 190 cm board. */
export const GRAPHICS_TEXTURE_PX = 4096;
/** The smaller texture a phone or tablet gets (~10 px/cm), to spare its memory. */
export const GRAPHICS_TEXTURE_PX_COMPACT = 2048;

/** The texture width this device should paint at. */
export const graphicsTexturePx = (): number =>
  typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
    ? GRAPHICS_TEXTURE_PX_COMPACT
    : GRAPHICS_TEXTURE_PX;

/**
 * The rail apex lines of a board. Computing them walks the loft at 160 stations, so the
 * result is kept per board (boards are immutable); dragging a decal repaints without it.
 */
type Apex = { side: string; points: readonly { x: number; y: number }[] };
const apexCache = new WeakMap<BezierBoard, Apex[]>();
export function apexLinesOf(board: BezierBoard): Apex[] {
  let v = apexCache.get(board);
  if (!v) {
    v = shapingLines(board, { stations: 160 })
      .filter((l) => l.kind === 'apex')
      .map((l) => ({ side: l.side, points: l.points }));
    apexCache.set(board, v);
  }
  return v;
}

/** The plan-view rectangle (board cm) a design for this board is drawn in. */
export function graphicsPlanRect(board: BezierBoard): Rect {
  const length = getLength(board);
  let minY = 0;
  let maxY = 0;
  for (const l of apexLinesOf(board)) {
    for (const p of l.points) {
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  const pad = 0.5;
  return { minX: 0, maxX: length, minY: minY - pad, maxY: maxY + pad };
}

type Canvas2 = HTMLCanvasElement;
type CreateCanvas = (w: number, h: number) => Canvas2;

const defaultCreate: CreateCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

function drawDecal(ctx: CanvasRenderingContext2D, d: Decal, map: PlanMap) {
  const c = map.toPx(d.x, d.y);
  ctx.save();
  ctx.translate(c.x, c.y);
  // The texture is what a viewer sees on that face, so text reads correctly on both.
  ctx.rotate((-d.rotation * Math.PI) / 180);
  if (d.flipX) ctx.scale(-1, 1);
  ctx.fillStyle = d.color;
  const w = d.size * map.pxPerCm;
  if (d.shape === 'image') {
    const img = getDecalImage(d.image);
    if (img && img.naturalWidth > 0) {
      const h = w * d.aspect;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    }
  } else if (d.shape === 'circle') {
    ctx.beginPath();
    ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (d.shape === 'rect') {
    const h = w * d.aspect;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  } else if (d.text) {
    ctx.font = `700 ${w}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.text, 0, 0);
  }
  ctx.restore();
}

const tracePath = (
  ctx: CanvasRenderingContext2D,
  map: PlanMap,
  pts: readonly { x: number; y: number }[],
  closed: boolean,
) => {
  ctx.beginPath();
  pts.forEach((p, i) => {
    const q = map.toPx(p.x, p.y);
    if (i === 0) ctx.moveTo(q.x, q.y);
    else ctx.lineTo(q.x, q.y);
  });
  if (closed) ctx.closePath();
};

/**
 * A band `width` cm wide lying `inset` cm inside the planshape loop, drawn exactly as the
 * set of points whose distance to the loop is in that range (a clipped stroke minus a
 * narrower one), so it has round, even corners at the nose and tail and cannot fold over
 * itself the way an offset polyline does.
 */
function drawBorder(
  ctx: CanvasRenderingContext2D,
  s: Stripe,
  loop: readonly { x: number; y: number }[],
  map: PlanMap,
  create: CreateCanvas,
) {
  if (loop.length < 3) return;
  const layer = create(map.width, map.height);
  const lctx = layer.getContext('2d');
  if (!lctx) return;
  lctx.save();
  tracePath(lctx, map, loop, true);
  lctx.clip();
  lctx.lineJoin = 'round';
  lctx.strokeStyle = s.color;
  lctx.lineWidth = 2 * (s.inset + s.width) * map.pxPerCm;
  lctx.stroke();
  if (s.inset > 0) {
    lctx.globalCompositeOperation = 'destination-out';
    lctx.lineWidth = 2 * s.inset * map.pxPerCm;
    lctx.stroke();
  }
  lctx.restore();
  ctx.drawImage(layer, 0, 0);
}

function drawStripe(
  ctx: CanvasRenderingContext2D,
  s: Stripe,
  map: PlanMap,
  apexLines: readonly { side: string; points: readonly { x: number; y: number }[] }[],
  loop: readonly { x: number; y: number }[],
  create: CreateCanvas,
) {
  if (s.guide === 'outline') {
    drawBorder(ctx, s, loop, map, create);
    return;
  }
  ctx.save();
  ctx.strokeStyle = s.color;
  ctx.lineWidth = s.width * map.pxPerCm;
  ctx.lineCap = s.guide === 'custom' ? 'round' : 'butt';
  ctx.lineJoin = 'round';
  if (s.guide === 'custom') {
    const line = smoothPolyline(s.points);
    for (const flip of s.mirror ? [1, -1] : [1]) {
      tracePath(ctx, map, flip === 1 ? line : line.map((p) => ({ x: p.x, y: -p.y })), false);
      ctx.stroke();
    }
  } else {
    for (const line of apexLines) {
      if (s.rails !== 'both' && s.rails !== line.side) continue;
      const pts = stripeLine(line.points, s.inset);
      if (pts.length < 2) continue;
      tracePath(ctx, map, pts, false);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Draw one layer into `ctx` at full strength.
 */
function drawLayer(
  ctx: CanvasRenderingContext2D,
  layer: Layer,
  map: PlanMap,
  apexLines: Apex[],
  loop: readonly { x: number; y: number }[],
  create: CreateCanvas,
) {
  if (isStripe(layer)) drawStripe(ctx, layer, map, apexLines, loop, create);
  else drawDecal(ctx, layer, map);
}

/**
 * Paint one face of the design into a plan-view canvas covering `rect` (board cm): the
 * face colour first, then the visible layers of that face from the bottom of the stack up.
 *
 * A layer is combined with what is beneath it by its `blend` and `opacity`, so the face
 * colour has to be in the canvas for a multiply or overlay to have something to act on
 * (against a transparent backdrop they would look like plain painting). A layer with
 * normal blending at full strength is drawn straight in; any other is drawn on its own
 * first and then composited, so a stroke that overlaps itself is not darkened twice.
 *
 * The rail colour stays in the shader: this canvas is only sampled on the deck and bottom.
 * Image decals whose pixels are still decoding are skipped; `onDecalImageLoaded` says when
 * to paint again.
 */
export function paintGraphicsSide(
  board: BezierBoard,
  settings: GraphicsSettings,
  side: GraphicsSide,
  rect: Rect,
  create: CreateCanvas = defaultCreate,
  maxWidth: number = GRAPHICS_TEXTURE_PX,
): Canvas2 {
  const map = planMap(rect, maxWidth, side);
  const canvas = create(map.width, map.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const zone = side === 'deck' ? settings.deck : settings.bottom;
  if (zone.enabled) {
    ctx.fillStyle = zone.color;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const layers = settings.layers.filter((l) => l.visible && l.side === side && l.opacity > 0);
  if (layers.length === 0) return canvas;
  const stripes = layers.filter(isStripe);
  const apexLines = stripes.some((s) => s.guide !== 'custom') ? apexLinesOf(board) : [];
  const loop = stripes.some((s) => s.guide === 'outline')
    ? outlineLoop(apexLines.map((l) => l.points))
    : [];

  let scratch: Canvas2 | null = null;
  for (const layer of layers) {
    if (layer.blend === 'source-over' && layer.opacity >= 100) {
      drawLayer(ctx, layer, map, apexLines, loop, create);
      continue;
    }
    scratch ??= create(map.width, map.height);
    const sctx = scratch.getContext('2d');
    if (!sctx) continue;
    sctx.clearRect(0, 0, scratch.width, scratch.height);
    drawLayer(sctx, layer, map, apexLines, loop, create);
    ctx.save();
    ctx.globalAlpha = layer.opacity / 100;
    ctx.globalCompositeOperation = layer.blend;
    ctx.drawImage(scratch, 0, 0);
    ctx.restore();
  }
  return canvas;
}
