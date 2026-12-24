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
  curveEvalInto,
  curvePoint,
  makeCurve,
  makeSurface,
  normalizeDomain,
  prepareInterpolation,
  refineKnots,
  reverseCurve,
  splitCurve,
  surfaceEvalGridInto,
  surfaceEvalInto,
  surfacePoint,
} from '@openshaper/geom';
import type {
  ClampedBasis,
  ClampedCurve,
  InterpolationSite,
  NurbsCurve,
  NurbsSurface,
} from '@openshaper/geom';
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
import { placeOf, Refused } from './refuse';

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 2 });

/** The average of three knots that control `i` stands at. */
const mean = (b: ClampedBasis, i: number): number =>
  (b.knots[i + 1]! + b.knots[i + 2]! + b.knots[i + 3]!) / 3;

/** Control `i` of the curve `4 t (1 - t)`: 0 at both ends of [0, 1] and 1 in the middle. */
function bow(b: ClampedBasis, i: number): number {
  const [p, q, r] = [b.knots[i + 1]!, b.knots[i + 2]!, b.knots[i + 3]!];
  return (4 * (p + q + r - p * q - p * r - q * r)) / 3;
}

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

/** Splines on `b` through values at `at`, with the value and the slope given at both ends. */
function withSlopes(b: ClampedBasis): {
  readonly at: readonly number[];
  solve(
    first: readonly [value: number, slope: number],
    values: readonly number[],
    last: readonly [value: number, slope: number],
  ): Float64Array;
} {
  const at = Array.from({ length: b.count - 4 }, (_, i) => mean(b, i + 2));
  const [a, e] = b.domain;
  const sites: InterpolationSite[] = [
    { t: a, order: 0 },
    { t: a, order: 1 },
    ...at.map((t) => ({ t, order: 0 as const })),
    { t: e, order: 1 },
    { t: e, order: 0 },
  ];
  const it = prepareInterpolation(b, sites);
  return { at, solve: (first, values, last) => it.solve([...first, ...values, last[1], last[0]]) };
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
  const nu = U.count;

  const ends = [endEdge(nose), endEdge(reverseCurve(tail))] as const;
  const ws = acrossKnots(ends, added.across);
  const W = clampedBasis(3, [0, 0, 0, ...ws, 1, 1, 1]);
  const nw = W.count;
  /** The column on the stringer. */
  const mid = (nw - 1) / 2;
  const [N, T] = [onKnots(ends[0], ws), onKnots(ends[1], ws)];
  const S = controlsOf(side);

  // the plan
  const P = new Float64Array(3 * nu * nw);
  const o = (i: number, j: number): number => 3 * (i * nw + j);
  const put = (i: number, j: number, x: number, y: number): void => {
    P.set([x, j === mid ? 0 : y], o(i, j));
    P.set([x, j === mid ? 0 : -y], o(i, nw - 1 - j));
  };
  /** How far control `j` of an end lies off the straight line across between its corners. */
  const off = (E: Float64Array, j: number, a: 0 | 1): number => {
    const w = mean(W, j);
    return E[3 * j + a]! - (1 - w) * E[a]! - w * E[3 * (nw - 1) + a]!;
  };
  const [xN, xT] = [nose.cw[0]!, tail.cw[4 * (tail.basis.count - 1)]!];
  /** How far each end's tip stands out from its corners along the board, or in; and how far in the end is eased. */
  const [outN, outT] = [xN - N[0]!, xT - T[0]!];
  const reach = (out: number): number =>
    Math.max(CURVES_LAYOUT.blend, CURVES_LAYOUT.ease * Math.abs(out));
  for (let i = 0; i < nu; i++) {
    const s = mean(U, i);
    // how much of each end's own shape is left here
    const n = 1 - ease(((s - sN) * length) / reach(outN));
    const t = 1 - ease(((sT - s) * length) / reach(outT));
    // what x still needs on the stringer to run evenly from tip to tip
    const even = xN + ((s - sN) / (sT - sN)) * (xT - xN);
    const rest = even - S[3 * i]! - n * outN - t * outT;
    for (let j = 0; j <= mid; j++) {
      if (i === 0) put(i, j, N[3 * j]!, N[3 * j + 1]!);
      else if (i === nu - 1) put(i, j, T[3 * j]!, T[3 * j + 1]!);
      else if (j === 0) put(i, j, S[3 * i]!, S[3 * i + 1]!);
      else
        put(
          i,
          j,
          S[3 * i]! + n * off(N, j, 0) + t * off(T, j, 0) + bow(W, j) * rest,
          (1 - 2 * mean(W, j)) * S[3 * i + 1]! + n * off(N, j, 1) + t * off(T, j, 1),
        );
    }
  }
  const plan = makeSurface({ u: U, v: W, points: P });

  // the edge's heights: the ring's
  const z = (i: number, j: number): number => P[o(i, j) + 2]!;
  const raise = (i: number, j: number, value: number): void => {
    P[o(i, j) + 2] = value;
    P[o(i, nw - 1 - j) + 2] = value;
  };
  for (let j = 0; j <= mid; j++) {
    raise(0, j, N[3 * j + 2]!);
    raise(nu - 1, j, T[3 * j + 2]!);
  }
  for (let i = 1; i < nu - 1; i++) raise(i, 0, S[3 * i + 2]!);

  // beside the edge: in the ring's tangent plane
  const d = new Float64Array(9);
  const r = new Float64Array(9);
  /** How the ring's tangent plane at s rises over the plan direction (dx, dy). */
  const rise = (s: number, dx: number, dy: number): number => {
    surfaceEvalInto(ring, s, vFoot, 1, r, 0, SCRATCH);
    const nx = r[4]! * r[8]! - r[5]! * r[7]!;
    const ny = r[5]! * r[6]! - r[3]! * r[8]!;
    const nz = r[3]! * r[7]! - r[4]! * r[6]!;
    return -(nx * dx + ny * dy) / nz;
  };
  const row = (i: number): ((w: number) => number) => {
    const c = makeCurve({
      dim: 1,
      basis: W,
      points: Float64Array.from({ length: nw }, (_, j) => z(i, j)),
    });
    const at = new Float64Array(1);
    return (w) => {
      curveEvalInto(c, w, 0, at, 0, SCRATCH);
      return at[0]!;
    };
  };
  const knotStep = (b: ClampedBasis, end: 0 | 1): number =>
    end === 0 ? b.knots[4]! - b.knots[3]! : b.knots[b.count]! - b.knots[b.count - 1]!;
  const hw = knotStep(W, 0);
  const alongU = withSlopes(U);
  const acrossW = withSlopes(W);
  /** The stations across on the plus half: they lie mirrored about the stringer. */
  const half = acrossW.at.slice(0, (acrossW.at.length + 1) / 2);
  /** A row's controls, from its edge's height and slope and its heights at the half's stations. */
  const acrossRow = (i: number, values: readonly number[]): void => {
    const slope = (3 / hw) * (z(i, 1) - z(i, 0));
    const all = [...values, ...values.slice(0, -1).reverse()];
    const c = acrossW.solve([z(i, 0), slope], all, [z(i, 0), -slope]);
    for (let j = 2; j <= mid; j++) raise(i, j, c[j]!);
  };
  const beside = Array.from({ length: nu - 2 }, (_, i) => mean(U, i + 1));
  const [a, b] = U.domain;
  const onEdge = prepareInterpolation(
    U,
    [a, ...beside, b].map((t) => ({ t, order: 0 })),
  );
  const edge = new Float64Array(3);
  const second = onEdge.solve([
    z(0, 1),
    ...beside.map((u) => {
      surfaceEvalInto(plan, u, 0, 1, d, 0, SCRATCH);
      curveEvalInto(side, u, 0, edge, 0, SCRATCH);
      return edge[2]! + (hw / 3) * rise(u, d[6]!, d[7]!);
    }),
    z(nu - 1, 1),
  ]);
  for (let i = 1; i < nu - 1; i++) raise(i, 1, second[i]!);
  for (const end of [0, 1] as const) {
    const [i0, i1, u] = end === 0 ? [0, 1, sN] : [nu - 1, nu - 2, sT];
    const h = end === 0 ? knotStep(U, 0) : -knotStep(U, 1);
    const at = row(i0);
    acrossRow(
      i1,
      half.map((w) => {
        surfaceEvalInto(plan, u, w, 1, d, 0, SCRATCH);
        const s = end === 0 ? sN * (1 - 2 * w) : sT + 2 * (1 - sT) * w;
        return at(w) + (h / 3) * rise(s, d[3]!, d[4]!);
      }),
    );
  }

  // inside: the exact heights where the stations cross, first along the board and then across it
  const crossings = new Float64Array(3 * alongU.at.length * half.length);
  surfaceEvalGridInto(
    plan,
    Float64Array.from(alongU.at),
    Float64Array.from(half),
    0,
    crossings,
    SCRATCH,
  );
  const [first, afterFirst, beforeLast, last] = [row(0), row(1), row(nu - 2), row(nu - 1)];
  const [hN, hT] = [knotStep(U, 0), knotStep(U, 1)];
  const lines = half.map((w, k) => {
    const [n0, n1, t1, t0] = [first(w), afterFirst(w), beforeLast(w), last(w)];
    return alongU.solve(
      [n0, (3 / hN) * (n1 - n0)],
      alongU.at.map((_, i) => {
        const at = 3 * (i * half.length + k);
        height(crossings[at]!, crossings[at + 1]!, d);
        return d[0]!;
      }),
      [t0, (3 / hT) * (t0 - t1)],
    );
  });
  for (let i = 2; i < nu - 2; i++)
    acrossRow(
      i,
      lines.map((c) => c[i]!),
    );
  return { which, surface: makeSurface({ u: U, v: W, points: P }), sN, sT, vFoot };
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
