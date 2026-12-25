// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board's volume, centre and areas, integrated over its surfaces (no mesh). The faces are piecewise
 * cubic, so with {@link ORDER} Gauss points per span each way the volume and its moment are exact to
 * rounding; the surface area, whose integrand is a square root, converges with the spans.
 */
import {
  createScratch,
  curveEvalBatchInto,
  gaussLegendre,
  isoCurve,
  surfaceEvalGridInto,
} from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import type { BoardSurface, CleanFace } from './finish';

/** Gauss points per span: the volume's moment has degree 3 * 3 + 2 = 11 in each parameter, which 6 points integrate exactly. */
const ORDER = 6;

export interface CleanMeasure {
  /** cm³. */
  readonly volume: number;
  /** The volume's centroid along the board, cm from the tail. */
  readonly centreX: number;
  /** The outline's area, cm². */
  readonly planArea: number;
  /** cm². */
  readonly surfaceArea: number;
  /** The length of the summed normal over the whole surface, cm²: 0 for a closed one. */
  readonly open: number;
}

/** The Gauss points and weights of every span of a knot vector. */
function points(basis: NurbsSurface['u']): { at: Float64Array; weight: Float64Array } {
  const { nodes, weights } = gaussLegendre(ORDER);
  const knots = [...new Set(basis.knots)].filter(
    (k) => k >= basis.domain[0] && k <= basis.domain[1],
  );
  const at: number[] = [];
  const weight: number[] = [];
  for (let i = 0; i + 1 < knots.length; i++) {
    const h = 0.5 * (knots[i + 1]! - knots[i]!);
    const m = 0.5 * (knots[i + 1]! + knots[i]!);
    for (let q = 0; q < ORDER; q++) {
      at.push(m + h * nodes[q]!);
      weight.push(h * weights[q]!);
    }
  }
  return { at: Float64Array.from(at), weight: Float64Array.from(weight) };
}

/** The integrals over a set of faces that close a body, each with the sense of its `Su x Sv`. */
export function integrateFaces(
  faces: readonly Pick<CleanFace, 'surface' | 'outward'>[],
): Omit<CleanMeasure, 'planArea'> {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  let volume = 0;
  let moment = 0;
  let surfaceArea = 0;
  const sum = [0, 0, 0];
  for (const f of faces) {
    const u = points(f.surface.u);
    const v = points(f.surface.v);
    const nv = v.at.length;
    const d = new Float64Array(9 * u.at.length * nv);
    surfaceEvalGridInto(f.surface, u.at, v.at, 1, d, sc);
    const sign = f.outward ? 1 : -1;
    for (let i = 0; i < u.at.length; i++)
      for (let j = 0; j < nv; j++) {
        const o = 9 * (i * nv + j);
        const w = u.weight[i]! * v.weight[j]!;
        const nx = d[o + 4]! * d[o + 8]! - d[o + 5]! * d[o + 7]!;
        const ny = d[o + 5]! * d[o + 6]! - d[o + 3]! * d[o + 8]!;
        const nz = d[o + 3]! * d[o + 7]! - d[o + 4]! * d[o + 6]!;
        const [x, y, z] = [d[o]!, d[o + 1]!, d[o + 2]!];
        volume += (sign * w * (x * nx + y * ny + z * nz)) / 3;
        moment += (sign * w * x * x * nx) / 2;
        surfaceArea += w * Math.hypot(nx, ny, nz);
        sum[0] = sum[0]! + sign * w * nx;
        sum[1] = sum[1]! + sign * w * ny;
        sum[2] = sum[2]! + sign * w * nz;
      }
  }
  return {
    volume,
    centreX: moment / volume,
    surfaceArea,
    open: Math.hypot(sum[0]!, sum[1]!, sum[2]!),
  };
}

const measures = new WeakMap<BoardSurface, CleanMeasure>();

/** The area between the stringer and the ring's apex line, which is half the outline: nose to tail, its y outward. */
function halfArea(ring: NurbsSurface): number {
  const apex = isoCurve(ring, 'v', 2);
  const t = points(apex.basis as NurbsSurface['u']);
  const e = new Float64Array(6 * t.at.length);
  curveEvalBatchInto(apex, t.at, 1, e, createScratch({ maxDegree: 3, maxDerivs: 1 }));
  let half = 0;
  for (let i = 0; i < t.at.length; i++)
    half += 0.5 * t.weight[i]! * (e[6 * i]! * e[6 * i + 4]! - e[6 * i + 1]! * e[6 * i + 3]!);
  return Math.abs(half);
}

/** The integrals of `c` (module comment), once. */
export function measureClean(c: BoardSurface): CleanMeasure {
  const hit = measures.get(c);
  if (hit) return hit;
  const { ring, right = ring } = c.parts;
  const planArea = halfArea(ring.band) + halfArea(right.band);
  const out: CleanMeasure = { ...integrateFaces(c.faces), planArea };
  measures.set(c, out);
  return out;
}
