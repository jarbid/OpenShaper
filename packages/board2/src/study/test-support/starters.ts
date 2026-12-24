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

/** What a board is drawn from; lengths in cm. */
export interface Sizes {
  readonly name: string;
  readonly length: number;
  readonly width: number;
  readonly thickness: number;
  /** The rail as shares of the half width, from the tail's end or corner to the nose, and the tail's own edge. */
  readonly outline: OutlineCurve;
  /** The lowest place and the ends over it, cm (9, 13). */
  readonly rocker: Bow;
  /** The thickest place, and how much of the thickness is gone at the ends (10, 13). */
  readonly foil: Bow;
  /** How far the deck has fallen at a half, three quarters and nine tenths of the way out, shares of the thickness (13). */
  readonly fall: readonly [number, number, number];
  /** The rail at the tail, 30 and 65 parts in 100 along, and the nose: band, hardness, tuck, tuck shape, apex (7). */
  readonly rail: readonly (readonly [number, number, number, number, number])[];
  /** How far from the tail the hard edge starts to fade, and is gone (7). */
  readonly edge: readonly [number, number];
}

const round = (v: number, to: number): number => Number(v.toFixed(to));

const RAIL_PLACES = [0, 0.3, 0.65, 1] as const;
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

/** The outline in cm, its rail through the fewest points; the tail's own edge and the nose are as they were typed. */
function outlineOf({ outline: { parts, points }, length, width }: Sizes): OutlineCurve {
  const corners = points.flatMap((p, i) => (p.corner ? [i] : []));
  const from = parts[0] === 'rail' ? 0 : corners.find((i) => i > 0)!;
  const to = parts.at(-1) === 'rail' ? points.length - 1 : corners.at(-1)!;
  const square = [from === 0, to === points.length - 1] as const;
  const sc = createScratch({ maxDegree: 3, maxDerivs: 0 });
  const d = new Float64Array(2);
  const curve = (through: readonly XY[]) => {
    const c = planThrough(through, square);
    return (t: number): XY => (
      curveEvalInto(c, c.basis.domain[1] * t, 0, d, 0, sc),
      [d[0]!, d[1]!]
    );
  };
  const stored = points.map((p) => ({ ...p, out: round((p.out * width) / 2, 2) }));
  const drawn = curve(stored.slice(from, to + 1).map((p) => [p.at * length, p.out]));
  const dense = Array.from({ length: DENSE + 1 }, (_, i) => drawn(i / DENSE));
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
      if (i === 0) return stored[from]!;
      if (i === places.length - 1) return stored[to]!;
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
  return { parts, points: [...stored.slice(0, from), ...best, ...stored.slice(to + 1)] };
}

export function draw(s: Sizes): CurvesBoard {
  const { length, thickness } = s;
  const [low, gone] = [bowOf(s.rocker), bowOf(s.foil)];
  const thick = (at: number): number => thickness * (1 - gone(at));
  const [rocker, deck] = pointsOf([low, (at) => low(at) + thick(at)], s.rocker.middle);
  const line = (share: number, fall: number): CrossLine => ({
    share,
    points: pointsOf([(at) => fall * thick(at)])[0]!,
  });
  const flat = (share: number): CrossLine => ({
    share,
    points: [
      [0, 0],
      [1, 0],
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
    bottomLines: [flat(0.5), flat(0.75), flat(0.9)],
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

type P = readonly [at: number, out: number, corner?: number];
const plan = (parts: OutlineCurve['parts'], points: readonly P[]): OutlineCurve => ({
  parts,
  points: points.map(
    ([at, out, corner]): OutlinePoint => (corner ? { at, out, corner } : { at, out }),
  ),
});

const RAIL_6040 = [
  [1.2, 0.55, 0.5, 0.6, 0.35],
  [2.2, 0.5, 1.2, 0.45, 0.4],
  [2.2, 0.5, 1.2, 0.45, 0.4],
  [1.2, 0.5, 0.8, 0.45, 0.4],
] as const;
const RAIL_5050 = [
  [1.4, 0.55, 0.6, 0.6, 0.35],
  [2.4, 0.5, 1.8, 0.45, 0.48],
  [2.4, 0.5, 2, 0.45, 0.5],
  [1.4, 0.5, 1.2, 0.45, 0.5],
] as const;

const SHORT_NOSE: readonly P[] = [
  [0.5, 1],
  [0.7, 0.895],
  [0.8333, 0.66],
  [0.94, 0.322],
  [1, 0.019, 0.6],
  [1, 0],
];
const short = {
  length: 6 * FOOT,
  width: 19.25 * INCH,
  thickness: 6.1,
  rocker: { middle: 0.47, tail: 5.12, nose: 11.4 },
  foil: { middle: 0.5, tail: 0.7, nose: 0.78 },
  fall: [0.07, 0.22, 0.4],
  rail: RAIL_6040,
  edge: [40, 55],
} as const;

export const DRAWN: readonly Sizes[] = [
  {
    name: 'Shortboard',
    ...short,
    outline: plan(
      ['tail', 'rail', 'nose'],
      [[0, 0], [0, 0.292, 3], [0.07, 0.533], [0.1667, 0.73], [0.32, 0.919], ...SHORT_NOSE],
    ),
  },
  {
    name: 'Funboard',
    length: 7.5 * FOOT,
    width: 21.5 * INCH,
    thickness: 7,
    outline: plan(
      ['rail'],
      [
        [0, 0],
        [0.01, 0.195],
        [0.04, 0.383],
        [0.1, 0.58],
        [0.2, 0.787],
        [0.34, 0.942],
        [0.52, 1],
        [0.7, 0.946],
        [0.85, 0.764],
        [0.94, 0.518],
        [0.985, 0.263],
        [1, 0],
      ],
    ),
    rocker: { middle: 0.47, tail: 6.4, nose: 11.4, tailKick: 0.2 },
    foil: { middle: 0.5, tail: 0.68, nose: 0.76 },
    fall: [0.04, 0.14, 0.28],
    rail: RAIL_5050,
    edge: [41.7, 56.7],
  },
  {
    name: 'Longboard',
    length: 9 * FOOT,
    width: 22.5 * INCH,
    thickness: 7.7,
    outline: plan(
      ['tail', 'rail'],
      [
        [0, 0],
        [0, 0.312, 3],
        [0.045, 0.49],
        [0.111, 0.66],
        [0.22, 0.833],
        [0.36, 0.958],
        [0.53, 1],
        [0.72, 0.946],
        [0.87, 0.772],
        [0.95, 0.526],
        [0.987, 0.279],
        [1, 0],
      ],
    ),
    rocker: { middle: 0.5, tail: 7.68, nose: 11.4, tailKick: 0.35 },
    foil: { middle: 0.5, tail: 0.68, nose: 0.76 },
    fall: [0.03, 0.14, 0.28],
    rail: RAIL_5050,
    edge: [45.8, 60.8],
  },
  {
    name: 'Swallow shortboard',
    ...short,
    outline: plan(
      ['tail', 'rail', 'nose'],
      [
        [0.02, 0, 0.2],
        [0, 0.256, 0.6],
        [0.07, 0.524],
        [0.1667, 0.73],
        [0.32, 0.919],
        ...SHORT_NOSE,
      ],
    ),
  },
  {
    name: 'Fish',
    length: 172.72,
    width: 21 * INCH,
    thickness: 6.4,
    outline: plan(
      ['tail', 'rail', 'nose'],
      [
        [0.055, 0, 0.2],
        [0.034, 0.166],
        [0.013, 0.321],
        [0, 0.485, 0.6],
        [0.07, 0.636],
        [0.1765, 0.8],
        [0.33, 0.947],
        [0.51, 1],
        [0.69, 0.926],
        [0.8235, 0.73],
        [0.935, 0.41],
        [1, 0.019, 0.6],
        [1, 0],
      ],
    ),
    rocker: { middle: 0.48, tail: 3.63, nose: 8.9 },
    foil: { middle: 0.5, tail: 0.74, nose: 0.8 },
    fall: [0.06, 0.2, 0.37],
    rail: RAIL_6040,
    edge: [37.2, 52.2],
  },
];
