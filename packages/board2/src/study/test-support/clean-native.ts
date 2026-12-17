// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: a board's clean-model laws read from its authored data alone
 * (docs/design/clean-native.md). The authored data are what a shaper typed: the outline and its
 * corner radii, the rocker and deck curves, the station curves and the rail keys. From them
 * this file reads, at samples of the outline, the numbers the clean model's design curves are
 * fitted to (`clean-assemble.ts` does the fitting and builds the net): the rail's band and
 * tuck, the conics' rho and apex fraction, and the panels' heights, slopes and contour drops.
 *
 * Nothing here reads today's engine: no loop with its limiter, no rail laws, no lofted panel
 * grid, no mesh. A test (`clean-native.test.ts`) scans this file and `clean-assemble.ts` for
 * the engine's names.
 *
 * The panels. A station curve is `v(u)`, the height above the rocker over the thickness at the
 * fraction `u` of the half width. Between stations each `v(u)` is run along x by the engine's
 * blend of the stations' values (`trim/along.ts`, the rule the shaper's stations are defined
 * by), held flat beyond the end stations, and the physical panel is
 *
 *     z(x, y) = R(x) + T(x) v(x, |y| / w(x)),
 *
 * with R the rocker, T the deck less the rocker and w the outline's half width at x with a
 * notch filled in (the notch is air, and the panel under it is the board's own surface). The
 * curve is read exactly at `u`: no grid, no resampling.
 *
 * The rail. The authored keys run along x by `railsAlong` (the shaper's own interpolation, held
 * beyond the end keys) and are read at the outline sample's x. A rail width is then yielded to
 * the plan's convex curvature (`yieldWidth`): the foot of the band is the outline offset
 * inward by the width, and the offset of a curve of radius rho is regular only for a width
 * below rho, so the width takes at most the share `NATIVE_RAIL.yield` of the smoothed convex
 * radius. That is the one design rule this route adds to the authored numbers, and it is a
 * smooth law of the plan alone (docs/design/clean-native.md, section 3).
 */
import { compileChain, funcEval } from '../../chain';
import { alongAt, quinticAlong } from '../../trim/along';
import type { RailsBoard } from '../../trim/board';
import { railsAlong } from '../../trim/keys';
import { halfWidthOf } from '../../trim/outline';
import { probeFrom } from './clean-assemble';
import type { ProbeBase, ProbeOptions, ProbeSource } from './clean-assemble';
import { denseOutline, LAW_NAMES } from './clean-curves';
import type { DenseOutline, LawName, Today } from './clean-curves';
import { conic, PANEL_ALONG_Y } from './clean-net';
import { studyBoard } from './boards';

/** The native route's design rule for a rail width at a convex corner of the plan, in one place. */
export interface RailRule {
  /** The share of the plan's convex radius a band or a tuck may take (0 < yield < 1). */
  readonly yield: number;
  /** The exponent of the soft minimum that joins an authored width to that bound. */
  readonly soft: number;
  /** The arc (cm) either side of a corner over which its curvature is held: about one band. */
  readonly reach: number;
  /** The Gaussian width (cm of arc) that rounds the ends of that hold. */
  readonly smooth: number;
}

export const NATIVE_RAIL: RailRule = { yield: 0.6, soft: 5, reach: 1, smooth: 0.4 };

/**
 * The ring's rule for a rail width at a corner (docs/design/clean-ends.md, section 3.1): a share
 * of today's local-feature limit, the smoothed distance to the medial axis of the whole loop,
 * joined to the authored width by a soft minimum. Its own constant, so the body route above and
 * its digests are untouched; `clean-ends.ts` reads the loop and applies it.
 */
export interface RingRule {
  /** The share of the smoothed local feature size a band or a tuck may take. */
  readonly share: number;
  /** The arc (cm) the local feature size is smoothed over. */
  readonly smooth: number;
  /** The exponent of the soft minimum. */
  readonly soft: number;
}

/** Today's numbers (`TRIM.bandShare`, `bandSmooth`, `bandSoftmin`), without today's hard cap and floor (clamps). */
export const RING_RAIL: RingRule = { share: 0.72, smooth: 0.35, soft: 5 };

/** The samples' arc spacing (cm) where the plan is straight and the widths are steady. */
const NATIVE_STEP = 0.1;

/** The slack (cm of arc) on the edges of a window along the outline, against rounding at its cut-off. */
const WINDOW_SLACK = 1e-9;

/** The step of the central differences that read a panel's gradient (cm). */
const GRADIENT_STEP = 1e-4;

/** A half width below this is the stringer (the panel's `u` is 0 there). */
const TIP_WIDTH = 1e-6;

/**
 * Study route of the feature conversion (docs/design/convert-features.md, rung R1), off by default: with
 * CONVERT_FEATURES=1 a board with enabled bottom features is read as its feature-free section.
 */
export const FEATURES_STUDY = process.env.CONVERT_FEATURES === '1';

/** The board's heights, read from the authored curves alone. */
export interface Section {
  readonly rocker: (x: number) => number;
  readonly deck: (x: number) => number;
  /** The outline's half width at x, with a notch filled. */
  readonly width: (x: number) => number;
  /** The panel's `v` at (x, u): its station curves blended along x. */
  readonly shape: (which: 'deck' | 'bottom', x: number, u: number) => number;
  /** The panel's height at (x, y) (y either side: the panel is mirrored). */
  readonly height: (which: 'deck' | 'bottom', x: number, y: number) => number;
  /** Height and gradient at (x, y) into `out = [z, dz/dx, dz/dy]` (central differences). */
  readonly panel: (which: 'deck' | 'bottom', x: number, y: number, out: Float64Array) => void;
}

/** The section of a mirror board with no relief: its heights from its curves. `from`, `to`: the board's ends in x. */
export function sectionOf(board: RailsBoard, from: number, to: number): Section {
  if (board.symmetry !== 'mirror') throw new Error('the native route reads mirror boards only');
  // Only an enabled feature refuses (as `compileRelief` counts them). The study route of docs/design/convert-features.md
  // (CONVERT_FEATURES=1) reads the section without relief: the feature is the conversion's own term, read through
  // features.ts (study/test-support/convert-features.ts), not part of this section.
  if (!FEATURES_STUDY && board.features.some((f) => f.enabled))
    throw new Error('the native route has no bottom features yet');
  const stations = [...board.stations].sort((a, b) => a.x - b.x);
  if (stations.length === 0) throw new Error('the native route needs at least one station');
  const xs = Float64Array.from(stations, (s) => s.x);
  const curves = {
    deck: stations.map((s) => compileChain(s.plus.deck)),
    bottom: stations.map((s) => compileChain(s.plus.bottom)),
  };
  const R = compileChain(board.rocker);
  const D = compileChain(board.deck);
  const half = halfWidthOf(board.outline);
  const f = new Float64Array(3);
  const q = new Float64Array(xs.length);
  const one = new Float64Array(1);
  const rocker = (x: number): number => {
    funcEval(R, x, f, 0);
    return f[0]!;
  };
  const deck = (x: number): number => {
    funcEval(D, x, f, 0);
    return f[0]!;
  };
  const shape = (which: 'deck' | 'bottom', x: number, u: number): number => {
    const cs = curves[which];
    for (let k = 0; k < cs.length; k++) {
      funcEval(cs[k]!, u, f, 0);
      q[k] = f[0]!;
    }
    alongAt(quinticAlong(xs, q, 1), x, one);
    return one[0]!;
  };
  const height = (which: 'deck' | 'bottom', x: number, y: number): number => {
    const xc = Math.min(Math.max(x, from), to);
    const r = rocker(xc);
    const t = deck(xc) - r;
    const w = half(xc);
    const u = w > TIP_WIDTH ? Math.abs(y) / w : 0;
    return r + t * shape(which, xc, u);
  };
  const h = GRADIENT_STEP;
  const panel = (which: 'deck' | 'bottom', x: number, y: number, out: Float64Array): void => {
    out[0] = height(which, x, y);
    out[1] = (height(which, x + h, y) - height(which, x - h, y)) / (2 * h);
    out[2] = (height(which, x, y + h) - height(which, x, y - h)) / (2 * h);
  };
  return { rocker, deck, width: half, shape, height, panel };
}

/**
 * The plan's signed curvature (1/cm) at each vertex of the half outline, nose to tail, positive
 * where the outline turns toward the board's interior (the board is on the left of the way nose
 * to tail): the turning angle between the chords to the vertices two steps either side, over
 * the mean chord. On an arc of radius r, where one of those chords subtends the angle a, it
 * reads (1 / r) a / sin a: 1.001 / r at the nose's radius on the dense outline's spacing. The
 * two vertices at each end take their neighbour's value:
 * the outline crosses the stringer square there, and the last chord of the polyline is shorter
 * than the others, so a turn read across it is noise.
 */
export function planCurvature(d: DenseOutline): Float64Array {
  const n = d.x.length;
  const k = new Float64Array(n);
  for (let j = 2; j < n - 2; j++) {
    const ax = d.x[j]! - d.x[j - 2]!;
    const ay = d.y[j]! - d.y[j - 2]!;
    const bx = d.x[j + 2]! - d.x[j]!;
    const by = d.y[j + 2]! - d.y[j]!;
    const turn = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
    k[j] = turn / (0.5 * (Math.hypot(ax, ay) + Math.hypot(bx, by)));
  }
  k[0] = k[1] = k[2]!;
  k[n - 1] = k[n - 2] = k[n - 3]!;
  return k;
}

/** The plan's convex curvature (1/cm): `planCurvature` where it turns toward the interior, 0 where it turns away. */
export function convexCurvature(d: DenseOutline): Float64Array {
  return planCurvature(d).map((v) => Math.max(0, v));
}

/** Cumulative arc length (cm) along the half outline's vertices. */
export function arcLengths(d: DenseOutline): Float64Array {
  const a = new Float64Array(d.x.length);
  for (let j = 1; j < a.length; j++)
    a[j] = a[j - 1]! + Math.hypot(d.x[j]! - d.x[j - 1]!, d.y[j]! - d.y[j - 1]!);
  return a;
}

/**
 * A vertex quantity smoothed by a Gaussian of width `sigma` (cm of arc), with the data
 * continued evenly across both ends (the outline is a mirror there, so the quantity is even).
 */
export function smoothAlong(arc: Float64Array, v: Float64Array, sigma: number): Float64Array {
  const n = arc.length;
  const L = arc[n - 1]!;
  // the window is cut at 3 sigma; the slack keeps a vertex exactly 3 sigma away in the window
  // from either side (rounding would take it from one side only)
  const reach = 3 * sigma + WINDOW_SLACK;
  const ds = Float64Array.from(
    arc,
    (_, j) => 0.5 * ((j > 0 ? arc[j]! - arc[j - 1]! : 0) + (j < n - 1 ? arc[j + 1]! - arc[j]! : 0)),
  );
  const out = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    let num = 0;
    let den = 0;
    const add = (m: number, dist: number): void => {
      const w = Math.exp(-0.5 * (dist / sigma) ** 2) * ds[m]!;
      num += w * v[m]!;
      den += w;
    };
    // the data itself, then its image across the nose end (arc -> -arc) and the tail end (arc -> 2L - arc)
    for (let m = j; m >= 0 && arc[j]! - arc[m]! <= reach; m--) add(m, arc[j]! - arc[m]!);
    for (let m = j + 1; m < n && arc[m]! - arc[j]! <= reach; m++) add(m, arc[m]! - arc[j]!);
    for (let m = 0; m < n && arc[m]! + arc[j]! <= reach; m++) add(m, arc[m]! + arc[j]!);
    for (let m = n - 1; m >= 0 && 2 * L - arc[m]! - arc[j]! <= reach; m--)
      add(m, 2 * L - arc[m]! - arc[j]!);
    out[j] = num / den;
  }
  return out;
}

/**
 * The greatest of `v` within `reach` cm of arc either side of each vertex, with the data
 * continued evenly across both ends (the outline is a mirror there).
 */
export function dilateAlong(arc: Float64Array, v: Float64Array, span: number): Float64Array {
  const n = arc.length;
  const L = arc[n - 1]!;
  const reach = span + WINDOW_SLACK;
  const out = Float64Array.from(v);
  for (let j = 0; j < n; j++) {
    let m = v[j]!;
    for (let i = j - 1; i >= 0 && arc[j]! - arc[i]! <= reach; i--) m = Math.max(m, v[i]!);
    for (let i = j + 1; i < n && arc[i]! - arc[j]! <= reach; i++) m = Math.max(m, v[i]!);
    for (let i = 0; i < n && arc[i]! + arc[j]! <= reach; i++) m = Math.max(m, v[i]!);
    for (let i = n - 1; i >= 0 && 2 * L - arc[i]! - arc[j]! <= reach; i--) m = Math.max(m, v[i]!);
    out[j] = m;
  }
  return out;
}

/**
 * The curvature a rail width yields to (1/cm), at each vertex: the plan's convex curvature held
 * over `reach` either side of a corner, then rounded by a Gaussian of width `smooth`. A width
 * that followed the curvature point by point would dip and rise within a corner, and the foot
 * of the band (the outline offset inward by the width) would double back along the board.
 */
export function yieldCurvature(
  d: DenseOutline,
  arc: Float64Array,
  rule: RailRule = NATIVE_RAIL,
): Float64Array {
  const held = dilateAlong(arc, convexCurvature(d), rule.reach);
  return smoothAlong(arc, held, rule.smooth);
}

/**
 * A rail width `auth` (cm) yielded to the plan's smoothed convex curvature `kappa` (1/cm):
 * the soft minimum of `auth` and `yield / kappa`, written without the division so that it is
 * smooth where `kappa` is 0 and returns `auth` there.
 */
export function yieldWidth(auth: number, kappa: number, rule: RailRule = NATIVE_RAIL): number {
  const p = rule.soft;
  return Math.pow(Math.pow(auth, -p) + Math.pow(kappa / rule.yield, p), -1 / p);
}

/**
 * A rail width rule in place of {@link yieldWidth}: given the dense outline and its arc lengths,
 * the width (cm) an authored width `auth` takes at the outline's vertex `j`.
 */
export type WidthRule = (
  dense: DenseOutline,
  arc: Float64Array,
) => (auth: number, j: number) => number;

/** What `nativeSource` needs besides the board. */
export interface NativeOptions {
  readonly gs: readonly number[];
  readonly railTs: readonly number[];
  readonly tuckTs: readonly number[];
  /** Spacing (cm) of the dense outline (default 0.05). */
  readonly spacing?: number;
  /** The samples' arc spacing (cm) where the plan is straight and the widths are steady (default 0.1). */
  readonly step?: number;
  /** How much closer they lie where it curves: spacing `step / (1 + refine kappa + ramp ...)` (default 3). */
  readonly refine?: number;
  /** How much closer they lie where the band or the tuck changes: the weight of its slope (default 3). */
  readonly ramp?: number;
  /** The yield rule (default `NATIVE_RAIL`). */
  readonly rule?: RailRule;
  /** The panel lines' plan rule (clean-net's `panelAt`; default the paper's). */
  readonly panelAt?: ProbeOptions['panelAt'];
  /** The rail width rule (default: {@link yieldWidth} with `rule`). */
  readonly widthRule?: WidthRule;
}

/**
 * The vertices that are samples: the first, then each next one at least `step / (1 + demand)`
 * cm of arc on, and the last (the tail's crossing). `demand` is how much closer the samples
 * must lie there (the plan's curvature and the slopes of the widths); it is looked at over one
 * `step` either side, so that the sample before a ramp is already close to the next.
 */
function sampleVertices(arc: Float64Array, demand: Float64Array, step: number): number[] {
  const n = arc.length;
  const near = dilateAlong(arc, demand, step);
  const out = [0];
  let j = 0;
  for (;;) {
    const gap = step / (1 + near[j]!);
    let k = j + 1;
    while (k < n - 1 && arc[k]! - arc[j]! < gap) k++;
    if (k >= n - 1 || arc[n - 1]! - arc[k]! < 0.5 * gap) break;
    out.push(k);
    j = k;
  }
  out.push(n - 1);
  return out;
}

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? 0 : s[Math.floor(s.length / 2)]!;
};

/** A board's authored data read at the samples of its outline, as the fit's source. */
export function nativeSource(board: RailsBoard, o: NativeOptions): ProbeSource {
  const keys = board.rails.plus;
  if (keys.length === 0) throw new Error('the native route needs rail keys');
  if (keys.some((k) => k.rail.deckEdge !== 0 || k.rail.bottomEdge !== 0))
    throw new Error('the native route has tangent rails only (deck and bottom edge angles 0)');
  const A = railsAlong(keys);
  const dense = denseOutline({ board }, o.spacing ?? 0.05);
  const n = dense.x.length;
  const to = Math.max(...dense.x);
  const sec = sectionOf(board, 0, to);
  const arc = arcLengths(dense);
  const rule = o.rule ?? NATIVE_RAIL;
  const kappa = yieldCurvature(dense, arc, rule);
  const at = o.panelAt ?? PANEL_ALONG_Y;
  // the widths at every vertex (the outline's own, 0.05 cm apart): their slopes, with the plan's
  // curvature, say where the samples must lie closer
  const width = o.widthRule?.(dense, arc) ?? ((w, j) => yieldWidth(w, kappa[j]!, rule));
  const bandAt = Float64Array.from(dense.x, (x, j) => width(A.band(x), j));
  const tuckAt = Float64Array.from(dense.x, (x, j) => width(A.tuck(x), j));
  // a foot moves with the outline's turning, either way: round a concave corner (a notch's crotch)
  // it sweeps a quarter turn in a fraction of a cm, so the plan's absolute curvature counts
  const turning = planCurvature(dense).map(Math.abs);
  const demand = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    const a = Math.max(0, j - 1);
    const b = Math.min(n - 1, j + 1);
    const ds = arc[b]! - arc[a]!;
    const slope = Math.abs(bandAt[b]! - bandAt[a]!) / ds + Math.abs(tuckAt[b]! - tuckAt[a]!) / ds;
    demand[j] = (o.refine ?? 3) * Math.max(kappa[j]!, turning[j]!) + (o.ramp ?? 3) * slope;
  }
  const verts = sampleVertices(arc, demand, o.step ?? NATIVE_STEP);
  const m = verts.length;
  const gs = o.gs;
  const laws = Object.fromEntries(LAW_NAMES.map((name) => [name, new Float64Array(m)])) as Record<
    LawName,
    Float64Array
  >;
  const s = new Float64Array(m);
  const sample = new Int32Array(m);
  const ox = new Float64Array(m);
  const oy = new Float64Array(m);
  const qd: [Float64Array, Float64Array] = [new Float64Array(m), new Float64Array(m)];
  const qb: [Float64Array, Float64Array] = [new Float64Array(m), new Float64Array(m)];
  const dropD = gs.map(() => new Float64Array(m));
  const riseB = gs.map(() => new Float64Array(m));
  const widths: number[][] = [[], [], [], []];
  const G = new Float64Array(3);
  const xy: [number, number] = [0, 0];
  for (let e = 0; e < m; e++) {
    const j = verts[e]!;
    const x0 = dense.x[j]!;
    const y0 = dense.y[j]!;
    let nx: number;
    let ny: number;
    if (j === 0) [nx, ny] = [-1, 0];
    else if (j === n - 1) [nx, ny] = [1, 0];
    else {
      const dx = dense.x[j + 1]! - dense.x[j - 1]!;
      const dy = dense.y[j + 1]! - dense.y[j - 1]!;
      const l = Math.hypot(dx, dy);
      // travelling nose to tail along the plus half the board is on the left: (-dy, dx) points in
      [nx, ny] = [-dy / l, dx / l];
    }
    const band = bandAt[j]!;
    const tuck = tuckAt[j]!;
    const rhoD = A.hardness(x0);
    const rhoT = A.tuckShape(x0);
    const apex = A.apex(x0);
    if (!(rhoD > 0 && rhoD < 1 && rhoT > 0 && rhoT < 1 && apex > 0 && apex < 1))
      throw new Error(`the rail's rho and apex must lie strictly between 0 and 1 (x ${x0})`);
    const qx = x0 + band * nx;
    const qy = y0 + band * ny;
    const px = x0 + tuck * nx;
    const py = y0 + tuck * ny;
    sec.panel('deck', qx, qy, G);
    const zqd = G[0]!;
    const sigD = -(G[1]! * nx + G[2]! * ny);
    sec.panel('bottom', px, py, G);
    const zqb = G[0]!;
    const sigB = -(G[1]! * nx + G[2]! * ny);
    at(qx, qy, nx, ny, 0, xy);
    const zd = sec.height('deck', xy[0], xy[1]);
    at(px, py, nx, ny, 0, xy);
    const zr = sec.height('bottom', xy[0], xy[1]);
    s[e] = dense.s[j]!;
    sample[e] = e === m - 1 ? -1 : e;
    ox[e] = x0;
    oy[e] = y0;
    qd[0][e] = qx;
    qd[1][e] = qy;
    qb[0][e] = px;
    qb[1][e] = py;
    const row: Record<LawName, number> = {
      band,
      tuck,
      rhoD,
      rhoT,
      apex,
      sigD,
      sigB,
      zqd,
      zqb,
      zd,
      zr,
    };
    for (const name of LAW_NAMES) laws[name][e] = row[name];
    // the lines across, as the net places them (clean-net's `linePointsOf`), for the ranges' widths
    const tauD = zqd + band * sigD;
    const tauB = zqb + tuck * sigB;
    const za = tauB + apex * (tauD - tauB);
    const dropAt = (g: number): number => {
      at(qx, qy, nx, ny, g, xy);
      return zd - sec.height('deck', xy[0], xy[1]);
    };
    const riseAt = (g: number): number => {
      at(px, py, nx, ny, g, xy);
      return sec.height('bottom', xy[0], xy[1]) - zr;
    };
    const deckPts: [number, number, number][] = [];
    at(qx, qy, nx, ny, 0, xy);
    deckPts.push([xy[0], xy[1], zd]);
    gs.forEach((g, i) => {
      const drop = dropAt(g);
      dropD[i]![e] = drop;
      at(qx, qy, nx, ny, g, xy);
      deckPts.push([xy[0], xy[1], zd - drop]);
    });
    deckPts.push([qx, qy, zqd]);
    const railPts: [number, number, number][] = [[qx, qy, zqd]];
    for (const t of o.railTs) {
      const [k0, k1, k2] = conic(t, rhoD);
      railPts.push([x0 + k0 * band * nx, y0 + k0 * band * ny, k0 * zqd + k1 * tauD + k2 * za]);
    }
    railPts.push([x0, y0, za]);
    const tuckPts: [number, number, number][] = [[x0, y0, za]];
    for (const t of [...o.tuckTs].reverse()) {
      const [k0, k1, k2] = conic(t, rhoT);
      tuckPts.push([x0 + k0 * tuck * nx, y0 + k0 * tuck * ny, k0 * zqb + k1 * tauB + k2 * za]);
    }
    tuckPts.push([px, py, zqb]);
    const bottomPts: [number, number, number][] = [[px, py, zqb]];
    for (let i = gs.length - 1; i >= 0; i--) {
      const rise = riseAt(gs[i]!);
      riseB[i]![e] = rise;
      at(px, py, nx, ny, gs[i]!, xy);
      bottomPts.push([xy[0], xy[1], zr + rise]);
    }
    at(px, py, nx, ny, 0, xy);
    bottomPts.push([xy[0], xy[1], zr]);
    [deckPts, railPts, tuckPts, bottomPts].forEach((pts, r) => {
      let len = 0;
      for (let i = 1; i < pts.length; i++)
        len += Math.hypot(
          pts[i]![0] - pts[i - 1]![0],
          pts[i]![1] - pts[i - 1]![1],
          pts[i]![2] - pts[i - 1]![2],
        );
      widths[r]!.push(len);
    });
  }
  const breaks = [0];
  for (const w of widths) breaks.push(breaks[breaks.length - 1]! + median(w));
  const today: Today = { s, sample, ox, oy, laws, qd, qb, dropD, riseB, gs };
  return {
    board,
    dense,
    today,
    breaks,
    drops: () => {
      throw new Error("the native route has no 'stations' contours yet (use 'lines')");
    },
  };
}

/** What `runNative` takes: the probe's options, with the knot choice and the data per span defaulted. */
export type NativeRunOptions = Omit<ProbeOptions, 'k' | 'minData'> & {
  /** Which curves' own knots make up the shared knot vector (default `'rail'`: the outline's, the band's and the tuck's). */
  readonly k?: ProbeOptions['k'];
  /** The fewest fit entries a knot span holds (default 2: every coefficient is set by data). */
  readonly minData?: number;
  readonly step?: number;
  readonly refine?: number;
  readonly ramp?: number;
  readonly rule?: RailRule;
  readonly widthRule?: WidthRule;
};

/** The native route end to end: the board's authored data, the fits and the net. */
export function runNative(o: NativeRunOptions): ProbeBase {
  const board = studyBoard(o.board);
  return probeFrom(
    nativeSource(board, {
      gs: o.gs,
      railTs: o.railTs,
      tuckTs: o.tuckTs,
      ...(o.spacing !== undefined ? { spacing: o.spacing } : {}),
      ...(o.step !== undefined ? { step: o.step } : {}),
      ...(o.refine !== undefined ? { refine: o.refine } : {}),
      ...(o.ramp !== undefined ? { ramp: o.ramp } : {}),
      ...(o.rule !== undefined ? { rule: o.rule } : {}),
      ...(o.panelAt !== undefined ? { panelAt: o.panelAt } : {}),
      ...(o.widthRule !== undefined ? { widthRule: o.widthRule } : {}),
    }),
    { ...o, k: o.k ?? 'rail', minData: o.minData ?? 2 },
  );
}
