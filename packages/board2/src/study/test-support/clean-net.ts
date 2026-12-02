// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the clean model's net of one half, built exactly from its design curves
 * (docs/design/clean-model.md, sections 2 and 9, part P2). No fit and no sampled second surface.
 *
 * **Inputs.** The design curves are B-splines in `s` on one knot vector `K`: the outline `O` (2D)
 * and the laws (1D) named in `clean-curves.ts`. Index `i` is a control column of `K`.
 *
 * **Rules, per control column `i`.** Every rule reads column `i`'s control values only (and,
 * for the outline's normal, its neighbours'), so every line it makes is a B-spline on `K`:
 *
 * 1. `n_i`: the unit vector square to the chord `O_(i+1) - O_(i-1)` of the outline's control
 *    polygon, pointing in. The first two and last two columns take the tip's own direction
 *    (-x at the nose, +x at the tail) so each tip crossing is a mirror.
 * 2. Band edge `q = O + band n`, tuck edge `p = O + tuck n`.
 * 3. Panel lines: on the deck the line at fraction `g` sits at `(q.x, g q.y)` at height
 *    `zd - drop_g`; on the bottom at `(p.x, g p.y)` at `zr + rise_g`. A drop is either a free law
 *    (`'lines'`), or the stations' normalised drop at `g` placed at the column's x and scaled by
 *    the column's edge drop `zd - zqd` (`'stations'`).
 * 4. Rail lines: today's conic built at the column: foot `(q, zqd)`, shoulder `(O, tauD)` with
 *    `tauD = zqd + band sigD`, apex `(O, za)` with `za = tauB + apex (tauD - tauB)`, weights
 *    `(1 - rho, rho, 1 - rho)`; its points at fixed conic parameters are lines. The tuck likewise.
 * 5. Column `i` of the net: the cubic across of least bending energy that passes through the
 *    lines' column-`i` points, with its tangent along y at both stringers and vertical at the
 *    apex. That is one fixed linear map (geom's fair solver, factored once per board), so the
 *    net's iso-curve at each line's `v` is that line, exactly, along the whole board.
 */
import {
  clampedBasis,
  curvePoint,
  makeCurve,
  makeDofMap,
  prepareFairSolver,
  solveFairInto,
  surfaceFromHomogeneous,
} from '@openshaper/geom';
import type {
  ClampedBasis,
  FairSolver,
  LinearConstraint,
  NurbsCurve,
  NurbsSurface,
} from '@openshaper/geom';
import type { LawName } from './clean-curves';

/** The design curves of one half, all on `K`. */
export interface Design {
  readonly K: ClampedBasis;
  /** Outline control points, `[x0, y0, x1, y1, …]`. */
  readonly O: Float64Array;
  /** Each law's control values on `K`. */
  readonly laws: Readonly<Record<LawName, Float64Array>>;
  /** Interior contour fractions (0 stringer, 1 band edge), ascending. */
  readonly gs: readonly number[];
  /** `'lines'`: per-fraction drop laws' control values; `'stations'`: drop functions of x. */
  readonly contours:
    | {
        readonly kind: 'lines';
        readonly dropD: readonly Float64Array[];
        readonly riseB: readonly Float64Array[];
      }
    | {
        readonly kind: 'stations';
        readonly deck: readonly ((x: number) => number)[];
        readonly bottom: readonly ((x: number) => number)[];
      };
  /** Conic parameters of the rail lines, strictly between 0 (band edge) and 1 (apex). */
  readonly railTs: readonly number[];
  readonly tuckTs: readonly number[];
  /**
   * Where a panel line sits in plan (rule 3), from the column's edge point `(qx, qy)` (band
   * edge on the deck, tuck edge on the bottom), its inward normal `(nx, ny)` and the fraction
   * `g` (0 the stringer, 1 the edge). Omitted: `(qx, g qy)`, the paper's rule.
   */
  readonly panelAt?: PanelAt;
  /**
   * Tip columns (the first and the last) solved with zero first and second derivatives across
   * at the band edge and the tuck edge, so that their panel ranges are exactly one point.
   */
  readonly tipPoles?: boolean;
  /**
   * Every column's speed across at the band edge set to the panel's last chord over its v
   * step (and at the tuck edge to the bottom panel's first), so the column does not have to
   * change speed at the edge where the panel is much narrower than the rail.
   */
  readonly edgeSpeed?: boolean;
}

/** A panel line's plan point: `out = [x, y]`. */
export type PanelAt = (
  qx: number,
  qy: number,
  nx: number,
  ny: number,
  g: number,
  out: [number, number],
) => void;

/** The paper's rule: the panel line at fraction `g` sits at `(qx, g qy)`. */
export const PANEL_ALONG_Y: PanelAt = (qx, qy, _nx, _ny, g, out) => {
  out[0] = qx;
  out[1] = g * qy;
};

/** One line across: its name, range (0 deck, 1 deck rail, 2 tuck, 3 bottom) and v. */
export interface Line {
  readonly name: string;
  readonly range: number;
  readonly v: number;
}

/** The across structure of a board: its lines, knots and the factored solve. */
export interface Across {
  readonly lines: readonly Line[];
  /** Index in `lines` of the deck band edge, the apex and the tuck edge. */
  readonly bandEdge: number;
  readonly apex: number;
  readonly tuckEdge: number;
  readonly basis: ClampedBasis;
  readonly solver: FairSolver;
  /** Constraints: one point per line, then the two stringers' and the apex's tangents. */
  readonly ncons: number;
  /**
   * The tip columns' solve: the same constraints, then zero first and second derivatives at
   * the band edge and at the tuck edge (four more, each with a zero value).
   */
  readonly tipSolver: FairSolver;
  /**
   * The edge-speed solve: the same constraints, then the first derivative across at the band
   * edge and at the tuck edge (two more, valued per column; `Design.edgeSpeed`).
   */
  readonly edgeSolver: FairSolver;
}

/**
 * The lines across, their v and the across solve, for range breaks `breaks` (five values: the
 * deck stringer, the band edge, the apex, the tuck edge, the bottom stringer). `bend` is the
 * weight of the bending energy; the construction must not depend on it (the probe checks).
 */
export function acrossOf(
  breaks: readonly number[],
  gs: readonly number[],
  railTs: readonly number[],
  tuckTs: readonly number[],
  bend = 1,
): Across {
  const [b0, b1, b2, b3, b4] = breaks as [number, number, number, number, number];
  const lines: Line[] = [];
  lines.push({ name: 'deck stringer', range: 0, v: b0 });
  for (const g of gs) lines.push({ name: `deck g ${g}`, range: 0, v: b0 + g * (b1 - b0) });
  lines.push({ name: 'deck band edge', range: 0, v: b1 });
  for (const t of railTs) lines.push({ name: `deck rail t ${t}`, range: 1, v: b1 + t * (b2 - b1) });
  lines.push({ name: 'apex', range: 1, v: b2 });
  for (const t of [...tuckTs].reverse())
    lines.push({ name: `tuck t ${t}`, range: 2, v: b2 + (1 - t) * (b3 - b2) });
  lines.push({ name: 'tuck edge', range: 2, v: b3 });
  for (const g of [...gs].reverse())
    lines.push({ name: `bottom g ${g}`, range: 3, v: b3 + (1 - g) * (b4 - b3) });
  lines.push({ name: 'bottom stringer', range: 3, v: b4 });
  const apex = lines.findIndex((l) => l.name === 'apex');
  const bandEdge = lines.findIndex((l) => l.name === 'deck band edge');
  const tuckEdge = lines.findIndex((l) => l.name === 'tuck edge');
  // knots at every interior line, and a spare knot in each span beside a stringer and the apex,
  // so that every coordinate's conditions leave freedom for the energy to settle
  const vs = lines.map((l) => l.v);
  const spare = [
    0.5 * (vs[0]! + vs[1]!),
    0.5 * (vs[apex - 1]! + vs[apex]!),
    0.5 * (vs[apex]! + vs[apex + 1]!),
    0.5 * (vs[vs.length - 2]! + vs[vs.length - 1]!),
  ];
  const interior = [...vs.slice(1, -1), ...spare].sort((a, b) => a - b);
  const basis = clampedBasis(3, [b0, b0, b0, b0, ...interior, b4, b4, b4, b4]);
  const target = makeCurve({ dim: 3, basis, points: new Float64Array(basis.count * 3) });
  const constraints: LinearConstraint[] = [
    ...lines.map((l) => ({ kind: 'point' as const, t: l.v, value: { x: 0, y: 0, z: 0 } })),
    { kind: 'tangentDirection', t: b0, direction: { x: 0, y: 1, z: 0 } },
    { kind: 'tangentDirection', t: b4, direction: { x: 0, y: 1, z: 0 } },
    { kind: 'tangentDirection', t: b2, direction: { x: 0, y: 0, z: 1 } },
  ];
  const prepare = (cons: LinearConstraint[]): FairSolver => {
    const r = prepareFairSolver({
      target,
      dof: makeDofMap(target, []),
      fairness: { bend, on: 'shape', metric: 'parametric' },
      stiffness: 0,
      constraints: cons,
    });
    if (!r.ok) throw new Error(`across solver: ${r.issues.map((i) => i.message).join('; ')}`);
    return r.value;
  };
  const zero = { x: 0, y: 0, z: 0 };
  const vBe = lines[bandEdge]!.v;
  const vTe = lines[tuckEdge]!.v;
  const tipConstraints: LinearConstraint[] = [
    ...constraints,
    { kind: 'derivative', t: vBe, order: 1, value: zero },
    { kind: 'derivative', t: vBe, order: 2, value: zero },
    { kind: 'derivative', t: vTe, order: 1, value: zero },
    { kind: 'derivative', t: vTe, order: 2, value: zero },
  ];
  const edgeConstraints: LinearConstraint[] = [
    ...constraints,
    { kind: 'derivative', t: vBe, order: 1, value: zero },
    { kind: 'derivative', t: vTe, order: 1, value: zero },
  ];
  return {
    lines,
    bandEdge,
    apex,
    tuckEdge,
    basis,
    solver: prepare(constraints),
    ncons: constraints.length,
    tipSolver: prepare(tipConstraints),
    edgeSolver: prepare(edgeConstraints),
  };
}

/** Workspace for building columns: the across solve's values and output. */
export interface Builder {
  readonly design: Design;
  readonly across: Across;
  /** The net's homogeneous control points, u-major (column `i` is `[i · nv · 4, (i + 1) · nv · 4)`). */
  readonly cw: Float64Array;
  readonly values: Float64Array;
  readonly col: Float64Array;
  /** Inward normals per column, `[nx0, ny0, …]`. */
  readonly normals: Float64Array;
  /** Largest constraint residual of any column solve so far (cm). */
  residual: number;
}

export function builderOf(design: Design, across: Across): Builder {
  const nu = design.K.count;
  const nv = across.basis.count;
  return {
    design,
    across,
    cw: new Float64Array(nu * nv * 4),
    values: new Float64Array(3 * (across.ncons + 4)),
    col: new Float64Array(nv * 4),
    normals: new Float64Array(2 * nu),
    residual: 0,
  };
}

/** Rule 1: the inward normal of column `i` into `b.normals`. */
function normalOf(b: Builder, i: number): void {
  const O = b.design.O;
  const n = b.design.K.count;
  let nx: number;
  let ny: number;
  if (i <= 1) {
    nx = -1;
    ny = 0;
  } else if (i >= n - 2) {
    nx = 1;
    ny = 0;
  } else {
    const dx = O[2 * (i + 1)]! - O[2 * (i - 1)]!;
    const dy = O[2 * (i + 1) + 1]! - O[2 * (i - 1) + 1]!;
    const l = Math.hypot(dx, dy);
    // travelling nose to tail along the plus half, the board is on the right: (-dy, dx) points in
    nx = -dy / l;
    ny = dx / l;
  }
  b.normals[2 * i] = nx;
  b.normals[2 * i + 1] = ny;
}

/** Conic blend weights at parameter `t` with rho `rho`: `[k0, k1, k2]`. */
function conic(t: number, rho: number): [number, number, number] {
  const w = rho / (1 - rho);
  const s = 1 - t;
  const den = s * s + 2 * w * s * t + t * t;
  return [(s * s) / den, (2 * w * s * t) / den, (t * t) / den];
}

/**
 * Rules 2 to 4 for column `i` (its normal already set): the lines' column-`i` points into `v`
 * (`[x, y, z]` per line, in the order of `Across.lines`), then zeros for the conditions that
 * carry none. Returns the number of lines written.
 */
export function linePointsOf(b: Builder, i: number, v: Float64Array): number {
  const d = b.design;
  const L = d.laws;
  const ox = d.O[2 * i]!;
  const oy = d.O[2 * i + 1]!;
  const nx = b.normals[2 * i]!;
  const ny = b.normals[2 * i + 1]!;
  const band = L.band[i]!;
  const tuck = L.tuck[i]!;
  const zqd = L.zqd[i]!;
  const zqb = L.zqb[i]!;
  const zd = L.zd[i]!;
  const zr = L.zr[i]!;
  const qx = ox + band * nx;
  const qy = oy + band * ny;
  const px = ox + tuck * nx;
  const py = oy + tuck * ny;
  const tauD = zqd + band * L.sigD[i]!;
  const tauB = zqb + tuck * L.sigB[i]!;
  const za = tauB + L.apex[i]! * (tauD - tauB);
  let c = 0;
  const put = (x: number, y: number, z: number): void => {
    v[3 * c] = x;
    v[3 * c + 1] = y;
    v[3 * c + 2] = z;
    c++;
  };
  const at = d.panelAt ?? PANEL_ALONG_Y;
  const xy: [number, number] = [0, 0];
  const dropD = (j: number): number =>
    d.contours.kind === 'lines' ? d.contours.dropD[j]![i]! : d.contours.deck[j]!(qx) * (zd - zqd);
  const riseB = (j: number): number =>
    d.contours.kind === 'lines' ? d.contours.riseB[j]![i]! : d.contours.bottom[j]!(px) * (zqb - zr);
  at(qx, qy, nx, ny, 0, xy);
  put(xy[0], xy[1], zd);
  d.gs.forEach((g, j) => {
    at(qx, qy, nx, ny, g, xy);
    put(xy[0], xy[1], zd - dropD(j));
  });
  put(qx, qy, zqd);
  for (const t of d.railTs) {
    const [k0, k1, k2] = conic(t, L.rhoD[i]!);
    put(ox + k0 * band * nx, oy + k0 * band * ny, k0 * zqd + k1 * tauD + k2 * za);
  }
  put(ox, oy, za);
  for (const t of [...d.tuckTs].reverse()) {
    const [k0, k1, k2] = conic(t, L.rhoT[i]!);
    put(ox + k0 * tuck * nx, oy + k0 * tuck * ny, k0 * zqb + k1 * tauB + k2 * za);
  }
  put(px, py, zqb);
  for (let j = d.gs.length - 1; j >= 0; j--) {
    at(px, py, nx, ny, d.gs[j]!, xy);
    put(xy[0], xy[1], zr + riseB(j));
  }
  at(px, py, nx, ny, 0, xy);
  put(xy[0], xy[1], zr);
  // the tangent and derivative conditions carry zero values
  for (let k = 3 * c; k < v.length; k++) v[k] = 0;
  return c;
}

/** Rules 2 to 5 for column `i` (its normal already set): writes the column into `b.cw`. */
function columnOf(b: Builder, i: number): void {
  const d = b.design;
  const v = b.values;
  linePointsOf(b, i, v);
  const tip = d.tipPoles === true && (i === 0 || i === d.K.count - 1);
  const A = b.across;
  let extra = tip ? 4 : 0;
  let solver = tip ? A.tipSolver : A.solver;
  if (!tip && d.edgeSpeed === true) {
    // the panels' chords next to the edges, per unit v, in the direction of increasing v
    const lv = A.lines;
    const be = A.bandEdge;
    const te = A.tuckEdge;
    const o = 3 * A.ncons;
    for (let k = 0; k < 3; k++) {
      v[o + k] = (v[3 * be + k]! - v[3 * (be - 1) + k]!) / (lv[be]!.v - lv[be - 1]!.v);
      v[o + 3 + k] = (v[3 * (te + 1) + k]! - v[3 * te + k]!) / (lv[te + 1]!.v - lv[te]!.v);
    }
    extra = 2;
    solver = A.edgeSolver;
  }
  const rep = solveFairInto(
    solver,
    v.subarray(0, 3 * (A.ncons + extra)),
    b.col,
  );
  if (rep.constraintResidual > b.residual) b.residual = rep.constraintResidual;
  b.cw.set(b.col, i * b.col.length);
}

/** Builds columns `cols` (all when omitted) of the net, normals first. */
export function buildColumns(b: Builder, cols?: readonly number[]): void {
  const n = b.design.K.count;
  const all = cols ?? Array.from({ length: n }, (_, i) => i);
  for (const i of all) normalOf(b, i);
  for (const i of all) columnOf(b, i);
}

/** The net as a surface (a copy of the builder's control points). */
export const netOf = (b: Builder): NurbsSurface =>
  surfaceFromHomogeneous({ u: b.design.K, v: b.across.basis, cw: b.cw });

/** A law's control values, from a curve on `K`. */
export function controlsOf(c: NurbsCurve): Float64Array {
  const h = c.dim + 1;
  const out = new Float64Array(c.basis.count * c.dim);
  for (let i = 0; i < c.basis.count; i++)
    for (let k = 0; k < c.dim; k++) out[i * c.dim + k] = c.cw[i * h + k]! / c.cw[i * h + c.dim]!;
  return out;
}

/** The value of a law given by control values on `K`, at `s` (for checks). */
export function lawAt(K: ClampedBasis, ctrl: Float64Array, s: number): number {
  return curvePoint(makeCurve({ dim: 1, basis: K, points: ctrl }), s);
}
