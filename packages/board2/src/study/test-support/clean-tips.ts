// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the clean model's tips (docs/design/clean-tips.md). A fold test that sees folds
 * at any distance from a tip, the readout of the net's columns near each tip, and the panel
 * placement rules the study compares.
 *
 * **The fold test.** A surface folds where its parametrisation turns over: the oriented
 * normal `Su x Sv` changes sense across a line on which `Su x Sv = 0`. Read on a grid fine
 * enough to straddle that line, two neighbouring samples' normals then point more than 90
 * degrees apart. The grid is uniform along the board (2,000 steps) plus a geometric run of
 * 120 steps from 1e-7 to 0.1 toward each tip, so a fold a micrometre from a tip is straddled;
 * across, 120 steps per range. On the deck and bottom panels, which are height fields over
 * the plan, the plan Jacobian `det(Su_xy, Sv_xy)` must also keep one sign (negative on the
 * deck, positive on the bottom, as the net is oriented): a sample of the wrong sign is a fold
 * in plan. Samples where `|Su x Sv|` is below 1e-14 (a pole, exactly) are skipped and counted.
 */
import { createScratch, isoCurve, surfaceEvalGridInto, curvePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import type { PanelAt } from './clean-net';

/** The fold test's s grid: uniform plus geometric runs toward both tips, ascending. */
export function foldGrid(): Float64Array {
  const s = new Set<number>();
  for (let q = 1; q < 2000; q++) s.add(q / 2000);
  for (let q = 0; q <= 120; q++) {
    const e = 10 ** (-7 + (6 * q) / 120);
    s.add(e);
    s.add(1 - e);
  }
  return Float64Array.from([...s].sort((a, b) => a - b));
}

export interface FoldRange {
  readonly name: string;
  readonly v0: number;
  readonly v1: number;
  /** Expected sign of the plan Jacobian on a panel; 0 for a rail range (not a height field). */
  readonly planSign: -1 | 0 | 1;
}

export interface FoldReading {
  readonly name: string;
  readonly samples: number;
  readonly skipped: number;
  /** Samples whose plan Jacobian has the wrong sign (panels only). */
  readonly planWrong: number;
  /** Neighbouring sample pairs (along s or across v) whose normals are more than 90 degrees apart. */
  readonly flips: number;
  /** Isos (of the grid's s) on which the normal's z part changes sign across the range: the paper's scan. */
  readonly mixedIsos: number;
  /** The fold's reach: the largest s below 0.5 and the smallest s above 0.5 with any finding (NaN: none). */
  readonly noseReach: number;
  readonly tailReach: number;
  /** The stretches of s (runs of neighbouring grid isos) holding a finding. */
  readonly runs: readonly (readonly [number, number])[];
}

/** The fold test on `ranges` of `S` (module comment). */
export function foldScan(
  S: NurbsSurface,
  ranges: readonly FoldRange[],
  us: Float64Array = foldGrid(),
): FoldReading[] {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const NV = 121;
  return ranges.map((r) => {
    const vs = Float64Array.from({ length: NV }, (_, j) => r.v0 + ((r.v1 - r.v0) * j) / (NV - 1));
    const out = new Float64Array(us.length * NV * 9);
    surfaceEvalGridInto(S, us, vs, 1, out, sc);
    const nrm = new Float64Array(us.length * NV * 3);
    const ok = new Uint8Array(us.length * NV);
    let skipped = 0;
    let planWrong = 0;
    let flips = 0;
    let mixedIsos = 0;
    let noseReach = NaN;
    let tailReach = NaN;
    const hit = new Uint8Array(us.length);
    const mark = (s: number, i: number): void => {
      hit[i] = 1;
      if (s < 0.5) noseReach = Number.isNaN(noseReach) ? s : Math.max(noseReach, s);
      else tailReach = Number.isNaN(tailReach) ? s : Math.min(tailReach, s);
    };
    for (let i = 0; i < us.length; i++) {
      let pos = 0;
      let neg = 0;
      for (let j = 0; j < NV; j++) {
        const o = (i * NV + j) * 9;
        const ux = out[o + 3]!;
        const uy = out[o + 4]!;
        const uz = out[o + 5]!;
        const vx = out[o + 6]!;
        const vy = out[o + 7]!;
        const vz = out[o + 8]!;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        const k = i * NV + j;
        if (!(l > 1e-14)) {
          skipped++;
          continue;
        }
        ok[k] = 1;
        nrm[3 * k] = nx / l;
        nrm[3 * k + 1] = ny / l;
        nrm[3 * k + 2] = nz / l;
        if (nz > 0) pos++;
        else if (nz < 0) neg++;
        if (r.planSign !== 0) {
          // sine of the plan angle between Su and Sv, signed
          const sin = nz / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
          if (sin * r.planSign < -1e-9) {
            planWrong++;
            mark(us[i]!, i);
          }
        }
      }
      if (r.planSign !== 0 && pos > 0 && neg > 0) mixedIsos++;
      for (let j = 0; j < NV; j++) {
        const k = i * NV + j;
        if (!ok[k]) continue;
        const dot = (m: number): number =>
          nrm[3 * k]! * nrm[3 * m]! +
          nrm[3 * k + 1]! * nrm[3 * m + 1]! +
          nrm[3 * k + 2]! * nrm[3 * m + 2]!;
        if (j > 0 && ok[k - 1] && dot(k - 1) < 0) {
          flips++;
          mark(us[i]!, i);
        }
        if (i > 0 && ok[k - NV] && dot(k - NV) < 0) {
          flips++;
          mark(us[i]!, i);
        }
      }
    }
    const runs: [number, number][] = [];
    for (let i = 0; i < us.length; i++) {
      if (!hit[i]) continue;
      const last = runs[runs.length - 1];
      if (last !== undefined && hit[i - 1]) last[1] = us[i]!;
      else runs.push([us[i]!, us[i]!]);
    }
    return {
      name: r.name,
      runs,
      samples: us.length * NV,
      skipped,
      planWrong,
      flips,
      mixedIsos,
      noseReach,
      tailReach,
    };
  });
}

/** The four ranges across of a net with breaks at the band edge, apex and tuck edge. */
export function rangesOf(vBe: number, vApex: number, vTe: number, vEnd: number): FoldRange[] {
  return [
    { name: 'deck panel', v0: 0, v1: vBe, planSign: -1 },
    { name: 'deck rail', v0: vBe, v1: vApex, planSign: 0 },
    { name: 'tuck', v0: vApex, v1: vTe, planSign: 0 },
    { name: 'bottom panel', v0: vTe, v1: vEnd, planSign: 1 },
  ];
}

/**
 * The column `i` of a net as a curve across (its control row `i`), and the largest distance
 * of that curve, over `[v0, v1]`, from the point `P` (cm): how far a column that should be one
 * point (a pole) strays from it.
 */
export function columnSpread(
  S: NurbsSurface,
  s: number,
  v0: number,
  v1: number,
  P: { x: number; y: number; z: number },
): number {
  const c = isoCurve(S, 'u', s);
  let worst = 0;
  for (let j = 0; j <= 400; j++) {
    const q = curvePoint(c, v0 + ((v1 - v0) * j) / 400) as { x: number; y: number; z: number };
    worst = Math.max(worst, Math.hypot(q.x - P.x, q.y - P.y, q.z - P.z));
  }
  return worst;
}

/**
 * Fix 1 of the paper, as a quadratic Bezier in plan from the stringer point to the edge point:
 * it leaves the stringer along y and arrives at the edge point `q` along `-n`, the direction
 * the rail continues in, so a column has no corner in plan at the edge. Its middle control
 * point is `C = q + tau n` and its start `(C.x, 0)`. The line at fraction `g` is the curve's
 * point at parameter `g`.
 *
 * `tau(qy) = mu qy` keeps a pole at each tip (`tau = 0` where `qy = 0`); with `mu = 1/2` and
 * `n = (0, -1)` the curve is the straight segment from `(qx, 0)` to `q` at uniform speed, which
 * is the paper's rule. `tau = mu sqrt(qy^2 + r^2)` with `r > 0` keeps the panel a strip of
 * width about `mu r` at the tip instead of a point (no pole).
 */
export function bezierPanel(mu: number, r = 0): PanelAt {
  return (qx, qy, nx, ny, g, out) => {
    const tau = r > 0 ? mu * Math.hypot(qy, r) : mu * qy;
    const cx = qx + tau * nx;
    const cy = qy + tau * ny;
    const a = (1 - g) * (1 - g);
    const b = 2 * g * (1 - g);
    const c = g * g;
    out[0] = (a + b) * cx + c * qx;
    out[1] = b * cy + c * qy;
  };
}
