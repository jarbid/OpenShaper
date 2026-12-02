// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: today's board read along its outline, and the clean model's design curves fitted
 * to it, one curve at a time (docs/design/clean-model.md, sections 2 and 9, part P1).
 *
 * The clean model's intent is a handful of B-splines in `s` on one shared knot vector `K`: the
 * outline in plan (2D), and laws (1D) for the stringer heights, the band and the tuck, the
 * conics' rho, the apex fraction, the band edges' heights and slopes, and the contours' drops.
 * Each is fitted here, by itself, to the value today's kernel builds at its loop samples: a
 * curve fit (`approximateCurve`), never a surface fit. The fit uses the even samples and both
 * tip crossings; the odd samples are held out and measure it.
 *
 * `s` is the loop's arc-length fraction from the nose's crossing of the stringer (sample 0) to
 * the tail's (between two samples; its values are interpolated there). Every law is even about
 * both crossings on a mirror board, so it is held flat there (derivative 0); the outline crosses
 * the stringer square (tangent along y, y = 0).
 */
import {
  approximateCurve,
  clampedBasis,
  closestPointOnCurve,
  curvePoint,
  interpolateCurve,
} from '@openshaper/geom';
import type { ClampedBasis, CurveConstraint, NurbsCurve } from '@openshaper/geom';
import { interiorBreaks } from './bspline-ops';
import { CLEAN_BUDGET } from './clean-budget';
import { buildLoop } from '../../trim/loop';
import { loopDefOf } from '../../trim/outline';
import { PANEL_ALONG_Y } from './clean-net';
import type { PanelAt } from './clean-net';
import { isoOf } from './fit-layout';
import type { HalfLayout } from './fit-layout';
import type { Kernel } from './strip';

/** The names of the 1D laws, in a fixed order. */
export const LAW_NAMES = [
  'band',
  'tuck',
  'rhoD',
  'rhoT',
  'apex',
  'sigD',
  'sigB',
  'zqd',
  'zqb',
  'zd',
  'zr',
] as const;
export type LawName = (typeof LAW_NAMES)[number];

/** Laws that are lengths (cm) and fitted to `curveFit`; the others are dimensionless. */
const LENGTH_LAWS: ReadonlySet<LawName> = new Set(['band', 'tuck', 'zqd', 'zqb', 'zd', 'zr']);

/** Today's values along the half outline: one entry per sample, then the tail's crossing. */
export interface Today {
  /** Parameter (arc-length fraction) of each entry; the last is 1, the tail's crossing. */
  readonly s: Float64Array;
  /** Loop sample of each entry, -1 for the tail's crossing. */
  readonly sample: Int32Array;
  readonly ox: Float64Array;
  readonly oy: Float64Array;
  readonly laws: Readonly<Record<LawName, Float64Array>>;
  /** The deck and bottom band-edge feet in plan (for the contour fractions). */
  readonly qd: readonly [Float64Array, Float64Array];
  readonly qb: readonly [Float64Array, Float64Array];
  /** Absolute drops (cm) of the deck below its stringer at each contour fraction `gs[j]` (index [j][entry]), and the bottom's rises. */
  readonly dropD: readonly Float64Array[];
  readonly riseB: readonly Float64Array[];
  /** The contour fractions (0 stringer, 1 band edge), interior ones only. */
  readonly gs: readonly number[];
}

const lerp = (a: number, b: number, f: number): number => a + (b - a) * f;

/**
 * Today's values at every sample of `layout`'s half and at the tail's crossing. `gs` are the
 * interior contour fractions at which the panels' drops are read.
 */
export function todayAlong(
  layout: HalfLayout,
  k: Kernel,
  gs: readonly number[],
  sOf: (x: number, y: number, s: number) => number = (_x, _y, s) => s,
  panelAt: PanelAt = PANEL_ALONG_Y,
): Today {
  const panels = k.mesh.panels;
  const out = new Float64Array(6);
  const lift = new Float64Array(3);
  const deckAt = (x: number, y: number): number => {
    panels.both!(x, y, out);
    return out[0]!;
  };
  const bottomAt = (x: number, y: number): number => {
    panels.both!(x, y, out);
    let z = out[3]!;
    if (panels.relief !== undefined) {
      panels.relief(x, y, lift);
      z += lift[0]!;
    }
    return z;
  };
  interface Row {
    s: number;
    sample: number;
    ox: number;
    oy: number;
    law: number[];
    qd: [number, number];
    qb: [number, number];
  }
  // a panel line's plan point at a sample, by the rule the net uses at a column; the normal is
  // the unit vector from the outline point to the edge point
  const xy: [number, number] = [0, 0];
  const placeAt = (q: readonly [number, number], o: readonly [number, number], g: number) => {
    const l = Math.hypot(q[0] - o[0], q[1] - o[1]);
    panelAt(q[0], q[1], (q[0] - o[0]) / l, (q[1] - o[1]) / l, g, xy);
    return xy;
  };
  const deckLine = (r: Row, g: number): number => {
    const [x, y] = placeAt(r.qd, [r.ox, r.oy], g);
    return deckAt(x, y);
  };
  const bottomLine = (r: Row, g: number): number => {
    const [x, y] = placeAt(r.qb, [r.ox, r.oy], g);
    return bottomAt(x, y);
  };
  const rowOf = (i: number, s: number): Row => {
    const { place, section } = isoOf(k, i);
    const d = section.deck;
    const b = section.tuck;
    return {
      s,
      sample: i,
      ox: place.x,
      oy: place.y,
      law: [
        place.deckWidth,
        place.tuckWidth,
        place.deckRho,
        place.tuckRho,
        place.apex,
        (d.tangent - d.z) / place.deckWidth,
        (b.tangent - b.z) / place.tuckWidth,
        d.z,
        b.z,
        0,
        0,
      ],
      qd: [d.qx, d.qy],
      qb: [b.qx, b.qy],
    };
  };
  const stringers = (r: Row): Row => {
    r.law[9] = deckLine(r, 0);
    r.law[10] = bottomLine(r, 0);
    return r;
  };
  const rows: Row[] = layout.samples.map((i) => {
    const r = stringers(rowOf(i, 0));
    r.s = i === 0 ? 0 : sOf(r.ox, r.oy, layout.sOf.get(i)!);
    return r;
  });
  // the tail's crossing, between samples a (plus side) and b (minus side) at fraction f
  const [a, bIdx, f] = layout.tailBetween;
  const ra = rowOf(a, 1);
  const rb = rowOf(bIdx, 1);
  const end: Row = {
    s: 1,
    sample: -1,
    ox: lerp(ra.ox, rb.ox, f),
    oy: 0,
    law: ra.law.map((v, j) => lerp(v, rb.law[j]!, f)),
    qd: [lerp(ra.qd[0], rb.qd[0], f), 0],
    qb: [lerp(ra.qb[0], rb.qb[0], f), 0],
  };
  // at a tip the band edges meet the stringer: their heights are the stringers'
  stringers(end);
  end.law[7] = end.law[9]!;
  end.law[8] = end.law[10]!;
  rows.push(end);
  const col = (fn: (r: Row) => number): Float64Array => Float64Array.from(rows, fn);
  const laws = Object.fromEntries(
    LAW_NAMES.map((name, j) => [name, col((r) => r.law[j]!)]),
  ) as Record<LawName, Float64Array>;
  const dropD = gs.map((g) => Float64Array.from(rows, (r) => r.law[9]! - deckLine(r, g)));
  const riseB = gs.map((g) => Float64Array.from(rows, (r) => bottomLine(r, g) - r.law[10]!));
  return {
    s: col((r) => r.s),
    sample: Int32Array.from(rows, (r) => r.sample),
    ox: col((r) => r.ox),
    oy: col((r) => r.oy),
    laws,
    qd: [col((r) => r.qd[0]), col((r) => r.qd[1])],
    qb: [col((r) => r.qb[0]), col((r) => r.qb[1])],
    dropD,
    riseB,
    gs,
  };
}

/**
 * Today's outline as a dense polyline of the plus half (the loop the kernel rounds from the
 * outline and its corners, resampled at `spacing` cm): nose crossing to tail crossing, with its
 * arc-length fraction. The kernel's own loop is the same curve sampled every 0.5 cm or so; the
 * outline is a design curve whose truth exists everywhere, so it is fitted to this one.
 */
export interface DenseOutline {
  readonly s: Float64Array;
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** The arc-length fraction of the plan point nearest (x, y) on the polyline. */
  readonly sAt: (x: number, y: number, hint: number) => number;
}

export function denseOutline(k: Kernel, spacing: number): DenseOutline {
  const loop = buildLoop(loopDefOf(k.board.outline, k.board.corners), { spacingMax: spacing });
  if (Math.abs(loop.y[0]!) > 1e-9) throw new Error('the dense loop does not start on the stringer');
  const xs: number[] = [];
  const ys: number[] = [];
  const ls: number[] = [];
  let i = 0;
  while (i < loop.n && loop.y[i]! >= 0) {
    xs.push(loop.x[i]!);
    ys.push(loop.y[i]!);
    ls.push(loop.s[i]!);
    i++;
  }
  const a = i - 1;
  const f = loop.y[a]! / (loop.y[a]! - loop.y[i]!);
  xs.push(lerp(loop.x[a]!, loop.x[i]!, f));
  ys.push(0);
  ls.push(lerp(loop.s[a]!, loop.s[i]!, f));
  const end = ls[ls.length - 1]!;
  const sv = Float64Array.from(ls, (v) => v / end);
  const x = Float64Array.from(xs);
  const y = Float64Array.from(ys);
  const n = x.length;
  const sAt = (px: number, py: number, hint: number): number => {
    // search a window round the hint for the nearest segment
    let j0 = 0;
    while (j0 + 1 < n && sv[j0 + 1]! < hint) j0++;
    let best = Infinity;
    let at = hint;
    for (let j = Math.max(0, j0 - 60); j < Math.min(n - 1, j0 + 60); j++) {
      const vx = x[j + 1]! - x[j]!;
      const vy = y[j + 1]! - y[j]!;
      const L2 = vx * vx + vy * vy;
      const u = L2 > 0 ? Math.min(1, Math.max(0, ((px - x[j]!) * vx + (py - y[j]!) * vy) / L2)) : 0;
      const d = Math.hypot(px - x[j]! - u * vx, py - y[j]! - u * vy);
      if (d < best) {
        best = d;
        at = lerp(sv[j]!, sv[j + 1]!, u);
      }
    }
    return at;
  };
  return { s: sv, x, y, sAt };
}

/** Which entries a fit uses: the even samples and both crossings. The rest are held out. */
export function fitEntries(t: Today): { fit: number[]; held: number[] } {
  const fit: number[] = [];
  const held: number[] = [];
  for (let e = 0; e < t.s.length; e++) {
    const smp = t.sample[e]!;
    if (smp === -1 || smp === 0 || smp % 2 === 0) fit.push(e);
    else held.push(e);
  }
  return { fit, held };
}

const pick = (v: Float64Array, idx: readonly number[]): Float64Array =>
  Float64Array.from(idx, (e) => v[e]!);

/** A clamped cubic knot vector on [0, 1] with the given interior knots. */
export function cubicKnots(interior: readonly number[]): ClampedBasis {
  return clampedBasis(3, [0, 0, 0, 0, ...interior, 1, 1, 1, 1]);
}

/**
 * The outline as a 2D curve, fitted to the dense outline's even points: adaptive to `tol`
 * (knots == null) or on `knots`.
 */
export function fitOutline(
  d: DenseOutline,
  knots: ClampedBasis | null,
  tol = CLEAN_BUDGET.curveFit,
): NurbsCurve<2> {
  const pts: number[] = [];
  const ps: number[] = [];
  for (let e = 0; e < d.s.length; e += 2) {
    pts.push(d.x[e]!, d.y[e]!);
    ps.push(d.s[e]!);
  }
  const last = d.s.length - 1;
  if (last % 2 === 1) {
    pts.push(d.x[last]!, d.y[last]!);
    ps.push(1);
  }
  const constraints: CurveConstraint<2>[] = [
    { kind: 'point', t: 0, value: { x: d.x[0]!, y: 0 } },
    { kind: 'point', t: 1, value: { x: d.x[last]!, y: 0 } },
    { kind: 'tangentDirection', t: 0, direction: { x: 0, y: 1 } },
    { kind: 'tangentDirection', t: 1, direction: { x: 0, y: 1 } },
  ];
  const r = approximateCurve(pts, 2, {
    params: ps,
    constraints,
    ...(knots === null ? { tolerance: tol } : { knots: knots.knots }),
  });
  if (!r.ok) throw new Error(`outline fit: ${r.issues.map((i) => i.message).join('; ')}`);
  return r.value.curve;
}

/** A law's value at a tip crossing, and whether its slope along s is zero there. */
export interface LawEnd {
  readonly value: number;
  readonly flat: boolean;
}

/**
 * A 1D law: adaptive to `tol` (knots == null) or on `knots`; flat at both crossings with the
 * data's own end values, unless `pin` gives an end its value and slope rule.
 */
export function fitLaw(
  values: Float64Array,
  t: Today,
  entries: readonly number[],
  knots: ClampedBasis | null,
  tol: number,
  ends: 'flat' | 'zero' = 'flat',
  pin?: Readonly<Partial<Record<0 | 1, LawEnd>>>,
): NurbsCurve<1> {
  const last = t.s.length - 1;
  const v0 = ends === 'zero' ? 0 : values[0]!;
  const v1 = ends === 'zero' ? 0 : values[last]!;
  // each end: a value, and flat unless `pin` says otherwise
  const end0: LawEnd = pin?.[0] ?? { value: v0, flat: true };
  const end1: LawEnd = pin?.[1] ?? { value: v1, flat: true };
  const constraints: CurveConstraint<1>[] = [
    { kind: 'point', t: 0, value: end0.value },
    { kind: 'point', t: 1, value: end1.value },
  ];
  if (end0.flat) constraints.push({ kind: 'derivative', t: 0, order: 1, value: 0 });
  if (end1.flat) constraints.push({ kind: 'derivative', t: 1, order: 1, value: 0 });
  const r = approximateCurve(pick(values, entries), 1, {
    params: pick(t.s, entries),
    constraints,
    // a little bending energy keeps a span with few samples from swinging between them
    fairness: { bend: LAW_BEND },
    ...(knots === null ? { tolerance: tol } : { knots: knots.knots }),
  });
  if (!r.ok) throw new Error(`law fit: ${r.issues.map((i) => i.message).join('; ')}`);
  return r.value.curve;
}

/** Bending weight of every law fit (geom's scaled metric); its effect is reported by the held-out errors. */
export const LAW_BEND = 1e-12;

export const tolOf = (name: LawName): number =>
  LENGTH_LAWS.has(name) ? CLEAN_BUDGET.curveFit : CLEAN_BUDGET.lawFit;

/** Held-out error of a law: max and p99 of |law(s) - value| over `entries`. */
export function lawError(
  law: NurbsCurve<1>,
  values: Float64Array,
  t: Today,
  entries: readonly number[],
): { max: number; p99: number; at: number } {
  const e = entries.map((i) => Math.abs((curvePoint(law, t.s[i]!) as number) - values[i]!));
  const order = e.map((v, j) => [v, j] as const).sort((p, q) => p[0] - q[0]);
  const top = order[order.length - 1]!;
  return {
    max: top[0],
    p99: order[Math.min(order.length - 1, Math.floor(0.99 * order.length))]![0],
    at: t.s[entries[top[1]]!]!,
  };
}

/**
 * Held-out error of the outline, both directions, on the dense outline's odd points: each
 * point to the curve (closest point), and the curve at each point's s to the polyline.
 */
export function outlineError(
  O: NurbsCurve<2>,
  d: DenseOutline,
): { toCurve: number; toLoop: number; at: number; p99: number } {
  let toCurve = 0;
  let at = 0;
  const all: number[] = [];
  let toLoop = 0;
  const n = d.s.length;
  for (let e = 1; e < n - 1; e += 2) {
    const dist = closestPointOnCurve(O, { x: d.x[e]!, y: d.y[e]! }, { seed: d.s[e]! }).distance;
    all.push(dist);
    if (dist > toCurve) {
      toCurve = dist;
      at = d.s[e]!;
    }
    const p = curvePoint(O, d.s[e]!);
    let best = Infinity;
    for (let j = Math.max(0, e - 40); j < Math.min(n - 1, e + 40); j++) {
      const vx = d.x[j + 1]! - d.x[j]!;
      const vy = d.y[j + 1]! - d.y[j]!;
      const L2 = vx * vx + vy * vy;
      const u =
        L2 > 0 ? Math.min(1, Math.max(0, ((p.x - d.x[j]!) * vx + (p.y - d.y[j]!) * vy) / L2)) : 0;
      best = Math.min(best, Math.hypot(p.x - d.x[j]! - u * vx, p.y - d.y[j]! - u * vy));
    }
    toLoop = Math.max(toLoop, best);
  }
  all.sort((a, b) => a - b);
  return { toCurve, toLoop, at, p99: all[Math.floor(0.99 * all.length)]! };
}

/** The distinct interior knots of a curve. */
export const interiorOf = (c: NurbsCurve): number[] => interiorBreaks(c.basis as ClampedBasis);

/**
 * The sorted union of knot lists, exact duplicates removed, then thinned so that every span
 * holds at least `minData` of the fit's parameters `params`: a span with fewer is not
 * determined by its data, and a curve fitted there is free to swing between them. A knot is
 * dropped, left to right, while the span it closes holds too few.
 */
export function unionKnots(
  lists: readonly (readonly number[])[],
  params: ArrayLike<number>,
  minData: number,
): number[] {
  const all = [...new Set(lists.flat())].sort((a, b) => a - b);
  const ps = Float64Array.from(params).sort();
  const count = (a: number, b: number): number => {
    let n = 0;
    for (const p of ps) if (p >= a && p < b) n++;
    return n;
  };
  const kept: number[] = [];
  let last = 0;
  for (const k of all) {
    if (count(last, k) >= minData && count(k, 1 + 1e-12) >= minData) {
      kept.push(k);
      last = k;
    }
  }
  // the last span (to s = 1) may have been left short: drop knots from the right until it is not
  while (kept.length > 0 && count(kept[kept.length - 1]!, 1 + 1e-12) < minData) kept.pop();
  return kept;
}

/**
 * The stations' contour, as the normalised drop at each fraction `g` of the way to the band
 * edge, read at each station from today's panel (the panel at a station's x is the station's own
 * curve), with the band edge's half width there found on the plus half's band edge.
 */
export function stationDrops(
  t: Today,
  k: Kernel,
  which: 'deck' | 'bottom',
  gs: readonly number[],
): { xs: number[]; drops: number[][] } {
  const panels = k.mesh.panels;
  const out = new Float64Array(6);
  const lift = new Float64Array(3);
  const z = (x: number, y: number): number => {
    panels.both!(x, y, out);
    if (which === 'deck') return out[0]!;
    let v = out[3]!;
    if (panels.relief !== undefined) {
      panels.relief(x, y, lift);
      v += lift[0]!;
    }
    return v;
  };
  const [qx, qy] = which === 'deck' ? t.qd : t.qb;
  const xs = k.board.stations.map((st) => st.x);
  const drops = xs.map((x) => {
    // the band edge's y at this x, on the stretch where the foot's x runs down past it
    let y = NaN;
    for (let e = 0; e + 1 < t.s.length; e++) {
      const a = qx[e]!;
      const b = qx[e + 1]!;
      if ((a - x) * (b - x) <= 0 && a !== b) {
        y = lerp(qy[e]!, qy[e + 1]!, (x - a) / (b - a));
        break;
      }
    }
    const z0 = z(x, 0);
    const z1 = z(x, y);
    return gs.map((g) => (z0 - z(x, g * y)) / (z0 - z1));
  });
  return { xs, drops };
}

/**
 * One law per contour fraction through the stations' drops (cubic interpolation in x, the
 * stations at their own x), held at the end stations' values beyond them, as today's loft holds
 * its end stations (`trim/along.ts`, `alongAt`). Returns a function of x per fraction.
 */
export function stationLaws(
  xs: readonly number[],
  drops: readonly number[][],
): ((x: number) => number)[] {
  const x0 = xs[0]!;
  const x1 = xs[xs.length - 1]!;
  const params = xs.map((x) => (x - x0) / (x1 - x0));
  return drops[0]!.map((_, j) => {
    const c = interpolateCurve(
      drops.map((d) => d[j]!),
      1,
      { degree: Math.min(3, xs.length - 1), params },
    ).curve;
    // beyond the end stations their values hold (the law is not extended past them)
    return (x: number): number =>
      x <= x0 ? curvePoint(c, 0) : x >= x1 ? curvePoint(c, 1) : curvePoint(c, (x - x0) / (x1 - x0));
  });
}
