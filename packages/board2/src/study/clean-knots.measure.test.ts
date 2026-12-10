// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Round R1, step 2 (docs/design/clean-ends-resolution.md, Q1): the ring with its knot vector `K` as it is
 * today (CLEAN_GROW unset: arm `off`) or grown where a law misses its budget (CLEAN_GROW=1: arm `on`,
 * test-support/clean-knots.ts), read the same way. Pinned: native route, step 0.1, spacing 0.05 (the defaults),
 * `k: 'rail'`, `minData` 2, the device ring (`boardRunOf`: clean-run.ts). A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_GROW=1] [KNOTS_BOARDS='["funboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-knots.measure.test.ts
 *
 * Per board: K (interior count, smallest span, sha256 of the interior list); with `grow`, what the loop did
 * (knots placed, spans the data refuse, the worst ratio of each curve before and after); every law's and
 * contour law's error at ALL entries against its tolerance (read here, not by the loop); the ring's foot row
 * (deck v = 1, bottom v = 3) at x = 0.05 .. 3 cm from the tail tip against the authored panel and against
 * today's 1/8 mesh rays; rows below the board's first station are flagged, the panel there is `sectionOf`'s
 * extrapolation. The fills and their rows are clean-family.measure.test.ts's.
 *
 * Output (COMPILE_OUT): knots-<board>-<arm>.txt.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { curvePoint, makeCurve, surfacePoint } from '@openshaper/geom';
import { expect, it } from 'vitest';
import { interiorOf, LAW_NAMES, lawError, tolOf } from './test-support/clean-curves';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import type { RingRun } from './test-support/clean-ends';
import { e2, f, OUT, study } from './test-support/clean-gates';
import { GROW } from './test-support/clean-knots';
import { boardRunOf } from './test-support/clean-run';

const NAMES = JSON.parse(
  process.env.KNOTS_BOARDS ?? '["funboard","shortboard","longboard"]',
) as string[];
const ARM = GROW.grow === true ? 'on' : 'off';
const STATIONS = [0.05, 0.1, 0.2, 0.32, 0.5, 1, 2, 3];

/** The ring's foot row (v = 1 the deck's, 3 the bottom's) from the tail tip out to x = 5 cm, as points. */
function footRow(rr: RingRun, v: 1 | 3): { x: number[]; y: number[]; z: number[] } {
  const d = rr.half.dense;
  let j = d.x.length - 1;
  while (j > 0 && d.x[j]! < 5) j--;
  const uLo = d.s[j]!;
  const N = 20000;
  const [x, y, z]: [number[], number[], number[]] = [[], [], []];
  for (let k = 0; k <= N; k++) {
    const p = surfacePoint(rr.ring.band, 1 - ((1 - uLo) * k) / N, v);
    x.push(p.x);
    y.push(p.y);
    z.push(p.z);
  }
  return { x, y, z };
}

study(`R1 step 2: the ring with K as it is / grown (arm ${ARM})`, () => {
  for (const name of NAMES)
    it(`${name}: K, the loop, every law's error at all entries, the foot row`, () => {
      const run = boardRunOf(name);
      const { rr } = run;
      const pb = rr.pb;
      const T = pb.today;
      const L = run.half;
      const out: string[] = [];
      const say = (l: string): void => void out.push(l);
      const cmOf = (s: number): number => Math.min(s, 1 - s) * L;
      const xAt = (s: number): number => curvePoint(pb.O, s).x;
      const x0 = Math.min(...run.board.stations.map((s) => s.x));
      say(
        `# ${name}, arm ${ARM}. Pinned: native route, step 0.1, spacing 0.05, k 'rail', minData 2; the device ring; half outline ${f(L, 2)} cm; ${T.s.length} samples; ring build ${f(rr.ms.native + rr.ms.ring, 0)} ms; first station x ${x0}`,
      );
      const interior = interiorOf(pb.laws.band);
      const edges = [0, ...interior, 1];
      let [minSpan, minAt] = [Infinity, 0];
      for (let j = 0; j + 1 < edges.length; j++) {
        const sp = (edges[j + 1]! - edges[j]!) * L;
        if (sp < minSpan) [minSpan, minAt] = [sp, 0.5 * (edges[j]! + edges[j + 1]!)];
      }
      const sha = createHash('sha256')
        .update(Float64Array.from(interior))
        .digest('hex')
        .slice(0, 16);
      say(
        `K: ${interior.length} interior knots, ${pb.K.count} controls; smallest span ${f(minSpan, 3)} cm at ${f(cmOf(minAt), 2)} cm from the nearest tip (x ${f(xAt(minAt), 2)}); knots sha256 ${sha}`,
      );
      const g = pb.grow;
      if (g !== undefined) {
        say(
          `grow: ${g.status}; interior ${g.start} -> ${g.end}; ${g.fits} fits, ${f(g.ms, 0)} ms; ${g.placed.length} knots placed, ${g.refused.length} spans refused by the data`,
        );
        for (const p of g.placed)
          say(
            `  placed s ${f(p.s, 5)} = ${f(p.cm, 2)} cm from the nearest tip (x ${f(xAt(p.s), 2)}), asked by ${p.ask} (ratio ${f(p.ratio, 2)})`,
          );
        for (const r of g.refused)
          say(
            `  refused span [${f(r.read.a, 5)}, ${f(r.read.b, 5)}) = ${f((r.read.b - r.read.a) * L, 3)} cm: first asked by ${r.read.name}, ratio ${f(r.read.ratio, 2)}, error ${e2(r.read.error)} (data ${e2(r.read.value)}) at ${f(r.read.cm, 2)} cm from the tip (x ${f(r.read.x, 2)}); ${r.why}`,
          );
        say('  worst reading per curve (ratio = error / tolerance), today K -> grown K:');
        g.before.forEach((b, i) => {
          const a = g.after[i]!;
          say(
            `    ${b.name}: ${f(b.ratio, 2)} -> ${f(a.ratio, 2)}${a.ratio > 1 ? ` OVER (error ${e2(a.error)} at ${f(a.cm, 2)} cm, x ${f(a.x, 2)})` : ''}`,
          );
        });
        say(`  pairs still over budget on the grown K: ${g.left.length}`);
        for (const r of g.left.slice(0, 12))
          say(
            `    ${r.name} [${f(r.a, 5)}, ${f(r.b, 5)}): ratio ${f(r.ratio, 2)}, error ${e2(r.error)} at ${f(r.cm, 2)} cm, x ${f(r.x, 2)}`,
          );
      }
      // every curve's error at ALL entries, read independently of the loop
      const all = Array.from({ length: T.s.length }, (_, e) => e);
      const rows: [string, number, ReturnType<typeof lawError>][] = LAW_NAMES.map((n) => [
        n,
        tolOf(n),
        lawError(pb.laws[n], T.laws[n], T, all),
      ]);
      const c = pb.design.contours;
      if (c.kind === 'lines')
        c.dropD.forEach((ctrl, j) =>
          rows.push([
            `deck drop g ${T.gs[j]}`,
            CLEAN_BUDGET.curveFit,
            lawError(makeCurve({ dim: 1, basis: pb.K, points: ctrl }), T.dropD[j]!, T, all),
          ]),
        );
      if (c.kind === 'lines')
        c.riseB.forEach((ctrl, j) =>
          rows.push([
            `bottom rise g ${T.gs[j]}`,
            CLEAN_BUDGET.curveFit,
            lawError(makeCurve({ dim: 1, basis: pb.K, points: ctrl }), T.riseB[j]!, T, all),
          ]),
        );
      const over = rows.filter(([, tol, e]) => e.max > tol);
      say(
        `all-entry errors, law by law (ratio to its tolerance; ${over.length} of ${rows.length} over 1):`,
      );
      for (const [n, tol, e] of rows)
        say(
          `  ${n}: ratio ${f(e.max / tol, 3)} (error ${e2(e.max)}, tol ${e2(tol)}) at ${f(cmOf(e.at), 2)} cm from the nearest tip, x ${f(T.ox[T.s.indexOf(e.at)]!, 2)}`,
        );
      // the ring's foot row against the authored panel and today's mesh rays
      const R = run.rays();
      say(
        `foot row of the ring at x cm from the tail tip, ring z less the authored panel (sectionOf) / less today's 1/8 mesh rays${R.error !== null ? ` (rays: ${R.error})` : ''}:`,
      );
      for (const [side, v] of [
        ['deck', 1],
        ['bottom', 3],
      ] as const) {
        const F = footRow(rr, v);
        for (const xt of STATIONS) {
          const k = F.x.findIndex((x) => x >= xt);
          if (k <= 0) {
            say(`  ${side} x ${xt}: no foot point`);
            continue;
          }
          const t = (xt - F.x[k - 1]!) / (F.x[k]! - F.x[k - 1]!);
          const y = F.y[k - 1]! + t * (F.y[k]! - F.y[k - 1]!);
          const z = F.z[k - 1]! + t * (F.z[k]! - F.z[k - 1]!);
          const ray = R.caster === null ? null : R.caster(xt, y);
          const hit = ray === null ? 'n/a' : e2(z - (side === 'deck' ? ray.top : ray.bottom));
          say(
            `  ${side} x ${xt} (y ${f(y, 3)}): ${e2(z - run.sec.height(side, xt, y))} / ${hit}${xt < x0 ? '  [below the first station: not measured, the panel is extrapolated]' : ''}`,
          );
        }
      }
      if (OUT !== undefined) {
        mkdirSync(OUT, { recursive: true });
        writeFileSync(join(OUT, `knots-${name}-${ARM}.txt`), out.join('\n') + '\n');
      } else console.log(out.join('\n'));
      expect(out.length).toBeGreaterThan(5);
    }, 3_600_000);
});
