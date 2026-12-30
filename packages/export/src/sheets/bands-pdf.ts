// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail bands as a PDF (docs/design/curves-exports.md): first the board from above, not to scale, with every mark
 * in a table; then each place's cross-section at full size with its flats. A section is never scaled: what a sheet
 * cannot hold of it runs off toward the stringer, and its mark is in the table all the same.
 */
import { BRAND_LINE } from '../brand';
import { PAPER_SIZES, POINTS_PER_CM } from '../paper';
import { buildPdf, n, type PageDoc } from '../pdf-core';
import type { SheetBandPlace, SheetBands, SheetFlat } from './bands';
import { pen, ruler, INCH, type Colour } from './pen';
import type { SheetPaper } from './pdf';

const MARGIN = 1;
/** A colour a band, in cutting order, and the tuck's. */
const BANDS: readonly Colour[] = [
  '0.13 0.31 0.78',
  '0.05 0.55 0.24',
  '0.8 0.13 0.13',
  '0.85 0.45 0',
  '0.45 0.2 0.62',
  '0 0.5 0.55',
];
const TUCK: Colour = '0.78 0.1 0.55';
const colourOf = (band: number): Colour => (band === 0 ? TUCK : BANDS[(band - 1) % BANDS.length]!);
const titleOf = (band: number): string => (band === 0 ? 'Tuck' : `Band ${band}`);

type Pen = ReturnType<typeof pen>;

/** The board's name, and the side of it where the sheets are of one. */
const titled = ({ name, side }: SheetBands): string =>
  side ? `${name}, ${side.toUpperCase()} side` : name;

/** The bands of the set, in the order of the table's columns: as cut, the tuck last. */
function columnsOf({ places }: SheetBands): number[] {
  const all = new Set(places.flatMap((p) => p.flats.map((f) => f.band)));
  return [...all].sort((a, b) => (a || Infinity) - (b || Infinity));
}

/** The half board from above with its places and the lines the deck marks make, scaled into a box `w` by `h`. */
function plan(p: Pen, set: SheetBands, x: number, y: number, w: number, h: number): void {
  const length = set.outline[set.outline.length - 2]!;
  const half = Math.max(...set.outline.filter((_, i) => i % 2 === 1));
  const k = Math.min(w / length, h / half);
  // seen from above: a right side of its own lies below its stringer
  const turned = set.side === 'Right';
  const at = (px: number, py: number): number[] => [x + px * k, y + (turned ? half - py : py) * k];
  p.line(
    set.outline.flatMap((v, i, a) => (i % 2 ? [] : at(v, a[i + 1]!))),
    'cut',
  );
  p.line([...at(0, 0), ...at(length, 0)], 'stringer');
  for (const [i, place] of set.places.entries()) {
    p.line([...at(place.x, 0), ...at(place.x, place.side)], 'help');
    p.text(x + place.x * k - 0.1, y - 0.4, letter(i), 9);
  }
  for (const band of columnsOf(set).filter((b) => b > 0)) {
    const marks = set.places.flatMap((place) => {
      const flat = place.flats.find((f) => f.band === band);
      return flat ? at(place.x, place.side - flat.in) : [];
    });
    if (marks.length >= 4) p.line(marks, 'cut', colourOf(band));
  }
  if (set.side) p.text(x + length * k * 0.45, y - 0.9, `${set.side.toUpperCase()} side`, 12);
  p.text(x, y - 0.9, 'Tail');
  p.text(x + length * k - 0.7, y - 0.9, 'Nose');
}

const letter = (i: number): string =>
  (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));

const PLACE_COLUMN = 4;
const BAND_COLUMN = 3.3;
const LINE = 0.4;

/** The height of a place's row in the table: its angle and its marks, a line each. */
const rowOf = (place: SheetBandPlace): number =>
  Math.max(place.title.length, ...place.flats.map((f) => f.marks.length + 1)) * LINE + 0.3;

/** Rows of the table from `y` down; how far down they came. */
function table(p: Pen, set: SheetBands, rows: readonly number[], y: number): void {
  const columns = columnsOf(set);
  const width = PLACE_COLUMN + BAND_COLUMN * columns.length;
  columns.forEach((band, c) =>
    p.text(PLACE_COLUMN + BAND_COLUMN * c, y, titleOf(band), 9, colourOf(band)),
  );
  p.text(0, y, 'Place', 9);
  let down = y - 0.2;
  for (const i of rows) {
    const place = set.places[i]!;
    p.line([0, down, width, down], 'help');
    place.title.forEach((words, k) =>
      p.text(0, down - LINE * (k + 1), k === 0 ? `${letter(i)}  ${words}` : `     ${words}`),
    );
    columns.forEach((band, c) => {
      const flat = place.flats.find((f) => f.band === band);
      const words = flat ? [flat.angle, ...flat.marks] : ['-'];
      words.forEach((word, k) =>
        p.text(PLACE_COLUMN + BAND_COLUMN * c, down - LINE * (k + 1), word, 8, colourOf(band)),
      );
    });
    down -= rowOf(place);
  }
  p.line([0, down, width, down], 'help');
}

/** The first page, and as many after it as the table needs. */
function overview(set: SheetBands, width: number, height: number): Pen[] {
  const head = pen();
  const top = height - 0.6;
  head.text(0, top, `${titled(set)} - rail bands`, 16);
  const said = [
    ...set.facts.map((words) => ({ words, colour: undefined })),
    ...set.warnings.map((words) => ({ words, colour: '0.8 0.05 0.05' as const })),
  ];
  said.forEach(({ words, colour }, i) => head.text(0, top - 0.7 - 0.45 * i, words, 9, colour));
  const under = top - 0.9 - 0.45 * said.length;
  const planHigh = Math.min(5, under / 3);
  head.text(width - 4.6, under, 'Plan: NOT TO SCALE', 9);
  plan(head, set, 0, under - planHigh, width, planHigh - 0.3);
  const pages = [head];
  let p = head;
  let y = under - planHigh - 1.6;
  let rows: number[] = [];
  let room = y - 0.2;
  set.places.forEach((place, i) => {
    if (rowOf(place) > room && rows.length > 0) {
      table(p, set, rows, y);
      p = pen();
      pages.push(p);
      [rows, y] = [[], height - 0.5];
      room = y - 0.2;
    }
    rows.push(i);
    room -= rowOf(place);
  });
  if (rows.length > 0) table(p, set, rows, y);
  return pages;
}

/** Room to the right of the rail for the marks up it, cm, and between two lines of dimensions. */
const BESIDE = 4.5;
const STEP = 0.5;
/** Room above the deck for the dimensions of the marks in, and how far a flat's line runs past its marks, cm. */
const PAST = 0.5;

/** A dimension's line with a stroke at each end; the stroke is left out of an end that is off the sheet. */
function dimension(
  p: Pen,
  line: readonly [number, number, number, number],
  colour: Colour,
  off = false,
) {
  const [a, b, c, d] = line;
  p.line([a, b, c, d], 'cut', colour);
  const upright = a === c;
  const stroke = (x: number, y: number) =>
    p.line(upright ? [x - 0.15, y, x + 0.15, y] : [x, y - 0.15, x, y + 0.15], 'cut', colour);
  stroke(c, d);
  if (!off) stroke(a, b);
}

/** One place's section at full size, the rail at the right; (0, 0) of the pen is the bottom left of the content. */
function sectionPage(set: SheetBands, i: number, width: number, height: number): Pen {
  const place = set.places[i]!;
  const { side, top, bottom, flats, line } = place;
  const lowest = Math.min(bottom, ...line.filter((_, k) => k % 2 === 1));
  // as far in as the farthest mark, or as the sheet holds
  const reach = Math.max(...flats.map((f) => f.in)) + 2;
  const shown = Math.min(side, reach, width - BESIDE);
  const cut = side - shown;
  const above = flats.filter((f) => f.band > 0).length * STEP + 0.9;
  // the words and the rulers stand at the page's left and bottom, whatever the section's shape
  const page = pen();
  const title = `${titled(set)} - rail bands - ${letter(i)}  ${place.title.join(' - ')}`;
  page.text(0, height - 0.5, title, 12);
  page.text(0, height - 1, 'Full size: print at 100% and check the rulers with a tape.', 8);
  // the flats in two columns, the notes under them
  const under = 1.7 + LINE * place.notes.length;
  const rows = Math.ceil(flats.length / 2);
  flats.forEach((flat, k) => {
    const words = `${titleOf(flat.band)}: ${flat.angle}, ${flat.marks.join(', ')}`;
    const y = under + LINE * (rows - 1 - Math.floor(k / 2));
    page.text((k % 2) * (width / 2), y, words, 9, colourOf(flat.band));
  });
  place.notes.forEach((note, k) => page.text(0, under - LINE * (k + 1), note, 9));
  ruler(page, 0, 0.7, 10, 1, '100 mm');
  ruler(page, 11, 0.7, 4 * INCH, INCH, '4 in');
  const x0 = width - BESIDE - side;
  const z0 = height - 1.8 - above - (top - lowest);
  const p = pen(x0, z0 - lowest);
  p.ops.push(...page.ops);
  const inside = (y: number): number => Math.max(cut, y);
  // the finished section, as far in as is shown
  let run: number[] = [];
  const flush = () => {
    if (run.length >= 4) p.line(run, 'cut');
    run = [];
  };
  for (let k = 0; k < line.length; k += 2)
    if (line[k]! >= cut) run.push(line[k]!, line[k + 1]!);
    else flush();
  flush();
  // the squared blank
  p.line([cut, top, side, top, side, bottom, cut, bottom], 'help');
  flats.forEach((flat) => drawFlat(p, flat, cut));
  flats
    .filter((f) => f.band > 0)
    .forEach((f, k) => {
      const z = top + 0.8 + STEP * k;
      const colour = colourOf(f.band);
      const off = f.in > shown;
      dimension(p, [inside(side - f.in), z, side, z], colour, off);
      p.line([inside(f.to[0]), top, inside(f.to[0]), z], 'help', colour);
      p.text(
        Math.max(cut, side - f.in) + 0.15,
        z + 0.1,
        `${titleOf(f.band)} ${f.marks.at(-1)!}`,
        8,
        colour,
      );
    });
  flats
    .filter((f) => f.up !== undefined)
    .forEach((f) => {
      // band 1's line is the longer, so it stands nearer: the tuck's words then cross nothing
      const at = side + (f.band === 0 ? 1.6 : 0.6);
      const colour = colourOf(f.band);
      dimension(p, [at, bottom, at, bottom + f.up!], colour);
      p.line([side, bottom + f.up!, at, bottom + f.up!], 'help', colour);
      p.text(at + 0.2, bottom + f.up! - 0.1, `${titleOf(f.band)} ${f.marks[0]!}`, 8, colour);
    });
  return p;
}

/** The line a flat is planed along, run a little past its marks, and a dot at each of them. */
function drawFlat(p: Pen, { band, from, to }: SheetFlat, cut: number): void {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [dy, dz] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
  const a = [from[0] - dy * PAST, from[1] - dz * PAST];
  let b = [to[0] + dy * PAST, to[1] + dz * PAST];
  if (b[0]! < cut) {
    const t = (cut - a[0]!) / (b[0]! - a[0]!);
    b = [cut, a[1]! + (b[1]! - a[1]!) * t];
  }
  p.line([...a, ...b], 'cut', colourOf(band));
  for (const [y, z] of [from, to])
    if (y >= cut) p.line([y - 0.08, z - 0.08, y + 0.08, z + 0.08], 'cut', colourOf(band));
}

/** The sheets of a set of rail bands, landscape; of two sides, one set after the other. */
export function bandsPdf(sets: SheetBands | readonly SheetBands[], paper: SheetPaper): Uint8Array {
  const size = PAPER_SIZES.find((q) => q.id === paper)!;
  const [w, h] = [size.hPt, size.wPt];
  const [width, height] = [w / POINTS_PER_CM - 2 * MARGIN, h / POINTS_PER_CM - 2 * MARGIN];
  const sheets = [sets]
    .flat()
    .flatMap((set) =>
      [
        ...overview(set, width, height),
        ...set.places.map((_, i) => sectionPage(set, i, width, height)),
      ].map((p) => ({ set, p })),
    );
  const m = n(MARGIN * POINTS_PER_CM);
  const pages: PageDoc[] = sheets.map(({ set, p }, i) => {
    const foot = pen();
    foot.text(0, -0.5, `${titled(set)} - page ${i + 1} of ${sheets.length}`, 7);
    foot.text(width - 7, -0.5, BRAND_LINE, 7);
    return {
      width: w,
      height: h,
      content: `q 1 0 0 1 ${m} ${m} cm\n${[...p.ops, ...foot.ops].join('\n')}\nQ\n`,
    };
  });
  return buildPdf(pages, 'WinAnsiEncoding');
}
