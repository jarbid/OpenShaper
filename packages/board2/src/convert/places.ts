// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where to put a curve's points: the fewest places that keep it, and of those the ones that stand widest apart, since a
 * point needs room to be taken hold of (docs/design/old-boards.md, 4).
 */

export interface Search {
  /** How far off the curves are with points at these places, 0 to 1, both ends among them. */
  readonly miss: (places: readonly number[]) => number;
  /** How near they have to be. */
  readonly kept: number;
  /** The least room between two points, and the most points. */
  readonly apart: number;
  readonly most: number;
  /** A place there has to be a point at. */
  readonly fixed?: number;
}

/** Places are moved in steps from the first to the last of these, each half of the one before. */
const [LONGEST, SHORTEST] = [0.08, 0.004];

const round = (v: number): number => Number(v.toFixed(4));

/** Found by moving one at a time from even places. With no such places it gives the best of the most there may be. */
export function fewest({ miss, kept, apart, most, fixed }: Search): readonly number[] {
  const room = (p: readonly number[]): number => Math.min(...p.slice(1).map((v, i) => v - p[i]!));
  let last: readonly number[] = [];
  for (let count = fixed === undefined ? 2 : 3; count <= most; count++) {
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
      for (let step = LONGEST; step > SHORTEST; step /= 2)
        for (let moved = true; moved; ) {
          moved = false;
          for (let i = 1; i < count - 1; i++)
            for (const by of i === held ? [] : [-step, step]) {
              const q = p.map((v, k) => (k === i ? round(v + by) : v));
              const s = room(q) >= apart ? score(q) : Infinity;
              if (s < best) [p, best, moved] = [q, s, true];
            }
        }
      return best;
    };
    const best = search(miss);
    last = p;
    if (best > kept) continue;
    // the sum of 1/gap, so that a move that widens one of several narrow gaps counts
    search((q) =>
      miss(q) <= kept ? q.slice(1).reduce((sum, v, i) => sum + 1 / (v - q[i]!), 0) : Infinity,
    );
    return p;
  }
  return last;
}
