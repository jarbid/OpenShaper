// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board's templates at full size as a PDF (docs/design/curves-exports.md): tiled over sheets a home printer takes,
 * or as one long page for a plotter. One cm of board is one cm of paper; nothing is scaled to fit.
 */
import { BRAND_LINE } from '../brand';
import { PAPER_SIZES, POINTS_PER_CM, type PaperSize } from '../paper';
import { buildPdf, esc, n, type PageDoc } from '../pdf-core';
import type { SheetBoard } from './board';
import { INCH, pen, ruler, whole } from './pen';

export type SheetPaper = 'a4' | 'letter';

/** The page's white border, and what two neighbouring pages share, cm. */
const PAGE_MARGIN = 1;
const PAGE_OVERLAP = 1;

/** A piece of a drawing, in cm from its bottom left corner. */
interface Piece {
  readonly width: number;
  readonly height: number;
  /** PDF operators, in points from the same corner. */
  readonly ops: readonly string[];
}

/** The name, the numbers and the two rulers: what is read before anything is cut. */
function head(board: SheetBoard): Piece {
  const height = 5.5 + 0.55 * board.facts.length;
  const p = pen();
  p.text(0, height - 0.8, board.name, 18);
  board.facts.forEach((fact, i) => p.text(0, height - 1.7 - 0.55 * i, fact, 11));
  p.text(
    0,
    3.6,
    'Print at 100% ("actual size"), never "fit to page". Then check both rulers with a tape.',
    9,
  );
  ruler(p, 0, 2.4, 10, 1, '100 mm');
  ruler(p, 0, 0.6, 4 * INCH, INCH, '4 in');
  p.text(11, 0.1, BRAND_LINE, 7);
  return { width: 18, height, ops: p.ops };
}

const most = (points: readonly number[], at: 0 | 1): number => {
  let m = -Infinity;
  for (let i = at; i < points.length; i += 2) m = Math.max(m, points[i]!);
  return m;
};
const least = (points: readonly number[], at: 0 | 1): number => {
  let m = Infinity;
  for (let i = at; i < points.length; i += 2) m = Math.min(m, points[i]!);
  return m;
};

/** Stations nearer to each other than this along the board take turns at two heights, cm. */
const CROWDED = 4;

function stations(board: SheetBoard): (SheetBoard['stations'][number] & { row: number })[] {
  let last = { x: -CROWDED, row: 1 };
  return board.stations.map((s) => {
    last = { x: s.x, row: s.x - last.x < CROWDED ? 1 - last.row : 0 };
    return { ...s, row: last.row };
  });
}

/** A board whose sides differ as two halves to draw one at a time. */
type Side = 'Left' | 'Right';

/**
 * The half outline with its stringer. It is drawn as it lies on the deck with the printed side up and the nose to the
 * right: the left half above its stringer, a right half of its own below it (`side`). Without `side` the one half
 * serves for both.
 */
function outlinePiece(board: SheetBoard, side?: Side): Piece {
  const { outline, stations: places } = (side === 'Right' && board.right) || board;
  const out = side === 'Right' ? -1 : 1;
  const length = most(outline, 0);
  const top = most(outline, 1);
  const [x0, y0] = [1, 1.8];
  const p = pen(x0, out > 0 ? y0 : top + 0.8);
  /** `y` out from the stringer, for words that stand on their line: below the stringer they hang from it. */
  const words = (x: number, y: number, said: string, size: number) =>
    p.text(x, out > 0 ? y : -y - size / 40, said, size);
  const turned = (points: readonly number[]) => points.map((v, i) => (i % 2 ? out * v : v));
  p.line(turned(outline), 'cut');
  p.line([-0.5, 0, length + 0.5, 0], 'stringer');
  p.text(length / 2, out > 0 ? -0.4 : 0.15, 'Stringer');
  for (const { x, label } of board.marks) {
    p.line([x, 0, x, -0.8 * out], 'cut');
    p.text(x + 0.1, out > 0 ? -1.1 : 0.9, label, 7);
  }
  for (const s of stations({ ...board, stations: places }).filter((q) => q.outline.length > 0)) {
    p.line([s.x, 0, s.x, out * s.half], 'help');
    // the first line is the upper one on both sides of the stringer
    s.outline.forEach((said, i) =>
      words(s.x + 0.15, (out > 0 ? 1.9 - 0.45 * i : 0.8 + 0.45 * i) + 1.2 * s.row, said, 7),
    );
  }
  const title = side ? `${side.toUpperCase()} half` : 'half';
  // the first line read is the upper one, whichever side of the stringer the block is on
  const head = out > 0 ? top * 0.55 : -top * 0.55 + 0.7 + 0.55 * board.facts.length;
  p.text(length * 0.225, head, `${board.name} - outline, ${title}, from the stringer`, 14);
  board.facts.forEach((fact, i) => p.text(length * 0.225, head - 0.7 - 0.55 * i, fact, 10));
  if (side) {
    // where the outlines cross the stringer at the tail, which need not be the tail's furthest point
    const at = outline[0]!;
    p.line([at, -0.6, at, 0.6], 'cut');
    words(at + 0.3, 0.75, 'Lay LEFT and RIGHT together at this mark, then cut the end', 7);
    const big = out * top * 0.45;
    p.text(length * 0.66, big, side.toUpperCase(), 64);
    p.text(length * 0.66, big - 0.8, 'This side up, on the deck', 10);
  }
  // the half that is drawn is the left one, unless it is said to be the right
  for (const fin of board.fins.filter((f) => f.side !== -out)) {
    p.line(fin.base, 'cut');
    for (const box of fin.boxes) p.line([...box, box[0]!, box[1]!], 'help');
  }
  const { lips = [] } = board;
  for (const lip of lips) p.line(turned(lip), 'help');
  const outermost = lips.at(-1);
  if (outermost) words(outermost[2]! + 0.3, outermost[3]!, 'Edges of the channels', 7);
  return { width: length + 2 * x0, height: top + y0 + 0.8, ops: p.ops };
}

function rockerPiece(board: SheetBoard): Piece {
  const { deck, rocker, bottom } = board;
  const length = most(deck, 0);
  const level = least(rocker, 1);
  const tall = most(deck, 1) - level;
  const [x0, under] = [1, 3.4];
  const p = pen(x0, under - level);
  p.line(rocker, 'cut');
  p.line(deck, 'cut');
  if (bottom) p.line(bottom, 'help');
  p.line([-0.5, level, length + 0.5, level], 'stringer');
  for (const { x, label } of board.marks) {
    p.line([x, level, x, level - 0.5], 'cut');
    p.text(x + 0.1, level - 0.5, label, 7);
  }
  for (const s of stations(board).filter((q) => q.side.length > 0)) {
    p.line([s.x, level, s.x, s.top], 'help');
    s.side.forEach((words, i) => p.text(s.x + 0.15, level - 1 - 1.4 * s.row - 0.4 * i, words, 7));
  }
  // between the nose and the tail, which stand higher than the middle
  p.text(length * 0.3, level + tall - 1, `${board.name} - rocker and deck along the stringer`, 12);
  p.text(
    length * 0.3,
    level + tall - 1.55,
    'The dash-dot line is level, under the lowest point of the rocker.',
    8,
  );
  if (bottom)
    p.text(
      length * 0.3,
      level + tall - 2,
      'Cut the rocker first. Dashed: the finished bottom, once the concave is planed in; thicknesses are to there.',
      8,
    );
  return { width: length + 2 * x0, height: tall + under + 0.2, ops: p.ops };
}

/**
 * Half a cut; where the sides differ the whole of it, one line, seen from the tail: the left half to the left of the
 * stringer.
 */
function cutPiece({ label, base, line, right }: SheetBoard['cuts'][number]): Piece {
  const all = right ? [...line, ...right] : line;
  const [low, high] = [Math.min(base, least(all, 1)), most(all, 1)];
  const [before, after] = right
    ? [Math.max(0, most(line, 0)), Math.max(0, most(right, 0))]
    : [0, most(line, 0)];
  // little beside it: a half board is nearly as wide as a sheet
  const x0 = 0.3;
  const p = pen(x0 + before, 0.7 - low);
  p.line(right ? whole(line, right) : line, 'cut');
  p.line([0, low - 0.4, 0, high + 0.4], 'stringer');
  p.line([-before, base, after, base], 'help');
  p.text(0.2 - before, high + 0.6, label.join(' - '), 9);
  return { width: Math.max(before + after + 2 * x0, 16), height: high - low + 1.9, ops: p.ops };
}

/**
 * Pieces one under the other. `rows` keeps each piece on one row of pages where it fits there: the rows start
 * `step` apart from the top and are `live` high. A piece moved down to the next row starts under the strip the two
 * rows share, so that it is not printed twice.
 */
function stack(pieces: readonly Piece[], rows?: { step: number; live: number }, gap = 0.6): Piece {
  const tops: number[] = [];
  let down = 0;
  for (const { height } of pieces) {
    if (rows && height <= rows.step) {
      const row = Math.floor(down / rows.step);
      if (down + height > row * rows.step + rows.live) down = (row + 1) * rows.step + PAGE_OVERLAP;
    }
    tops.push(down);
    down += height + gap;
  }
  const height = down - gap;
  return {
    width: Math.max(...pieces.map((q) => q.width)),
    height,
    ops: pieces.flatMap((q, i) => [
      `q 1 0 0 1 0 ${n((height - tops[i]! - q.height) * POINTS_PER_CM)} cm`,
      ...q.ops,
      'Q',
    ]),
  };
}

/** A part of the set tiled over sheets one way round. */
interface Tiled {
  readonly title: string;
  readonly piece: Piece;
  readonly sheet: { readonly width: number; readonly height: number };
  readonly cols: number;
  readonly rows: number;
}

const across = (length: number, live: number): number =>
  length <= live ? 1 : Math.ceil((length - PAGE_OVERLAP) / (live - PAGE_OVERLAP));

/** The way round that takes the fewer sheets. */
function tile(
  title: string,
  make: (rows: { step: number; live: number }) => Piece,
  paper: PaperSize,
): Tiled {
  const [short, long] = [paper.wPt / POINTS_PER_CM, paper.hPt / POINTS_PER_CM];
  const ways = [
    { width: long, height: short },
    { width: short, height: long },
  ].map((sheet) => {
    const [w, h] = [sheet.width - 2 * PAGE_MARGIN, sheet.height - 2 * PAGE_MARGIN];
    const piece = make({ step: h - PAGE_OVERLAP, live: h });
    return { title, piece, sheet, cols: across(piece.width, w), rows: across(piece.height, h) };
  });
  const [a, b] = ways as [Tiled, Tiled];
  return b.cols * b.rows < a.cols * a.rows ? b : a;
}

/** A little map of a part's sheets, each with its page number; (x, y) is its bottom left corner, points. */
function map(
  part: Tiled,
  first: number,
  here: number,
  x: number,
  y: number,
  cell: number,
): string[] {
  const [w, h] = [2 * cell, cell];
  const ops: string[] = [];
  for (let r = 0; r < part.rows; r++)
    for (let c = 0; c < part.cols; c++) {
      const page = first + r * part.cols + c;
      const [left, bottom] = [x + c * w, y + (part.rows - 1 - r) * h];
      ops.push(
        `${page === here ? '0.75 g' : '1 g'} 0.3 w 0 G [] 0 d ${n(left)} ${n(bottom)} ${n(w)} ${n(h)} re B`,
        `0 g BT /F1 ${n(0.75 * cell)} Tf ${n(left + 0.2 * w)} ${n(bottom + 0.22 * h)} Td (${page}) Tj ET`,
      );
    }
  return ops;
}

/** The pages of one part, the top row first; `first` is the page number of its first. */
function pagesOf(part: Tiled, first: number, total: number, name: string): PageDoc[] {
  const { sheet, piece, cols, rows } = part;
  const pt = (cm: number): number => cm * POINTS_PER_CM;
  const [m, lap] = [pt(PAGE_MARGIN), pt(PAGE_OVERLAP)];
  const [width, height] = [pt(sheet.width), pt(sheet.height)];
  const [w, h] = [width - 2 * m, height - 2 * m];
  const pages: PageDoc[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const page = first + r * cols + c;
      // the drawing's top row starts at the top of its sheet
      const [dx, dy] = [m - c * (w - lap), m + h - pt(piece.height) + r * (h - lap)];
      const ops = [
        `q ${n(m)} ${n(m)} ${n(w)} ${n(h)} re W n 1 0 0 1 ${n(dx)} ${n(dy)} cm`,
        ...piece.ops,
        'Q',
        `0.6 G 0.3 w [] 0 d ${n(m)} ${n(m)} ${n(w)} ${n(h)} re S`,
      ];
      // where a neighbour overlaps: a dashed line, and two crosses that land on each other when the sheets are laid right
      const join = (
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        cx: number,
        cy: number,
        upright: boolean,
      ) => {
        ops.push(`0.6 G 0.3 w [2 2] 0 d ${n(x0)} ${n(y0)} m ${n(x1)} ${n(y1)} l S`);
        for (const f of upright ? [0.25, 0.75] : [0.6, 0.9]) {
          const [x, y] = upright ? [cx, m + f * h] : [m + f * w, cy];
          ops.push(
            `0 G 0.4 w [] 0 d ${n(x - 7)} ${n(y)} m ${n(x + 7)} ${n(y)} l ${n(x)} ${n(y - 7)} m ${n(x)} ${n(y + 7)} l S`,
          );
        }
      };
      if (c > 0) join(m + lap, m, m + lap, m + h, m + lap / 2, 0, true);
      if (c < cols - 1) join(m + w - lap, m, m + w - lap, m + h, m + w - lap / 2, 0, true);
      if (r > 0) join(m, m + h - lap, m + w, m + h - lap, 0, m + h - lap / 2, false);
      if (r < rows - 1) join(m, m + lap, m + w, m + lap, 0, m + lap / 2, false);
      // under the frame and clear of the sheet's edge, where a home printer does not print
      const cell = Math.min(7, 16 / rows);
      ops.push(
        `0 g BT /F1 7 Tf ${n(m)} ${n(m - 11)} Td (${esc(
          `${name} - ${part.title} - page ${page} of ${total} - row ${r + 1} of ${rows}, column ${c + 1} of ${cols} - print at 100%`,
        )}) Tj ET`,
        ...map(part, first, page, width - m - 2 * cell * cols, m - 2 - cell * rows, cell),
      );
      pages.push({ width, height, content: ops.join('\n') + '\n' });
    }
  return pages;
}

/** The first sheet: the head, and where every other page goes. */
function cover(
  board: SheetBoard,
  parts: readonly Tiled[],
  paper: PaperSize,
  total: number,
): PageDoc {
  const top = head(board);
  const m = PAGE_MARGIN * POINTS_PER_CM;
  let y = paper.hPt - m - top.height * POINTS_PER_CM;
  const ops = [`q 1 0 0 1 ${n(m)} ${n(y)} cm`, ...top.ops, 'Q'];
  const words = (text: string, down: number) => {
    y -= down;
    ops.push(`0 g BT /F1 9 Tf ${n(m)} ${n(y)} Td (${esc(text)}) Tj ET`);
  };
  words(
    `${total} pages. Lay each set out as its map shows, overlapping the sheets until the crosses meet.`,
    28,
  );
  let first = 2;
  for (const part of parts) {
    words(part.title, 22);
    y -= 6 + 12 * part.rows;
    ops.push(...map(part, first, 0, m, y, 12));
    first += part.cols * part.rows;
  }
  return { width: paper.wPt, height: paper.hPt, content: ops.join('\n') + '\n' };
}

/** The drawings of a set, in the order they are printed. */
function partsOf(board: SheetBoard): [string, (rows?: { step: number; live: number }) => Piece][] {
  const two = ['Left', 'Right'] as const;
  const parts: ReturnType<typeof partsOf> = board.right
    ? two.map((side) => [`Outline, ${side}`, () => outlinePiece(board, side)])
    : [['Outline', () => outlinePiece(board)]];
  parts.push(['Rocker and deck', () => rockerPiece(board)]);
  if (board.cuts.length > 0)
    parts.push(['Cross-sections', (rows) => stack(board.cuts.map(cutPiece), rows)]);
  return parts;
}

/** The templates tiled over sheets of `paper`, the first page telling how they go together. */
export function tiledTemplates(board: SheetBoard, paper: SheetPaper): Uint8Array {
  const size = PAPER_SIZES.find((p) => p.id === paper)!;
  const parts = partsOf(board).map(([title, make]) => tile(title, make, size));
  const total = 1 + parts.reduce((sum, q) => sum + q.cols * q.rows, 0);
  const pages = [cover(board, parts, size, total)];
  for (const part of parts) pages.push(...pagesOf(part, pages.length + 1, total, board.name));
  return buildPdf(pages, 'WinAnsiEncoding');
}

/** The same on one page as long as it needs to be. */
export function plotterTemplates(board: SheetBoard): Uint8Array {
  const all = stack([head(board), ...partsOf(board).map(([, make]) => make())], undefined, 2);
  const m = PAGE_MARGIN * POINTS_PER_CM;
  const page = [
    {
      width: all.width * POINTS_PER_CM + 2 * m,
      height: all.height * POINTS_PER_CM + 2 * m,
      content: [`q 1 0 0 1 ${n(m)} ${n(m)} cm`, ...all.ops, 'Q', ''].join('\n'),
    },
  ];
  return buildPdf(page, 'WinAnsiEncoding');
}
