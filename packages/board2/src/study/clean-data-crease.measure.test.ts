// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Round R1, step 0 follow-up (docs/design/clean-ends-resolution.md, ladder R1): are the steps in sigD and sigB
 * (clean-data.measure.test.ts) corners of the authored cross-sections? A station curve v(u) with a corner at u = c
 * makes the panel z(x, y) = R + T v(x, |y| / w) a crease along the line u = c; sigD and sigB are the panel's
 * slope along the normal at the band and tuck feet, so they jump where the foot path (its u = |y| / w) crosses
 * that line. Per board and side: the corners of every station curve (slope jump of v over `H`), then the
 * crossings of those u by the foot path at the pinned default sampling (step 0.1, spacing 0.05, the ring's
 * skirt and width rule), each with the jump of sigD (deck) or sigB (bottom) between the two samples it falls
 * between and the same law's median jump over its 10 samples either side. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [DATA_BOARDS='["funboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-data-crease.measure.test.ts
 *
 * Output (COMPILE_OUT): crease-<board>.txt.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { compileChain, funcEval } from '../chain';
import { studyBoard } from './test-support/boards';
import { featureWidthRule, halfLoopOf, RING_LINES, skirtPanel } from './test-support/clean-ends';
import { e2, f, OUT, study } from './test-support/clean-gates';
import { nativeSource, RING_RAIL, sectionOf } from './test-support/clean-native';

const NAMES = JSON.parse(
  process.env.DATA_BOARDS ?? '["shortboard","funboard","longboard"]',
) as string[];
/** The step of the slopes (in u) and the smallest slope jump counted as a corner. */
const H = 2e-4;
const CORNER = 0.03;

/** The corners of one station curve: u where the slope of v jumps by more than CORNER (local maxima on a 1e-3 grid). */
function cornersOf(chain: Parameters<typeof compileChain>[0]): { u: number; jump: number }[] {
  const c = compileChain(chain);
  const g = new Float64Array(3);
  const v = (u: number): number => {
    funcEval(c, u, g, 0);
    return g[0]!;
  };
  const jump = (u: number): number => Math.abs((v(u + H) - v(u)) / H - (v(u) - v(u - H)) / H);
  const J = Array.from({ length: 999 }, (_, i) => jump((i + 1) / 1000));
  const out: { u: number; jump: number }[] = [];
  J.forEach((j, i) => {
    if (j > CORNER && j >= (J[i - 1] ?? 0) && j >= (J[i + 1] ?? 0))
      out.push({ u: (i + 1) / 1000, jump: j });
  });
  return out;
}

study(
  'R1 step 0: creases of the authored cross-sections against the steps of sigD and sigB',
  () => {
    for (const name of NAMES)
      it(`${name}: corners of the station curves, crossings by the foot path`, () => {
        const board = studyBoard(name);
        const out: string[] = [];
        const say = (l: string): void => void out.push(l);
        const half = halfLoopOf(board, 0.05, RING_RAIL);
        const src = nativeSource(board, {
          gs: RING_LINES.gs,
          railTs: RING_LINES.railTs,
          tuckTs: RING_LINES.tuckTs,
          panelAt: skirtPanel(),
          widthRule: featureWidthRule(half, RING_RAIL),
        });
        const T = src.today;
        const sec = sectionOf(board, 0, Math.max(...src.dense.x));
        let L = 0;
        for (let j = 1; j < src.dense.x.length; j++)
          L += Math.hypot(
            src.dense.x[j]! - src.dense.x[j - 1]!,
            src.dense.y[j]! - src.dense.y[j - 1]!,
          );
        say(
          `# ${name}: ${board.stations.length} stations at x ${board.stations.map((s) => s.x).join(', ')}; ${T.s.length} samples (default step 0.1, spacing 0.05); half outline ${f(L, 2)} cm; corner = slope jump of v over ${H} above ${CORNER}`,
        );
        for (const side of ['deck', 'bottom'] as const) {
          const creases: number[] = [];
          board.stations.forEach((s, k) => {
            const cs = cornersOf(s.plus[side]);
            say(
              `station ${k} (x ${s.x}) ${side} curve: ${cs.length === 0 ? 'no corner' : cs.map((c) => `u ${f(c.u, 3)} jump ${f(c.jump, 3)}`).join('; ')}`,
            );
            for (const c of cs)
              if (!creases.some((u) => Math.abs(u - c.u) < 2e-3)) creases.push(c.u);
          });
          const [qx, qy] = side === 'deck' ? T.qd : T.qb;
          const law = side === 'deck' ? T.laws.sigD : T.laws.sigB;
          const uF = Float64Array.from(T.s, (_, e) => qy[e]! / sec.width(qx[e]!));
          const dl = Float64Array.from(T.s, (_, e) =>
            e === 0 ? 0 : Math.abs(law[e]! - law[e - 1]!),
          );
          const rows: { ratio: number; text: string }[] = [];
          for (const c of creases)
            for (let e = 1; e < T.s.length; e++) {
              if ((uF[e - 1]! - c) * (uF[e]! - c) >= 0) continue;
              const near = Array.from(dl.slice(Math.max(1, e - 10), e + 11)).filter(
                (_, i) => i !== Math.min(10, e - 1),
              );
              const med = near.sort((a, b) => a - b)[Math.floor(near.length / 2)] ?? 0;
              const cm = Math.min(T.s[e]!, 1 - T.s[e]!) * L;
              rows.push({
                ratio: dl[e]! / Math.max(med, 1e-9),
                text: `  u ${f(c, 3)} crossed at ${f(cm, 2)} cm from the ${T.s[e]! < 0.5 ? 'nose' : 'tail'} tip, foot x ${f(qx[e]!, 3)}: ${side === 'deck' ? 'sigD' : 'sigB'} jump ${e2(dl[e]!)} (median jump near ${e2(med)})`,
              });
            }
          rows.sort((a, b) => b.ratio - a.ratio);
          say(
            `## ${side}: ${creases.length} corner u's; crossings by the foot path, largest jump over its neighbours first (top 14 of ${rows.length})`,
          );
          for (const r of rows.slice(0, 14)) say(r.text);
        }
        if (OUT !== undefined) {
          mkdirSync(OUT, { recursive: true });
          writeFileSync(join(OUT, `crease-${name}.txt`), out.join('\n') + '\n');
        } else console.log(out.join('\n'));
        expect(out.length).toBeGreaterThan(5);
      }, 3_600_000);
  },
);
