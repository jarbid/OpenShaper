// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck and the bottom: each one surface on the ring's own edge, through the exact heights of the stored
 * curves (docs/design/core-design.md, 3.1).
 *
 * Along it u is the left outline's share s, between the panel's two corners (clean/corners.ts). Across it w runs from
 * the left rail (0) over the stringer to the right one (1). Its four edges are the ring's edge itself: the two sides,
 * and at each end the piece from one corner round the tip to the other.
 *
 * In plan it is that edge spread evenly across the board, eased into the two ends, and it runs evenly along the
 * stringer: there its height is then the stored curve almost to rounding, with no ripple of its own. The height is
 * a cubic spline both ways, through the exact heights where the two directions' stations cross. The controls beside
 * the edge put it in the ring's tangent plane there.
 *
 * On equal sides one half is worked out, and the other is its mirror, control by control. Where they differ
 * (docs/design/core-two-sides.md, 3.5) the right side's s runs evenly beside the left's, and w along an end is the share
 * of the end's own length, so that the stringer need not be in its middle.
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
import { footOf, seamSamples } from '../clean/seam';
import { breaksOf, ease } from './curve';
import type { HeightAt, PanelName } from './heights';
import { addedOf, halve, jointsOf, placeAt, sameKnot, shareAt, spansOf } from './knots';
import type { PanelKnots } from './knots';
import { xAt } from './outline';
import type { Plan } from './outline';
import { besideSide, heightsBetween, mean, planBetween, riseOn, splinesOn } from './patch';
import type { Edges, Net, PlanRow, Rise, Splines } from './patch';
import { placeOf, Refused } from './refuse';

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 2 });

function controlsOf(c: NurbsCurve<3>): Float64Array {
  const out = new Float64Array(3 * c.basis.count);
  controlPointsInto(c, out);
  return out;
}

/** A half of the ring, and how long its outline is, cm. */
export interface HalfRing {
  readonly band: NurbsSurface;
  readonly length: number;
}

const V_FOOT: Readonly<Record<PanelName, number>> = { deck: 1, bottom: 3 };

/** A panel's edge on a half of the ring, cut at the panel's two corners. The two ends run from the stringer outward. */
interface Foot {
  readonly sN: number;
  readonly sT: number;
  readonly nose: ClampedCurve<3>;
  readonly side: ClampedCurve<3>;
  readonly tail: ClampedCurve<3>;
}

/** `keeps`: as {@link panelCorners} has it. */
function footOn(ring: NurbsSurface, which: PanelName, keeps: number): Foot {
  const foot = boundaryCurve(ring, which === 'deck' ? 'v0' : 'v1') as ClampedCurve<3>;
  const own = breaksOf(foot.basis);
  const corners = panelCorners(ring, V_FOOT[which], keeps);
  const [sN, sT] = corners.map((s) => sameKnot(own, s) ?? s) as [number, number];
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
  const [side, tail] = splitCurve(rest, sT);
  return { sN, sT, nose, side, tail: reverseCurve(tail) };
}

/** A curve with its knots spread evenly over [from, to]. */
function movedTo(c: ClampedCurve<3>, from: number, to: number): ClampedCurve<3> {
  const [a, b] = c.basis.domain;
  const at = (k: number): number => (k === b ? to : from + ((k - a) / (b - a)) * (to - from));
  const basis = clampedBasis(3, Array.from(c.basis.knots, at));
  return makeCurve({ dim: 3, basis, points: controlsOf(c) });
}

/** One end of a panel's edge. */
interface PanelEnd {
  /** From the left corner (w = 0) over the stringer to the right one (1). */
  readonly edge: ClampedCurve<3>;
  /** Where the stringer is on it. */
  readonly stringer: number;
  /** Its middle (w = 1/2) in plan. */
  readonly middle: readonly [x: number, y: number];
}

/**
 * Two halves' edges as one curve. Each runs from the stringer out to its corner, `cm` long along the outline, and has
 * its y outward. They carry on into each other on the stringer (meeting.ts), so they meet there in one knot with
 * continuous curvature.
 */
function endOf(
  halves: readonly [ClampedCurve<3>, ClampedCurve<3>],
  cm: readonly [number, number],
): PanelEnd {
  const own = halves.map((c) => {
    const half = normalizeDomain(c);
    return { p: controlsOf(half), k: breaksOf(half.basis) };
  });
  const stringer = cm[0] / (cm[0] + cm[1]);
  /** The control on the stringer as one half has it: read between its first knot and the other half's. */
  const on = (from: 0 | 1, a: number): number => {
    const { p, k } = own[from]!;
    const r = (own[1 - from]!.k[1]! / (k[2] ?? k[1]!)) * (cm[1 - from]! / cm[from]);
    return p[3 + a]! - r * (p[6 + a]! - p[3 + a]!);
  };
  const [left, right] = own.map(({ p }) =>
    Array.from({ length: p.length / 3 - 2 }, (_, i) => p.subarray(3 * (i + 2), 3 * (i + 3))),
  ) as [Float64Array[], Float64Array[]];
  const edge = makeCurve({
    dim: 3,
    basis: clampedBasis(3, [
      ...[0, 0, 0, 0],
      ...own[0]!.k
        .slice(1, -1)
        .reverse()
        .map((q) => stringer * (1 - q)),
      stringer,
      ...own[1]!.k.slice(1, -1).map((q) => stringer + (1 - stringer) * q),
      ...[1, 1, 1, 1],
    ]),
    points: [
      ...left.reverse().map((q) => [...q]),
      [0.5 * (on(0, 0) + on(1, 0)), 0.5 * (on(0, 1) - on(1, 1)), 0.5 * (on(0, 2) + on(1, 2))],
      ...right.map(([x, y, z]) => [x!, -y!, z!]),
    ].flat(),
  });
  const { x, y } = stringer === 0.5 ? { x: own[0]!.p[0]!, y: 0 } : curvePoint(edge, 0.5);
  return { edge, stringer, middle: [x, y] };
}

/** These knots in order, without those that one before them is one with. */
function together(knots: readonly number[]): number[] {
  const all: number[] = [];
  for (const k of knots) if (sameKnot(all, k) === undefined) all.push(k);
  return all.sort((a, b) => a - b);
}

/** Knots across that are their own mirror: those up to the stringer, and again past it. */
function evenly(ws: readonly number[]): number[] {
  const half = ws.filter((w) => w < 0.5);
  return [...half, 0.5, ...[...half].reverse().map((w) => 1 - w)];
}

/** A curve's controls on the knots `ks`, its own among them to rounding. */
function onKnots(c: ClampedCurve<3>, ks: readonly number[]): Float64Array {
  const nearest = (k: number): number =>
    ks.reduce((m, q) => (Math.abs(q - k) < Math.abs(m - k) ? q : m));
  const knots = Array.from(c.basis.knots, nearest);
  const own = new Set(knots);
  const same = makeCurve({ dim: 3, basis: clampedBasis(3, knots), points: controlsOf(c) });
  const more = ks.filter((q) => !own.has(q));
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

/**
 * The plan of the rows along `u`, between two sides and two ends whose edges are given, on a panel `length` cm long.
 * Halfway across they run evenly from the middle of the nose's edge to the middle of the tail's, and on the stringer
 * but for the two ends, which they are eased into.
 */
function rowsOf(
  u: ClampedBasis,
  sides: Edges,
  edges: Edges,
  middles: readonly [PanelEnd['middle'], PanelEnd['middle']],
  length: number,
): PlanRow[] {
  const [sN, sT] = u.domain;
  const [nose, tail] = edges.map((E, k) => {
    const last = E.length - 3;
    const [x, y] = middles[k]!;
    const deep = Math.max(Math.abs(x - E[0]!), Math.abs(x - E[last]!));
    return {
      /** How far its middle stands out from the line between its corners, or in. */
      out: [x - 0.5 * (E[0]! + E[last]!), y - 0.5 * (E[1]! + E[last + 1]!)],
      /** How far in the end is eased, cm. */
      reach: Math.max(CURVES_LAYOUT.blend, CURVES_LAYOUT.ease * deep),
    };
  });
  const [[xN, yN], [xT, yT]] = middles;
  return Array.from({ length: u.count }, (_, i): PlanRow => {
    const s = mean(u, i);
    const n = 1 - ease(((s - sN) * length) / nose!.reach);
    const t = 1 - ease(((sT - s) * length) / tail!.reach);
    const middle = [xN + ((s - sN) / (sT - sN)) * (xT - xN), n * yN + t * yT];
    /** What the middle still needs to get there. */
    const bow = (a: 0 | 1): number =>
      middle[a]! -
      0.5 * (sides[0][3 * i + a]! + sides[1][3 * i + a]!) -
      n * nose!.out[a]! -
      t * tail!.out[a]!;
    return { left: [n, t], bow: [bow(0), bow(1)] };
  });
}

/** The knots a panel has beyond the ring's own: `along` as shares of the left half outline here. */
export interface AddedKnots {
  readonly along: readonly number[];
  readonly across: readonly number[];
}

/**
 * The deck or the bottom on `ring`, the left half; `length` is the half outline's, cm. The other half is its mirror, or
 * `right` where the two sides differ.
 */
export function panelOn(
  ring: NurbsSurface,
  which: PanelName,
  height: HeightAt,
  length: number,
  added: AddedKnots,
  right?: HalfRing,
): PanelOnRing {
  const vFoot = V_FOOT[which];
  const keeps = (cm: number): number => (right ? CLEAN_BUDGET.cornerZone / cm : 0);
  const l = footOn(ring, which, keeps(length));
  const r = right ? footOn(right.band, which, keeps(right.length)) : l;
  const rightLength = right?.length ?? length;
  const { sN, sT } = l;

  // u is the left side's s, and the right side's runs evenly beside it
  const along = [l.side, right ? movedTo(r.side, sN, sT) : r.side] as const;
  const us = together([
    ...along.flatMap((c) => breaksOf(c.basis)),
    ...added.along.filter((s) => s > sN && s < sT),
  ]);
  const U = clampedBasis(3, [sN, sN, sN, ...us, sT, sT, sT]);
  const sides = [
    onKnots(along[0], us),
    onKnots(along[1], us).map((q, k) => (k % 3 === 1 ? -q : q)),
  ] as const;

  const nose = endOf([l.nose, r.nose], [sN * length, r.sN * rightLength]);
  const tail = endOf([l.tail, r.tail], [(1 - sT) * length, (1 - r.sT) * rightLength]);
  const across = together([
    ...[0, 1],
    ...[nose, tail].flatMap((e) => breaksOf(e.edge.basis)),
    ...added.across,
  ]);
  const ws = right ? across : evenly(across);
  const W = clampedBasis(3, [0, 0, 0, ...ws, 1, 1, 1]);
  const ends = [onKnots(nose.edge, ws), onKnots(tail.edge, ws)] as const;

  const long = 0.5 * (length + rightLength * ((r.sT - r.sN) / (sT - sN)));
  const rows = rowsOf(U, sides, ends, [nose.middle, tail.middle], long);
  const net = planBetween(U, W, sides, ends, rows);

  /** How each half's tangent plane rises beside the panel's edge, by its own s. */
  const onLeft: Rise = (s, dx, dy) => riseOn(ring, s, vFoot, dx, dy);
  const onRight: Rise = (s, dx, dy) => riseOn(right?.band ?? ring, s, vFoot, dx, -dy);
  besideSide(net, 0, onLeft);
  if (right)
    besideSide(net, 1, (u, dx, dy) =>
      onRight(r.sN + ((u - sN) / (sT - sN)) * (r.sT - r.sN), dx, dy),
    );
  else mirror(net);
  const [m, q] = [nose.stringer, tail.stringer];
  heightsBetween(
    net,
    height,
    [
      (w, dx, dy) =>
        w <= m ? onLeft(sN * (1 - w / m), dx, dy) : onRight(r.sN * ((w - m) / (1 - m)), dx, dy),
      (w, dx, dy) =>
        w <= q
          ? onLeft(sT + (1 - sT) * (w / q), dx, dy)
          : onRight(1 - (1 - r.sT) * ((w - q) / (1 - q)), dx, dy),
    ],
    right ? undefined : evenAcross(W),
  );
  return {
    which,
    surface: makeSurface(net),
    sN,
    sT,
    vFoot,
    ...(right && { right: { sN: r.sN, sT: r.sT, stringer: [m, q] } }),
  };
}

/** Where a panel is off the exact heights, or its join is off the ring's slope, by more than the budget. */
interface Asked {
  /** The most it is off the exact heights, square to itself, cm. */
  readonly miss: number;
  /** The spans that ask to be halved, along the board and across it. */
  readonly along: Set<number>;
  readonly across: Set<number>;
}

function askedBy(rings: readonly NurbsSurface[], p: PanelOnRing, height: HeightAt): Asked {
  const us = breaksOf(p.surface.u as ClampedBasis);
  const ws = breaksOf(p.surface.v as ClampedBasis).filter((w) => p.right || w <= 0.5);
  const withMiddles = (k: readonly number[]): Float64Array =>
    Float64Array.from({ length: 2 * k.length - 1 }, (_, i) =>
      i % 2 === 0 ? k[i / 2]! : 0.5 * (k[(i - 1) / 2]! + k[(i + 1) / 2]!),
    );
  const [U, W] = [withMiddles(us), withMiddles(ws)];
  const grid = new Float64Array(9 * U.length * W.length);
  surfaceEvalGridInto(p.surface, U, W, 1, grid, SCRATCH);
  const h = new Float64Array(3);
  const n = W.length;
  /** The places across that are inside: on equal sides up to the stringer. */
  const inside = p.right ? n - 1 : n;
  /** How far the panel is off, square to itself and with its sign, inside its edge. The edge is the ring's own. */
  const off = new Float64Array(U.length * n);
  let miss = 0;
  for (let i = 1; i < U.length - 1; i++)
    for (let j = 1; j < inside; j++) {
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
  /** Past the stringer of equal sides it is the mirror. */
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
    for (let j = 1; j < inside; j++) {
      if (Math.abs(offAt(i, j)) <= CURVES_BUDGET.panel) continue;
      if (turn(i, j, 1) >= turn(i, j, 0)) along.add(spanOf(U, i));
      else across.add(spanOf(W, j));
    }
  const spanAt = (k: readonly number[], t: number): number => {
    let i = 0;
    while (i + 2 < k.length && t >= k[i + 1]!) i++;
    return i;
  };
  rings.forEach((ring, k) => {
    for (const { s, degrees } of seamSamples(ring, p, k === 1)) {
      if (degrees <= CLEAN_BUDGET.g1Degrees) continue;
      const [u, w] = footOf(p, s, k === 1);
      if (w === 0 || w === 1) along.add(spanAt(us, u));
      else across.add(spanAt(ws, w));
    }
  });
  return { miss, along, across };
}

export interface ChosenPanel {
  readonly panel: PanelOnRing;
  readonly knots: PanelKnots;
  /** The most it is off the exact heights, cm. */
  readonly miss: number;
}

/** A half of the ring, the knots chosen for it, and its outline. */
interface RingHalf {
  readonly band: NurbsSurface;
  readonly knots: readonly number[];
  readonly plan: Plan;
}

/**
 * A panel with the ring's knots and even rows across, and more knots wherever it is off by more than the budget.
 * `right`: that half of the ring, where the two sides differ.
 */
export function choosePanel(
  ring: Omit<RingHalf, 'plan'>,
  which: PanelName,
  height: HeightAt,
  plan: Plan,
  right?: Omit<RingHalf, 'knots'>,
): ChosenPanel {
  const { rows: half } = CURVES_LAYOUT;
  const even = Array.from({ length: (right ? 2 : 1) * half - 1 }, (_, k) => (k + 1) / (2 * half));
  const joints = jointsOf(plan);
  const other = right && { band: right.band, length: right.plan.length };
  const make = (along: readonly number[], across: readonly number[]): PanelOnRing =>
    panelOn(
      ring.band,
      which,
      height,
      plan.length,
      { along: along.map((c) => shareAt(joints, c)), across },
      other,
    );
  let panel = make([], even);
  const { sT } = panel;
  // each where the ring has it kept, else worked out: the corners, and the right side's own
  const placeOn = (s: number): number =>
    ring.knots.find((c) => shareAt(joints, c) === s) ?? placeAt(joints, s);
  let rows = spansOf(breaksOf(panel.surface.u as ClampedBasis).map(placeOn));
  let columns = spansOf(
    breaksOf(panel.surface.v as ClampedBasis).filter((w) => right || w <= 0.5),
    even,
  );
  const stuck = (x: number): Refused =>
    new Refused(
      'detail',
      `The ${which} changes too suddenly ${placeOf(x)}. Spread the change over a longer stretch.`,
      x,
    );
  for (;;) {
    const { miss, along, across } = askedBy(
      [ring.band, ...(right ? [right.band] : [])],
      panel,
      height,
    );
    const knots = { along: addedOf(rows), across: addedOf(columns) };
    if (along.size === 0 && across.size === 0) return { panel, knots, miss };
    rows = halve(rows, along, (c) => stuck(xAt(plan, shareAt(joints, c))));
    columns = halve(columns, across, (w) => stuck(surfacePoint(panel.surface, sT, w).x));
    panel = make(addedOf(rows), addedOf(columns));
  }
}
