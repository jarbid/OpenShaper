// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rung 2b-1 (docs/design/clean-ends-spec.md 10.4 and 10.6): where a plan point lies against the two rails. Reading only.
 * - `outlineOf`: the plan distance from a point to the plus half outline (segment projection) and the nearest outline point.
 * - `ringRails`: the clean ring's band and tuck at an outline point (its yielded authored widths at the samples,
 *   `rr.pb.today.laws`, the numbers the ring's laws are fitted to).
 * - `todayRails`: today's trim mesh's band and tuck there (`lawsFromKeys` over the raw rail keys with the engine's limiter,
 *   on the loop that built the rays, `clean-run.ts` `raysOf`): `deckWidth` and `tuckWidth` at the nearest loop sample.
 * - `reservedOf`: the owner-reserved features of the bottom (spec 4), as a label for a sample that must not mark a span.
 */
import { TRIM } from '../../params';
import { railsAlong } from '../../trim/keys';
import { lawsFromKeys } from '../../trim/rails';
import { buildLoop } from '../../trim/loop';
import { loopDefOf } from '../../trim/outline';
import { MESH, widthAt } from './clean-run';
import type { BoardRun } from './clean-run';
import { stationRange } from './clean-fillfirst2-rows';

/** Plan points read from the authored side (spec 4 (b)): each station's line across the fill, and the end strips on a grid (moved here from rung 2a's test, unchanged). */
export function authoredPointsOf(run: BoardRun): [number, number][] {
  const [, x1] = stationRange(run);
  const out: [number, number][] = [];
  const across = (x: number, n: number): void => {
    const wd = widthAt(run.rr.half.dense, x);
    for (let k = 0; k <= n; k++) out.push([x, ((wd - 0.1) * k) / n]);
  };
  for (const s of run.board.stations) across(s.x, 120);
  for (let x = 0.3; x <= 3; x += 0.05) across(x, 60);
  for (let x = x1 - 1; x <= run.to; x += 0.1) across(x, 60);
  return out;
}

export interface Near {
  /** Plan distance to the outline (cm), the nearest outline point and the index of the segment's first vertex. */
  readonly d: number;
  readonly ox: number;
  readonly oy: number;
}

/** The nearest point of the plus half outline (a polyline), among the vertices with x <= `xmax` (the tail window). */
export function outlineOf(run: BoardRun, xmax = Infinity): (x: number, y: number) => Near {
  const D = run.rr.half.dense;
  const idx: number[] = [];
  for (let j = 0; j + 1 < D.x.length; j++) if (Math.min(D.x[j]!, D.x[j + 1]!) <= xmax) idx.push(j);
  return (x, y) => {
    let best = { d: Infinity, ox: NaN, oy: NaN };
    for (const j of idx) {
      const [ax, ay, bx, by] = [D.x[j]!, D.y[j]!, D.x[j + 1]!, D.y[j + 1]!];
      const [dx, dy] = [bx - ax, by - ay];
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2));
      const [px, py] = [ax + t * dx, ay + t * dy];
      const d = Math.hypot(x - px, y - py);
      if (d < best.d) best = { d, ox: px, oy: py };
    }
    return best;
  };
}

export interface Rails {
  readonly band: number;
  readonly tuck: number;
}

/** The value of `pick` at the sample of (xs, ys) nearest to (ox, oy), among samples with x <= xmax. */
function nearestOf(
  xs: ArrayLike<number>,
  ys: ArrayLike<number>,
  xmax: number,
  pick: (i: number) => Rails,
): (ox: number, oy: number) => Rails {
  const idx: number[] = [];
  for (let i = 0; i < xs.length; i++) if (xs[i]! <= xmax && ys[i]! >= 0) idx.push(i);
  return (ox, oy) => {
    let [bi, bd] = [idx[0]!, Infinity];
    for (const i of idx) {
      const d = (xs[i]! - ox) ** 2 + (ys[i]! - oy) ** 2;
      if (d < bd) [bi, bd] = [i, d];
    }
    return pick(bi);
  };
}

/** The clean ring's yielded band and tuck at an outline point. */
export function ringRails(run: BoardRun, xmax = Infinity): (ox: number, oy: number) => Rails {
  const t = run.rr.pb.today;
  return nearestOf(t.ox, t.oy, xmax, (i) => ({ band: t.laws.band[i]!, tuck: t.laws.tuck[i]! }));
}

/** Today's trim mesh's band and tuck at an outline point (the loop and rail laws that built `run.rays()`). */
export function todayRails(run: BoardRun, xmax = Infinity): (ox: number, oy: number) => Rails {
  const board = run.board;
  const plus = railsAlong(board.rails.plus);
  const minus = board.rails.minus !== undefined ? railsAlong(board.rails.minus) : plus;
  const l = buildLoop(loopDefOf(board.outline, board.corners), {
    spacingMax: TRIM.spacingMax / MESH,
  });
  const laws = lawsFromKeys(l, plus, minus);
  return nearestOf(l.x, l.y, xmax, (i) => ({ band: laws.deckWidth[i]!, tuck: laws.tuckWidth[i]! }));
}

/** The width (cm) of the bottom's authored strip by the tuck foot (spec 4; STATE: the owner's call whether it is copied). */
export const TUCK_STRIP = 0.15;

/**
 * The owner-reserved features of the BOTTOM (spec 4): the stringer vee (the samples of the W span that touches the stringer: the
 * smooth stringer removes the authored crease) and the tuck-foot strip (the plan distance from the foot, 0 to TUCK_STRIP cm).
 * The deck has none. A labelled sample does not mark a span; its residual is printed with its place.
 */
export function reservedOf(
  run: BoardRun,
  which: 'deck' | 'bottom',
  xmax: number,
): (x: number, y: number, stringerSpan: boolean) => string | null {
  if (which === 'deck') return () => null;
  const [near, ring] = [outlineOf(run, xmax + 5), ringRails(run, xmax + 5)];
  return (x, y, stringerSpan) => {
    if (stringerSpan) return 'stringer vee';
    if (x > xmax) return null;
    const n = near(x, y);
    const foot = ring(n.ox, n.oy).tuck;
    return n.d - foot <= TUCK_STRIP ? 'tuck-foot strip' : null;
  };
}
