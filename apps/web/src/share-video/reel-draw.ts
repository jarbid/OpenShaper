// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The reel's static layer: background, URL, board name and spec rows. Drawn once; every
 * frame is this plus the rolling board (rendered by `createReelRenderer`) on top.
 *
 * Brand colours match the app (packages/ui) and the launch video in openshaper_media.
 */
import { REEL, type ReelSpecRow } from './reel-content';

const C = {
  bg: '#0A1424',
  cyan: '#22D3EE',
  fg: '#E6EDF5',
  muted: '#8A9BB3',
  line: '#1E3149',
} as const;
const FONT = "'Instrument Sans Variable', 'Instrument Sans', ui-sans-serif, system-ui, sans-serif";

export type Measure = (text: string, sizePx: number) => number;

export interface NameLayout {
  lines: string[];
  sizePx: number;
}

const NAME_MAX_PX = 92;
const NAME_MIN_PX = 52;
const NAME_MAX_LINES = 3;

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
 * into at most three lines on word boundaries. If nothing fits at the floor, the lines are
 * cut with an ellipsis rather than spilling out of the column.
 */
export function fitName(name: string, maxWidth: number, measure: Measure): NameLayout {
  const text = name.trim().replace(/\s+/g, ' ');
  if (text === '') return { lines: [], sizePx: NAME_MAX_PX };
  const words = text.split(' ');
  for (let size = NAME_MAX_PX; size >= NAME_MIN_PX; size -= 4) {
    const lines = wrap(words, maxWidth, size, measure);
    if (lines && lines.length <= NAME_MAX_LINES) return { lines, sizePx: size };
  }
  const size = NAME_MIN_PX;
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
  const kept = lines.slice(0, NAME_MAX_LINES);
  if (lines.length > NAME_MAX_LINES) kept[NAME_MAX_LINES - 1] += '…';
  return { lines: kept.map((l) => ellipsize(l, maxWidth, size, measure)), sizePx: size };
}

function ellipsize(text: string, maxWidth: number, size: number, measure: Measure): string {
  if (measure(text, size) <= maxWidth) return text;
  let t = text.replace(/…$/, '');
  while (t.length > 1 && measure(`${t}…`, size) > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

/** Make sure the face is loaded before measuring or drawing with it. */
export async function loadReelFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all(
    ['500', '600', '700'].map((w) =>
      document.fonts.load(`${w} 30px 'Instrument Sans Variable'`).catch(() => []),
    ),
  );
}

type SpacedContext = CanvasRenderingContext2D & { letterSpacing?: string };

export function drawReelBackground(
  ctx: CanvasRenderingContext2D,
  name: string,
  rows: readonly ReelSpecRow[],
): void {
  const c = ctx as SpacedContext;
  const { width: W, height: H } = REEL;
  c.clearRect(0, 0, W, H);
  c.fillStyle = C.bg;
  c.fillRect(0, 0, W, H);

  // Construction grid, as on the marketing pages, with a cyan glow behind the board.
  c.strokeStyle = C.line;
  c.lineWidth = 1;
  c.globalAlpha = 0.55;
  c.beginPath();
  for (let x = 0; x <= W; x += 60) {
    c.moveTo(x + 0.5, 0);
    c.lineTo(x + 0.5, H);
  }
  for (let y = 0; y <= H; y += 60) {
    c.moveTo(0, y + 0.5);
    c.lineTo(W, y + 0.5);
  }
  c.stroke();
  c.globalAlpha = 1;
  const cy = (REEL.safe.top + REEL.safe.bottom) / 2;
  const glow = c.createRadialGradient(REEL.board.centreX, cy, 40, REEL.board.centreX, cy, 760);
  glow.addColorStop(0, 'rgba(34, 211, 238, 0.22)');
  glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, W, H);

  // OPENSHAPER.COM down the left edge, reading bottom-to-top.
  c.save();
  c.translate(REEL.safe.left - 6, cy);
  c.rotate(-Math.PI / 2);
  c.fillStyle = C.cyan;
  c.font = `700 30px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.letterSpacing = '10px';
  c.fillText(REEL.url, 0, 0);
  c.restore();

  // Text column: name, then spec rows.
  const x = REEL.text.x;
  const measure: Measure = (t, size) => {
    c.font = `700 ${size}px ${FONT}`;
    c.letterSpacing = '0px';
    return c.measureText(t).width;
  };
  const fit = fitName(name, REEL.text.width, measure);
  let y = 500;
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.fillStyle = C.fg;
  c.font = `700 ${fit.sizePx}px ${FONT}`;
  c.letterSpacing = '0px';
  for (const line of fit.lines) {
    y += fit.sizePx;
    c.fillText(line, x, y);
    y += fit.sizePx * 0.08;
  }
  if (fit.lines.length > 0) {
    y += 28;
    c.fillStyle = C.cyan;
    c.fillRect(x, y, 96, 6);
    y += 56;
  }
  for (const row of rows) {
    c.fillStyle = C.muted;
    c.font = `600 24px ${FONT}`;
    c.letterSpacing = '4px';
    c.fillText(row.label, x, y);
    c.letterSpacing = '0px';
    y += 52;
    c.fillStyle = C.fg;
    c.font = `600 48px ${FONT}`;
    c.fillText(row.value, x, y);
    y += 70;
  }
}
