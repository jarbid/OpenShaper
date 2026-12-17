// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The reel's static layer, in the look of the launch reels in openshaper_media: the site's
 * blueprint atmosphere (ink navy, construction grid, cyan glow from above, vignette), a big
 * Bricolage Grotesque headline top-left, JetBrains Mono labels and the brandmark lockup.
 * Drawn once; every frame is this plus the rolling board (`createReelRenderer`) on top.
 *
 * Coordinates are always the real 1080×1920; the preview scales the context instead.
 */
import { REEL, type ReelSpecRow } from './reel-content';

const C = {
  bg: '#0A1424',
  card: '#0F1C30',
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

/** The headline: as large as 100 px, down to 56, on at most two lines. */
export const HEADLINE_FIT: FitOptions = { maxPx: 100, minPx: 56, maxLines: 2 };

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
 * Load the reel's three faces from the app's own bundle — never from a font CDN, so it works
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
    ]).catch(() => undefined),
    8000,
  );
  await withTimeout(
    Promise.all(
      [
        "800 100px 'Bricolage Grotesque Variable'",
        "700 40px 'Bricolage Grotesque Variable'",
        "500 22px 'JetBrains Mono'",
      ].map((f) => document.fonts.load(f).catch(() => [])),
    ),
    8000,
  );
}

type SpacedContext = CanvasRenderingContext2D & { letterSpacing?: string };

// The brandmark from apps/web/public/favicon.svg: a cyan planshape on an ink tile.
const PLAN =
  'M0 0 L0.0236 0 L0.0665 0.0001 L0.1041 0.0003 L0.1211 0.0005 L0.2943 0.0145 L0.4056 0.0357 L0.5284 0.0671 L0.6535 0.1101 L0.7718 0.1659 L0.8741 0.2357 L0.9513 0.3207 L0.9943 0.4222 L1 0.4795 L0.9862 0.5565 L0.9441 0.6314 L0.8724 0.7036 L0.7696 0.7724 L0.6344 0.8372 L0.4656 0.8972 L0.2616 0.9517 L0.0213 1 L-0.0213 1 L-0.2616 0.9517 L-0.4656 0.8972 L-0.6344 0.8372 L-0.7696 0.7724 L-0.8724 0.7036 L-0.9441 0.6314 L-0.9862 0.5565 L-1 0.4795 L-0.9943 0.4222 L-0.9513 0.3207 L-0.8741 0.2357 L-0.7718 0.1659 L-0.6535 0.1101 L-0.5284 0.0671 L-0.4056 0.0357 L-0.2943 0.0145 L-0.1211 0.0005 L-0.1041 0.0003 L-0.0665 0.0001 L-0.0236 0 Z';
const PLAN_PATH = typeof Path2D === 'undefined' ? null : new Path2D(PLAN);

function drawBrandMark(c: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const k = size / 32;
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.fillStyle = C.card;
  c.beginPath();
  c.roundRect(0, 0, 32, 32, 8);
  c.fill();
  c.strokeStyle = C.cyan;
  c.globalAlpha = 0.3;
  c.lineWidth = 0.8;
  c.beginPath();
  c.roundRect(0.6, 0.6, 30.8, 30.8, 7.4);
  c.stroke();
  c.globalAlpha = 1;
  c.translate(16, 16);
  c.rotate((-26 * Math.PI) / 180);
  c.translate(-16, -16);
  if (PLAN_PATH) {
    c.save();
    c.translate(16, 4.3);
    c.scale(4.5, 23.4);
    c.fillStyle = C.cyan;
    c.fill(PLAN_PATH);
    c.restore();
  }
  c.strokeStyle = C.bg;
  c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(16, 5.6);
  c.lineTo(16, 27.1);
  c.stroke();
  c.restore();
}

/** The site's "blueprint" atmosphere, as in openshaper_media's Backgrounds.tsx. */
function drawBlueprint(c: CanvasRenderingContext2D): void {
  const { width: W, height: H } = REEL;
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
  const vignette = c.createRadialGradient(W / 2, H / 2, 0.6 * R, W / 2, H / 2, R);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
  c.fillStyle = vignette;
  c.fillRect(0, 0, W, H);
}

export function drawReelBackground(
  ctx: CanvasRenderingContext2D,
  name: string,
  rows: readonly ReelSpecRow[],
): void {
  const c = ctx as SpacedContext;
  const { width: W, height: H } = REEL;
  c.clearRect(0, 0, W, H);
  drawBlueprint(c);

  // Headline: the board name, Bricolage 800 with the reels' tight tracking and soft shadow.
  const display = (size: number, weight: number) => {
    c.font = `${weight} ${size}px ${FONT_DISPLAY}`;
    c.letterSpacing = `${-0.025 * size}px`;
  };
  const measure: Measure = (t, size) => {
    display(size, 800);
    return c.measureText(t).width;
  };
  const fit = fitName(name, REEL.head.maxWidth, measure);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.save();
  c.fillStyle = C.fg;
  c.shadowColor = 'rgba(0, 0, 0, 0.35)';
  c.shadowBlur = 24;
  c.shadowOffsetY = 4;
  display(fit.sizePx, 800);
  fit.lines.forEach((line, i) => {
    c.fillText(line, REEL.head.x, REEL.head.y + fit.sizePx * (0.86 + 1.04 * i));
  });
  c.restore();

  // OPENSHAPER.COM down the left edge, reading bottom-to-top.
  const midY = (REEL.safe.top + REEL.safe.bottom) / 2;
  c.save();
  c.translate(REEL.safe.left - 8, midY + 80);
  c.rotate(-Math.PI / 2);
  c.fillStyle = C.cyan;
  c.font = `500 24px ${FONT_MONO}`;
  c.letterSpacing = '8px';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(REEL.url, 0, 0);
  c.restore();

  // Spec rows: mono tracked label over a Bricolage value, as the site's figure labels.
  let y = REEL.specs.top;
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  for (const row of rows) {
    c.fillStyle = C.muted;
    c.font = `500 22px ${FONT_MONO}`;
    c.letterSpacing = '3.5px';
    c.fillText(row.label, REEL.specs.x, y);
    c.fillStyle = C.fg;
    display(46, 700);
    c.fillText(row.value, REEL.specs.x, y + 52);
    y += 112;
  }

  // "Made with OpenShaper": the brandmark and wordmark, then the address.
  const lx = REEL.lockup.x;
  const ly = REEL.lockup.top;
  c.fillStyle = C.muted;
  c.font = `500 22px ${FONT_MONO}`;
  c.letterSpacing = '3.5px';
  c.fillText('MADE WITH', lx, ly);
  drawBrandMark(c, lx, ly + 24, 64);
  c.textBaseline = 'middle';
  const wordSize = 44;
  display(wordSize, 800);
  c.fillStyle = C.fg;
  const wy = ly + 24 + 32;
  c.fillText('Open', lx + 64 + 14, wy);
  const openW = c.measureText('Open').width;
  c.fillStyle = C.cyan;
  c.fillText('Shaper', lx + 64 + 14 + openW, wy);
  c.textBaseline = 'alphabetic';
  display(36, 800);
  c.fillStyle = C.cyan;
  c.fillText('openshaper.com', lx, ly + 24 + 64 + 56);
}
