// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The compile's cost, stage by stage (docs/design/compile-perf.md). A study, run on demand, one part at
 * a time (`PERF_PART`), the board names in `PERF_BOARDS` (JSON, default the three):
 *
 *   COMPILE_STUDY=1 PERF_PART=hash|time|profile COMPILE_OUT=<dir> \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-perf.measure.test.ts
 *
 * - `hash`: both routes of `compileOf` (the default one and the construction-only one) give the
 *   control arrays of round 1's frozen fingerprint (rounds/r1/after-off/hash.txt), bit for bit. No
 *   timing below means anything until this passes.
 * - `time`: the timing pass, no wrappers: per route, one run then three more, every stage's wall and
 *   CPU time and the load average before and after each run. Wall / CPU is how contended a reading was.
 * - `loop`: the loop builder against the dense outline's spacing, its local-feature-size loop alone, and the
 *   same numbers by the disc search (test-support/clean-lfs.ts), compared bit for bit.
 * - `profile`: one compile under V8's sampling profiler (node:inspector), the profile written to
 *   COMPILE_OUT for rounds/d2/cpuprof-top.mjs.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Session } from 'node:inspector/promises';
import { expect, it } from 'vitest';
import { buildLoop } from '../trim/loop';
import { loopDefOf } from '../trim/outline';
import { studyBoard } from './test-support/boards';
import { compileOf, hashesOf } from './test-support/clean-compile';
import type { CompileOptions } from './test-support/clean-compile';
import { emit, OUT, study } from './test-support/clean-gates';
import { lfsBrute, lfsExact, lfsHoisted } from './test-support/clean-lfs';
import { lapLines, loadNow, median, ms, timed } from './test-support/clean-prof';
import type { RunTimes } from './test-support/clean-prof';

const PART = process.env.PERF_PART ?? 'hash';
const BOARDS = JSON.parse(
  process.env.PERF_BOARDS ?? '["shortboard","funboard","longboard"]',
) as string[];

/** Round 1's fingerprint (rounds/r1/after-off/hash.txt, the default flags): cw sha256 of the ring band, the deck fill, the bottom fill. */
const FROZEN: Record<string, Record<'ring' | 'deck' | 'bottom', string>> = {
  shortboard: {
    ring: '2b1f17a76f3311207aa8216086942394aa3e184654962ffda1c5c8b41023d7fd',
    deck: 'b93dff35e092698d4e9af7ba1de656fd49574257b53f7a9b954541285e8f64fb',
    bottom: '816955539880808ee802bb2342c698d99be6d2d445dbf3cb1ed49aee3c453ba1',
  },
  funboard: {
    ring: 'afd89660f9f5ad6944ac3d1efe7027be97e15ec48bccba17c38774f93c532d3d',
    deck: '9fdd8e2d6a6ae6e4f4d4a849737ef28972e5cc346bf465ae05fa037fd18983ab',
    bottom: 'd16c62b66abd2e5346200d13692f566e642e6b0e9c59703f15ecd1d4d0a40ccb',
  },
  longboard: {
    ring: '2aa940e3269d13cec5f114e509efc2e82fa2d9d9c36fb4e4ece5fad3158427b8',
    deck: '6db3735b22380aae9244ac6072d9316fc82f41d47e5f359da164bfaef97be03c',
    bottom: '3a8e3317d4ddfb42c056d155563c680af2fea498c1a9343804ddb05a75575ce0',
  },
};

study('the compile: cost by stage', () => {
  if (PART === 'hash')
    for (const name of BOARDS)
      it(`${name}: both routes reproduce round 1's control arrays`, () => {
        for (const construction of [false, true]) {
          const h = hashesOf(compileOf(studyBoard(name), { construction }));
          for (const k of ['ring', 'deck', 'bottom'] as const) {
            emit(
              'hash-gate.txt',
              `${name} ${construction ? 'construction' : 'default'} ${k}: ${h[k].size} cw ${h[k].cw}`,
            );
            expect(h[k].cw).toBe(FROZEN[name]![k]);
          }
        }
      }, 900_000);

  if (PART === 'time')
    it('timing pass: best of three after a first run, both routes', () => {
      emit(
        'time.txt',
        `# timing pass; node ${process.version}; load at start ${loadNow()}; PROVISIONAL (shared CPUs)`,
      );
      for (const name of BOARDS) {
        const board = studyBoard(name);
        for (const construction of [false, true]) {
          const opts: CompileOptions = { construction };
          const runs: RunTimes[] = [];
          for (let i = 0; i < 4; i++)
            runs.push(timed((stage) => compileOf(board, { ...opts, stage })));
          const warm = runs.slice(1);
          const best = warm.reduce((a, b) => (b.wall < a.wall ? b : a));
          emit(
            'time.txt',
            `${name} ${construction ? 'construction' : 'default'}: run 1 ${ms(runs[0]!.wall)} ms wall, ${ms(runs[0]!.cpu)} cpu (load ${runs[0]!.loadBefore}); ` +
              `runs 2-4 wall ${warm.map((r) => ms(r.wall)).join(' / ')} ms, cpu ${warm.map((r) => ms(r.cpu)).join(' / ')} ms; ` +
              `best wall ${ms(best.wall)} ms (cpu ${ms(best.cpu)}); median wall ${ms(median(warm.map((r) => r.wall)))}; wall/cpu of best ${(best.wall / best.cpu).toFixed(2)}; load after ${warm[2]!.loadAfter}`,
          );
          for (const l of lapLines(best)) emit('time.txt', l);
          emit(
            'time.json',
            JSON.stringify({
              board: name,
              route: construction ? 'construction' : 'default',
              load: warm[2]!.loadAfter,
              runs: runs.map((r) => ({ wall: r.wall, cpu: r.cpu, load: r.loadBefore })),
              bestStages: Object.fromEntries(
                [...best.laps].map(([k, l]) => [
                  k,
                  {
                    calls: l.calls,
                    wall: l.wall,
                    cpu: l.cpu,
                    selfWall: l.selfWall,
                    selfCpu: l.selfCpu,
                  },
                ]),
              ),
            }),
          );
        }
      }
    }, 3_600_000);

  if (PART === 'loop')
    for (const name of BOARDS)
      it(`${name}: the loop builder against the spacing`, () => {
        const board = studyBoard(name);
        const best = (f: () => unknown): number => {
          let b = Infinity;
          for (let i = 0; i < 3; i++) {
            const t0 = performance.now();
            f();
            b = Math.min(b, performance.now() - t0);
          }
          return b;
        };
        for (const sp of [0.4, 0.2, 0.1, 0.05]) {
          const def = loopDefOf(board.outline, board.corners);
          const L = buildLoop(def, { spacingMax: sp });
          const whole = best(() =>
            buildLoop(loopDefOf(board.outline, board.corners), { spacingMax: sp }),
          );
          const brute = best(() => lfsBrute(L));
          const hoisted = best(() => lfsHoisted(L));
          let exact: Float64Array = new Float64Array(0);
          const fast = best(() => (exact = lfsExact(L)));
          const same =
            exact.length === L.lfs.length &&
            exact.every((v, i) => v === L.lfs[i]) &&
            lfsBrute(L).every((v, i) => v === L.lfs[i]) &&
            lfsHoisted(L).every((v, i) => v === L.lfs[i]);
          emit(
            'loop.txt',
            `${name} spacing ${sp}: loop vertices n ${L.n}; buildLoop ${ms(whole)} ms, its lfs loop alone ${ms(brute)} ms (constants read once ${ms(hoisted)} ms), lfs by disc search ${ms(fast)} ms; disc search equals the brute force bit for bit: ${same}; load ${loadNow()}`,
          );
          expect(same).toBe(true);
        }
      }, 900_000);

  if (PART === 'profile')
    for (const name of BOARDS)
      it(`${name}: one compile under the sampling profiler`, async () => {
        const board = studyBoard(name);
        compileOf(board, { construction: false }); // the first run is not what is profiled
        const s = new Session();
        s.connect();
        await s.post('Profiler.enable');
        await s.post('Profiler.setSamplingInterval', { interval: 250 });
        await s.post('Profiler.start');
        const t0 = performance.now();
        compileOf(board, { construction: false });
        const wall = performance.now() - t0;
        const { profile } = await s.post('Profiler.stop');
        s.disconnect();
        if (OUT !== undefined) {
          mkdirSync(OUT, { recursive: true });
          writeFileSync(join(OUT, `profile-${name}.cpuprofile`), JSON.stringify(profile));
        }
        emit('profile.txt', `${name}: profiled compile ${ms(wall)} ms wall, load ${loadNow()}`);
      }, 900_000);
});
