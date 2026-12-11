// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The count pass of docs/design/compile-perf.md: how many times each costly function runs in one
 * compile and how big its problems are. The geom calls the study makes, the loop builder, the
 * chain evaluator and geom's least-squares and envelope-Cholesky kernels are wrapped (the mocks
 * below), so every call is counted and sized. COUNTS AND SIZES ARE THE RESULT; the times in this pass
 * include the wrappers' own cost and the machine's load, and are used only as shares.
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [PERF_BOARDS='["shortboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-perf-count.measure.test.ts
 */
import { it, vi } from 'vitest';

vi.mock('@openshaper/geom', async (importOriginal) => {
  const g = await importOriginal<typeof import('@openshaper/geom')>();
  const { PROF } = await import('./test-support/clean-prof');
  type Meta = Record<string, number | string | boolean>;
  type Fn = (...a: unknown[]) => unknown;
  const timed =
    (
      label: string,
      f: unknown,
      meta?: (a: unknown[]) => Meta,
      after?: (r: unknown) => Meta,
    ): unknown =>
    (...a: unknown[]) =>
      PROF.call(label, meta?.(a) ?? {}, () => (f as Fn)(...a), after);
  const tally =
    (label: string, f: unknown): unknown =>
    (...a: unknown[]) => {
      PROF.count(label);
      return (f as Fn)(...a);
    };
  const size = (t: unknown): number => {
    const s = t as { u?: { count: number }; v?: { count: number }; basis?: { count: number } };
    return s.u !== undefined ? s.u.count * s.v!.count : s.basis!.count;
  };
  const wrapped: Record<string, unknown> = {
    approximateCurve: timed(
      'approximateCurve',
      g.approximateCurve,
      (a) => {
        const o = (a[2] ?? {}) as {
          knots?: ArrayLike<number>;
          constraints?: unknown[];
          fairness?: unknown;
        };
        return {
          n: (a[0] as ArrayLike<number>).length / (a[1] as number),
          dim: a[1] as number,
          adaptive: o.knots === undefined,
          cons: o.constraints?.length ?? 0,
          fair: o.fairness !== undefined,
        };
      },
      (r) => {
        const v = (r as { ok: boolean; value?: { curve: { basis: { count: number } } } }).value;
        return { N: v?.curve.basis.count ?? -1 };
      },
    ),
    prepareFairSolver: timed(
      'prepareFairSolver',
      g.prepareFairSolver,
      (a) => {
        const p = a[0] as { target: unknown; constraints: unknown[] };
        const t = p.target as { dim?: number };
        return { controls: size(p.target), dim: t.dim ?? 3, cons: p.constraints.length };
      },
      (r) => {
        const v = (r as { value?: { rank: number; dofCount: number; constraintCount: number } })
          .value;
        return { rank: v?.rank ?? -1, dof: v?.dofCount ?? -1, rows: v?.constraintCount ?? -1 };
      },
    ),
    solveFairInto: timed('solveFairInto', g.solveFairInto),
    closestPointOnCurve: timed('closestPointOnCurve', g.closestPointOnCurve),
    splitSurface: timed('splitSurface', g.splitSurface),
    refineKnots: timed('refineKnots', g.refineKnots),
    refineKnotsSurface: timed('refineKnotsSurface', g.refineKnotsSurface),
    curveLength: timed('curveLength', g.curveLength),
    curvePoint: tally('curvePoint', g.curvePoint),
    curveDerivatives: tally('curveDerivatives', g.curveDerivatives),
    surfaceDerivatives: tally('surfaceDerivatives', g.surfaceDerivatives),
    surfacePoint: tally('surfacePoint', g.surfacePoint),
  };
  return { ...g, ...wrapped };
});

vi.mock('../trim/loop', async (importOriginal) => {
  const m = await importOriginal<typeof import('../trim/loop')>();
  const { PROF } = await import('./test-support/clean-prof');
  return {
    ...m,
    buildLoop: (...a: Parameters<typeof m.buildLoop>) =>
      PROF.call(
        'buildLoop',
        {},
        () => m.buildLoop(...a),
        (r) => ({ n: r.n }),
      ),
    smoothAlong: (...a: Parameters<typeof m.smoothAlong>) =>
      PROF.call('smoothAlong', { n: a[0].n }, () => m.smoothAlong(...a)),
  };
});

vi.mock('../chain', async (importOriginal) => {
  const m = await importOriginal<typeof import('../chain')>();
  const { PROF } = await import('./test-support/clean-prof');
  return {
    ...m,
    compileChain: (...a: Parameters<typeof m.compileChain>) => {
      PROF.count('compileChain');
      return m.compileChain(...a);
    },
    funcEval: (...a: Parameters<typeof m.funcEval>) => {
      PROF.count('funcEval');
      return m.funcEval(...a);
    },
  };
});

type LsqProblem = {
  readonly N: number;
  readonly data: { readonly rows: number };
  readonly constraints: { readonly length: number };
};
type Envelope = { readonly n: number };

// geom's internals are mocked by path; the types are local so that this package never reads geom's sources
vi.mock('../../../geom/src/fit/lsq', async (importOriginal) => {
  const m = await importOriginal<{ solveLsq: (p: LsqProblem, ...rest: unknown[]) => unknown }>();
  const { PROF } = await import('./test-support/clean-prof');
  return {
    ...m,
    solveLsq: (p: LsqProblem, ...rest: unknown[]) =>
      PROF.call('solveLsq', { N: p.N, rows: p.data.rows, cons: p.constraints.length }, () =>
        m.solveLsq(p, ...rest),
      ),
  };
});

vi.mock('../../../geom/src/linalg/envelope', async (importOriginal) => {
  const m = await importOriginal<{
    envCholFactor: (e: Envelope, ...rest: unknown[]) => unknown;
    envelopeSize: (e: Envelope) => number;
  }>();
  const { PROF } = await import('./test-support/clean-prof');
  return {
    ...m,
    envCholFactor: (e: Envelope, ...rest: unknown[]) =>
      PROF.call('envCholFactor', { n: e.n, profile: m.envelopeSize(e) }, () =>
        m.envCholFactor(e, ...rest),
      ),
  };
});

import { studyBoard } from './test-support/boards';
import { compileOf } from './test-support/clean-compile';
import { emit, study } from './test-support/clean-gates';
import { PROF } from './test-support/clean-prof';

const BOARDS = JSON.parse(
  process.env.PERF_BOARDS ?? '["shortboard","funboard","longboard"]',
) as string[];

const ms = (x: number): string => x.toFixed(1);

study('the compile: call counts and sizes', () => {
  for (const name of BOARDS)
    for (const construction of [false, true])
      it(`${name} ${construction ? 'construction' : 'default'}: counted compile`, () => {
        PROF.reset();
        const t0 = performance.now();
        const c = compileOf(studyBoard(name), {
          construction,
          stage: (n, f) => PROF.span(n, f),
        });
        const wall = performance.now() - t0;
        const tag = `${name} ${construction ? 'construction' : 'default'}`;
        emit(
          'count.txt',
          `## ${tag}: wrapped compile ${ms(wall)} ms (wrapper cost included; shares only); dense n ${c.half.dense.x.length}, samples m ${c.src.today.s.length}, K ${c.pb.K.count}, ring ${c.ring.band.u.count} x ${c.ring.band.v.count}, fill ${c.deck.surface.u.count} x ${c.deck.surface.v.count}`,
        );
        // per stage and function: calls, inclusive and self ms
        const by = new Map<string, { n: number; incl: number; self: number }>();
        for (const r of PROF.calls) {
          const k = `${r.stage} | ${r.label}`;
          const e = by.get(k) ?? { n: 0, incl: 0, self: 0 };
          e.n++;
          e.incl += r.incl;
          e.self += r.self;
          by.set(k, e);
        }
        for (const [k, e] of by)
          emit(
            'count.txt',
            `  ${k.padEnd(52)} calls ${String(e.n).padStart(6)}  incl ${ms(e.incl).padStart(9)}  self ${ms(e.self).padStart(9)}`,
          );
        for (const [k, n] of PROF.counts)
          emit('count.txt', `  ${k.padEnd(52)} calls ${String(n).padStart(8)}  (count only)`);
        // every fit and every solver: one line each
        for (const r of PROF.calls)
          if (
            ['approximateCurve', 'prepareFairSolver', 'buildLoop', 'smoothAlong'].includes(r.label)
          )
            emit(
              'calls.jsonl',
              JSON.stringify({
                tag,
                stage: r.stage,
                label: r.label,
                incl: +r.incl.toFixed(3),
                self: +r.self.toFixed(3),
                ...r.meta,
              }),
            );
        // the least-squares solves and factorizations, summarized by stage
        for (const label of ['solveLsq', 'envCholFactor'] as const) {
          const rows = PROF.calls.filter((r) => r.label === label);
          const stages = [...new Set(rows.map((r) => r.stage))];
          for (const s of stages) {
            const mine = rows.filter((r) => r.stage === s);
            const sizes = mine.map((r) => Number(r.meta.N ?? r.meta.n));
            emit(
              'count.txt',
              `  ${label} in ${s}: ${mine.length} calls, size min ${Math.min(...sizes)} max ${Math.max(...sizes)}${label === 'envCholFactor' ? `, profile max ${Math.max(...mine.map((r) => Number(r.meta.profile)))}` : `, data rows max ${Math.max(...mine.map((r) => Number(r.meta.rows)))}`}`,
            );
          }
        }
      }, 900_000);
});
