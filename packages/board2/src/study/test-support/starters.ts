// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: how the boards of `starters/boards.json` are drawn, from a few sizes each. The sizes are set within what
 * real boards of the kind measure (docs/design/feature-presets.md: a section number stands by each); no board, file or
 * drawing was copied. Along the board every curve is a smooth formula read at a few places, so it has no bump to begin with.
 */
import { createScratch, curveEvalInto } from '@openshaper/geom';
import { alongBoard, planThrough, readerOf } from '../../core/curve';
import type {
  CrossLine,
  CurvePoints,
  CurvesBoard,
  OutlineCurve,
  OutlinePoint,
} from '../../core/types';

const FOOT = 30.48;
const INCH = 2.54;

/**
 * A curve along the board that bends one way: 0 at its middle, and so high over it at the ends. It is a parabola there, the
 * same on both sides, and what an end has over that comes near the end, as a higher power of the distance.
 */
interface Bow {
  readonly middle: number;
  readonly tail: number;
  readonly nose: number;
  /** How much of the tail's height is its own bend, 0 to 1; the nose's is then what is left over. */
  readonly tailKick?: number;
}

type P = readonly [at: number, out: number, corner?: number];

/** One end of the rail. Widths are shares of the greatest. */
interface RailEnd {
  /** The width a foot from the end of the board (10). */
  readonly foot: number;
  /** The width at the very end: 0 closes the board without a corner. */
  readonly end: number;
  /** From 0, as full as an egg, to 1, straight on to its end. */
  readonly pointed: number;
  /** How round the tip of a pointed end is, a share of the half width. */
  readonly tip?: number;
}

/**
 * The rail, from the end of the tail to the end of the nose. Beside its widest place it is a parabola, the same on both
 * sides; the width a foot from an end says how much of the way in comes near that end, as a higher power of the distance.
 */
interface Rail {
  /** The widest place, from the tail (10). */
  readonly widest: number;
  /** How much it bends there: the second derivative of the half width as shares of itself and of the length. */
  readonly bend: number;
  readonly tail: RailEnd;
  readonly nose: RailEnd;
  /** The tail's own edge, from the middle to the corner the rail starts at; the last one's width is the rail's `end`. */
  readonly block?: readonly P[];
  /** How round a cut nose's corner is, cm. */
  readonly cut?: number;
}

/** What a board is drawn from; lengths in cm. */
export interface Sizes {
  readonly name: string;
  readonly length: number;
  readonly width: number;
  /** In the middle, as a calliper reads it on the finished board. */
  readonly thickness: number;
  /** How much of a concave is under the middle, cm: the deck is drawn that much higher. */
  readonly hollow?: number;
  readonly outline: Rail;
  /** The lowest place and the ends over it, cm (9, 13). */
  readonly rocker: Bow;
  /** The thickest place, and how much of the thickness is gone at the ends (10, 13). */
  readonly foil: Bow;
  /** How far the deck has fallen at a half, three quarters and nine tenths of the way out, shares of the thickness (13): the same from tail to nose. */
  readonly fall: readonly [number, number, number];
  /** The rail at the tail, the front fins (a fifth of the way), the middle and the nose: band, hardness, tuck, tuck shape, apex (7). */
  readonly rail: readonly (readonly [number, number, number, number, number])[];
  /** How far from the tail the hard edge starts to fade, and is gone (7). */
  readonly edge: readonly [number, number];
}

const round = (v: number, to: number): number => Number(v.toFixed(to));

const RAIL_PLACES = [0, 0.2, 0.5, 1] as const;
/** The powers an end's own bend comes with. */
const KICK = { tail: 3.5, nose: 4.5 } as const;

function bowOf({ middle: m, tail, nose, tailKick = 0 }: Bow): (at: number) => number {
  const noseKick = 1 - ((1 - tailKick) * tail * ((1 - m) / m) ** 2) / nose;
  if (noseKick < 0) throw new Error('The tail bends more than the nose.');
  const end = (height: number, kick: number, power: number, s: number): number =>
    height * ((1 - kick) * s * s + kick * s ** power);
  return (at) =>
    at < m
      ? end(tail, tailKick, KICK.tail, (m - at) / m)
      : end(nose, noseKick, KICK.nose, (at - m) / (1 - m));
}

/** Every curve is stored with the fewest points that keep it this near the drawn one, cm: the owner's half a millimetre. */
export const KEPT = 0.05;
/** The least room between two points, as a share of the curve. */
const APART = 0.04;
const MOST = 14;

/**
 * The fewest places from 0 to 1 at which points keep a curve, found by moving one at a time from even ones, and of those
 * the ones that stand widest apart: a point needs room to be taken hold of. `miss` is how far the curve through points
 * there is off; `fixed` is a place there has to be a point at.
 */
function fewest(miss: (places: readonly number[]) => number, fixed?: number): number[] {
  const room = (p: readonly number[]): number => Math.min(...p.slice(1).map((v, i) => v - p[i]!));
  for (let count = fixed === undefined ? 2 : 3; count <= MOST; count++) {
    let p = Array.from({ length: count }, (_, i) => i / (count - 1));
    let held = -1;
    if (fixed !== undefined) {
      const near = p.slice(1, -1).map((v) => Math.abs(v - fixed));
      held = 1 + near.indexOf(Math.min(...near));
      p[held] = fixed;
    }
    /** Moves the points one at a time while `score` gets less. */
    const search = (score: (places: readonly number[]) => number): number => {
      let best = score(p);
      for (let step = 0.08; step > 0.004; step /= 2)
        for (let moved = true; moved; ) {
          moved = false;
          for (let i = 1; i < count - 1; i++)
            for (const by of i === held ? [] : [-step, step]) {
              const q = p.map((v, k) => (k === i ? round(v + by, 4) : v));
              const s = room(q) >= APART ? score(q) : Infinity;
              if (s < best) [p, best, moved] = [q, s, true];
            }
        }
      return best;
    };
    if (search(miss) > KEPT) continue;
    // the sum of 1/gap, so that a move that widens one of several narrow gaps counts
    search((q) =>
      miss(q) <= KEPT ? q.slice(1).reduce((sum, v, i) => sum + 1 / (v - q[i]!), 0) : Infinity,
    );
    return p;
  }
  throw new Error('No few points keep this curve.');
}

const EVEN = Array.from({ length: 201 }, (_, i) => i / 200);
const pointsAt = (f: (at: number) => number, places: readonly number[]): CurvePoints =>
  places.map((p) => [round(p, 3), round(f(round(p, 3)), 2)] as const);

/** Points at places that all of `curves` share. */
function pointsOf(curves: readonly ((at: number) => number)[], fixed?: number): CurvePoints[] {
  const d = new Float64Array(3);
  const missed = (f: (at: number) => number, places: readonly number[]): number => {
    const read = readerOf(alongBoard(pointsAt(f, places), 1));
    return Math.max(...EVEN.map((at) => (read(at, d), Math.abs(d[0]! - f(at)))));
  };
  const places = fewest((p) => Math.max(...curves.map((f) => missed(f, p))), fixed);
  return curves.map((f) => pointsAt(f, places));
}

/** The value from `low` to `high` that `f`, which grows, is 0 at. */
function solve(f: (v: number) => number, low: number, high: number): number {
  for (let i = 0; i < 50; i++) {
    const v = (low + high) / 2;
    if (f(v) < 0) low = v;
    else high = v;
  }
  return (low + high) / 2;
}

/** The half width, a share of the greatest, from the widest place (0) to the end (1) of a part that is `part` of a board. */
function halfOf(e: RailEnd, bend: number, part: number, length: number): (s: number) => number {
  const { end, pointed: a, tip = 0 } = e;
  const far = Math.hypot(1, tip);
  // how far along a width between the two is: its square closes round, itself runs straight on, and a tip rounds that
  const along = (w: number): number =>
    (1 - a) * w * w + (a * (Math.hypot(w, tip) - tip)) / (far - tip);
  const slope = 2 * (1 - a) + a / (far * (far - tip));
  const own = 1 - (bend * part * part * slope) / (2 * (1 - end));
  const out = (s: number, power: number): number => {
    const want = Math.max(0, 1 - (1 - own) * s * s - own * s ** power);
    return end + (1 - end) * solve((w) => along(w) - want, 0, 1);
  };
  const foot = 1 - FOOT / length / part;
  if (own < 0 || out(foot, 2) > e.foot || out(foot, POWER) < e.foot)
    throw new Error('No smooth rail has this width a foot from its end.');
  const power = solve((p) => out(foot, p) - e.foot, 2, POWER);
  return (s) => out(s, power);
}
/** The most a power of the distance may be: over it the rail runs straight and then turns in at once. */
const POWER = 12;

/** Steps a rail is looked at in. */
const DENSE = 2000;

type XY = readonly [x: number, y: number];

function distanceTo(line: readonly XY[], [x, y]: XY): number {
  let least = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!;
    const [dx, dy] = [line[i]![0] - ax, line[i]![1] - ay];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    least = Math.min(least, Math.hypot(ax + t * dx - x, ay + t * dy - y));
  }
  return least;
}

/** The outline in cm, its rail through the fewest points; the tail's own edge is as it was typed. */
function outlineOf({ outline: r, length, width }: Sizes): OutlineCurve {
  const half = width / 2;
  const point = ([at, out, corner]: P): OutlinePoint => ({
    at,
    out: round(out * half, 2),
    ...(corner && { corner }),
  });
  const block = (r.block ?? [[0, 0]]).map(point);
  const cut: OutlinePoint[] = [point([1, r.nose.end, r.cut])];
  if (r.cut) cut.push(point([1, 0]));
  const square = [!r.block, !r.cut] as const;
  const sc = createScratch({ maxDegree: 3, maxDerivs: 0 });
  const d = new Float64Array(2);
  const curve = (through: readonly XY[]) => {
    const c = planThrough(through, square);
    return (t: number): XY => (
      curveEvalInto(c, c.basis.domain[1] * t, 0, d, 0, sc),
      [d[0]!, d[1]!]
    );
  };
  const toTail = halfOf(r.tail, r.bend, r.widest, length);
  const toNose = halfOf(r.nose, r.bend, 1 - r.widest, length);
  // closer together towards the ends, where a round one turns
  const dense = Array.from({ length: DENSE + 1 }, (_, i): XY => {
    const s = Math.sin((Math.PI / 2) * ((2 * i) / DENSE - 1));
    return s < 0
      ? [(1 + s) * r.widest * length, half * toTail(-s)]
      : [(r.widest + s * (1 - r.widest)) * length, half * toNose(s)];
  });
  // a place is half by the way along the rail and half by how far it has turned: a round nose is short, and turns most
  const way = [0];
  const turn = [0];
  for (let i = 1; i <= DENSE; i++) {
    const heads = (k: number): number =>
      Math.atan2(dense[k]![1] - dense[k - 1]![1], dense[k]![0] - dense[k - 1]![0]);
    way.push(
      way[i - 1]! + Math.hypot(dense[i]![0] - dense[i - 1]![0], dense[i]![1] - dense[i - 1]![1]),
    );
    turn.push(turn[i - 1]! + (i === 1 ? 0 : Math.abs(heads(i) - heads(i - 1))));
  }
  const share = way.map((w, i) => (w / way[DENSE]! + turn[i]! / turn[DENSE]!) / 2);
  const rail = (t: number): XY => dense[share.findIndex((s) => s >= t - 1e-9)]!;
  const all = EVEN.map(rail);
  const through = (places: readonly number[]): OutlinePoint[] =>
    places.map((t, i) => {
      if (i === 0) return block.at(-1)!;
      if (i === places.length - 1) return cut[0]!;
      const [x, y] = rail(t);
      return { at: round(x / length, 4), out: round(y, 2) };
    });
  // the widest place has a point of its own: it is the one a shaper takes hold of first
  const middle = dense.reduce((a, p, i) => (p[1] > dense[a]![1] ? i : a), 0);
  const best = through(
    fewest(
      (places) => {
        const now = EVEN.map(curve(through(places).map((p) => [p.at * length, p.out])));
        return Math.max(...all.map((p) => distanceTo(now, p)));
      },
      round(share[middle]!, 4),
    ),
  );
  const parts: OutlineCurve['parts'] = [
    ...(r.block ? (['tail'] as const) : []),
    'rail',
    ...(r.cut ? (['nose'] as const) : []),
  ];
  return { parts, points: [...block.slice(0, -1), ...best, ...cut.slice(1)] };
}

export function draw(s: Sizes): CurvesBoard {
  const { length, thickness, hollow = 0 } = s;
  const [low, gone] = [bowOf(s.rocker), bowOf(s.foil)];
  const thick = (at: number): number => (thickness + hollow) * (1 - gone(at));
  const [rocker, deck] = pointsOf([low, (at) => low(at) + thick(at)], s.rocker.middle);
  /** A line that says the same from tail to nose. */
  const line = (share: number, value: number): CrossLine => ({
    share,
    points: [
      [0, value],
      [1, value],
    ],
  });
  const rail = (k: number): CurvePoints => RAIL_PLACES.map((p, i) => [p, s.rail[i]![k]!] as const);
  return {
    model: 'curves',
    length,
    outline: outlineOf(s),
    rocker: rocker!,
    deck: deck!,
    deckLines: [line(0.5, s.fall[0]), line(0.75, s.fall[1]), line(0.9, s.fall[2])],
    bottomLines: [line(0.5, 0), line(0.75, 0), line(0.9, 0)],
    rail: { band: rail(0), hardness: rail(1), tuck: rail(2), tuckShape: rail(3), apex: rail(4) },
    edges: [
      {
        seam: 'bottom',
        hard: 1,
        places: [0, 0, round(s.edge[0] / length, 4), round(s.edge[1] / length, 4)],
      },
    ],
  };
}

/** The usual decks (13): the middles of the longboards and of the shortboards measured, as the pick list has them. */
const FLAT_DECK = [0.03, 0.14, 0.28] as const;
const MEDIUM_DECK = [0.07, 0.22, 0.4] as const;

/** The usual single concave (6), cm. */
const SINGLE = 0.3;

const RAIL_6040 = [
  [1.2, 0.55, 0.2, 0.6, 0.35],
  [1.8, 0.52, 0.4, 0.55, 0.37],
  [2.2, 0.5, 1.2, 0.45, 0.4],
  [1.2, 0.5, 0.8, 0.45, 0.4],
] as const;
const RAIL_5050 = [
  [1.2, 0.55, 0.2, 0.6, 0.35],
  [1.9, 0.52, 0.55, 0.55, 0.4],
  [2.4, 0.5, 2, 0.45, 0.5],
  [1.4, 0.5, 1.2, 0.45, 0.5],
] as const;

/** A tail cut straight across, `out` of the greatest width at its end. */
const squash = (out: number, corner: number): readonly P[] => [
  [0, 0],
  [0, out, corner],
];
/** The usual widths a foot from an end, and rockers: the pick lists' own (9, 10), cm or shares. */
const [NARROW, MEDIUM, WIDE, EXTRA_WIDE] = [0.66, 0.73, 0.8, 0.87] as const;
const NOSE_ROCKER = { low: 8.9, medium: 11.4, high: 14 } as const;
const TAIL_ROCKER = { flat: 0.0125, low: 0.021, medium: 0.028, high: 0.035 } as const;

export const DRAWN: readonly Sizes[] = [
  {
    name: 'Shortboard',
    length: 71 * INCH,
    width: 19.25 * INCH,
    thickness: 2.4375 * INCH,
    hollow: SINGLE,
    outline: {
      widest: 0.503,
      bend: 3,
      tail: { foot: MEDIUM, end: 0.3, pointed: 1 },
      nose: { foot: NARROW, end: 0.019, pointed: 0.8 },
      block: squash(0.3, 3),
      cut: 0.6,
    },
    rocker: { middle: 0.47, tail: TAIL_ROCKER.high * 71 * INCH, nose: NOSE_ROCKER.high },
    foil: { middle: 0.5, tail: 0.7, nose: 0.78 },
    fall: MEDIUM_DECK,
    rail: RAIL_6040,
    edge: [40, 55],
  },
  {
    name: 'Mid length',
    length: 84 * INCH,
    width: 21.25 * INCH,
    thickness: 2.6875 * INCH,
    hollow: SINGLE,
    outline: {
      widest: 0.52,
      bend: 2,
      tail: { foot: NARROW, end: 0, pointed: 0.4, tip: 0.25 },
      nose: { foot: MEDIUM, end: 0, pointed: 0.3, tip: 0.15 },
    },
    rocker: {
      middle: 0.47,
      tail: TAIL_ROCKER.medium * 84 * INCH,
      nose: NOSE_ROCKER.medium,
      tailKick: 0.2,
    },
    foil: { middle: 0.5, tail: 0.68, nose: 0.76 },
    fall: FLAT_DECK,
    rail: RAIL_5050,
    edge: [41, 56],
  },
  {
    name: 'Mini Simmons',
    length: 66 * INCH,
    width: 22 * INCH,
    thickness: 2.75 * INCH,
    outline: {
      widest: 0.47,
      bend: 1.5,
      tail: { foot: EXTRA_WIDE, end: 0.59, pointed: 1 },
      nose: { foot: EXTRA_WIDE, end: 0, pointed: 0 },
      block: squash(0.59, 3),
    },
    rocker: { middle: 0.4, tail: TAIL_ROCKER.flat * 66 * INCH, nose: NOSE_ROCKER.low },
    foil: { middle: 0.5, tail: 0.66, nose: 0.78 },
    fall: FLAT_DECK,
    rail: RAIL_5050,
    edge: [30, 45],
  },
  {
    name: 'Longboard',
    length: 108 * INCH,
    width: 22.5 * INCH,
    thickness: 3 * INCH,
    hollow: SINGLE,
    outline: {
      widest: 0.514,
      bend: 1.75,
      tail: { foot: NARROW, end: 0.31, pointed: 1 },
      nose: { foot: WIDE, end: 0, pointed: 0 },
      block: squash(0.31, 3),
    },
    rocker: {
      middle: 0.5,
      tail: TAIL_ROCKER.medium * 108 * INCH,
      nose: NOSE_ROCKER.medium,
      tailKick: 0.35,
    },
    foil: { middle: 0.5, tail: 0.68, nose: 0.76 },
    fall: FLAT_DECK,
    rail: RAIL_5050,
    edge: [45.8, 60.8],
  },
  {
    // a retro one: tips over half the width apart, the crack half as deep as that, and each cheek one curve
    name: 'Fish',
    length: 66 * INCH,
    width: 21 * INCH,
    thickness: 2.625 * INCH,
    outline: {
      widest: 0.545,
      bend: 2.4,
      tail: { foot: WIDE, end: 0.53, pointed: 1 },
      nose: { foot: WIDE, end: 0.019, pointed: 0.3 },
      block: [
        [0.0845, 0, 0.3],
        [0.0327, 0.265],
        [0, 0.53, 0.6],
      ],
      cut: 0.6,
    },
    rocker: { middle: 0.48, tail: TAIL_ROCKER.low * 66 * INCH, nose: NOSE_ROCKER.low },
    foil: { middle: 0.5, tail: 0.72, nose: 0.78 },
    fall: MEDIUM_DECK,
    rail: RAIL_6040,
    edge: [37.2, 52.2],
  },
  {
    name: 'Groveler',
    length: 68 * INCH,
    width: 20.5 * INCH,
    thickness: 2.5 * INCH,
    hollow: SINGLE,
    outline: {
      widest: 0.522,
      bend: 2,
      tail: { foot: WIDE, end: 0.42, pointed: 1 },
      nose: { foot: MEDIUM, end: 0.019, pointed: 0.75 },
      block: squash(0.42, 3),
      cut: 0.6,
    },
    rocker: { middle: 0.47, tail: TAIL_ROCKER.medium * 68 * INCH, nose: NOSE_ROCKER.low },
    foil: { middle: 0.5, tail: 0.68, nose: 0.76 },
    fall: MEDIUM_DECK,
    rail: RAIL_6040,
    edge: [39, 54],
  },
];
