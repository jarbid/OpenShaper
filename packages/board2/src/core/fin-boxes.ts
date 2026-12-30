// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The fin boxes: the hole each one takes out of the bottom, its slots for the pictures, and where it lies along its fin.
 * Every size and how sure it is: docs/design/fin-boxes.md. A hole is one or two figures with one centre line, each
 * symmetric both ways; `figurePieces` is the one reading of a figure, and everything draws and cuts that.
 */
import type { Fin, FinSet } from './types';

/**
 * A rectangle with round corners (a corner of half the width makes round ends, and of half a length equal to the width a
 * round hole), or a waisted one: its ends arcs of half the width, going by arcs of radius `shoulder` into a hollow arc
 * that leaves `waist` across the middle. cm.
 */
export type Figure =
  | { readonly length: number; readonly width: number; readonly corner: number }
  | {
      readonly length: number;
      readonly width: number;
      readonly waist: number;
      readonly shoulder: number;
    };

/** One step of a hole: its figure, and how far under the bottom its floor is, cm. */
export interface Layer {
  readonly figure: Figure;
  readonly depth: number;
}

/** A slot inside a hole, for the pictures only: how far its middle is in front of the hole's, and its figure. */
export interface Slot {
  readonly along: number;
  readonly figure: Figure;
}

/** One hole of a fin: how far its middle is in front of the middle of the fin's base, its layers from the bottom down. */
export interface Box {
  readonly along: number;
  readonly layers: readonly Layer[];
  readonly slots: readonly Slot[];
}

type Point = readonly [number, number];
/** A straight piece, or an arc from one angle to another: it turns backwards where the second is the lesser. */
export type Piece =
  | { readonly from: Point; readonly to: Point }
  | { readonly centre: Point; readonly r: number; readonly from: number; readonly to: number };

const QUARTER = Math.PI / 2;

/** The quarter of a figure ahead and to the left, from the end on its middle line to the side. */
function quarter(f: Figure): Piece[] {
  const [h, w] = [f.length / 2, f.width / 2];
  if ('corner' in f) {
    const c = f.corner;
    return [
      { from: [h, 0], to: [h, w - c] },
      { centre: [h - c, w - c], r: c, from: 0, to: QUARTER },
      { from: [h - c, w], to: [0, w] },
    ];
  }
  const [r, s, g] = [w, f.shoulder, f.waist / 2];
  const [dx, dy] = [h - r, g - (r - s)];
  const hollow = (dx * dx + dy * dy - s * s) / (2 * (s - dy));
  // the shoulder goes into the hollow on the line between their centres
  const at = Math.atan2(hollow + dy, -dx);
  return [
    { centre: [dx, 0], r, from: 0, to: QUARTER },
    { centre: [dx, r - s], r: s, from: QUARTER, to: at },
    { centre: [0, g + hollow], r: hollow, from: at - Math.PI, to: -QUARTER },
  ];
}

const isLine = (p: Piece): p is Extract<Piece, { to: Point }> => !('r' in p);
const same = ([a, b]: Point, [c, d]: Point): boolean => a === c && b === d;

/** A piece seen in a mirror across one of the figure's middle lines, and walked the other way. */
function mirrored(p: Piece, across: 0 | 1): Piece {
  const flip = ([x, y]: Point): Point => (across === 0 ? [-x, y] : [x, -y]);
  if (isLine(p)) return { from: flip(p.to), to: flip(p.from) };
  const turn = across === 0 ? Math.PI : 0;
  return { centre: flip(p.centre), r: p.r, from: turn - p.to, to: turn - p.from };
}

/** The outline of a figure as exact pieces, in order, once round with its inside on the left. */
export function figurePieces(f: Figure): Piece[] {
  const half = (q: readonly Piece[], across: 0 | 1): Piece[] => [
    ...q,
    ...[...q].reverse().map((p) => mirrored(p, across)),
  ];
  const all = half(half(quarter(f), 0), 1).filter((p) => !(isLine(p) && same(p.from, p.to)));
  // two halves of one side are one piece
  const joined: Piece[] = [];
  const straightOn = (a: Piece, b: Piece): a is Extract<Piece, { to: Point }> =>
    isLine(a) && isLine(b) && (a.from[0] === b.to[0] || a.from[1] === b.to[1]);
  for (const p of all) {
    const last = joined.at(-1);
    if (last && straightOn(last, p))
      joined[joined.length - 1] = { ...last, to: (p as typeof last).to };
    else joined.push(p);
  }
  const [first, last] = [joined[0]!, joined.at(-1)!];
  if (joined.length > 1 && straightOn(last, first)) {
    joined[0] = { from: last.from, to: (first as typeof last).to };
    joined.pop();
  }
  return joined;
}

// sizes in mm, as the makers and the note give them
const mm = (v: number): number => v / 10;
const rounded = (length: number, width: number, corner = width / 2): Figure => ({
  length: mm(length),
  width: mm(width),
  corner: mm(corner),
});
const waisted = (length: number, width: number, waist: number, shoulder: number): Figure => ({
  length: mm(length),
  width: mm(width),
  waist: mm(waist),
  shoulder: mm(shoulder),
});
const layer = (figure: Figure, depth: number): Layer => ({ figure, depth: mm(depth) });
const slot = (along: number, length: number, width: number): Slot => ({
  along: mm(along),
  figure: rounded(length, width),
});

const PLUG_SLOT = slot(0, 25.7, 6.8);
const X2_PLUG: Omit<Box, 'along'> = {
  layers: [layer(rounded(28.6, 28.6), 15.9)],
  slots: [PLUG_SLOT],
};

/** Each system's holes for one fin, their middles from the dot at the back of its base. */
const SHORT: Readonly<Record<FinSet['system'], (shallow: boolean) => readonly Box[]>> = {
  'glass-on': () => [],
  'fcs-ii': () => [
    {
      along: mm(68),
      layers: [layer(waisted(110, 37.5, 26.5, 45.75), 17)],
      slots: [slot(26.25, 45.5, 6.5), slot(-32, 34, 6.5)],
    },
  ],
  'fcs-fusion': () => [
    {
      along: mm(63.5),
      // no shoulder of its own: the ends' circles go straight into the hollow
      layers: [layer(waisted(106, 48, 28.5, 24), 16)],
      slots: [slot(29, 25.7, 6.8), slot(-29, 25.7, 6.8)],
    },
  ],
  'fcs-x2': () => [63.5 + 28.75, 63.5 - 28.75].map((at) => ({ along: mm(at), ...X2_PLUG })),
  futures: (shallow) => [
    {
      along: mm(59.5),
      layers: [layer(rounded(149.2, 31.75), 2), layer(rounded(130.2, 12.7), shallow ? 12.7 : 19)],
      slots: [slot(-4.8, 115.6, 6.8)],
    },
  ],
};

const usBox = (length: number): Omit<Box, 'along'> => ({
  layers: [layer(rounded(length, 25.4, 3), 25.4)],
  slots: [slot(0, length - 13, 9)],
});
const oneShot = (flange: number, body: number, groove: number): Omit<Box, 'along'> => ({
  layers: [layer(rounded(flange, 40), 2), layer(rounded(body, 21), 23)],
  slots: [slot(0, groove, 9)],
});
const US = usBox(266.7);
const LONG: Readonly<Record<NonNullable<FinSet['longBox']>, Omit<Box, 'along'>>> = {
  'us-8.5': usBox(216),
  'fcs-10': { layers: [layer(rounded(264, 21), 27)], slots: [slot(0, 251, 9)] },
  'futures-10.75': oneShot(301, 282, 273),
  'futures-8': oneShot(235, 216, 203),
};

/** A base longer than this hangs over behind its box, which keeps its place to the front of the base. */
const DOTTED_BASE = mm(117);

/** The holes of one fin. `shallow`: a centre fin or a rear one, which in Futures takes the shallow box. */
export function boxesOf(set: FinSet, f: Fin, shallow: boolean): readonly Box[] {
  if (set.system === 'glass-on') return [];
  // a long box lies on the middle of the base: the fin slides in it
  if (f.blade === 'single' || f.blade === 'noserider')
    return [{ along: 0, ...(set.longBox ? LONG[set.longBox] : US) }];
  const dot = Math.max(0, f.base - DOTTED_BASE) - f.base / 2;
  return SHORT[set.system](shallow).map((box) => ({ ...box, along: dot + box.along }));
}
