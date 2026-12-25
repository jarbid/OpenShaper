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
  controlPointsInto,
  createScratch,
  curvePoint,
  makeCurve,
  makeSurface,
  normalizeDomain,
  refineKnots,
  reverseCurve,
  splitCurve,
  surfaceEvalGridInto,
  surfacePoint,
} from '@openshaper/geom';
import type { ClampedBasis, ClampedCurve, NurbsCurve, NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET, CURVES_BUDGET, CURVES_LAYOUT } from '../clean/budget';
import { panelCorners } from '../clean/corners';
import type { PanelOnRing } from '../clean/finish';
import { seamSamples } from '../clean/seam';
import { breaksOf, ease } from './curve';
import type { HeightAt, PanelName } from './heights';
import { addedOf, halve, jointsOf, placeAt, sameKnot, shareAt, spansOf } from './knots';
import type { PanelKnots } from './knots';
import { xAt } from './outline';
import type { Plan } from './outline';
import { besideSide, heightsBetween, mean, planBetween, riseOn, splinesOn } from './patch';
import type { Net, PlanRow, Rise, Splines } from './patch';
import { placeOf, Refused } from './refuse';

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 2 });

function controlsOf(c: NurbsCurve<3>): Float64Array {
  const out = new Float64Array(3 * c.basis.count);
  controlPointsInto(c, out);
  return out;
}

/**
 * One end of the panel's edge as one curve on w in [0, 1]: from its corner on the plus side to the stringer and on
 * to the mirrored corner. `half` is the ring's edge from the stringer out to the corner. The ring is level (x, z)
 * and straight (y) at the stringer, so the two halves meet there in one knot with continuous curvature.
 */
function endEdge(half: ClampedCurve<3>): ClampedCurve<3> {
  const c = normalizeDomain(half);
  const p = controlsOf(c);
  const k = breaksOf(c.basis);
  const n = c.basis.count;
  const out = Array.from({ length: n - 2 }, (_, i) => [...p.subarray(3 * (i + 2), 3 * (i + 3))]);
  // the control on the stringer: the first piece's, read between its first knot and that knot's mirror
  const r = k[1]! / (k[2] ?? k[1]!);
  const on = (a: number): number => p[3 + a]! - r * (p[6 + a]! - p[3 + a]!);
  const inner = k.slice(1, -1);
  return makeCurve({
    dim: 3,
    basis: clampedBasis(3, [
      ...[0, 0, 0, 0],
      ...[...inner].reverse().map((q) => 0.5 * (1 - q)),
      0.5,
      ...inner.map((q) => 0.5 * (1 + q)),
      ...[1, 1, 1, 1],
    ]),
    points: [
      ...[...out].reverse(),
      [on(0), 0, on(2)],
      ...out.map(([x, y, z]) => [x!, -y!, z!]),
    ].flat(),
  });
}

/** The knots across, 0 and 1 included: both ends' own, then the added ones where none is there already. */
function acrossKnots(ends: readonly ClampedCurve<3>[], added: readonly number[]): number[] {
  const half = [0, 0.5];
  for (const w of [...ends.flatMap((c) => breaksOf(c.basis)), ...added])
    if (w < 0.5 && sameKnot(half, w) === undefined) half.push(w);
  half.sort((a, b) => a - b);
  return [
    ...half,
    ...half
      .slice(0, -1)
      .reverse()
      .map((w) => 1 - w),
  ];
}

/** An end's controls on the knots `ws`, its own among them to rounding. */
function onKnots(c: ClampedCurve<3>, ws: readonly number[]): Float64Array {
  const nearest = (k: number): number =>
    ws.reduce((m, w) => (Math.abs(w - k) < Math.abs(m - k) ? w : m));
  const knots = Array.from(c.basis.knots, nearest);
  const own = new Set(knots);
  const same = makeCurve({ dim: 3, basis: clampedBasis(3, knots), points: controlsOf(c) });
  const more = ws.filter((w) => !own.has(w));
  return controlsOf(more.length > 0 ? refineKnots(same, more) : same);
}

/**
 * Splines across a net whose second half is the mirror of its first: through values on that half alone, the last of
 * them on the stringer.
 */
function evenAcross(b: ClampedBasis): Splines {
  const { at, solve } = splinesOn(b);
  return {
    at: at.slice(0, (at.length + 1) / 2),
    solve([on, slope], values) {
      const c = solve([on, slope], [...values, ...values.slice(0, -1).reverse()], [on, -slope]);
      for (let j = 0; j < c.length / 2; j++) c[c.length - 1 - j] = c[j]!;
      return c;
    },
  };
}

/** Makes the second half of a net the mirror of its first, control by control, and puts its middle on the stringer. */
function mirror({ v, points }: Net): void {
  const last = v.count - 1;
  for (let row = 0; row < points.length; row += 3 * v.count)
    for (let j = 0; 2 * j <= last; j++) {
      const [a, b] = [row + 3 * j, row + 3 * (last - j)];
      points[b] = points[a]!;
      points[b + 1] = a === b ? 0 : -points[a + 1]!;
      points[b + 2] = points[a + 2]!;
    }
}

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

  const ends = [endEdge(nose), endEdge(reverseCurve(tail))] as const;
  const ws = acrossKnots(ends, added.across);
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
  const net = planBetween(U, W, [S, S.map((q, k) => (k % 3 === 1 ? -q : q))], [N, T], rows);
  /** How the ring's tangent plane rises beside the panel's edge. */
  const rise: Rise = (s, dx, dy) => riseOn(ring, s, vFoot, dx, dy);
  besideSide(net, 0, rise);
  mirror(net);
  heightsBetween(
    net,
    height,
    [
      (w, dx, dy) => rise(sN * (1 - 2 * w), dx, dy),
      (w, dx, dy) => rise(sT + 2 * (1 - sT) * w, dx, dy),
    ],
    evenAcross(W),
  );
  return { which, surface: makeSurface(net), sN, sT, vFoot };
}

/** Where a panel is off the exact heights, or its join is off the ring's slope, by more than the budget. */
interface Asked {
  /** The most it is off the exact heights, square to itself, cm. */
  readonly miss: number;
  /** The spans that ask to be halved, along the board and across it. */
  readonly along: Set<number>;
  readonly across: Set<number>;
}

function askedBy(ring: NurbsSurface, p: PanelOnRing, height: HeightAt): Asked {
  const us = breaksOf(p.surface.u as ClampedBasis);
  const ws = breaksOf(p.surface.v as ClampedBasis).filter((w) => w <= 0.5);
  const withMiddles = (k: readonly number[]): Float64Array =>
    Float64Array.from({ length: 2 * k.length - 1 }, (_, i) =>
      i % 2 === 0 ? k[i / 2]! : 0.5 * (k[(i - 1) / 2]! + k[(i + 1) / 2]!),
    );
  const [U, W] = [withMiddles(us), withMiddles(ws)];
  const grid = new Float64Array(9 * U.length * W.length);
  surfaceEvalGridInto(p.surface, U, W, 1, grid, SCRATCH);
  const h = new Float64Array(3);
  const n = W.length;
  /** How far the panel is off, square to itself and with its sign, inside its edge. The edge is the ring's own. */
  const off = new Float64Array(U.length * n);
  let miss = 0;
  for (let i = 1; i < U.length - 1; i++)
    for (let j = 1; j < n; j++) {
      const o = 9 * (i * n + j);
      const d = grid.subarray(o, o + 9);
      const nx = d[4]! * d[8]! - d[5]! * d[7]!;
      const ny = d[5]! * d[6]! - d[3]! * d[8]!;
      const nz = d[3]! * d[7]! - d[4]! * d[6]!;
      height(d[0]!, d[1]!, h);
      const by = ((d[2]! - h[0]!) * Math.abs(nz)) / Math.hypot(nx, ny, nz);
      off[i * n + j] = by;
      miss = Math.max(miss, Math.abs(by));
    }
  /** Past the stringer it is the mirror. */
  const offAt = (i: number, j: number): number => off[i * n + (j < n ? j : 2 * n - 2 - j)]!;
  /** The most it changes from place (i, j) to the next one either way: along the board, or across it. */
  const turn = (i: number, j: number, di: 0 | 1): number =>
    Math.max(...[-1, 1].map((k) => Math.abs(offAt(i, j) - offAt(i + di * k, j + (1 - di) * k))));
  /** The span that place i is the middle of, or the wider of the two that meet there. */
  const spanOf = (t: Float64Array, i: number): number => {
    if (i % 2 === 1) return (i - 1) / 2;
    return i + 2 < t.length && t[i + 2]! - t[i]! > t[i]! - t[i - 2]! ? i / 2 : i / 2 - 1;
  };
  const along = new Set<number>();
  const across = new Set<number>();
  // it goes through the exact heights at the stations both ways, so where the spans of one direction are too wide it
  // goes up and down in that direction, and in the other it hardly changes
  for (let i = 1; i < U.length - 1; i++)
    for (let j = 1; j < n; j++) {
      if (Math.abs(offAt(i, j)) <= CURVES_BUDGET.panel) continue;
      if (turn(i, j, 1) >= turn(i, j, 0)) along.add(spanOf(U, i));
      else across.add(spanOf(W, j));
    }
  const spanAt = (k: readonly number[], t: number): number => {
    let i = 0;
    while (i + 2 < k.length && t >= k[i + 1]!) i++;
    return i;
  };
  for (const { s, degrees } of seamSamples(ring, p)) {
    if (degrees <= CLEAN_BUDGET.g1Degrees) continue;
    if (s > p.sN && s < p.sT) along.add(spanAt(us, s));
    else across.add(spanAt(ws, s < p.sN ? 0.5 * (1 - s / p.sN) : (0.5 * (s - p.sT)) / (1 - p.sT)));
  }
  return { miss, along, across };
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
