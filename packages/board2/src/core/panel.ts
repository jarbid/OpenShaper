// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck and the bottom: each one surface on the ring's own edge, through the exact heights of the stored
 * curves (docs/design/core-design.md, 3.1).
 *
 * Along it u is the outline's share s, between the panel's two corners (clean/corners.ts). Across it w runs from
 * the rail on the plus side (0) over the stringer (1/2) to the other rail (1). Its four edges are the ring's edge
 * itself: the two sides, and at each end the piece from one corner round the tip to the other.
 *
 * In plan it is that edge spread evenly across the board, eased into the two ends, and it runs evenly along the
 * stringer: there its height is then the stored curve almost to rounding, with no ripple of its own. The height is
 * a cubic spline both ways, through the exact heights where the two directions' stations cross. The controls beside
 * the edge put it in the ring's tangent plane there.
 *
 * The board is symmetric, so one half is worked out and the other is its mirror, control by control.
 */
import {
  boundaryCurve,
  clampedBasis,
  curvePoint,
  refineKnots,
  reverseCurve,
  splitCurve,
  surfacePoint,
} from '@openshaper/geom';
import type { ClampedBasis, ClampedCurve, NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET, CURVES_LAYOUT } from '../clean/budget';
import { panelCorners } from '../clean/corners';
import type { PanelOnRing } from '../clean/finish';
import { seamSamples } from '../clean/seam';
import { breaksOf, ease } from './curve';
import type { HeightAt, PanelName } from './heights';
import { addedOf, halve, jointsOf, placeAt, sameKnot, shareAt, spansOf } from './knots';
import type { PanelKnots } from './knots';
import { xAt } from './outline';
import type { Plan } from './outline';
import {
  acrossKnots,
  controlsOf,
  mean,
  offOf,
  onKnots,
  overStringer,
  riseOn,
  spanAt,
  surfaceBetween,
} from './patch';
import type { Asked, PlanRow, Rise } from './patch';
import { placeOf, Refused } from './refuse';

/** The knots a panel has beyond the ring's own: `along` as shares of the half outline here. */
export interface AddedKnots {
  readonly along: readonly number[];
  readonly across: readonly number[];
}

/** The deck or the bottom on `ring`; `length` is the half outline's, cm. */
export function panelOn(
  ring: NurbsSurface,
  which: PanelName,
  height: HeightAt,
  length: number,
  added: AddedKnots,
): PanelOnRing {
  const vFoot = which === 'deck' ? 1 : 3;
  const foot = boundaryCurve(ring, which === 'deck' ? 'v0' : 'v1') as ClampedCurve<3>;
  const own = breaksOf(foot.basis);
  const [sN, sT] = panelCorners(ring, vFoot).map((s) => sameKnot(own, s) ?? s) as [number, number];
  if (!(sN > 0 && sN < sT && sT < 1)) {
    const end = sN > 0 ? 'tail' : 'nose';
    const { x } = curvePoint(foot, sN > 0 ? 1 : 0);
    throw new Refused(
      'folded',
      `The ${which} comes to a point at the ${end}. The radius there is too small for the rail.`,
      x,
    );
  }
  const [nose, rest] = splitCurve(foot, sN);
  const [between, tail] = splitCurve(rest, sT);
  const along = added.along.filter((s) => s > sN && s < sT);
  const side = along.length > 0 ? refineKnots(between, along) : between;
  const U = side.basis;

  const ends = [overStringer(nose), overStringer(reverseCurve(tail))] as const;
  const ws = acrossKnots(ends, added.across, true);
  const W = clampedBasis(3, [0, 0, 0, ...ws, 1, 1, 1]);
  const [N, T] = [onKnots(ends[0], ws), onKnots(ends[1], ws)];
  const S = controlsOf(side);

  const [xN, xT] = [nose.cw[0]!, tail.cw[4 * (tail.basis.count - 1)]!];
  /** How far each end's tip stands out from its corners along the board, or in; and how far in the end is eased. */
  const [outN, outT] = [xN - N[0]!, xT - T[0]!];
  const reach = (out: number): number =>
    Math.max(CURVES_LAYOUT.blend, CURVES_LAYOUT.ease * Math.abs(out));
  const rows = Array.from({ length: U.count }, (_, i): PlanRow => {
    const s = mean(U, i);
    const n = 1 - ease(((s - sN) * length) / reach(outN));
    const t = 1 - ease(((sT - s) * length) / reach(outT));
    // what x still needs on the stringer to run evenly from tip to tip
    const even = xN + ((s - sN) / (sT - sN)) * (xT - xN);
    return { left: [n, t], bow: [even - S[3 * i]! - n * outN - t * outT, 0] };
  });
  /** How the ring's tangent plane rises beside the panel's edge. */
  const rise: Rise = (s, dx, dy) => riseOn(ring, s, vFoot, dx, dy);
  const surface = surfaceBetween(
    U,
    W,
    [{ points: S, rise }],
    [
      { points: N, rise: (w, dx, dy) => rise(sN * (1 - 2 * w), dx, dy) },
      { points: T, rise: (w, dx, dy) => rise(sT + 2 * (1 - sT) * w, dx, dy) },
    ],
    rows,
    height,
  );
  return { which, surface, sN, sT, vFoot };
}

/** Where a panel is off the exact heights, or its join is off the ring's slope, by more than the budget. */
function askedBy(ring: NurbsSurface, p: PanelOnRing, height: HeightAt): Asked {
  const asked = offOf(p.surface, height, [false, false], true);
  const us = breaksOf(p.surface.u as ClampedBasis);
  const ws = breaksOf(p.surface.v as ClampedBasis).filter((w) => w <= 0.5);
  for (const { s, degrees } of seamSamples(ring, p)) {
    if (degrees <= CLEAN_BUDGET.g1Degrees) continue;
    if (s > p.sN && s < p.sT) asked.along.add(spanAt(us, s));
    else
      asked.across.add(
        spanAt(ws, s < p.sN ? 0.5 * (1 - s / p.sN) : (0.5 * (s - p.sT)) / (1 - p.sT)),
      );
  }
  return asked;
}

export interface ChosenPanel {
  readonly panel: PanelOnRing;
  readonly knots: PanelKnots;
  /** The most it is off the exact heights, cm. */
  readonly miss: number;
}

/** A panel with the ring's knots and even rows across, and more knots wherever it is off by more than the budget. */
export function choosePanel(
  ring: { readonly band: NurbsSurface; readonly knots: readonly number[] },
  which: PanelName,
  height: HeightAt,
  plan: Plan,
): ChosenPanel {
  const even = Array.from(
    { length: CURVES_LAYOUT.rows - 1 },
    (_, k) => (k + 1) / (2 * CURVES_LAYOUT.rows),
  );
  const joints = jointsOf(plan);
  const make = (along: readonly number[], across: readonly number[]): PanelOnRing =>
    panelOn(ring.band, which, height, plan.length, {
      along: along.map((c) => shareAt(joints, c)),
      across,
    });
  let panel = make([], even);
  const { sN, sT } = panel;
  let rows = spansOf([
    placeAt(joints, sN),
    ...ring.knots.filter((c) => shareAt(joints, c) > sN && shareAt(joints, c) < sT),
    placeAt(joints, sT),
  ]);
  let columns = spansOf(
    breaksOf(panel.surface.v as ClampedBasis).filter((w) => w <= 0.5),
    even,
  );
  const stuck = (x: number): Refused =>
    new Refused(
      'detail',
      `The ${which} changes too suddenly ${placeOf(x)}. Spread the change over a longer stretch.`,
      x,
    );
  for (;;) {
    const { miss, along, across } = askedBy(ring.band, panel, height);
    const knots = { along: addedOf(rows), across: addedOf(columns) };
    if (along.size === 0 && across.size === 0) return { panel, knots, miss };
    rows = halve(rows, along, (c) => stuck(xAt(plan, shareAt(joints, c))));
    columns = halve(columns, across, (w) => stuck(surfacePoint(panel.surface, sT, w).x));
    panel = make(addedOf(rows), addedOf(columns));
  }
}
