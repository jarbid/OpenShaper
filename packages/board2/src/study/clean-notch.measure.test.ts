// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The stage 2 probe "the notch is the fill's own edge", plan map only (test-support/clean-notch.ts):
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-notch.measure.test.ts
 *
 * Fish and swallow shortboards, deck and bottom foot, tail blend reach l = FILL_BLEND and 1, 2, 3
 * times the notch depth: folds (det J of the plan map), |det J| outside cornerZone, aspect and skew
 * along the stringer and the notch wall, area against the foot loop's, containment in the foot loop.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  clampedBasis,
  createScratch,
  curveDerivatives,
  curveLength,
  makeSurface,
  surfaceEvalGridInto,
} from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { describe, it } from 'vitest';
import { RING_LINES, runRing } from './test-support/clean-ends';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { distanceToLoop, insideLoop, polygonLoop } from './test-support/clean-contain';
import { FILL_BLEND } from './test-support/clean-fills';
import { footCorner, notchPlan, wingCorner } from './test-support/clean-notch';
import { foldGrid, foldScan } from './test-support/clean-tips';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const OUT = process.env.COMPILE_OUT ?? 'compile-out';
const DEVICE = { footTie: 'g1', footTangent: true } as const;
const f = (x: number, d = 3): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));
const e = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));

function emit(line: string): void {
  mkdirSync(OUT, { recursive: true });
  appendFileSync(join(OUT, 'notch.txt'), line + '\n');
  console.log(line);
}

/** Point, Su, Sv (9 per sample, u-major) on a tensor grid. */
function grid(S: NurbsSurface, us: Float64Array, ws: Float64Array): Float64Array {
  const out = new Float64Array(us.length * ws.length * 9);
  surfaceEvalGridInto(S, us, ws, 1, out, createScratch({ maxDegree: 3, maxDerivs: 1 }));
  return out;
}

const GL4 = [
  [-0.8611363115940526, 0.3478548451374538],
  [-0.3399810435848563, 0.6521451548625461],
  [0.3399810435848563, 0.6521451548625461],
  [0.8611363115940526, 0.3478548451374538],
] as const;

/** Gauss nodes and weights, 4 per knot span. */
function gauss(knots: ArrayLike<number>): [Float64Array, Float64Array] {
  const x: number[] = [];
  const w: number[] = [];
  for (let k = 0; k + 1 < knots.length; k++) {
    const a = knots[k]!;
    const b = knots[k + 1]!;
    if (!(b > a)) continue;
    for (const [t, g] of GL4) {
      x.push(0.5 * (a + b) + 0.5 * (b - a) * t);
      w.push(0.5 * (b - a) * g);
    }
  }
  return [Float64Array.from(x), Float64Array.from(w)];
}

const linspace = (a: number, b: number, n: number): Float64Array =>
  Float64Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

study('notch as the fill edge: plan map', () => {
  it('fish and swallow, deck and bottom, l = 6 cm and 1, 2, 3 x depth', () => {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'notch.txt'), '');
    const grids: Record<string, unknown> = {};
    const CZ = CLEAN_BUDGET.cornerZone;
    for (const name of ['fish-shortboard', 'swallow-shortboard'] as const) {
      const rr = runRing({ board: name, ...RING_LINES, contours: 'lines', ...DEVICE });
      const O = rr.pb.O;
      const H = curveLength(O).value;
      const band = rr.ring.band;
      for (const rule of ['bisector', 'filletStart', 'foot135'] as const) {
        const angleAt = (s: number): number => {
          const d = curveDerivatives(O, s, 1)[1]!;
          return Math.atan2(d.y, d.x);
        };
        const wc = wingCorner(O, rr.half, rule === 'foot135' ? 'bisector' : rule);
        emit(
          `\n## ${name}, corner rule ${rule}: half outline ${f(H, 2)} cm; wing-tip fillet s [${f(wc.s0, 5)}, ${f(wc.s1, 5)}] (${f((wc.s1 - wc.s0) * H, 3)} cm), bisector s ${f(wc.s, 5)} (stretch midpoint ${f(0.5 * (wc.s0 + wc.s1), 5)}; outline heading at the fillet's ends ${f((angleAt(wc.s0) * 180) / Math.PI, 1)} / ${f((angleAt(wc.s1) * 180) / Math.PI, 1)} deg); wall s [${f(wc.wall[0], 5)}, ${f(wc.wall[1], 5)}]`,
        );
        for (const which of ['deck', 'bottom'] as const) {
          const vF = which === 'deck' ? 1 : 3;
          // the foot loop (plus half nose to tail, the minus half back), dense
          const NS = 20001;
          const ss = linspace(0, 1, NS);
          const fp = grid(band, ss, Float64Array.of(vF));
          const fx = new Float64Array(2 * NS - 2);
          const fy = new Float64Array(2 * NS - 2);
          for (let i = 0; i < NS; i++) {
            fx[i] = fp[9 * i]!;
            fy[i] = fp[9 * i + 1]!;
          }
          for (let i = 1; i < NS - 1; i++) {
            fx[2 * NS - 2 - i] = fp[9 * i]!;
            fy[2 * NS - 2 - i] = -fp[9 * i + 1]!;
          }
          let shoe = 0;
          for (let i = 0; i < fx.length; i++) {
            const j = (i + 1) % fx.length;
            shoe += fx[i]! * fy[j]! - fx[j]! * fy[i]!;
          }
          shoe = Math.abs(shoe) / 2;
          const spacing = H / (NS - 1);
          const loop = polygonLoop(fx, fy, (spacing * spacing) / (8 * 0.05));
          const footAt = (s: number): [number, number] => {
            const p = grid(band, Float64Array.of(s), Float64Array.of(vF));
            return [p[0]!, p[1]!];
          };
          const sC =
            rule === 'foot135' ? footCorner(band, vF, wc.s0, wc.s1, (-3 * Math.PI) / 4) : wc.s;
          const wing = footAt(sC);
          const crotch = footAt(1);
          const depth = crotch[0] - wing[0];
          // the plus notch wall's foot polyline, for distances
          const wallS = linspace(wc.wall[0], wc.wall[1], 400);
          const wp = grid(band, wallS, Float64Array.of(vF));
          const wallD = (x: number, y: number): number => {
            let best = Infinity;
            for (let i = 0; i + 1 < 400; i++) {
              const ax = wp[9 * i]!;
              const ay = wp[9 * i + 1]!;
              const vx = wp[9 * i + 9]! - ax;
              const vy = wp[9 * i + 10]! - ay;
              const l2 = vx * vx + vy * vy;
              const t = Math.min(1, Math.max(0, ((x - ax) * vx + (Math.abs(y) - ay) * vy) / l2));
              best = Math.min(best, Math.hypot(x - ax - t * vx, Math.abs(y) - ay - t * vy));
            }
            return best;
          };
          emit(
            `\n### ${name} ${which} (v = ${vF}): corner s ${f(sC, 5)}, wing-tip foot (${f(wing[0])}, ${f(wing[1])}), crotch foot x ${f(crotch[0])}, notch depth ${f(depth)} cm; foot loop area (shoelace, ${fx.length} pts) ${f(shoe, 3)} cm^2`,
          );
          for (const [tag, l] of [
            ['6cm', FILL_BLEND],
            ['1.5d', 1.5 * depth],
            ['1d', depth],
            ['2d', 2 * depth],
            ['3d', 3 * depth],
          ] as const) {
            const M = notchPlan(band, O, which, sC, H, l);
            const S = M.plan;
            const { sN, sW } = M;
            const corners: [number, number][] = [];
            const cp = grid(S, Float64Array.of(sN, sW), Float64Array.of(0, 1));
            for (let k = 0; k < 4; k++) corners.push([cp[9 * k]!, cp[9 * k + 1]!]);
            const cornerD = (x: number, y: number): number =>
              Math.min(...corners.map(([a, b]) => Math.hypot(x - a, y - b)));
            // orientation from the body
            const ref = grid(S, Float64Array.of(0.5 * (sN + sW)), Float64Array.of(0.25));
            const sg = Math.sign(ref[3]! * ref[7]! - ref[4]! * ref[6]!);
            // (a) det J scan: foldGrid over [sN, sW] plus 0.01 cm steps over the tail's last l + 15 cm
            const uset = new Set<number>();
            for (const t of foldGrid()) uset.add(sN + (sW - sN) * t);
            const tailCm = l + 15;
            for (let c = 0; c <= tailCm * 100; c++) uset.add(sW - c / 100 / H);
            uset.add(sN);
            uset.add(sW);
            const us = Float64Array.from(
              [...uset].filter((u) => u >= sN && u <= sW).sort((a, b) => a - b),
            );
            const NW = 401;
            const ws = linspace(0, 1, NW);
            const g = grid(S, us, ws);
            let bad = 0;
            let badIn = 0;
            let worst = Infinity;
            let worstAt = '';
            let detMin = Infinity;
            let detMax = 0;
            let box = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
            for (let i = 0; i < us.length; i++)
              for (let j = 0; j < NW; j++) {
                const o = (i * NW + j) * 9;
                const [x, y, ux, uy, vx, vy] = [
                  g[o]!,
                  g[o + 1]!,
                  g[o + 3]!,
                  g[o + 4]!,
                  g[o + 6]!,
                  g[o + 7]!,
                ];
                const det = (sg * (ux * vy - uy * vx)) / H;
                const sin = (det * H) / (Math.hypot(ux, uy) * Math.hypot(vx, vy));
                const inCZ = cornerD(x, y) < CZ;
                if (!inCZ) {
                  detMin = Math.min(detMin, Math.abs(det));
                  detMax = Math.max(detMax, Math.abs(det));
                }
                if (det <= 0 || !(sin > -Infinity)) {
                  if (inCZ) badIn++;
                  else {
                    bad++;
                    const uc = (sW - us[i]!) * H;
                    box = [
                      Math.min(box[0]!, uc),
                      Math.max(box[1]!, uc),
                      Math.min(box[2]!, ws[j]!),
                      Math.max(box[3]!, ws[j]!),
                      Math.min(box[4]!, x),
                      Math.max(box[5]!, x),
                    ];
                    if (sin < worst) {
                      worst = sin;
                      worstAt = `u ${f(uc, 3)} cm of outline from the tail corner, w ${f(ws[j]!, 4)}, plan (${f(x)}, ${f(y)}), ${f(cornerD(x, y))} cm from a corner, ${f(wallD(x, y))} cm from the notch wall, det ${e(det)} cm, sin ${e(sin)}`;
                    }
                  }
                }
              }
            // foldScan (clean-tips) on the map with u normalised to [0, 1]
            const kn = Array.from(S.u.knots, (k) => (k - sN) / (sW - sN));
            const Sn = makeSurface({ u: clampedBasis(3, kn), v: S.v, points: pointsOf(S) });
            const fs = foldScan(Sn, [
              { name: 'plan', v0: 0, v1: 1, planSign: sg > 0 ? 1 : -1 },
            ])[0]!;
            // (d) area by Gauss (4 per span each way)
            const [gu, wu] = gauss(S.u.knots);
            const [gw, ww] = gauss(S.v.knots);
            const ga = grid(S, gu, gw);
            let signed = 0;
            let abs = 0;
            for (let i = 0; i < gu.length; i++)
              for (let j = 0; j < gw.length; j++) {
                const o = (i * gw.length + j) * 9;
                const det = ga[o + 3]! * ga[o + 7]! - ga[o + 4]! * ga[o + 6]!;
                signed += sg * det * wu[i]! * ww[j]!;
                abs += Math.abs(det) * wu[i]! * ww[j]!;
              }
            // (e) containment: 201 x 101 interior nodes on the whole map and on the tail window
            let outN = 0;
            let outMax = 0;
            let tested = 0;
            const tailU = sW - (3 * depth + 10) / H;
            for (const [ua, ub] of [
              [sN, sW],
              [tailU, sW],
            ] as const) {
              const cu = linspace(ua, ub, 203).subarray(1, 202);
              const cw = linspace(0, 1, 103).subarray(1, 102);
              const cg = grid(S, cu, cw);
              for (let k = 0; k < cu.length * cw.length; k++) {
                tested++;
                const [x, y] = [cg[9 * k]!, cg[9 * k + 1]!];
                if (!insideLoop(loop, x, y)) {
                  outN++;
                  outMax = Math.max(outMax, distanceToLoop(loop, x, y));
                }
              }
            }
            // (c) aspect and skew: u in cm of outline, w in cm of the tail chain
            const te = grid(S, Float64Array.of(sW), linspace(0, 1, 4001));
            let Lt = 0;
            for (let k = 1; k < 4001; k++)
              Lt += Math.hypot(te[9 * k]! - te[9 * k - 9]!, te[9 * k + 1]! - te[9 * k - 8]!);
            const metric = (ux: number, uy: number, vx: number, vy: number): [number, number] => {
              const a = Math.hypot(ux, uy) / H;
              const b = Math.hypot(vx, vy) / Lt;
              const ang =
                (Math.acos((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy))) * 180) /
                Math.PI;
              return [Math.max(a, b) / Math.min(a, b), ang];
            };
            const range = (
              pts: Float64Array,
              n: number,
              keep: (x: number, y: number) => boolean,
            ): string => {
              let [aLo, aHi, gLo, gHi] = [Infinity, 0, Infinity, 0];
              for (let k = 0; k < n; k++) {
                const o = 9 * k;
                if (!keep(pts[o]!, pts[o + 1]!)) continue;
                const [as, ang] = metric(pts[o + 3]!, pts[o + 4]!, pts[o + 6]!, pts[o + 7]!);
                aLo = Math.min(aLo, as);
                aHi = Math.max(aHi, as);
                gLo = Math.min(gLo, ang);
                gHi = Math.max(gHi, ang);
              }
              return `aspect ${f(aLo, 2)}..${f(aHi, 2)}, angle ${f(gLo, 1)}..${f(gHi, 1)} deg`;
            };
            const stU = Float64Array.from(
              { length: Math.floor((l + 10) * 10) + 1 },
              (_, k) => sW - (1 + k / 10) / H,
            );
            const stg = grid(S, stU, Float64Array.of(0.5));
            const w0 = (wc.wall[0] - sW) / (2 * (1 - sW));
            const w1 = (wc.wall[1] - sW) / (2 * (1 - sW));
            const wallW = linspace(w0, w1, 401);
            const outCZ = (x: number, y: number): boolean => cornerD(x, y) >= CZ;
            const edge = grid(S, Float64Array.of(sW), wallW);
            const in1 = grid(S, Float64Array.of(sW - 1 / H), wallW);
            // the stringer's predicted fold threshold: P_u.x = B_x' + alpha' d, max alpha' = 15/(8 l)
            const bx = grid(S, stU, Float64Array.of(0));
            let cosMin = Infinity;
            for (let k = 0; k < stU.length; k++) cosMin = Math.min(cosMin, -bx[9 * k + 3]! / H);
            const pc = grid(S, Float64Array.of(sW), Float64Array.of(0, 0.5));
            const deg = (y: number, x: number): string => f((Math.atan2(y, x) * 180) / Math.PI, 1);
            emit(
              `- l ${tag} = ${f(l, 2)} cm: (a) det<=0 samples outside cornerZone ${bad} of ${us.length * NW} (inside cornerZone ${badIn}); ` +
                (bad > 0
                  ? `extent u ${f(box[0]!, 2)}..${f(box[1]!, 2)} cm from the tail corner, w ${f(box[2]!, 3)}..${f(box[3]!, 3)}, plan x ${f(box[4]!, 2)}..${f(box[5]!, 2)}; worst: ${worstAt}`
                  : 'none') +
                `\n  foldScan: flips ${fs.flips}, planWrong ${fs.planWrong}, skipped ${fs.skipped} of ${fs.samples}, runs ${fs.runs.map(([a, b]) => `[${f((1 - b) * (sW - sN) * H, 2)}, ${f((1 - a) * (sW - sN) * H, 2)}] cm from tail`).join(' ') || 'none'}` +
                `\n  P_u at the tail edge: at the corner ${deg(pc[4]!, pc[3]!)} deg, at the crotch ${deg(pc[13]!, pc[12]!)} deg; P_w at the crotch ${deg(pc[16]!, pc[15]!)} deg (from +x)` +
                `\n  (b) |det J| outside cornerZone (cm per cm of outline per unit w): min ${e(detMin)}, max ${e(detMax)}` +
                `\n  (c) stringer (1 to l + 10 cm from the corner): ${range(stg, stU.length, () => true)}; wall edge u = sW: ${range(edge, 401, outCZ)}; wall 1 cm in: ${range(in1, 401, outCZ)}; tail chain ${f(Lt, 2)} cm; min -B_x'/(cm) over that window ${f(cosMin, 4)}, predicted stringer fold iff l < ${f((1.875 * depth) / cosMin, 2)} cm` +
                `\n  (d) area: signed ${f(signed, 3)}, unsigned ${f(abs, 3)} cm^2 against the foot loop ${f(shoe, 3)}: rel ${e((signed - shoe) / shoe)} / ${e((abs - shoe) / shoe)}; folded area ${e((abs - signed) / 2)} cm^2` +
                `\n  (e) containment: ${outN} of ${tested} interior grid points outside the foot loop (max distance ${e(outMax)} cm)`,
            );
            // the 41 x 21 grids for plotting: the whole map and the tail window
            const pack = (ua: number, ub: number): number[][] => {
              const gu2 = linspace(ua, ub, 41);
              const gw2 = linspace(0, 1, 21);
              const q = grid(S, gu2, gw2);
              return Array.from({ length: 41 * 21 }, (_, k) => [
                +q[9 * k]!.toFixed(4),
                +q[9 * k + 1]!.toFixed(4),
              ]);
            };
            grids[`${name}/${rule}/${which}/${tag}`] = {
              l,
              depth,
              sN,
              sW,
              layout: 'u-major [i * 21 + j] = [x, y], i over u (41), j over w (21)',
              whole: pack(sN, sW),
              tail: { u: [tailU, sW], xy: pack(tailU, sW) },
            };
          }
        }
      }
    }
    writeFileSync(join(OUT, 'notch-grids.json'), JSON.stringify(grids));
  }, 1_200_000);
});

function pointsOf(S: NurbsSurface): Float64Array {
  const n = S.u.count * S.v.count;
  const out = new Float64Array(3 * n);
  for (let k = 0; k < n; k++)
    for (let a = 0; a < 3; a++) out[3 * k + a] = S.cw[4 * k + a]! / S.cw[4 * k + 3]!;
  return out;
}
