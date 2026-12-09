// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the ring of docs/design/clean-ends.md (section 3.1, stage 1a): one closed strip of
 * rail round the whole outline, cut at the outline's own joints into the shaper's faces. No
 * fills and no trim: the deck and the bottom are not built here.
 *
 * **Columns.** The ring is the native net (`clean-native.ts`, `clean-assemble.ts`) with one new
 * rule, the skirt: the panel lines of a column sit at `q + (1 - g) S n` on the authored panel
 * ({@link skirtPanel}), a stretch `S` of panel inward from the band edge `q` (deck) or the tuck
 * edge (bottom), instead of running to the stringer. Each column is then solved as a chain
 *
 *   v in [0, 1]  skirt (deck): the skirt's end (g = 0), its lines, the band edge (g = 1)
 *   v in [1, 2]  deck rail: band edge, the conic's lines, apex
 *   v in [2, 3]  tuck: apex, the tuck conic's lines, tuck edge
 *   v in [3, 4]  skirt (bottom): tuck edge, its lines, the skirt's end
 *
 * with a triple knot at v = 1, 2, 3 and the tie `c'(v+) = lam c'(v-)`, `c''(v+) = lam^2 c''(v-)`
 * at each (clean-patches' `tieRows`), `lam` the column's own speed ratio (`naturalLams`), the
 * tangent vertical at the apex, and nothing else: no stringer, no mirror rule. Geom's fair
 * solver, one factor per column, its energy weighed by the column's own speeds (`'scaled'`, the
 * body chain's fold-free construction; `'parametric'` is kept for the study). The skirts are
 * thrown away; the ring is the net's v in [1, 3]. So the rail's ends follow the panel as the
 * body's do, all the way round, with no x-chord.
 *
 * **Across the stringer.** u is the outline's arc fraction s on the shared knots `K`, nose (0)
 * to tail (1), plus side; the minus side is the mirror. The first two and last two columns take
 * the tip's own normal, and with the contour laws flat at both crossings (`contourEnds: 'flat'`)
 * column 1 is column 0 moved along y, so the ring meets the plane y = 0 square: G1 there, and G2
 * by the mirror (the surface's curvature in the plane is its own mirror image). Parametric C2
 * there would also need the outline's y'' = 0 at the tip, which its fit does not impose.
 *
 * **Widths.** {@link featureWidthRule}: the band and the tuck yield to today's local-feature
 * limit (the smoothed distance to the medial axis of the whole loop, `trim/loop.ts`), as a soft
 * minimum with clean-native's `RING_RAIL`, in place of the native route's curvature yield.
 * Today's hard cap and floor (`trim/rails.ts`) are clamps and are not taken.
 *
 * **Faces.** {@link ringFaces}: the ring cut by `splitSurface` (exact) at the loop's own segment
 * joints: the nose's flat and its arcs are the nose fillet, a kind-0 piece is the rail, a convex
 * arc a corner (wing-tip) fillet, a kind-1 piece a notch wall (or a tail edge where it crosses
 * the stringer), a concave arc the crotch fillet. A stretch holding a tip that is not rail is one
 * face across the stringer: the plus side's piece joined with its mirror at a triple knot.
 */
import {
  clampedBasis,
  makeCurve,
  makeDofMap,
  prepareFairSolver,
  solveFairInto,
  splitSurface,
  surfaceFromHomogeneous,
} from '@openshaper/geom';
import type { ClampedBasis, FairSolver, LinearConstraint, NurbsSurface } from '@openshaper/geom';
import type { RailsBoard } from '../../trim/board';
import { buildLoop, smoothAlong } from '../../trim/loop';
import { loopDefOf } from '../../trim/outline';
import { studyBoard } from './boards';
import type { ProbeBase } from './clean-assemble';
import { denseOutline } from './clean-curves';
import type { DenseOutline } from './clean-curves';
import { RING_RAIL, runNative } from './clean-native';
import type { NativeRunOptions, RingRule, WidthRule } from './clean-native';
import { linePointsOf } from './clean-net';
import type { Builder, PanelAt } from './clean-net';
import { mirrored, naturalLams, SEAMS, tieRows } from './clean-patches';
import type { ChainLayout } from './clean-patches';

/**
 * The skirt's length S (cm): about one band at mid-board. A construction constant, not a
 * tolerance: the skirts are thrown away, it only sets how far in the panel's end behaviour is
 * read from.
 */
export const RING_SKIRT = 1;

/**
 * The lines of the ring's section: the deck's and the bottom's panel lines (`gs`, in g) and the
 * rail's and the tuck's lines (`railTs`, `tuckTs`, in each piece's t). Seven in each rail piece.
 * With three, the Shortboard's tail sections (a tuck 0.5 mm wide) ripple (tuck curvature down to
 * -23 /cm, up to 50 um from the authored conics); with seven the concave excursion is 0.1 /cm
 * and the gap 5 to 12 um. The notched tails have concavities under 0.7 /cm with either
 * (docs/design/clean-ends.md, section 6).
 */
export const RING_LINES = {
  gs: [0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 0.95],
  railTs: [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875],
  tuckTs: [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875],
} as const;

/** The skirt rule: the panel line at fraction `g` sits `(1 - g) S` in from the edge point, along the column's normal. */
export const skirtPanel =
  (S: number = RING_SKIRT): PanelAt =>
  (qx, qy, nx, ny, g, out) => {
    out[0] = qx + (1 - g) * S * nx;
    out[1] = qy + (1 - g) * S * ny;
  };

/**
 * The half loop as `denseOutline` reads it (the same `buildLoop` call), with what the loop knows
 * of each vertex: its segment, kind and corner sense, and today's smoothed local feature size.
 * The last vertex is the stringer crossing, interpolated: it takes the vertex before it's labels.
 */
export interface HalfLoop {
  readonly dense: DenseOutline;
  readonly seg: Int32Array;
  readonly kind: Uint8Array;
  readonly corner: Int8Array;
  /** Today's smoothed local feature size (cm), `smoothAlong(loop, lfs, rule.smooth)`. */
  readonly limit: Float64Array;
}

export function halfLoopOf(
  board: RailsBoard,
  spacing = 0.05,
  rule: RingRule = RING_RAIL,
): HalfLoop {
  const dense = denseOutline({ board }, spacing);
  const loop = buildLoop(loopDefOf(board.outline, board.corners), { spacingMax: spacing });
  const lim = smoothAlong(loop, loop.lfs, rule.smooth);
  const n = dense.x.length;
  const seg = new Int32Array(n);
  const kind = new Uint8Array(n);
  const corner = new Int8Array(n);
  const limit = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    const i = Math.min(j, n - 2);
    if (j < n - 1 && (loop.x[j] !== dense.x[j] || loop.y[j] !== dense.y[j]))
      throw new Error(`halfLoopOf: the loop and the dense outline differ at vertex ${j}`);
    seg[j] = loop.seg[i]!;
    kind[j] = loop.kind[i]!;
    corner[j] = loop.corner[i]!;
    if (j < n - 1) limit[j] = lim[j]!;
    else {
      // the crossing lies between loop vertices n - 2 and n - 1
      const f = loop.y[n - 2]! / (loop.y[n - 2]! - loop.y[n - 1]!);
      limit[j] = lim[n - 2]! + f * (lim[n - 1]! - lim[n - 2]!);
    }
  }
  return { dense, seg, kind, corner, limit };
}

/**
 * The ring's width rule: the authored width and `share` of today's smoothed local feature size,
 * joined by the soft minimum `(a^-p + b^-p)^(-1/p)`. Smooth, and no clamp.
 */
export function featureWidthRule(half: HalfLoop, rule: RingRule = RING_RAIL): WidthRule {
  return (dense) => {
    if (dense.x.length !== half.dense.x.length)
      throw new Error('featureWidthRule: built for another dense outline');
    const p = rule.soft;
    return (auth, j) =>
      Math.pow(Math.pow(auth, -p) + Math.pow(rule.share * half.limit[j]!, -p), -1 / p);
  };
}

// ---------------------------------------------------------------------------------------------
// The ring's chain across
// ---------------------------------------------------------------------------------------------

/** The ring's layout across: knots, the paper's lines' v, and their neighbours at each seam. */
export interface RingLayout {
  readonly V: ClampedBasis;
  /** v of each of the paper's lines, in `Across.lines` order (skirt end first). */
  readonly lineV: readonly number[];
  /** Index in the lines of the last line before, the line on, and the first after each seam. */
  readonly around: readonly (readonly [number, number, number])[];
}

export function ringLayout(
  gs: readonly number[],
  railTs: readonly number[],
  tuckTs: readonly number[],
): RingLayout {
  const lineV: number[] = [0, ...gs, 1, ...railTs.map((t) => 1 + t), 2];
  lineV.push(...[...tuckTs].reverse().map((t) => 3 - t), 3);
  lineV.push(...[...gs].reverse().map((g) => 4 - g), 4);
  const G = gs.length;
  const be = 1 + G;
  const ap = be + railTs.length + 1;
  const te = ap + tuckTs.length + 1;
  // every interior line a knot, a spare knot in each piece's first and last span, triple seams
  const interior: number[] = [];
  for (const v of lineV) if (v > 0 && v < 4 && !SEAMS.includes(v as 1 | 2 | 3)) interior.push(v);
  for (let k = 0; k < 4; k++) {
    const inPiece = lineV.filter((v) => v >= k && v <= k + 1);
    interior.push(0.5 * (inPiece[0]! + inPiece[1]!));
    interior.push(0.5 * (inPiece[inPiece.length - 2]! + inPiece[inPiece.length - 1]!));
  }
  for (const s of SEAMS) interior.push(s, s, s);
  interior.sort((a, b) => a - b);
  return {
    V: clampedBasis(3, [0, 0, 0, 0, ...interior, 4, 4, 4, 4]),
    lineV,
    around: [
      [be - 1, be, be + 1],
      [ap - 1, ap, ap + 1],
      [te - 1, te, te + 1],
    ],
  };
}

/** The constraints of a ring column: a point per line, the vertical apex, the three seams' ties. */
export const ringConstraints = (lay: RingLayout): number => lay.lineV.length + 1 + 6 * SEAMS.length;

/**
 * How each piece's bending energy is weighed (as clean-patches' `ChainMetric`): `'parametric'` in
 * each piece's own v; `'scaled'` by geom's metric on a reference column's speeds
 * ({@link ringReference}), so each piece's energy is near its arc-length form.
 */
export type RingMetric = 'parametric' | 'scaled';

/**
 * A column's reference for the scaled metric: its line points joined by straight segments in v,
 * read at each control point's Greville abscissa. It only weighs the energy's spans.
 */
export function ringReference(lay: RingLayout, pts: Float64Array): Float64Array {
  const V = lay.V;
  const L = lay.lineV;
  const out = new Float64Array(3 * V.count);
  for (let j = 0; j < V.count; j++) {
    const g = (V.knots[j + 1]! + V.knots[j + 2]! + V.knots[j + 3]!) / 3;
    let k = 0;
    while (k + 2 < L.length && L[k + 1]! < g) k++;
    const f = Math.min(1, Math.max(0, (g - L[k]!) / (L[k + 1]! - L[k]!)));
    for (let a = 0; a < 3; a++)
      out[3 * j + a] = pts[3 * k + a]! + f * (pts[3 * (k + 1) + a]! - pts[3 * k + a]!);
  }
  return out;
}

/**
 * How the apex is tied: `'g2'` (the design: tangent and curvature rows) or `'g1'` (a study's
 * variant, never a default: the curvature rows dropped, the vertical tangent and the tangent
 * rows kept).
 */
export type ApexTie = 'g2' | 'g1';

/** The constraints of a ring column with the apex tied by `tie` and the two feet by `foot`. */
const constraintsOf = (lay: RingLayout, tie: ApexTie, foot: ApexTie, feet: boolean): number =>
  ringConstraints(lay) - (tie === 'g1' ? 3 : 0) - (foot === 'g1' ? 6 : 0) + (feet ? 2 : 0);

/** A 3-vector for a tangent direction. */
type Dir = { x: number; y: number; z: number };

/** A ring column's fair solve for the seam ratios `lams`; with `ref` the energy is geom's scaled metric. */
export function ringSolver(
  lay: RingLayout,
  lams: readonly number[],
  ref?: Float64Array,
  tie: ApexTie = 'g2',
  foot: ApexTie = 'g2',
  feet?: readonly [Dir, Dir],
): FairSolver {
  const V = lay.V;
  const target = makeCurve({ dim: 3, basis: V, points: ref ?? new Float64Array(V.count * 3) });
  const constraints: LinearConstraint[] = [
    ...lay.lineV.map((t) => ({ kind: 'point' as const, t, value: { x: 0, y: 0, z: 0 } })),
    { kind: 'tangentDirection', t: 2, direction: { x: 0, y: 0, z: 1 } },
    ...(feet === undefined
      ? []
      : [
          { kind: 'tangentDirection' as const, t: 1, direction: feet[0] },
          { kind: 'tangentDirection' as const, t: 3, direction: feet[1] },
        ]),
    ...SEAMS.flatMap((v, k) =>
      tieRows(V, v, lams[k]!, (k === 1 ? tie : foot) === 'g1' ? [1] : [1, 2]),
    ),
  ];
  const r = prepareFairSolver({
    target,
    dof: makeDofMap(target, []),
    fairness: { bend: 1, on: 'shape', metric: ref === undefined ? 'parametric' : 'scaled' },
    stiffness: 0,
    constraints,
  });
  if (!r.ok) throw new Error(`ring solver: ${r.issues.map((i) => i.message).join('; ')}`);
  return r.value;
}

/** The ring as built: its net (skirts included) and the band of it that is the ring. */
export interface Ring {
  readonly lay: RingLayout;
  /** Seam ratios per column, `[i * 3 + seam]` (skirt-rail, apex, tuck-skirt). */
  readonly lams: Float64Array;
  /** u on `K`, v on the ring's knots over [0, 4]. */
  readonly net: NurbsSurface;
  /** The ring: the net's v in [1, 3] (band edge, apex, tuck edge). */
  readonly band: NurbsSurface;
  /** Largest constraint residual of any column (cm). */
  readonly residual: number;
  readonly ms: { readonly columns: number };
}

/**
 * The ring's columns on the paper's builder `b` (its normals set and its design's `panelAt` the
 * skirt). `apex`: the apex tie's ratio, each column's own (`'column'`, the default) or one value
 * for every column (a study's control: the exact tie, G2 between the columns too). `tie`: the
 * apex's tie rows ({@link ApexTie}). `foot`: the two feet's (skirt to rail, tuck to skirt) tie rows,
 * `'g2'` the design; `'g1'` (a study's option, never a default) keeps the tangent tie and lets the
 * authored curvature step through. `footTangent`: the feet's tangent held to the authored conics'
 * end tangents (the panel slope laws `sigD`, `sigB` along the column's normal), a study's option.
 */
export function ringOf(
  b: Builder,
  lay: RingLayout,
  metric: RingMetric = 'scaled',
  apex: 'column' | number = 'column',
  tie: ApexTie = 'g2',
  foot: ApexTie = 'g2',
  footTangent = false,
): Ring {
  const K = b.design.K;
  const nu = K.count;
  const nl = lay.lineV.length;
  const nv = lay.V.count;
  const t0 = performance.now();
  const pts = new Float64Array(3 * (b.across.ncons + 4));
  const values = new Float64Array(3 * (ringConstraints(lay) + 2));
  const col = new Float64Array(nv * 4);
  const cw = new Float64Array(nu * nv * 4);
  const lams = new Float64Array(nu * 3);
  // naturalLams reads only the layout's `around` and `lineV`
  const asChain = lay as unknown as ChainLayout;
  let residual = 0;
  for (let i = 0; i < nu; i++) {
    if (linePointsOf(b, i, pts) !== nl) throw new Error('ringOf: the layout and the lines differ');
    const l = naturalLams(asChain, pts);
    if (!l.every((x) => Number.isFinite(x) && x > 0))
      throw new Error(`ringOf: column ${i} has no speed ratio (${l.join(', ')})`);
    if (apex !== 'column') l[1] = apex;
    l.forEach((x, k) => (lams[3 * i + k] = x));
    values.fill(0);
    values.set(pts.subarray(0, 3 * nl));
    const ref = metric === 'scaled' ? ringReference(lay, pts) : undefined;
    const rep = solveFairInto(
      ringSolver(lay, l, ref, tie, foot, footTangent ? feetOf(b, i) : undefined),
      values.subarray(0, 3 * constraintsOf(lay, tie, foot, footTangent)),
      col,
    );
    residual = Math.max(residual, rep.constraintResidual);
    cw.set(col, i * nv * 4);
  }
  const net = surfaceFromHomogeneous({ u: K, v: lay.V, cw });
  const band = splitSurface(splitSurface(net, 'v', 1)[1], 'v', 3)[0];
  return { lay, lams, net, band, residual, ms: { columns: performance.now() - t0 } };
}

/** The authored conics' end tangents at the band edge and the tuck edge of column `i`. */
function feetOf(b: Builder, i: number): [Dir, Dir] {
  const [nx, ny] = [b.normals[2 * i]!, b.normals[2 * i + 1]!];
  const L = b.design.laws;
  return [
    { x: -nx, y: -ny, z: L.sigD[i]! },
    { x: -nx, y: -ny, z: L.sigB[i]! },
  ];
}

/** What {@link runRing} takes: the native run's options, less what the ring sets itself. */
export type RingRunOptions = Omit<NativeRunOptions, 'panelAt' | 'contourEnds' | 'widthRule'> & {
  /** The skirt's length (cm, default {@link RING_SKIRT}). */
  readonly skirt?: number;
  /** The width rule's numbers (default {@link RING_RAIL}). */
  readonly ring?: RingRule;
  /** The columns' energy (default `'scaled'`, the body's fold-free construction). */
  readonly metric?: RingMetric;
  /** The apex tie's ratio (default each column's own; see {@link ringOf}). */
  readonly apex?: 'column' | number;
  /** The apex's tie rows (default `'g2'`; `'g1'` is a study's variant). */
  readonly apexTie?: ApexTie;
  /** The feet's tie rows (default `'g2'`; `'g1'` is a study's option). */
  readonly footTie?: ApexTie;
  /** Hold the feet's tangent to the authored conics' (default false; a study's option). */
  readonly footTangent?: boolean;
};

/** A board's ring end to end: the authored data, the fits on `K`, the ring's columns. */
export interface RingRun {
  readonly pb: ProbeBase;
  readonly half: HalfLoop;
  readonly ring: Ring;
  readonly ms: { readonly native: number; readonly ring: number };
}

export function runRing(o: RingRunOptions): RingRun {
  const t0 = performance.now();
  const { skirt, ring: rule, metric, apex, apexTie, footTie, footTangent, ...rest } = o;
  const board = studyBoard(o.board);
  const half = halfLoopOf(board, o.spacing ?? 0.05, rule ?? RING_RAIL);
  const pb = runNative({
    ...rest,
    panelAt: skirtPanel(skirt ?? RING_SKIRT),
    contourEnds: 'flat',
    widthRule: featureWidthRule(half, rule ?? RING_RAIL),
  });
  const t1 = performance.now();
  const lay = ringLayout(o.gs, o.railTs, o.tuckTs);
  const ring = ringOf(pb.builder, lay, metric, apex, apexTie, footTie, footTangent);
  return { pb, half, ring, ms: { native: t1 - t0, ring: performance.now() - t1 } };
}

// ---------------------------------------------------------------------------------------------
// The faces
// ---------------------------------------------------------------------------------------------

/** What a stretch of the outline is, by the loop's own labels. */
export type StretchKind = 'nose' | 'rail' | 'corner' | 'wall' | 'crotch';

/** A stretch of the plus half's outline between two of the loop's joints: s in [s0, s1]. */
export interface Stretch {
  readonly kind: StretchKind;
  readonly s0: number;
  readonly s1: number;
}

/**
 * The plus half's stretches, nose to tail: the loop's segments labelled (a convex arc a corner, a
 * concave one the crotch, a kind-1 piece a wall, a kind-0 piece rail), the nose's segments up to
 * its first kind-0 piece merged into the nose, and neighbours of one kind merged. A joint is
 * the first vertex of the next segment: it is known to the loop's spacing.
 */
export function stretchesOf(half: HalfLoop): Stretch[] {
  const { dense, seg, kind, corner } = half;
  const n = dense.x.length;
  const label = (j: number): StretchKind =>
    corner[j]! > 0 ? 'corner' : corner[j]! < 0 ? 'crotch' : kind[j] === 1 ? 'wall' : 'rail';
  const out: { kind: StretchKind; s0: number; s1: number }[] = [];
  let nose = true;
  for (let j = 0; j < n; j++) {
    if (j > 0 && seg[j] === seg[j - 1]) continue;
    let k: StretchKind = label(j);
    if (k === 'rail') nose = false;
    if (nose) k = 'nose';
    const s = dense.s[j]!;
    const last = out[out.length - 1];
    if (last !== undefined) last.s1 = s;
    if (last !== undefined && last.kind === k) continue;
    out.push({ kind: k, s0: s, s1: 1 });
  }
  out[out.length - 1]!.s1 = 1;
  return out;
}

/** A face of the ring: its name, its stretch and its surface (u its own, v in [1, 3]). */
export interface RingFace {
  readonly name: string;
  readonly kind: StretchKind;
  readonly s0: number;
  readonly s1: number;
  /** Whether the face runs across the stringer (one surface, the plus piece joined with its mirror). */
  readonly across: boolean;
  readonly surface: NurbsSurface;
}

const NAMES: Record<StretchKind, string> = {
  nose: 'nose fillet',
  rail: 'rail',
  corner: 'wing-tip fillet',
  wall: 'notch wall',
  crotch: 'crotch fillet',
};

/**
 * A surface's piece joined with its own mirror across the stringer, as one surface: `end` says
 * which of its u ends lies on the stringer. The mirror's u is reflected about that end, so the
 * joined face runs over `[2 a - b, b]` (start) or `[a, 2 b - a]` (end), with a triple knot on the
 * stringer: the two pieces share that column (the plus piece's, which lies in y = 0).
 */
export function joinMirror(P: NurbsSurface, end: 'start' | 'end'): NurbsSurface {
  if (P.rational) throw new Error('joinMirror: polynomial pieces only');
  const M = mirrored(P);
  const [a, b] = P.u.domain;
  const nu = P.u.count;
  const nv = P.v.count;
  const ku = Array.from(P.u.knots);
  const p = P.u.degree;
  const inner = ku.slice(p + 1, ku.length - p - 1);
  const row = (S: NurbsSurface, i: number): number[] =>
    Array.prototype.slice.call(S.cw, i * nv * 4, (i + 1) * nv * 4) as number[];
  let knots: number[];
  const rows: number[][] = [];
  if (end === 'start') {
    const c = a;
    knots = [
      ...Array<number>(p + 1).fill(2 * c - b),
      ...inner.map((k) => 2 * c - k).reverse(),
      c,
      c,
      c,
      ...inner,
      ...Array<number>(p + 1).fill(b),
    ];
    for (let i = nu - 1; i >= 1; i--) rows.push(row(M, i));
    for (let i = 0; i < nu; i++) rows.push(row(P, i));
  } else {
    const c = b;
    knots = [
      ...Array<number>(p + 1).fill(a),
      ...inner,
      c,
      c,
      c,
      ...inner.map((k) => 2 * c - k).reverse(),
      ...Array<number>(p + 1).fill(2 * c - a),
    ];
    for (let i = 0; i < nu; i++) rows.push(row(P, i));
    for (let i = nu - 2; i >= 0; i--) rows.push(row(M, i));
  }
  if (p !== 3) throw new Error('joinMirror: cubic in u only');
  return surfaceFromHomogeneous({
    u: clampedBasis(p, knots),
    v: P.v,
    cw: Float64Array.from(rows.flat()),
  });
}

/**
 * The ring's faces: `band` cut in u at the stretches' joints. A stretch holding a tip (s = 0 or
 * 1) that is not rail is one face across the stringer ({@link joinMirror}); every other stretch
 * is a plus face and its mirror.
 */
export function ringFaces(band: NurbsSurface, stretches: readonly Stretch[]): RingFace[] {
  const faces: RingFace[] = [];
  let rest = band;
  const pieces: NurbsSurface[] = [];
  for (let k = 0; k < stretches.length; k++) {
    const st = stretches[k]!;
    if (k < stretches.length - 1) {
      const [a, b] = splitSurface(rest, 'u', st.s1);
      pieces.push(a);
      rest = b;
    } else pieces.push(rest);
  }
  const count = new Map<StretchKind, number>();
  for (const st of stretches) count.set(st.kind, (count.get(st.kind) ?? 0) + 1);
  const seen = new Map<StretchKind, number>();
  stretches.forEach((st, k) => {
    const P = pieces[k]!;
    const tip = st.s0 === 0 ? 'start' : st.s1 === 1 ? 'end' : null;
    // a kind met more than once on a half (a squash's two rails, say) is numbered nose to tail
    const m = (seen.get(st.kind) ?? 0) + 1;
    seen.set(st.kind, m);
    const base = NAMES[st.kind] + (count.get(st.kind)! > 1 ? ` ${m}` : '');
    if (tip !== null && st.kind !== 'rail') {
      const name = st.kind === 'wall' ? 'tail edge' : base;
      faces.push({ name, ...st, across: true, surface: joinMirror(P, tip) });
    } else {
      faces.push({ name: `${base} +`, ...st, across: false, surface: P });
      faces.push({ name: `${base} -`, ...st, across: false, surface: mirrored(P) });
    }
  });
  return faces;
}
