// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The spec sheet as a PDF of one page (docs/design/curves-exports.md): a picture of the board and its numbers, to print
 * or to send. The drawings are to one scale of their own and say so.
 */
import { BRAND_LINE } from '../brand';
import { PAPER_SIZES, POINTS_PER_CM } from '../paper';
import { buildPdf, n } from '../pdf-core';
import { pen, whole } from './pen';
import type { SheetPaper } from './pdf';
import type { SheetSpec } from './spec';

const MARGIN = 1.2;
const LINE = 0.4;
/** Where the second column starts, and where in the first a value stands, cm. */
const SECOND = 8.6;
const VALUE = 4.2;
/** The columns of the table of places, from the second column's left, cm. */
const COLUMNS = [0, 2.9, 4.9, 6.7, 8.5];

type Pen = ReturnType<typeof pen>;

const along = (points: readonly number[], at: 0 | 1): number[] =>
  points.filter((_, i) => i % 2 === at);

/** A polyline scaled by `k`, its (0, 0) put at (x, y); `flip` mirrors it across. */
const placed = (points: readonly number[], k: number, x: number, y: number, flip = 1): number[] =>
  points.map((v, i) => (i % 2 === 0 ? x + v * k : y + v * k * flip));

/** The whole outline with its fins, and the side under it; returns how far down they came. */
function drawings(p: Pen, sheet: SheetSpec, width: number, top: number): number {
  const length = Math.max(...along(sheet.outline, 0), ...along(sheet.deck, 0));
  const other = sheet.right ?? sheet.outline;
  const half = Math.max(...along(sheet.outline, 1), ...along(other, 1));
  const k = width / length;
  const middle = top - half * k;
  p.line(placed(sheet.outline, k, 0, middle), 'cut');
  p.line(placed(other, k, 0, middle, -1), 'cut');
  if (sheet.right) {
    p.text(length * k * 0.5, middle + 0.2, 'Left', 8);
    p.text(length * k * 0.5, middle - 0.45, 'Right', 8);
  }
  p.line([0, middle, length * k, middle], 'stringer');
  for (const fin of sheet.fins) p.line(placed(fin.base, k, 0, middle), 'cut');
  const under = middle - half * k - 0.5;
  const level = Math.min(...along(sheet.bottom, 1));
  const high = Math.max(...along(sheet.deck, 1)) - level;
  const floor = under - high * k;
  for (const line of [sheet.deck, sheet.bottom])
    p.line(placed(line, k, 0, floor - level * k), 'cut');
  p.line([0, floor, length * k, floor], 'help');
  p.text(0, floor - 0.35, 'Tail', 7);
  p.text(length * k - 0.6, floor - 0.35, 'Nose', 7);
  return floor - 0.5;
}

/** The cuts across side by side, each whole; returns how far down they came. */
function sections(p: Pen, cuts: SheetSpec['cuts'], width: number, top: number): number {
  if (cuts.length === 0) return top;
  const box = width / cuts.length;
  const half = Math.max(...cuts.flatMap((c) => [...along(c.line, 0), ...along(c.right ?? [], 0)]));
  const k = (box - 0.6) / (2 * half);
  let lowest = top;
  cuts.forEach((cut, i) => {
    const zs = [...along(cut.line, 1), ...along(cut.right ?? [], 1)];
    const [low, high] = [Math.min(cut.base, ...zs), Math.max(...zs)];
    const middle = box * (i + 0.5);
    const floor = top - (high - low) * k;
    const across = (line: readonly number[]) =>
      line.map((v, j) => (j % 2 === 0 ? middle + v * k : floor + (v - low) * k));
    if (cut.right) p.line(across(whole(cut.line, cut.right)), 'cut');
    else {
      p.line(placed(cut.line, k, middle, floor - low * k), 'cut');
      p.line(across(cut.line.map((v, j) => (j % 2 === 0 ? -v : v))), 'cut');
    }
    const said = cut.label.join(' - ');
    p.text(middle - 0.11 * said.length, floor - 0.35, said, 7);
    if (cut.right) {
      p.text(middle - 1.1, floor - 0.75, 'Left', 7);
      p.text(middle + 0.5, floor - 0.75, 'Right', 7);
      lowest = Math.min(lowest, floor - 0.75);
    }
    lowest = Math.min(lowest, floor - 0.35);
  });
  return lowest;
}

function columns(p: Pen, sheet: SheetSpec, top: number): void {
  let y = top;
  for (const { title, rows } of sheet.numbers) {
    p.text(0, y, title, 10);
    y -= LINE + 0.05;
    for (const [label, value] of rows) {
      p.text(0, y, label, 8);
      p.text(VALUE, y, value, 8);
      y -= LINE;
    }
    y -= 0.25;
  }
  y = top;
  const row = (cells: readonly string[], size: number) =>
    cells.forEach((cell, i) => p.text(SECOND + COLUMNS[i]!, y, cell, size));
  row(sheet.places.head, 8);
  p.line([SECOND, y - 0.12, SECOND + 10, y - 0.12], 'help');
  y -= LINE + 0.1;
  for (const cells of sheet.places.rows) {
    row(cells, 8);
    y -= LINE;
  }
  for (const { title, lines } of sheet.words) {
    y -= 0.35;
    p.text(SECOND, y, title, 10);
    y -= LINE + 0.05;
    for (const line of lines) {
      p.text(SECOND, y, line, 8);
      y -= LINE;
    }
  }
}

/** The spec sheet on one portrait page of `paper`. */
export function specPdf(sheet: SheetSpec, paper: SheetPaper): Uint8Array {
  const size = PAPER_SIZES.find((q) => q.id === paper)!;
  const [width, height] = [
    size.wPt / POINTS_PER_CM - 2 * MARGIN,
    size.hPt / POINTS_PER_CM - 2 * MARGIN,
  ];
  const p = pen();
  // a long name is printed smaller, so that it stays on the sheet
  p.text(0, height - 0.6, sheet.name, Math.min(18, 900 / sheet.name.length));
  p.text(0, height - 1.3, sheet.headline, 12);
  sheet.said.forEach((words, i) => p.text(0, height - 1.9 - LINE * i, words, 9));
  const under = drawings(p, sheet, width, height - 2.1 - LINE * sheet.said.length);
  const lower = sections(p, sheet.cuts, width, under - 0.3);
  p.text(width - 3.4, under - 0.05, 'Drawings not to scale', 7);
  columns(p, sheet, lower - 0.8);
  p.text(0, -0.5, BRAND_LINE, 7);
  const m = n(MARGIN * POINTS_PER_CM);
  return buildPdf(
    [
      {
        width: size.wPt,
        height: size.hPt,
        content: `q 1 0 0 1 ${m} ${m} cm\n${p.ops.join('\n')}\nQ\n`,
      },
    ],
    'WinAnsiEncoding',
  );
}
