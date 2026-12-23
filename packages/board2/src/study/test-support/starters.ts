// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: how the boards of `starters/boards.json` were made, once, from the gallery's (docs/design/core-design.md, 5).
 * The rocker and the deck get few points, at places they share, so that a rocker that takes the deck along keeps the
 * thickness everywhere. Every point lies on the gallery board's own curve; only the places are searched for.
 */
import { alongBoard, readerOf } from '../../core/curve';
import type { CurvePoints, CurvesBoard } from '../../core/types';
import type { RailsBoard } from '../../trim/board';
import { studyBoard } from './boards';
import { curvesFrom } from './curves-convert';

/** The gallery's board, its name in the app, and where its usual hard tail ends and is gone, cm (`rails.ts` presets). */
export const STARTED_FROM = [
  { name: 'Shortboard', gallery: 'shortboard', edge: [40, 55] },
  { name: 'Funboard', gallery: 'funboard', edge: [41.7, 56.7] },
  { name: 'Longboard', gallery: 'longboard', edge: [45.8, 60.8] },
  { name: 'Swallow shortboard', gallery: 'swallow-shortboard', edge: [40, 55] },
  { name: 'Fish shortboard', gallery: 'fish-shortboard', edge: [37.2, 52.2] },
] as const;

/** The rocker and the deck get this many points, or up to the most where fewer do not keep both this near, cm. */
const POINTS = 7;
const MOST = 9;
const NEAR = 0.1;
/** The least room between two points, as a share of the length. */
const APART = 0.03;
/** The other curves are kept this near the gallery's, cm. */
const KEPT = 0.06;
/** Places at which a curve is compared, and how many first guesses the search starts from. */
const ALONG = 600;
const STARTS = 14;

/** The gallery's board without what the engine cannot do yet: bottom features, and hard edges as angles. */
export const plainGallery = (name: string): RailsBoard => {
  const b = studyBoard(name);
  return {
    ...b,
    features: [],
    rails: {
      plus: b.rails.plus.map((k) => ({ ...k, rail: { ...k.rail, deckEdge: 0, bottomEdge: 0 } })),
    },
  };
};

/** The places at which points on both curves keep both nearest, by moving one at a time from several guesses. */
function placesFor(curves: readonly CurvePoints[], length: number, count = POINTS): number[] {
  const X = Array.from({ length: ALONG + 1 }, (_, i) => (length * i) / ALONG);
  const d = new Float64Array(3);
  const all = (points: CurvePoints): number[] => {
    const read = readerOf(alongBoard(points, length));
    return X.map((x) => (read(x, d), d[0]!));
  };
  const own = curves.map((c) => ({ read: readerOf(alongBoard(c, length)), values: all(c) }));
  const miss = (places: readonly number[]): number =>
    Math.max(
      ...own.map(({ read, values }) =>
        all(places.map((p) => (read(p * length, d), [p, d[0]!] as const))).reduce(
          (most, v, i) => Math.max(most, Math.abs(v - values[i]!)),
          0,
        ),
      ),
    );
  let seed = 7;
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const clear = (p: readonly number[]): boolean =>
    p.every((q, i) => i === 0 || q - p[i - 1]! >= APART);
  let [found, least]: [number[], number] = [[], Infinity];
  for (let s = 0; s < STARTS; s++) {
    let p: number[];
    do {
      const inner = Array.from({ length: count - 2 }, random).sort((a, b) => a - b);
      p = [0, ...inner, 1];
    } while (!clear(p));
    let best = miss(p);
    for (let step = 0.08; step > 0.002; step /= 2) {
      for (let moved = true; moved; ) {
        moved = false;
        for (let i = 1; i < count - 1; i++) {
          for (const by of [-step, step]) {
            const q = p.map((v, k) => (k === i ? v + by : v));
            const m = clear(q) ? miss(q) : Infinity;
            if (m < best) [p, best, moved] = [q, m, true];
          }
        }
      }
    }
    if (best < least) [found, least] = [p, best];
  }
  return least <= NEAR || count === MOST ? found : placesFor(curves, length, count + 1);
}

const round = (v: number, to: number): number => Number(v.toFixed(to));

/** A gallery board as a starting board: few points, and the usual hard tail. */
export function starterFrom({
  gallery,
  edge,
}: Pick<(typeof STARTED_FROM)[number], 'gallery' | 'edge'>): CurvesBoard {
  const board = plainGallery(gallery);
  const b = curvesFrom(board, KEPT);
  const exact = curvesFrom(board, KEPT / 10);
  const { length } = b;
  const places = placesFor([exact.rocker, exact.deck], length).map((p) => round(p, 3));
  const d = new Float64Array(3);
  const on = (c: CurvePoints): CurvePoints => {
    const read = readerOf(alongBoard(c, length));
    return places.map((p) => (read(p * length, d), [p, round(d[0]!, 3)] as const));
  };
  const near = (c: CurvePoints): CurvePoints =>
    c.map(([at, v]) => [round(at, 5), round(v, 4)] as const);
  const { rail } = b;
  return {
    ...b,
    outline: {
      ...b.outline,
      points: b.outline.points.map((p) => ({ ...p, at: round(p.at, 6), out: round(p.out, 4) })),
    },
    rocker: on(exact.rocker),
    deck: on(exact.deck),
    deckLines: b.deckLines.map((l) => ({ ...l, points: near(l.points) })),
    bottomLines: b.bottomLines.map((l) => ({ ...l, points: near(l.points) })),
    rail: {
      band: near(rail.band),
      hardness: near(rail.hardness),
      tuck: near(rail.tuck),
      tuckShape: near(rail.tuckShape),
      apex: near(rail.apex),
    },
    edges: [
      {
        seam: 'bottom',
        hard: 1,
        places: [0, 0, round(edge[0] / length, 5), round(edge[1] / length, 5)],
      },
    ],
  };
}
