// SPDX-License-Identifier: GPL-3.0-or-later
import { shapingLines, type BezierBoard } from '@openshaper/kernel';
import type { Decal, GraphicsSettings, GraphicsSide } from './graphics-settings';
import { planMap, stripeLine, type Rect } from './graphics-geometry';

/** Texture width (px) along the board. ~10 px/cm on a 190 cm board. */
export const GRAPHICS_TEXTURE_PX = 2048;

function drawDecal(ctx: CanvasRenderingContext2D, d: Decal, map: ReturnType<typeof planMap>) {
  const c = map.toPx(d.x, d.y);
  ctx.save();
  ctx.translate(c.x, c.y);
  // The texture is what a viewer sees on that face, so text reads correctly on both.
  ctx.rotate((-d.rotation * Math.PI) / 180);
  ctx.fillStyle = d.color;
  const w = d.size * map.pxPerCm;
  if (d.shape === 'circle') {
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

/**
 * Paint one side's stripes and decals into a plan-view canvas covering `rect` (board cm).
 * Transparent where nothing is drawn; the zone colours are applied by the shader so
 * recolouring a zone never repaints this. Painting is the only per-edit cost, and it
 * touches no mesh.
 */
export function paintGraphicsSide(
  board: BezierBoard,
  settings: GraphicsSettings,
  side: GraphicsSide,
  rect: Rect,
  create: (w: number, h: number) => HTMLCanvasElement = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  },
): HTMLCanvasElement {
  const map = planMap(rect, GRAPHICS_TEXTURE_PX, side);
  const canvas = create(map.width, map.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const stripes = settings.stripes.filter((s) => s.side === side);
  if (stripes.length > 0) {
    const apexLines = shapingLines(board, { stations: 160 }).filter((l) => l.kind === 'apex');
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    for (const s of stripes) {
      for (const line of apexLines) {
        if (s.rails !== 'both' && s.rails !== line.side) continue;
        const pts = stripeLine(line.points, s.inset);
        if (pts.length < 2) continue;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.width * map.pxPerCm;
        ctx.beginPath();
        pts.forEach((p, i) => {
          const q = map.toPx(p.x, p.y);
          if (i === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        });
        ctx.stroke();
      }
    }
  }
  for (const d of settings.decals) if (d.side === side) drawDecal(ctx, d, map);
  return canvas;
}
