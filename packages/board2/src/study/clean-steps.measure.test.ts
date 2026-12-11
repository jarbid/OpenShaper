// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Round A (after R1): where the steps in the ring's slope laws sigD and sigB come from. Every
 * ingredient of `nativeSource`'s sigD (and sigB) is recomputed at each vertex of a dense outline
 * with the ring's own options (the feature width rule): the outline point, its normal and turning,
 * the authored band, today's smoothed local feature size and the rule's width, q, the half width
 * at q's x and its slope, u, the blended station value v and its partial derivatives, the panel
 * gradient and sigD. A step finder lists where sigD changes by more than STEP_JUMP between two
 * vertices and, for each ingredient, its change there over its median change. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [STEP_BOARDS='["shortboard"]'] [STEP_SP=0.01] [STEP_JUMP=0.02] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-steps.measure.test.ts
 *
 * Output (COMPILE_OUT): steps-<board>-<sp>.txt, data/steps-<board>-<sp>.csv.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { compileChain, funcEval } from '../chain';
import { railsAlong } from '../trim/keys';
import { studyBoard } from './test-support/boards';
import { featureWidthRule, halfLoopOf } from './test-support/clean-ends';
import { e2, f, OUT, study } from './test-support/clean-gates';
import { arcLengths, planCurvature, RING_RAIL, sectionOf } from './test-support/clean-native';

const NAMES = JSON.parse(
  process.env.STEP_BOARDS ?? '["shortboard","funboard","longboard"]',
) as string[];
const SP = Number(process.env.STEP_SP ?? '0.01');
const JUMP = Number(process.env.STEP_JUMP ?? '0.02');
const H = 1e-4;
/** One-sided slopes are read this far either side of a knot (in u). */
const SIDE = 1e-7;
/** A step is put down to an authored corner within this distance in u of the panel point's u. */
const NEAR_U = 3e-3;
/** A knot counts as a corner when its one-sided slopes dv/du differ by more than this. */
const KINK = 1e-3;
/** Zoom: half width (cm of outline) and spacing of the subdivided window round each step. */
const ZOOM = 0.02;
const ZSP = Number(process.env.STEP_ZSP ?? '0.0005');

const COLS = [
  'cmTail',
  'x0',
  'y0',
  'nx',
  'ny',
  'turn',
  'auth',
  'limit',
  'band',
  'qx',
  'qy',
  'w',
  'wx',
  'u',
  'v',
  'vu',
  'vx',
  'Gx',
  'Gy',
  'sigD',
  'tauth',
  'tuck',
  'px',
  'py',
  'up',
  'bvu',
  'Bx',
  'By',
  'sigB',
] as const;
type Col = (typeof COLS)[number];

const median = (a: readonly number[]): number => {
  const s = [...a].sort((p, q) => p - q);
  return s.length === 0 ? 0 : s[Math.floor(s.length / 2)]!;
};

interface Corner {
  readonly side: 'deck' | 'bottom';
  readonly x: number;
  readonly u: number;
  /** The knot's own flag (the editor keeps a smooth knot's handles collinear; the data may not). */
  readonly smooth: boolean;
  /** The authored curve's slope dv/du just below and just above the knot. */
  readonly left: number;
  readonly right: number;
}

/** The authored station knots that are not smooth (\`smooth: false\`) strictly inside 0 < u < 1, with their one-sided slopes. */
function cornersOf(board: ReturnType<typeof studyBoard>): Corner[] {
  const out: Corner[] = [];
  const g = new Float64Array(3);
  for (const st of board.stations)
    for (const side of ['deck', 'bottom'] as const) {
      const chain = st.plus[side];
      const c = compileChain(chain);
      const slope = (u: number): number => {
        funcEval(c, u, g, 0);
        return g[1]!;
      };
      for (const k of chain.knots) {
        const u = k.p[0];
        if (!(u > 0 && u < 1)) continue;
        const [left, right] = [slope(u - SIDE), slope(u + SIDE)];
        // a knot flagged smooth whose handles are not collinear is a corner all the same
        if (Math.abs(right - left) > KINK)
          out.push({ side, x: st.x, u, smooth: k.smooth, left, right });
      }
    }
  return out;
}

study('round A: the ingredients of the slope laws at their steps', () => {
  for (const name of NAMES)
    it(`${name}: ingredients at spacing ${SP}`, () => {
      const board = studyBoard(name);
      const half = halfLoopOf(board, SP, RING_RAIL);
      const d = half.dense;
      const n = d.x.length;
      const arc = arcLengths(d);
      const L = arc[n - 1]!;
      const turn = planCurvature(d);
      const rule = featureWidthRule(half, RING_RAIL)(d, arc);
      const A = railsAlong(board.rails.plus);
      const sec = sectionOf(board, 0, Math.max(...d.x));
      const corners = cornersOf(board);
      const G = new Float64Array(3);
      const slopeU = (side: 'deck' | 'bottom', x: number, u: number): number =>
        (sec.shape(side, x, u + H) - sec.shape(side, x, u - H)) / (2 * H);
      /** Every ingredient at one outline point with its inward normal and the two widths the rule gave. */
      const row = (
        cmTail: number,
        x0: number,
        y0: number,
        nx: number,
        ny: number,
        tn: number,
        limit: number,
        band: number,
        tuck: number,
      ): Record<Col, number> => {
        const [qx, qy] = [x0 + band * nx, y0 + band * ny];
        const w = sec.width(qx);
        const wx = (sec.width(qx + H) - sec.width(qx - H)) / (2 * H);
        const u = Math.abs(qy) / w;
        const v = sec.shape('deck', qx, u);
        const vx = (sec.shape('deck', qx + H, u) - sec.shape('deck', qx - H, u)) / (2 * H);
        sec.panel('deck', qx, qy, G);
        const [Gx, Gy] = [G[1]!, G[2]!];
        const [px, py] = [x0 + tuck * nx, y0 + tuck * ny];
        const up = Math.abs(py) / sec.width(px);
        sec.panel('bottom', px, py, G);
        return {
          cmTail,
          x0,
          y0,
          nx,
          ny,
          turn: tn,
          auth: A.band(x0),
          limit,
          band,
          qx,
          qy,
          w,
          wx,
          u,
          v,
          vu: slopeU('deck', qx, u),
          vx,
          Gx,
          Gy,
          sigD: -(Gx * nx + Gy * ny),
          tauth: A.tuck(x0),
          tuck,
          px,
          py,
          up,
          bvu: slopeU('bottom', px, up),
          Bx: G[1]!,
          By: G[2]!,
          sigB: -(G[1]! * nx + G[2]! * ny),
        };
      };
      const normal = (j: number): [number, number] => {
        const dx = d.x[j + 1]! - d.x[j - 1]!;
        const dy = d.y[j + 1]! - d.y[j - 1]!;
        const l = Math.hypot(dx, dy);
        return [-dy / l, dx / l];
      };
      const rows: Record<Col, number>[] = [];
      const vert: number[] = [];
      for (let j = 1; j < n - 1; j++) {
        const [nx, ny] = normal(j);
        const [band, tuck] = [rule(A.band(d.x[j]!), j), rule(A.tuck(d.x[j]!), j)];
        rows.push(row(L - arc[j]!, d.x[j]!, d.y[j]!, nx, ny, turn[j]!, half.limit[j]!, band, tuck));
        vert.push(j);
      }
      const dir = OUT ?? '.';
      mkdirSync(join(dir, 'data'), { recursive: true });
      const csv = (rs: readonly Record<Col, number>[]): string =>
        [COLS.join(','), ...rs.map((r) => COLS.map((c) => r[c].toPrecision(10)).join(','))].join(
          '\n',
        ) + '\n';
      writeFileSync(join(dir, 'data', `steps-${name}-${SP}.csv`), csv(rows));
      const med = Object.fromEntries(
        COLS.map((c) => [
          c,
          median(rows.slice(1).map((r, i) => Math.abs(r[c] - rows[i]![c]))) || 1e-300,
        ]),
      ) as Record<Col, number>;
      const out: string[] = [
        `# ${name}: steps of sigD / sigB over ${JUMP} between neighbouring vertices (spacing ${SP} cm, ${rows.length} vertices); per ingredient: change (change / median change over the board)`,
        `authored corners (station knots, 0 < u < 1, whose one-sided slopes dv/du differ by over ${KINK}; below -> above; flag): ${corners.map((c) => `x ${f(c.x, 2)} ${c.side} u ${f(c.u, 4)} ${f(c.left, 3)} -> ${f(c.right, 3)} ${c.smooth ? 'smooth' : 'corner'}`).join('; ')}`,
      ];
      const zooms: Record<Col, number>[] = [];
      for (const law of ['sigD', 'sigB'] as const)
        for (let i = 1; i < rows.length; i++) {
          const [a, b] = [rows[i - 1]!, rows[i]!];
          if (Math.abs(b[law] - a[law]) <= JUMP) continue;
          const parts = COLS.filter((c) => c !== 'cmTail').map(
            (c) => `${c} ${e2(b[c] - a[c])} (${f(Math.abs(b[c] - a[c]) / med[c], 0)})`,
          );
          out.push(
            `${law} ${f(a[law], 4)} -> ${f(b[law], 4)} at cm ${f(a.cmTail, 3)}-${f(b.cmTail, 3)} from the tail, x0 ${f(a.x0, 3)} qx ${f(a.qx, 3)} u ${f(a.u, 4)} px ${f(a.px, 3)} up ${f(a.up, 4)}: ${parts.join('; ')}`,
          );
          // the authored corner the panel point crosses here, and the jump it predicts:
          // z = R + T v(x, |y| / w(x)), so a jump dv_u in v's u-slope moves (z_x, z_y) by T dv_u (-u w_x / w, 1 / w)
          const side = law === 'sigD' ? 'deck' : 'bottom';
          const [ua, ub, xa] = law === 'sigD' ? [a.u, b.u, a.qx] : [a.up, b.up, a.px];
          const near = corners.filter(
            (c) =>
              c.side === side && Math.min(ua, ub) - NEAR_U < c.u && c.u < Math.max(ua, ub) + NEAR_U,
          );
          for (const c of near) {
            const dv = slopeU(side, xa, c.u + 2 * H) - slopeU(side, xa, c.u - 2 * H);
            const T = sec.deck(xa) - sec.rocker(xa);
            const w = sec.width(xa);
            // the law's change as the point crosses: + (above - below) when u rises across u_k, - when it falls
            const pred = -Math.sign(ub - ua) * T * dv * ((a.nx * (-c.u * a.wx)) / w + a.ny / w);
            out.push(
              `  crosses the corner of station x ${f(c.x, 2)} (${side} u ${f(c.u, 4)}, authored slope jump ${f(c.right - c.left, 4)}): blended slope jump at x ${f(xa, 3)} ${f(dv, 4)}, T ${f(T, 3)}, w ${f(w, 3)}; predicted ${law} change ${e2(pred)} against ${e2(b[law] - a[law])} measured (u crossed ${ua < c.u === ub > c.u ? 'between these vertices' : 'within ' + NEAR_U})`,
            );
          }
          if (near.length === 0) out.push('  no authored corner within ' + NEAR_U + ' in u');
          // zoom: the polyline between the vertices round the step, subdivided at ZSP (band, tuck,
          // limit and the normal interpolated linearly between vertices, as the polyline is straight there)
          const j = vert[i]!;
          const steps = Math.round(ZOOM / ZSP);
          for (let k = -steps; k <= steps; k++) {
            const t = (k * ZSP) / (arc[j]! - arc[j - 1]!);
            const [j0, tt] = t < 0 ? [j - 1, 1 + t] : [j, t];
            if (j0 < 1 || j0 + 1 > n - 2 || tt < 0 || tt > 1) continue;
            const lin = (p: number, q: number): number => p + tt * (q - p);
            const [n0, n1] = [normal(j0), normal(j0 + 1)];
            const [nx, ny] = [lin(n0[0], n1[0]), lin(n0[1], n1[1])];
            const nl = Math.hypot(nx, ny);
            zooms.push(
              row(
                L - lin(arc[j0]!, arc[j0 + 1]!),
                lin(d.x[j0]!, d.x[j0 + 1]!),
                lin(d.y[j0]!, d.y[j0 + 1]!),
                nx / nl,
                ny / nl,
                lin(turn[j0]!, turn[j0 + 1]!),
                lin(half.limit[j0]!, half.limit[j0 + 1]!),
                lin(rule(A.band(d.x[j0]!), j0), rule(A.band(d.x[j0 + 1]!), j0 + 1)),
                lin(rule(A.tuck(d.x[j0]!), j0), rule(A.tuck(d.x[j0 + 1]!), j0 + 1)),
              ),
            );
          }
        }
      writeFileSync(join(dir, 'data', `steps-${name}-${SP}-zoom.csv`), csv(zooms));
      writeFileSync(join(dir, `steps-${name}-${SP}.txt`), out.join('\n') + '\n');
      expect(rows.length).toBeGreaterThan(0);
    }, 3_600_000);
});
