// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Surface-analysis rendering: settings types, field ranges and the GPU attributes.
 * Pure of React so it can be unit-tested; the shader lives in `analysis-material.ts`.
 *
 * The fields come from the kernel (`analyseMesh`, run in the tessellation worker). A
 * derived per-vertex field is a *view* of the one surface, never a second surface.
 */
import type { BoardMesh, MeshAnalysis } from '@openshaper/kernel';
import { BufferAttribute, type BufferGeometry } from 'three';

export * from './analysis-settings';
import type { AnalysisField, AnalysisSettings, CurvatureChannel } from './analysis-settings';

/** The kernel array a field reads. */
export const fieldArray = (
  a: MeshAnalysis,
  field: AnalysisField,
  channel: CurvatureChannel,
): Float32Array =>
  field === 'curvature'
    ? channel === 'mean'
      ? a.mean
      : a.maxCurvature
    : field === 'slope'
      ? a.slope
      : a.concave;

/** The scale extent a field is drawn with: its diverging half-range, or sequential top. */
export interface FieldRange {
  /** κ (1/cm), degrees or cm: the value at the end of the scale. */
  extent: number;
  /** Whether the scale is diverging (signed, zero at the centre). */
  diverging: boolean;
}

const rangeCache = new WeakMap<Float32Array, number>();

/** The 98th percentile of |v| over finite values: robust against a few tip spikes. */
export function robustExtent(values: Float32Array, signed: boolean): number {
  const hit = rangeCache.get(values);
  if (hit !== undefined) return hit;
  const xs: number[] = [];
  const stride = Math.max(1, Math.floor(values.length / 20000));
  for (let i = 0; i < values.length; i += stride) {
    const v = values[i]!;
    if (Number.isFinite(v)) xs.push(signed ? Math.abs(v) : v);
  }
  xs.sort((a, b) => a - b);
  const out = xs.length ? xs[Math.min(xs.length - 1, Math.floor(xs.length * 0.98))]! : 0;
  rangeCache.set(values, out);
  return out;
}

const MIN_EXTENT: Record<AnalysisField, number> = { curvature: 1e-4, slope: 1, concave: 1e-3 };

/** Resolve the scale for a field from settings and data. */
export function resolveRange(
  s: AnalysisSettings,
  field: AnalysisField,
  values: Float32Array | null,
): FieldRange {
  const diverging = field === 'concave' || (field === 'curvature' && s.curvatureChannel === 'mean');
  let extent: number;
  if (!s.rangeAuto || !values) {
    const r = s.range[field];
    extent = field === 'curvature' ? 1 / Math.max(r, 1e-3) : r;
  } else {
    extent = robustExtent(values, diverging);
  }
  return { extent: Math.max(extent, MIN_EXTENT[field]), diverging };
}

/** Bit flags of which fields a mesh has valid (non-NaN) values for. */
const sane = (a: Float32Array): Float32Array => {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const v = a[i]!;
    out[i] = Number.isFinite(v) ? v : 0;
  }
  return out;
};

/** Attribute names the analysis shader reads. */
export const FIELD_ATTRIBUTES = ['aMean', 'aMax', 'aSlope', 'aConcave', 'aValid'] as const;

/**
 * Add the analysis fields to `g` as vertex attributes (NaN → 0 plus a validity pair, so
 * a masked vertex is drawn neutral). Adding attributes leaves position / index alone: the
 * hull geometry is not rebuilt (FR-10). Returns false if `g` and `mesh` are not the same mesh.
 */
export function attachFieldAttributes(g: BufferGeometry, mesh: BoardMesh): boolean {
  const a = mesh.analysis;
  const n = mesh.positions.length / 3;
  if (!a || g.getAttribute('position').count !== n) return false;
  const valid = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    valid[i * 2] = Number.isFinite(a.mean[i]!) ? 1 : 0;
    valid[i * 2 + 1] = Number.isFinite(a.concave[i]!) ? 1 : 0;
  }
  g.setAttribute('aMean', new BufferAttribute(sane(a.mean), 1));
  g.setAttribute('aMax', new BufferAttribute(sane(a.maxCurvature), 1));
  g.setAttribute('aSlope', new BufferAttribute(sane(a.slope), 1));
  g.setAttribute('aConcave', new BufferAttribute(sane(a.concave), 1));
  g.setAttribute('aValid', new BufferAttribute(valid, 2));
  return true;
}

/** Linear interpolation of a per-vertex field at barycentric (u, v, w) of a triangle. */
export function sampleField(
  values: Float32Array,
  tri: [number, number, number],
  bary: [number, number, number],
): number {
  const a = values[tri[0]]!;
  const b = values[tri[1]]!;
  const c = values[tri[2]]!;
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return NaN;
  return a * bary[0] + b * bary[1] + c * bary[2];
}
