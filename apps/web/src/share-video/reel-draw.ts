// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The reel's 2D layers, in the look of the launch reel in openshaper_media: the site's
 * blueprint atmosphere (ink navy, construction grid, cyan glow from above, a soft halo behind
 * the board, vignette), a Bricolage Grotesque headline, JetBrains Mono for labels and values,
 * and the address running down the left edge.
 *
 * Two layers: `drawReelBackground` is static; `drawReelText` is the part that staggers in
 * (`t` seconds into the reel). Coordinates are always the real 1080×1920; the preview scales
 * the context instead.
 */
import { REEL, REVEAL, reveal, rowReveal, type ReelSpecRow } from './reel-template';

const C = {
  bg: '#0A1424',
  cyan: '#22D3EE',
  fg: '#E6EDF5',
  muted: '#8A9BB3',
  line: '#1E3149',
} as const;
const FONT_DISPLAY =
  "'Bricolage Grotesque Variable', 'Bricolage Grotesque', ui-sans-serif, sans-serif";
const FONT_MONO = "'JetBrains Mono', ui-monospace, monospace";

export type Measure = (text: string, sizePx: number) => number;

export interface NameLayout {
  lines: string[];
  sizePx: number;
}

export interface FitOptions {
  maxPx: number;
  minPx: number;
  maxLines: number;
}

/** The headline: as large as 96 px, down to 52, on at most two lines. */
export const HEADLINE_FIT: FitOptions = { maxPx: 96, minPx: 52, maxLines: 2 };

/** Greedy word wrap at `size`; null when a single word is wider than the column. */
function wrap(words: string[], maxWidth: number, size: number, measure: Measure): string[] | null {
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line === '' ? w : `${line} ${w}`;
    if (measure(next, size) <= maxWidth) {
      line = next;
    } else if (line === '') {
      return null;
    } else {
      lines.push(line);
      line = w;
      if (measure(line, size) > maxWidth) return null;
    }
  }
  lines.push(line);
  return lines;
}

/**
 * Fit a board name into `maxWidth`: the largest size, down to a floor, at which it wraps
 * into at most `maxLines` lines on word boundaries. If nothing fits at the floor, the lines
 * are cut with an ellipsis rather than spilling out of the column.
 */
export function fitName(
  name: string,
  maxWidth: number,
  measure: Measure,
  { maxPx, minPx, maxLines }: FitOptions = HEADLINE_FIT,
): NameLayout {
  const text = name.trim().replace(/\s+/g, ' ');
  if (text === '') return { lines: [], sizePx: maxPx };
  const words = text.split(' ');
  for (let size = maxPx; size >= minPx; size -= 4) {
    const lines = wrap(words, maxWidth, size, measure);
    if (lines && lines.length <= maxLines) return { lines, sizePx: size };
  }
  const size = minPx;
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line === '' ? w : `${line} ${w}`;
    if (measure(next, size) <= maxWidth) line = next;
    else {
      if (line !== '') lines.push(line);
      line = w;
    }
  }
  if (line !== '') lines.push(line);
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines) kept[maxLines - 1] += '…';
  return { lines: kept.map((l) => ellipsize(l, maxWidth, size, measure)), sizePx: size };
}

function ellipsize(text: string, maxWidth: number, size: number, measure: Measure): string {
  if (measure(text, size) <= maxWidth) return text;
  let t = text.replace(/…$/, '');
  while (t.length > 1 && measure(`${t}…`, size) > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T | undefined> =>
  Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);

/**
 * Load the reel's two faces from the app's own bundle — never from a font CDN, so it works
 * offline. They are imported here, on demand, so the editor does not carry them until a reel
 * is made. If one cannot load (offline and uncached), drawing falls back to system fonts
 * rather than blocking the export.
 */
export async function loadReelFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await withTimeout(
    Promise.all([
      import('@fontsource-variable/bricolage-grotesque/opsz.css'),
      import('@fontsource/jetbrains-mono/500.css'),
      import('@fontsource/jetbrains-mono/700.css'),
    ]).catch(() => undefined),
    8000,
  );
  await withTimeout(
    Promise.all(
      [
        "800 96px 'Bricolage Grotesque Variable'",
        "500 58px 'JetBrains Mono'",
        "700 34px 'JetBrains Mono'",
      ].map((f) => document.fonts.load(f).catch(() => [])),
    ),
    8000,
  );
}

type SpacedContext = CanvasRenderingContext2D & { letterSpacing?: string };

/** The site's "blueprint" atmosphere, as in openshaper_media's Backgrounds.tsx. */
export function drawReelBackground(ctx: CanvasRenderingContext2D): void {
  const c = ctx;
  const { width: W, height: H } = REEL;
  c.clearRect(0, 0, W, H);
  c.fillStyle = C.bg;
  c.fillRect(0, 0, W, H);
  const grid = (step: number, alpha: number, width: number) => {
    c.strokeStyle = C.line;
    c.globalAlpha = alpha;
    c.lineWidth = width;
    c.beginPath();
    for (let x = 0; x <= W; x += step) {
      c.moveTo(x, 0);
      c.lineTo(x, H);
    }
    for (let y = 0; y <= H; y += step) {
      c.moveTo(0, y);
      c.lineTo(W, y);
    }
    c.stroke();
    c.globalAlpha = 1;
  };
  grid(36, 0.45, 1);
  grid(180, 0.9, 1.5);
  // SVG radial gradients size to the normalised diagonal.
  const R = 0.75 * Math.sqrt((W * W + H * H) / 2);
  const glow = c.createRadialGradient(W / 2, -0.08 * H, 0, W / 2, -0.08 * H, R);
  glow.addColorStop(0, 'rgba(34, 211, 238, 0.2)');
  glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, W, H);
  // A tall, soft halo behind the board, so its white reads against the navy.
  c.save();
  c.translate(REEL.board.centreX, REEL.board.centreY);
  c.scale(0.45, 1);
  const halo = c.createRadialGradient(0, 0, 0, 0, 0, 760);
  halo.addColorStop(0, 'rgba(70, 104, 170, 0.34)');
  halo.addColorStop(1, 'rgba(70, 104, 170, 0)');
  c.fillStyle = halo;
  c.fillRect(-1200, -1200, 2400, 2400);
  c.restore();
  const vignette = c.createRadialGradient(W / 2, H / 2, 0.6 * R, W / 2, H / 2, R);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
  c.fillStyle = vignette;
  c.fillRect(0, 0, W, H);
}

/** What the text layer shows, measured once so the per-frame draw does no layout work. */
export interface ReelTextPlan {
  name: NameLayout;
  rows: readonly ReelSpecRow[];
}

const display = (c: SpacedContext, size: number, weight: number) => {
  c.font = `${weight} ${size}px ${FONT_DISPLAY}`;
  c.letterSpacing = `${-0.03 * size}px`;
};
const mono = (c: SpacedContext, size: number, weight: number, tracking: number) => {
  c.font = `${weight} ${size}px ${FONT_MONO}`;
  c.letterSpacing = `${tracking}px`;
};

export function planReelText(
  ctx: CanvasRenderingContext2D,
  name: string,
  rows: readonly ReelSpecRow[],
): ReelTextPlan {
  const c = ctx as SpacedContext;
  const measure: Measure = (t, size) => {
    display(c, size, 800);
    return c.measureText(t).width;
  };
  return { name: fitName(name, REEL.text.nameMaxWidth, measure), rows };
}

/**
 * The text that staggers in, `t` seconds into the reel: the address first, then the kicker
 * and name, then the five spec rows one after another, each rising a few pixels as it fades.
 * Drawn over the (already drawn) background.
 */
export function drawReelText(ctx: CanvasRenderingContext2D, plan: ReelTextPlan, t: number): void {
  const c = ctx as SpacedContext;
  const { text, url } = REEL;
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';

  // The address down the left edge, reading top-to-bottom, over a thin rule.
  const u = reveal(t, REVEAL.url.start, REVEAL.url.dur);
  if (u > 0) {
    c.save();
    c.globalAlpha = u;
    c.translate(url.x, url.y);
    c.rotate(Math.PI / 2);
    c.fillStyle = C.cyan;
    mono(c, 34, 700, 16);
    c.textBaseline = 'middle';
    c.fillText(url.text, 0, 0);
    c.restore();
    c.save();
    c.globalAlpha = 0.4 * u;
    c.strokeStyle = C.cyan;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(url.x + 2, url.ruleTop);
    c.lineTo(url.x + 2, url.ruleBottom);
    c.stroke();
    c.restore();
  }

  // Kicker and name.
  const h = reveal(t, REVEAL.head.start, REVEAL.head.dur);
  if (h > 0) {
    c.save();
    c.globalAlpha = h;
    c.translate(0, (1 - h) * REVEAL.rise);
    c.fillStyle = C.cyan;
    mono(c, 22, 700, 5);
    c.fillText(REEL.kicker, text.x, text.kickerY);
    if (plan.name.lines.length > 0) {
      c.fillStyle = C.fg;
      c.shadowColor = 'rgba(0, 0, 0, 0.35)';
      c.shadowBlur = 24;
      c.shadowOffsetY = 4;
      display(c, plan.name.sizePx, 800);
      plan.name.lines.forEach((line, i) => {
        c.fillText(line, text.x, text.nameY + plan.name.sizePx * 1.04 * i);
      });
    }
    c.restore();
  }

  // Spec rows: tracked mono label over a large mono value.
  plan.rows.forEach((row, i) => {
    const r = rowReveal(t, i);
    if (r <= 0) return;
    c.save();
    c.globalAlpha = r;
    c.translate(0, (1 - r) * REVEAL.rise);
    const y = text.rowsTop + text.rowPitch * i;
    c.fillStyle = C.muted;
    mono(c, 24, 500, 6);
    c.fillText(row.label, text.x, y);
    c.fillStyle = C.fg;
    mono(c, 58, 500, 0);
    c.fillText(row.value, text.x, y + 70);
    c.restore();
  });
}
