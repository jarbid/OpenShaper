// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the faired, constrained least-squares net of one half of a mirror board
 * (docs/design/compile-study.md, stage 6). The solve is `geom`'s `approximateSurface`; this
 * file only chooses its knots, its constraints and its fairness, and reads the result.
 *
 * **Continuity by multiplicity.** The seams across (the band edges, the apex) and the feature
 * lines along (corner arcs, piece ends, rail keys) are knot lines of the net. A bicubic net is
 * C2 across a simple knot and C1 across a double one, so the "G2" variant puts every seam and
 * feature on a simple knot and the "G1" variant on a double knot. Both need the data's
 * parameter speed matched across the seams (`fit-layout.ts`).
 *
 * **The mirror planes** (the stringer at v = 0 and v = end; the nose's and the tail's
 * crossings at s = 0 and 1) are held by exact linear constraints at the Greville abscissae of
 * the edge: y = 0 (G0 with the mirrored half); the first derivative across the edge with no x
 * or z part (G1: the surface meets its mirror image tangent-continuously); the second derivative
 * across with no y part (G2). A designed crease (a vee's crest) keeps y = 0 only.
 */
import { approximateSurface, clampedBasis, knotsFromBreaks } from '@openshaper/geom';
import type {
  ClampedBasis,
  FairnessWeights,
  NurbsSurface,
  SurfaceConstraint,
  SurfaceFit,
} from '@openshaper/geom';
import type { HalfLayout } from './fit-layout';

/** The net's degree in both directions. */
export const DEGREE = 3;

export type Variant = 'G1' | 'G2';

export interface NetOptions {
  readonly variant: Variant;
  /** Plain interior breaks along s (simple knots). */
  readonly sBreaks: readonly number[];
  /** Feature lines along s (in s), each a knot line: single (G2) or double (G1). */
  readonly features: readonly number[];
  /** Interior breaks within each across range, as fractions of the range in (0, 1). */
  readonly vFracs: readonly (readonly number[])[];
  /** Bending weight of the fit's fairness (0: none). */
  readonly bend: number;
  /** Which mirror edges are creases: the deck stringer, the bottom stringer. */
  readonly creases?: { readonly deck?: boolean; readonly bottom?: boolean };
}

/** `n` even spans as interior fractions `1/n, …, (n-1)/n`. */
export const evenBreaks = (n: number): number[] =>
  Array.from({ length: n - 1 }, (_, j) => (j + 1) / n);

/** A knot vector from interior breaks with one multiplicity each; ends clamped. */
function basisOf(
  lo: number,
  hi: number,
  inner: readonly number[],
  mults: readonly number[],
): ClampedBasis {
  const b = [lo, ...inner, hi];
  const m = [DEGREE + 1, ...mults, DEGREE + 1];
  return clampedBasis(DEGREE, knotsFromBreaks(b, m));
}

/**
 * The s basis: the plain breaks and every feature line as a knot (of multiplicity `mult`); a
 * plain break closer than `1e-6` to a feature is the feature's.
 */
export function sBasis(
  breaks: readonly number[],
  features: readonly number[],
  mult: number,
): ClampedBasis {
  const inner: { x: number; m: number }[] = features.map((x) => ({ x, m: mult }));
  for (const x of breaks) {
    if (features.every((f) => Math.abs(f - x) > 1e-6)) inner.push({ x, m: 1 });
  }
  inner.sort((a, b) => a.x - b.x);
  return basisOf(
    0,
    1,
    inner.map((e) => e.x),
    inner.map((e) => e.m),
  );
}

/** The v basis: each range with its interior breaks; the range breaks get multiplicity `mult`. */
export function vBasis(
  layout: HalfLayout,
  fracs: readonly (readonly number[])[],
  mult: number,
): ClampedBasis {
  const inner: number[] = [];
  const mults: number[] = [];
  for (let r = 0; r < 4; r++) {
    const a = layout.breaks[r]!;
    const w = layout.widths[r]!;
    if (r > 0) {
      inner.push(a);
      mults.push(mult);
    }
    for (const f of fracs[r]!) {
      inner.push(a + f * w);
      mults.push(1);
    }
  }
  return basisOf(0, layout.breaks[4]!, inner, mults);
}

/** The Greville abscissae of a basis. */
export function greville(b: ClampedBasis): number[] {
  const out: number[] = [];
  for (let i = 0; i < b.count; i++) {
    let s = 0;
    for (let j = 1; j <= DEGREE; j++) s += b.knots[i + j]!;
    out.push(s / DEGREE);
  }
  return out;
}

const ZERO = { x: 0, y: 0, z: 0 } as const;

/** The mirror-plane constraints of a net on bases `u` (s) and `v` (module comment). */
export function mirrorConstraints(
  u: ClampedBasis,
  v: ClampedBasis,
  variant: Variant,
  creases: NetOptions['creases'] = {},
): SurfaceConstraint[] {
  const out: SurfaceConstraint[] = [];
  const vEnd = v.domain[1];
  const edge = (fixed: 'u' | 'v', at: number, along: readonly number[], crease: boolean): void => {
    for (const t of along) {
      const uv = fixed === 'u' ? { u: at, v: t } : { u: t, v: at };
      out.push({ kind: 'point', uv, value: ZERO, axes: 2 });
      if (crease) continue;
      const d1 =
        fixed === 'u' ? { du: 1 as const, dv: 0 as const } : { du: 0 as const, dv: 1 as const };
      out.push({ kind: 'derivative', uv, ...d1, value: ZERO, axes: 5 });
      if (variant === 'G2') {
        const d2 =
          fixed === 'u' ? { du: 2 as const, dv: 0 as const } : { du: 0 as const, dv: 2 as const };
        out.push({ kind: 'derivative', uv, ...d2, value: ZERO, axes: 2 });
      }
    }
  };
  const gu = greville(u);
  const gv = greville(v);
  edge('u', 0, gv, false);
  edge('u', 1, gv, false);
  edge('v', 0, gu, creases.deck === true);
  edge('v', vEnd, gu, creases.bottom === true);
  return out;
}

export interface Net {
  readonly surface: NurbsSurface;
  readonly fit: SurfaceFit;
  /** Warnings the fit returned (dependent constraints and the like), by code. */
  readonly warnings: ReadonlyMap<string, number>;
  readonly ms: number;
  readonly controls: number;
}

/** Fits a net to `points` at `uv` (from `siteData`) with the options. Throws on a failed fit. */
export function fitNet(
  layout: HalfLayout,
  points: Float64Array,
  uv: Float64Array,
  opts: NetOptions,
): Net {
  const mult = opts.variant === 'G1' ? 2 : 1;
  const u = sBasis(opts.sBreaks, opts.features, mult);
  const v = vBasis(layout, opts.vFracs, mult);
  const constraints = mirrorConstraints(u, v, opts.variant, opts.creases);
  const fairness: FairnessWeights | undefined = opts.bend > 0 ? { bend: opts.bend } : undefined;
  const t0 = performance.now();
  const r = approximateSurface(
    points,
    { uv },
    {
      u,
      v,
      constraints,
      ...(fairness === undefined ? {} : { fairness }),
    },
  );
  const ms = performance.now() - t0;
  if (!r.ok) throw new Error(r.issues.map((i) => `${i.code}: ${i.message}`).join('; '));
  const warnings = new Map<string, number>();
  for (const i of r.issues) warnings.set(i.code, (warnings.get(i.code) ?? 0) + 1);
  return { surface: r.value.surface, fit: r.value, warnings, ms, controls: u.count * v.count };
}
