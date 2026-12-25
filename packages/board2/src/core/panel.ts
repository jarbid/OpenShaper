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
  curvePoint,
  makeCurve,
  normalizeDomain,
  reverseCurve,
  splitCurve,
  surfacePoint,
} from '@openshaper/geom';
import type { ClampedBasis, ClampedCurve, NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET, CURVES_LAYOUT } from '../clean/budget';
import { panelCorners } from '../clean/corners';
import type { PanelOnRing } from '../clean/finish';
import { footOf, seamSamples } from '../clean/seam';
import { breaksOf, ease } from './curve';
import type { HeightAt, PanelName } from './heights';
import { addedOf, halve, jointsOf, placeAt, sameKnot, shareAt, spansOf } from './knots';
import type { PanelKnots } from './knots';
import { xAt } from './outline';
import type { Plan } from './outline';
import {
  controlsOf,
  evenly,
  mean,
  offOf,
  onKnots,
  riseOn,
  spanAt,
  surfaceBetween,
  together,
} from './patch';
import type { Asked, Edges, PlanRow, Rise } from './patch';
import { placeOf, Refused } from './refuse';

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
export function endOf(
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

  /** How each half's tangent plane rises beside the panel's edge, by its own s. */
  const onLeft: Rise = (s, dx, dy) => riseOn(ring, s, vFoot, dx, dy);
  const onRight: Rise = (s, dx, dy) => riseOn(right?.band ?? ring, s, vFoot, dx, -dy);
  const [m, q] = [nose.stringer, tail.stringer];
  const beside: Rise = (u, dx, dy) =>
    onRight(r.sN + ((u - sN) / (sT - sN)) * (r.sT - r.sN), dx, dy);
  const left = { points: sides[0], rise: onLeft };
  const surface = surfaceBetween(
    U,
    W,
    right ? [left, { points: sides[1], rise: beside }] : [left],
    [
      {
        points: ends[0],
        rise: (w, dx, dy) =>
          w <= m ? onLeft(sN * (1 - w / m), dx, dy) : onRight(r.sN * ((w - m) / (1 - m)), dx, dy),
      },
      {
        points: ends[1],
        rise: (w, dx, dy) =>
          w <= q
            ? onLeft(sT + (1 - sT) * (w / q), dx, dy)
            : onRight(1 - (1 - r.sT) * ((w - q) / (1 - q)), dx, dy),
      },
    ],
    rows,
    height,
  );
  return {
    which,
    surface,
    sN,
    sT,
    vFoot,
    ...(right && { right: { sN: r.sN, sT: r.sT, stringer: [m, q] } }),
  };
}

/** Where a panel is off the exact heights, or its join is off the ring's slope, by more than the budget. */
function askedBy(rings: readonly NurbsSurface[], p: PanelOnRing, height: HeightAt): Asked {
  const asked = offOf(p.surface, height, [false, false], !p.right);
  const us = breaksOf(p.surface.u as ClampedBasis);
  const ws = breaksOf(p.surface.v as ClampedBasis).filter((w) => p.right || w <= 0.5);
  rings.forEach((ring, k) => {
    for (const { s, degrees } of seamSamples(ring, p, k === 1)) {
      if (degrees <= CLEAN_BUDGET.g1Degrees) continue;
      const [u, w] = footOf(p, s, k === 1);
      if (w === 0 || w === 1) asked.along.add(spanAt(us, u));
      else asked.across.add(spanAt(ws, w));
    }
  });
  return asked;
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
