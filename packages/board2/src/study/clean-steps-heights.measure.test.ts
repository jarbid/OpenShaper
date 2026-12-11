// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Round A, T2: is the authored panel itself broken in slope where sigD and sigB step, read from its
 * HEIGHTS alone (no gradient code)? Across the line y = u_k w(x) of an authored corner (a station knot
 * with `smooth: false`), at a fixed x, the panel's height z(x, y) is sampled either side and the slope
 * either side is read by the one-sided second-order difference D(h) = (-3 z0 + 4 z(h) - z(2h)) / (2h)
 * (and its mirror). For a crease the jump D+(h) - D-(h) tends to a constant as h falls; for a smooth
 * surface it tends to 0 like h. The jump is compared with the authored one, T (dv+ - dv-) / w, where
 * dv is the blended station value's u-slope (read the same way, from v alone). A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> STEP_AT='[{"board":"shortboard","side":"deck","u":0.9613,"x":0.77}]' \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-steps-heights.measure.test.ts
 *
 * Output (COMPILE_OUT): heights.txt.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { compileChain, funcEval } from '../chain';
import { quinticAlong } from '../trim/along';
import { studyBoard } from './test-support/boards';
import { e2, f, OUT, study } from './test-support/clean-gates';
import { sectionOf } from './test-support/clean-native';

interface At {
  readonly board: string;
  readonly side: 'deck' | 'bottom';
  readonly u: number;
  readonly x: number;
}
const AT = JSON.parse(process.env.STEP_AT ?? '[]') as At[];
const HS = [0.1, 0.05, 0.01, 1e-3, 1e-4];

study('round A, T2: the authored panel across a corner line, from heights alone', () => {
  it('one-sided slopes either side of y = u_k w(x)', () => {
    const lines: string[] = [];
    for (const a of AT) {
      const board = studyBoard(a.board);
      const sec = sectionOf(board, 0, 1e9);
      const w = sec.width(a.x);
      const T = sec.deck(a.x) - sec.rocker(a.x);
      const yk = a.u * w;
      const z = (y: number): number => sec.height(a.side, a.x, y);
      const v = (u: number): number => sec.shape(a.side, a.x, u);
      const side = (g: (t: number) => number, t0: number, h: number, s: 1 | -1): number =>
        (s * (-3 * g(t0) + 4 * g(t0 + s * h) - g(t0 + 2 * s * h))) / (2 * h);
      const parts = HS.map((h) => {
        const jz = side(z, yk, h, 1) - side(z, yk, h, -1);
        return `h ${h}: z_y ${f(side(z, yk, h, -1), 5)} | ${f(side(z, yk, h, 1), 5)}, jump ${e2(jz)}`;
      });
      const hv = 1e-5;
      const dv = side(v, a.u, hv, 1) - side(v, a.u, hv, -1);
      // the blend along x at u either side: each station's slope d and second derivative dd (trim/along.ts)
      const stations = [...board.stations].sort((p, q) => p.x - q.x);
      const xs = Float64Array.from(stations, (st) => st.x);
      const cs = stations.map((st) => compileChain(st.plus[a.side]));
      const g = new Float64Array(3);
      const blendAt = (u: number): ReturnType<typeof quinticAlong> =>
        quinticAlong(
          xs,
          Float64Array.from(cs, (c) => {
            funcEval(c, u, g, 0);
            return g[0]!;
          }),
          1,
        );
      const lo = [...xs].filter((x) => x <= a.x).length - 1;
      const [bm, bp] = [blendAt(a.u - 1e-3), blendAt(a.u + 1e-3)];
      const ends = [lo, lo + 1].filter((k) => k >= 0 && k < xs.length);
      const blend = ends
        .map(
          (k) =>
            `station x ${f(xs[k]!, 2)}: d ${f(bm.d[k]!, 6)} | ${f(bp.d[k]!, 6)}, dd ${e2(bm.dd[k]!)} | ${e2(bp.dd[k]!)}`,
        )
        .join('; ');
      // each station curve's own one-sided slopes at u (is the kink in a station curve or made by the blend?)
      const own = cs
        .map((c, k) => {
          const vk = (u: number): number => {
            funcEval(c, u, g, 0);
            return g[0]!;
          };
          return `x ${f(xs[k]!, 1)} ${e2(side(vk, a.u, hv, 1) - side(vk, a.u, hv, -1))}`;
        })
        .join(', ');
      lines.push(
        `${a.board} ${a.side} x ${a.x} (u_k ${a.u}, y_k ${f(yk, 4)}, w ${f(w, 4)}, T ${f(T, 4)}): ${parts.join('; ')}; authored (v alone): v_u jump ${f(dv, 4)} -> T dv / w ${e2((T * dv) / w)}; blend at u -+ 1e-3: ${blend}; station curves' own slope jumps at u: ${own}`,
      );
    }
    const text = lines.join('\n') + '\n';
    if (OUT !== undefined) {
      mkdirSync(OUT, { recursive: true });
      appendFileSync(join(OUT, 'heights.txt'), text);
    } else console.log(text);
    expect(lines.length).toBe(AT.length);
  });
});
