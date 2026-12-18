// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rung F0 of docs/design/bottom-features-authoring.md (section 5): a depth law a(u) times a profile p(w) as an EXACT
 * tensor term on a flat fill (knot insertion into each 1-D spline, then the product), pure and analytic.
 *
 * ===== Prediction and falsifier (written before the first run) =====
 * What: a flat fill (z = 0) with x = L u and y = Y (1 - 2 w) as exact tensor controls (Greville placement), U knots
 * uneven, W knots with the triple stringer knot at 1/2. Three terms, none fitted (the controls are given numbers):
 *   concave: law of 3 free controls (6 spans, knots a subset of U), profile of 3 free controls (6 spans, centred);
 *   double:  the same law, two lobes of 3 free controls each (the profile's own knots, mirrored about 1/2);
 *   vee:     the same law, an open profile of 7 controls (every control free, nonzero at the foot).
 * Prediction (A, from the construction: insertion is exact in exact arithmetic, so what is left is rounding):
 *   - the miss of the refined surface against the closed-form product a(u) p(w) of the two coarse 1-D splines, over a
 *     grid that includes every knot and both ends: under 1e-13 (a few ulps of values near 1);
 *   - one-sided derivatives (value, first and second order, both directions and the mixed) from the left and from the
 *     right of every interior knot of the common net, including the triple stringer knot and the lobes' flat ends:
 *     differ by under 1e-11;
 *   - the volume between the fill and the term (Gauss on every span pair) equals 2 L Y (integral of a) (integral of p)
 *     from the controls and the basis integrals (T_{i+4} - T_i) / 4: relative miss under 1e-13;
 *   - the net size is the fill's U count by the fill's W count plus the profile knots that are new (each is one W row);
 *   - the flat ends: every control outside the lobes is exactly zero, so the term is zero, with zero slope and curvature,
 *     at both ends of each lobe.
 * Falsifier (the rung stops and reports; no tolerance is changed): any miss of the product over 1e-12; any one-sided
 * derivative difference over 1e-9 (the note's C2 bound); a volume relative miss over 1e-12; or a term nonzero outside
 * its lobes.
 */
import {
  clampedBasis,
  makeSurface,
  surfaceDerivatives,
  surfacePoint,
  gaussLegendre,
} from '@openshaper/geom';
import type { NurbsSurface, SurfaceDerivs } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import {
  evalLocal,
  exactTermNet,
  freeCount,
  lobedLayout,
  openLayout,
  splineIntegral,
  splineOf,
} from './test-support/feature-term';
import type { FeatureTerm } from './test-support/feature-term';

const L = 170;
const Y = 20;
const UK = [0.08, 0.15, 0.22, 0.31, 0.4, 0.5, 0.58, 0.69, 0.78, 0.85, 0.93];
const WK = [0.07, 0.19, 0.31, 0.5, 0.5, 0.5, 0.69, 0.81, 0.93];

/** A flat fill: exact tensor controls, x = L u, y = Y (1 - 2 w), z = 0. */
function flatFill(): NurbsSurface {
  const u = clampedBasis(3, [0, 0, 0, 0, ...UK, 1, 1, 1, 1]);
  const v = clampedBasis(3, [0, 0, 0, 0, ...WK, 1, 1, 1, 1]);
  const g = (k: ArrayLike<number>, i: number): number => (k[i + 1]! + k[i + 2]! + k[i + 3]!) / 3;
  const pts = new Float64Array(3 * u.count * v.count);
  for (let i = 0; i < u.count; i++)
    for (let j = 0; j < v.count; j++) {
      const k = 3 * (i * v.count + j);
      pts[k] = L * g(u.knots, i);
      pts[k + 1] = Y * (1 - 2 * g(v.knots, j));
    }
  return makeSurface({ u, v, points: pts });
}

const lawLayout = lobedLayout(0, 1, [[0.08, 0.15, 0.31, 0.5, 0.69, 0.85, 0.93]]);
const law = splineOf(lawLayout, [0.2, 0.35, 0.1]);

const lobe = (a: number, b: number, spans: number): number[] =>
  Array.from({ length: spans + 1 }, (_, i) => a + ((b - a) * i) / spans);
/** Symmetric about `c`, the centre knot exactly c (spans even). */
const centred = (c: number, half: number, spans: number): number[] =>
  Array.from({ length: spans + 1 }, (_, i) => c + half * ((2 * i) / spans - 1));
const mirror = (l: readonly number[]): number[] => l.map((t) => 1 - t).reverse();

const TERMS: Record<string, FeatureTerm> = {
  concave: {
    law,
    profile: splineOf(lobedLayout(0, 1, [centred(0.5, 0.35, 6)]), [0.5, 1, 0.5]),
  },
  double: {
    law,
    profile: splineOf(
      lobedLayout(0, 1, [lobe(0.1, 0.4, 6), mirror(lobe(0.1, 0.4, 6))]),
      [0.3, 0.8, 0.3, 0.3, 0.8, 0.3],
    ),
  },
  vee: {
    law,
    profile: splineOf(openLayout(0, 1, [0.337, 0.5, 0.663]), [1, 0.6, 0.15, 0, 0.15, 0.6, 1]),
  },
};

describe('rung F0: the exact tensor term a(u) p(w) on a flat fill', () => {
  for (const [name, term] of Object.entries(TERMS)) {
    it(`${name}: product, continuity, volume, flat ends`, () => {
      const fill = flatFill();
      const net = exactTermNet(fill, [term]);
      const S = net.S;
      // net size: U unchanged, W plus the new profile knots (the stringer's triple knot is already there)
      const newW = new Set(
        Array.from(term.profile.layout.knots).filter((k) => !WK.includes(k) && k !== 0 && k !== 1),
      );
      expect(S.u.count).toBe(fill.u.count);
      expect(S.v.count).toBe(fill.v.count + newW.size);
      // the product: every knot and both ends, plus offsets inside the spans
      const us = [...new Set(Array.from(S.u.knots))];
      const ws = [...new Set(Array.from(S.v.knots))];
      const grid = (k: number[]): number[] => {
        const g: number[] = [...k];
        for (let i = 0; i + 1 < k.length; i++)
          g.push(k[i]! + 0.31 * (k[i + 1]! - k[i]!), k[i]! + 0.77 * (k[i + 1]! - k[i]!));
        return g;
      };
      let miss = 0;
      for (const u of grid(us))
        for (const w of grid(ws))
          miss = Math.max(
            miss,
            Math.abs(surfacePoint(S, u, w).z - evalLocal(term.law, u) * evalLocal(term.profile, w)),
          );
      console.log(`F0 ${name}: product miss ${miss.toExponential(2)}`);
      expect(miss).toBeLessThan(1e-12);
      // C2 across every interior knot, both directions, from the two sides
      const dif = (a: SurfaceDerivs, b: SurfaceDerivs): number =>
        Math.max(
          Math.abs(a.S.z - b.S.z),
          Math.abs(a.Su.z - b.Su.z),
          Math.abs(a.Sv.z - b.Sv.z),
          Math.abs(a.Suu.z - b.Suu.z),
          Math.abs(a.Suv.z - b.Suv.z),
          Math.abs(a.Svv.z - b.Svv.z),
        );
      let jump = 0;
      const probe = [0.043, 0.2, 0.37, 0.5, 0.64, 0.88];
      for (const k of us.filter((t) => t > 0 && t < 1))
        for (const w of probe) {
          const l = surfaceDerivatives(S, k, w, 2, { u: 'left', v: 'right' });
          const r = surfaceDerivatives(S, k, w, 2, { u: 'right', v: 'right' });
          jump = Math.max(jump, dif(l, r));
        }
      for (const k of ws.filter((t) => t > 0 && t < 1))
        for (const u of probe) {
          const l = surfaceDerivatives(S, u, k, 2, { u: 'right', v: 'left' });
          const r = surfaceDerivatives(S, u, k, 2, { u: 'right', v: 'right' });
          jump = Math.max(jump, dif(l, r));
        }
      console.log(`F0 ${name}: one-sided derivative difference ${jump.toExponential(2)}`);
      expect(jump).toBeLessThan(1e-9);
      // volume against the analytic integral
      const rule = gaussLegendre(4);
      let vol = 0;
      for (let i = 0; i + 1 < us.length; i++)
        for (let j = 0; j + 1 < ws.length; j++) {
          const [u0, u1, w0, w1] = [us[i]!, us[i + 1]!, ws[j]!, ws[j + 1]!];
          for (let a = 0; a < 4; a++)
            for (let b = 0; b < 4; b++) {
              const u = u0 + ((rule.nodes[a]! + 1) / 2) * (u1 - u0);
              const w = w0 + ((rule.nodes[b]! + 1) / 2) * (w1 - w0);
              vol +=
                (rule.weights[a]! / 2) *
                (u1 - u0) *
                (rule.weights[b]! / 2) *
                (w1 - w0) *
                surfacePoint(S, u, w).z;
            }
        }
      vol *= 2 * L * Y;
      const exact = 2 * L * Y * splineIntegral(term.law) * splineIntegral(term.profile);
      const rel = Math.abs(vol - exact) / Math.abs(exact);
      console.log(
        `F0 ${name}: volume ${vol.toFixed(9)} analytic ${exact.toFixed(9)} relative ${rel.toExponential(2)}`,
      );
      expect(rel).toBeLessThan(1e-12);
      // flat ends: everything outside the lobes is exactly zero
      const out = term.law.controls.filter((_, i) => !term.law.layout.free[i]);
      expect(out.every((c) => c === 0)).toBe(true);
      expect(Math.abs(surfacePoint(S, 0.05, 0.5).z)).toBe(0);
      expect(freeCount(term.law.layout)).toBe(3);
    });
  }
});
