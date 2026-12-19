// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rung P0 of docs/design/convert-channel-patch.md (section 7): the analytic oracle for a channel as its own face. Ungated,
 * pure, fast. Written before its first run.
 *
 * What: a bicubic parent bottom whose plan puts the lips of a channel group on w iso-lines, cut exactly along them
 * (geom's splitSurface), each strip face degree-elevated across from 3 to 4 (geom) with the term -(8/3) D a_i added on
 * control row 2 only. The parent is flat (z = 0) in the main cases and a tilted plane z = 0.02 x - 0.03 y in the others.
 * Four plans: a straight outline, then a curved outline, each with one channel (lips at 3.0, 3.8 from the outline) and
 * two channels (lips 3.0, 3.8, 4.2, 5.0: one flat between). The foot lies a tuck g(u) inside the outline; the lips are
 * exact y-translates of the outline (E linear in w on the band, one slope 50 cm per unit w). a(u) is a cubic B-spline
 * law on U with 3 zero controls beyond each end. The closed form is z = z_parent(x, y) + D a(x) f(t), f(t) = -(1 - t^2)^2,
 * t = 2 (d - d_a) / (d_b - d_a) - 1, d = outline(x) - y. D = 0.3, b = 0.4.
 *
 * Prediction (A, section 3 of the note): the construction is exact in exact arithmetic, so every number below is
 * rounding: the miss against the closed form at most 1e-14 of D; the angle across a lip at most 1e-11 degrees; the
 * curvature step equals a(x) J, J = 8 D / b^2 = 15 /cm, to 1e-11 of J; the shift delta (the odd part of the deviation, its
 * projection on the closed form's f'; one inner product, no solve) at most 1e-13 cm; the volume of a strip's term equals
 * -D b (16/15) times the integral of a (closed form: the B-spline integral) to 1e-13 relative; the cut leaves the parent
 * unchanged to 1e-13 and neighbouring faces share their boundary controls bit for bit. The criterion at zone 0
 * (judgeColumn with no step lines, so every sample is judged "away") reads |c - c_ref| at most 1e-6 /cm and a slope angle at
 * most 1e-6 degrees (5e5 and 1e6 times stricter than CHANNEL_CRITERION's 0.5 and 1).
 *
 * Falsifier (the note's, P0; the test fails if any holds):
 *   - miss over 1e-12 of D anywhere on a strip;
 *   - the angle between the normals across a lip over 1e-9 degrees, at any u;
 *   - the curvature step across a lip off a(x) J by more than 1e-9 J, at any u (and a nonzero step where a = 0);
 *   - |delta| over 1e-12 cm in any column;
 *   - the volume off D b (16/15) integral(a) by more than 1e-12 relative;
 *   - the zone-0 criterion over the values above.
 * Also checked: the oracle can fail (a control moved by 1e-6, and a law shifted by one column, are both seen).
 */
import {
  curvePoint,
  makeCurve,
  normalCurvature,
  surfaceDerivatives,
  surfaceNormal,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { clampedBasis } from '@openshaper/geom';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHANNEL_CRITERION } from './clean-budget';
import { judgeColumn } from './channels-criterion';
import {
  bandOf,
  columnE,
  cubicBasis,
  cutAtLips,
  elevatedStrip,
  fullKnots,
  grevilleOf,
  integrateFace,
  lawIntegral,
  lipWs,
  netOf,
  profile,
  profileT,
  spansOf,
  stripNet,
} from './channel-patch';
import type { Face } from './channel-patch';

const D = 0.3;
const L = 100;
const SLOPE = 50;
const W1 = 0.04;
const OUT_KNOTS = [0.01, 0.02, 0.03];
const IN_KNOTS = [0.1, 0.2, 0.3, 0.4];
const U = cubicBasis(L, [10, 20, 30, 40, 50, 60, 70, 80, 90]);
// a cubic law on U: 3 zero controls beyond the start, 4 beyond the end (peak 1)
const A_CTL = Float64Array.from([0, 0, 0, 0.4, 0.9, 1, 1, 0.8, 0.3, 0, 0, 0, 0]);
const aCurve = makeCurve({ dim: 1, basis: U, points: A_CTL });
const aAt = (x: number): number => curvePoint(aCurve, x) as number;
const RAD = 180 / Math.PI;

interface Case {
  readonly name: string;
  readonly curved: boolean;
  readonly d: readonly number[];
  readonly tilt: readonly [number, number];
}
const CASES: Case[] = [
  { name: 'straight, one channel, flat', curved: false, d: [3, 3.8], tilt: [0, 0] },
  { name: 'curved, one channel, flat', curved: true, d: [3, 3.8], tilt: [0, 0] },
  { name: 'curved, two channels, flat', curved: true, d: [3, 3.8, 4.2, 5], tilt: [0, 0] },
  {
    name: 'straight, two channels, tilted',
    curved: false,
    d: [3, 3.8, 4.2, 5],
    tilt: [0.02, -0.03],
  },
  { name: 'curved, two channels, tilted', curved: true, d: [3, 3.8, 4.2, 5], tilt: [0.02, -0.03] },
];

interface Built {
  readonly c: Case;
  readonly B: NurbsSurface;
  readonly lips: number[];
  readonly faces: Face[];
  readonly strips: NurbsSurface[];
  readonly outline: (x: number) => number;
}

function build(c: Case, a: ArrayLike<number> = A_CTL): Built {
  const lips = lipWs(c.d, W1, SLOPE);
  const W = clampedBasis(3, fullKnots([...OUT_KNOTS, ...lips, ...IN_KNOTS]));
  const band = bandOf(W, lips);
  const cCtl = Float64Array.from({ length: U.count }, (_, i) =>
    c.curved ? 22 + 3 * Math.sin(0.8 * i) : 22,
  );
  const gCtl = Float64Array.from({ length: U.count }, (_, i) =>
    c.curved ? 1.5 + 0.4 * Math.cos(0.5 * i) : 1.5,
  );
  const pts = new Float64Array(3 * U.count * W.count);
  for (let i = 0; i < U.count; i++) {
    const x = grevilleOf(U, i);
    const yf = cCtl[i]! - gCtl[i]!;
    const E = columnE(W, band, W1, SLOPE, c.d[0]! - gCtl[i]!, yf);
    for (let j = 0; j < W.count; j++) {
      const y = yf - E[j]!;
      pts.set([x, y, c.tilt[0] * x + c.tilt[1] * y], 3 * (i * W.count + j));
    }
  }
  const B = netOf(U, W, pts);
  const cCurve = makeCurve({ dim: 1, basis: U, points: cCtl });
  const faces = cutAtLips(B, lips);
  const strips = faces.filter((f) => f.kind === 'strip').map((f) => stripNet(f.surface, D, a));
  return { c, B, lips, faces, strips, outline: (x) => curvePoint(cCurve, x) as number };
}

/** The closed form of a strip face's height at plan point (x, y). */
const closed = (b: Built, k: number, x: number, y: number): number => {
  const dA = b.c.d[2 * k]!;
  const dB = b.c.d[2 * k + 1]!;
  const d = b.outline(x) - y;
  return b.c.tilt[0] * x + b.c.tilt[1] * y + D * aAt(x) * profile((2 * (d - dA)) / (dB - dA) - 1);
};

const us = (n: number): number[] => Array.from({ length: n }, (_, i) => (L * i) / (n - 1));
const rows: string[] = [];
const note = (s: string): void => {
  rows.push(s);
};

describe('P0: a channel as its own face (analytic oracle)', () => {
  const built = CASES.map((c) => build(c));

  it('cuts exactly: faces equal the parent, share boundary controls, flats are one span', () => {
    let worst = 0;
    for (const b of built) {
      const nch = b.c.d.length / 2;
      expect(b.faces.length).toBe(2 * nch + 1);
      for (const f of b.faces) {
        const [v0, v1] = [f.w0, f.w1];
        for (const u of us(81))
          for (let q = 0; q <= 8; q++) {
            const v = v0 + ((v1 - v0) * q) / 8;
            const p = surfacePoint(f.surface, u, v);
            const r = surfacePoint(b.B, u, v);
            worst = Math.max(worst, Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z));
          }
        if (f.kind === 'strip' || f.kind === 'flat') expect(spansOf(f.surface.v).length).toBe(2);
      }
      for (let k = 0; k + 1 < b.faces.length; k++) {
        const [A, C] = [b.faces[k]!.surface, b.faces[k + 1]!.surface];
        for (let i = 0; i < A.u.count; i++) {
          const pa = Array.from(A.cw).slice(
            4 * (i * A.v.count + A.v.count - 1),
            4 * (i * A.v.count + A.v.count),
          );
          const pc = Array.from(C.cw).slice(4 * (i * C.v.count), 4 * (i * C.v.count + 1));
          expect(pa).toEqual(pc);
        }
      }
    }
    note(
      `cut: faces vs parent, worst |dP| ${worst.toExponential(2)} cm; boundary controls shared bit for bit`,
    );
    expect(worst).toBeLessThanOrEqual(1e-13);
  });

  it('the strip is a(x) f(t) to 1e-12 of D, on flat and tilted parents', () => {
    for (const b of built) {
      let worst = 0;
      b.strips.forEach((S, k) => {
        const [v0, v1] = [S.v.knots[0]!, S.v.knots[S.v.knots.length - 1]!];
        for (const u of us(241))
          for (let q = 0; q <= 60; q++) {
            const p = surfacePoint(S, u, v0 + ((v1 - v0) * q) / 60);
            worst = Math.max(worst, Math.abs(p.z - closed(b, k, p.x, p.y)) / D);
          }
      });
      note(`miss/D ${worst.toExponential(2)}  (${b.c.name})`);
      expect(worst).toBeLessThanOrEqual(1e-12);
    }
  });

  it('the lips are exact y-translates of the outline (distance to 1e-12 cm)', () => {
    let worst = 0;
    for (const b of built)
      for (const [k, w] of b.lips.entries())
        for (const u of us(121)) {
          const p = surfacePoint(b.B, u, w);
          worst = Math.max(worst, Math.abs(b.outline(p.x) - p.y - b.c.d[k]!));
        }
    note(`lip distance off d_k, worst ${worst.toExponential(2)} cm`);
    expect(worst).toBeLessThanOrEqual(1e-12);
  });

  it('G1 across every lip (angle, flat and tilted parents) and the curvature step is a(x) J (flat parents)', () => {
    const J = (8 * D) / (0.4 * 0.4);
    let angle = 0;
    let stepErr = 0;
    let strayStep = 0;
    for (const b of built) {
      const flat = b.c.tilt[0] === 0;
      const faces = b.faces;
      const strips = b.strips;
      for (let k = 0; k + 1 < faces.length; k++) {
        const left = faces[k]!;
        const right = faces[k + 1]!;
        const lw = left.w1;
        const surfL = left.kind === 'strip' ? strips[left.channel!]! : left.surface;
        const surfR = right.kind === 'strip' ? strips[right.channel!]! : right.surface;
        for (const u of us(201)) {
          const nL = surfaceNormal(surfL, u, lw);
          const nR = surfaceNormal(surfR, u, lw);
          if (nL.kind !== 'regular' || nR.kind !== 'regular') throw new Error('degenerate normal');
          const [a, c] = [nL.n, nR.n];
          const cr = Math.hypot(
            a.y * c.z - a.z * c.y,
            a.z * c.x - a.x * c.z,
            a.x * c.y - a.y * c.x,
          );
          angle = Math.max(angle, Math.atan2(cr, a.x * c.x + a.y * c.y + a.z * c.z) * RAD);
          if (!flat) continue;
          const kap = (S: NurbsSurface): number => {
            const d = surfaceDerivatives(S, u, lw, 1);
            return normalCurvature(S, u, lw, d.Sv) as number;
          };
          const step = Math.abs(kap(surfL) - kap(surfR));
          const want = aAt(u) * J;
          stepErr = Math.max(stepErr, Math.abs(step - want) / J);
          if (aAt(u) === 0) strayStep = Math.max(strayStep, step / J);
        }
      }
    }
    note(
      `lip angle worst ${angle.toExponential(2)} deg; curvature step off a J worst ${stepErr.toExponential(2)} J; step where a = 0: ${strayStep.toExponential(2)} J (J ${J} /cm)`,
    );
    expect(angle).toBeLessThanOrEqual(1e-9);
    expect(stepErr).toBeLessThanOrEqual(1e-9);
    expect(strayStep).toBeLessThanOrEqual(1e-9);
  });

  it('no shift: the odd part of the deviation (delta, cm) is zero in every column', () => {
    let worst = 0;
    for (const b of built)
      b.strips.forEach((S, k) => {
        const [v0, v1] = [S.v.knots[0]!, S.v.knots[S.v.knots.length - 1]!];
        const dA = b.c.d[2 * k]!;
        const dB = b.c.d[2 * k + 1]!;
        for (const u of us(61)) {
          if (aAt(u) < 1e-3) continue;
          let num = 0;
          let den = 0;
          for (let q = 1; q < 400; q++) {
            const p = surfacePoint(S, u, v0 + ((v1 - v0) * q) / 400);
            const t = (2 * (b.outline(p.x) - p.y - dA)) / (dB - dA) - 1;
            const g = (D * aAt(u) * profileT(t) * -2) / (dB - dA);
            num += (p.z - closed(b, k, p.x, p.y)) * g;
            den += g * g;
          }
          worst = Math.max(worst, Math.abs(num / den));
        }
      });
    note(`shift delta worst ${worst.toExponential(2)} cm`);
    expect(worst).toBeLessThanOrEqual(1e-12);
  });

  it('volume of the term is D b (16/15) integral(a) to 1e-12 relative', () => {
    let worst = 0;
    for (const b of built) {
      b.strips.forEach((S, k) => {
        const E = elevatedStrip(b.faces.filter((f) => f.kind === 'strip')[k]!.surface);
        const v = integrateFace(S, (u, w) => surfacePoint(S, u, w).z - surfacePoint(E, u, w).z, 8);
        const bHalf = 0.5 * (b.c.d[2 * k + 1]! - b.c.d[2 * k]!);
        const want = -D * bHalf * (16 / 15) * lawIntegral(U, A_CTL);
        worst = Math.max(worst, Math.abs(v - want) / Math.abs(want));
      });
    }
    note(`volume of the term, relative miss ${worst.toExponential(2)}`);
    expect(worst).toBeLessThanOrEqual(1e-12);
  });

  it('the criterion at zone 0 (no step lines) on each strip: curvature and slope', () => {
    let awayC = 0;
    let awayAngle = 0;
    for (const b of built)
      b.strips.forEach((S, k) => {
        const [v0, v1] = [S.v.knots[0]!, S.v.knots[S.v.knots.length - 1]!];
        const E = elevatedStrip(b.faces.filter((f) => f.kind === 'strip')[k]!.surface);
        for (const u of us(81)) {
          const n = 61;
          const take = (f: (q: number) => number): Float64Array =>
            Float64Array.from({ length: n }, (_, i) => f(v1 - ((v1 - v0) * i) / (n - 1)));
          const y = take((v) => surfacePoint(S, u, v).y);
          const z = take((v) => surfacePoint(S, u, v).z);
          const zB = take((v) => surfacePoint(E, u, v).z);
          const o = take((v) => {
            const p = surfacePoint(S, u, v);
            return closed(b, k, p.x, p.y);
          });
          const d = Float64Array.from(y, (yy) => b.outline(u) - yy);
          const r = judgeColumn({
            y,
            z,
            o,
            zB,
            p: zB,
            d,
            dLo: b.c.d[2 * k]!,
            dHi: b.c.d[2 * k + 1]!,
            steps: [],
          });
          awayC = Math.max(awayC, r.awayC);
          awayAngle = Math.max(awayAngle, r.awayAngle);
        }
      });
    note(
      `criterion at zone 0: |c - c_ref| worst ${awayC.toExponential(2)} /cm (limit ${CHANNEL_CRITERION.awayCurvature}), slope angle worst ${awayAngle.toExponential(2)} deg (limit ${CHANNEL_CRITERION.awaySlopeDegrees})`,
    );
    expect(awayC).toBeLessThanOrEqual(1e-6);
    expect(awayAngle).toBeLessThanOrEqual(1e-6);
  });

  it('the oracle can fail: a control moved by 1e-6 and a law shifted by a column are seen', () => {
    const miss = (a: ArrayLike<number>): number => {
      const b = build(CASES[2]!, a);
      let worst = 0;
      b.strips.forEach((S, k) => {
        const [v0, v1] = [S.v.knots[0]!, S.v.knots[S.v.knots.length - 1]!];
        for (const u of us(121))
          for (let q = 0; q <= 30; q++) {
            const p = surfacePoint(S, u, v0 + ((v1 - v0) * q) / 30);
            worst = Math.max(worst, Math.abs(p.z - closed(b, k, p.x, p.y)) / D);
          }
      });
      return worst;
    };
    const nudged = Float64Array.from(A_CTL);
    nudged[5] = nudged[5]! + 1e-6;
    const shifted = Float64Array.from(A_CTL, (_, i) => A_CTL[Math.min(i + 1, A_CTL.length - 1)]!);
    const [m1, m2] = [miss(nudged), miss(shifted)];
    note(
      `oracle sensitivity: a control +1e-6 -> miss/D ${m1.toExponential(2)}; law shifted one column -> ${m2.toExponential(2)}`,
    );
    expect(m1).toBeGreaterThan(1e-9);
    expect(m2).toBeGreaterThan(1e-3);
  });

  it('writes the table when COMPILE_OUT is set', () => {
    const out = process.env.COMPILE_OUT;
    if (out === undefined) return;
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'channel-patch-p0.md'), rows.join('\n') + '\n');
  });
});
