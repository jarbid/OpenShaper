// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The zoo smoke (docs/design/clean-ends.md, sections 9 to 13: the stage-1b defaults): the ring (`runRing`) and the heights-only fills
 * (`boardRunOf`'s defaults, `heightsOf` at the stage-1b settings) run unchanged on all nine fixtures. A
 * refusal is data: the first error's message and where it was thrown (file:line, read off the stack).
 * Per fill: folds (flips + plan-wrong, corner zones included), containment against the outline, G0
 * along the four seams, the time. Nothing is tuned and no refusal is fixed. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_ZOO='["fish","swallow"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-zoo.measure.test.ts
 *
 * Output (in COMPILE_OUT): zoo.json (one record per board) and zoo.md (the table).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BOARD_NAMES, studyBoard } from './test-support/boards';
import { containFace } from './test-support/clean-contain';
import { halfLoopOf, stretchesOf } from './test-support/clean-ends';
import { OUT, e2, f, foldsOf, seamsOf, study } from './test-support/clean-gates';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { boardRunOf, msgOf } from './test-support/clean-run';
import type { BoardRun } from './test-support/clean-run';

const NAMES = JSON.parse(process.env.CLEAN_ZOO ?? JSON.stringify(BOARD_NAMES)) as string[];

/** A failure: the first line of the message and the throw site (file:line) read off the stack. */
interface Failure {
  readonly message: string;
  readonly where: string;
  /** The first frame under src/study, when the throw site is elsewhere (geom, trim). */
  readonly study: string;
}

const FRAME = /\(?((?:\/|file:\/\/\/)[^\s()]+?):(\d+):\d+\)?$/;
const shorten = (p: string): string =>
  p.replace(/^.*?\/w-[a-z0-9]+\//, '').replace(/^.*\/packages\//, 'packages/');

function failureOf(e: unknown): Failure {
  const stack = e instanceof Error && e.stack !== undefined ? e.stack.split('\n') : [];
  const frames = stack
    .filter((l) => l.trimStart().startsWith('at '))
    .map((l) => FRAME.exec(l.trim()))
    .filter((m): m is RegExpExecArray => m !== null && !m[1]!.includes('node_modules/.pnpm/vitest'))
    .map((m) => `${shorten(m[1]!)}:${m[2]}`);
  return {
    message: msgOf(e).split('\n')[0]!,
    where: frames[0] ?? 'no frame',
    study: frames.find((x) => x.includes('/study/')) ?? '-',
  };
}

interface FillRec {
  readonly which: 'deck' | 'bottom';
  readonly ok: boolean;
  readonly failure: Failure | null;
  readonly ms: number;
  readonly controls: string;
  readonly folds: number | null;
  readonly contained: number | null;
  readonly g0: number | null;
  readonly note: string;
}

interface Rec {
  readonly name: string;
  facts: string;
  ringOk: boolean;
  ringMs: number | null;
  ringFailure: Failure | null;
  runFailure: Failure | null;
  readonly fills: FillRec[];
  totalS: number;
}

function factsOf(name: string): string {
  const board = studyBoard(name);
  const parts = [
    `"${board.meta.name}"`,
    `symmetry ${board.symmetry}`,
    `${board.features.length} bottom features`,
  ];
  try {
    const half = halfLoopOf(board);
    const d = half.dense;
    let length = 0;
    let width = 0;
    for (let j = 0; j < d.x.length; j++) {
      length = Math.max(length, d.x[j]!);
      width = Math.max(width, 2 * d.y[j]!);
    }
    parts.push(
      `${f(length, 1)} x ${f(width, 1)} cm`,
      stretchesOf(half)
        .map((s) => s.kind)
        .join(' '),
    );
  } catch (e) {
    parts.push(`half loop: ${msgOf(e).split('\n')[0]}`);
  }
  return parts.join('; ');
}

function fillOnce(run: BoardRun, which: 'deck' | 'bottom'): FillRec {
  let F: Heights;
  const t0 = performance.now();
  try {
    F = heightsOf(run.band, run.rr.pb.O, run.base(which));
  } catch (e) {
    return {
      which,
      ok: false,
      failure: failureOf(e),
      ms: performance.now() - t0,
      controls: '-',
      folds: null,
      contained: null,
      g0: null,
      note: '',
    };
  }
  const ms = performance.now() - t0;
  const notes: string[] = [];
  const read = <T>(label: string, fn: () => T): T | null => {
    try {
      return fn();
    } catch (e) {
      notes.push(`${label}: ${failureOf(e).message} (${failureOf(e).where})`);
      return null;
    }
  };
  const folds = read('folds', () => foldsOf(F, run.half).outside);
  const contained = read(
    'containment',
    () => containFace(which, F.surface, run.loop, 400, 120).outside,
  );
  const g0 = read('G0', () => Math.max(...seamsOf(F).map((s) => s.gap)));
  return {
    which,
    ok: true,
    failure: null,
    ms,
    controls: `${F.surface.u.count} x ${F.surface.v.count}`,
    folds,
    contained,
    g0,
    note: notes.join('; '),
  };
}

const RECORDS: Rec[] = [];

const cell = (v: number | null, fmt: (x: number) => string = String): string =>
  v === null ? 'not read' : fmt(v);

function table(): string {
  const lines = [
    '| Board | Ring (runRing) | Heights fills (deck / bottom) | Folds | Containment (samples outside) | G0 (cm) | Time |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of RECORDS) {
    const ring = r.ringOk
      ? `builds, ${f((r.ringMs ?? 0) / 1000, 1)} s`
      : `REFUSES: ${r.ringFailure?.message} (${r.ringFailure?.where})`;
    if (!r.ringOk) {
      lines.push(`| ${r.name} | ${ring} | not attempted | - | - | - | ${f(r.totalS, 1)} s |`);
      continue;
    }
    if (r.runFailure !== null) {
      lines.push(
        `| ${r.name} | ${ring} | run set-up REFUSES: ${r.runFailure.message} (${r.runFailure.where}) | - | - | - | ${f(r.totalS, 1)} s |`,
      );
      continue;
    }
    const status = r.fills
      .map((x) =>
        x.ok
          ? `${x.which} builds ${x.controls}`
          : `${x.which} REFUSES: ${x.failure?.message} (${x.failure?.where})`,
      )
      .join('; ');
    const col = (g: (x: FillRec) => string): string =>
      r.fills.map((x) => (x.ok ? g(x) : '-')).join(' / ');
    lines.push(
      `| ${r.name} | ${ring} | ${status} | ${col((x) => cell(x.folds))} | ${col((x) => cell(x.contained))} | ${col((x) => cell(x.g0, e2))} | ${f(r.totalS, 1)} s (fills ${r.fills.map((x) => f(x.ms / 1000, 2)).join(' + ')} s) |`,
    );
  }
  return lines.join('\n');
}

function write(): void {
  const md = [
    '# The zoo smoke',
    '',
    table(),
    '',
    '## Facts',
    '',
    ...RECORDS.map((r) => `- ${r.name}: ${r.facts}`),
    '',
    '## First errors, with the first frame under src/study',
    '',
    ...RECORDS.flatMap((r) => [
      ...(r.ringFailure !== null
        ? [
            `- ${r.name} ring: ${r.ringFailure.message} | thrown at ${r.ringFailure.where} | study frame ${r.ringFailure.study}`,
          ]
        : []),
      ...(r.runFailure !== null
        ? [
            `- ${r.name} run set-up: ${r.runFailure.message} | thrown at ${r.runFailure.where} | study frame ${r.runFailure.study}`,
          ]
        : []),
      ...r.fills.flatMap((x) =>
        x.failure !== null
          ? [
              `- ${r.name} ${x.which} fill: ${x.failure.message} | thrown at ${x.failure.where} | study frame ${x.failure.study}`,
            ]
          : x.note !== ''
            ? [`- ${r.name} ${x.which} reads: ${x.note}`]
            : [],
      ),
    ]),
    '',
  ].join('\n');
  if (OUT === undefined) {
    console.log(md);
    return;
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'zoo.md'), md);
  writeFileSync(join(OUT, 'zoo.json'), JSON.stringify(RECORDS, null, 1));
}

study('the zoo: the ring and the heights fills on all nine fixtures', () => {
  for (const name of NAMES)
    it(`${name}: the ring, then both fills`, () => {
      const t0 = performance.now();
      const rec: Rec = {
        name,
        facts: '',
        ringOk: false,
        ringMs: null,
        ringFailure: null,
        runFailure: null,
        fills: [],
        totalS: 0,
      };
      try {
        rec.facts = factsOf(name);
      } catch (e) {
        rec.facts = `facts: ${msgOf(e)}`;
      }
      let run: BoardRun | null = null;
      try {
        run = boardRunOf(name, (rr) => {
          rec.ringOk = true;
          rec.ringMs = rr.ms.native + rr.ms.ring;
        });
      } catch (e) {
        if (rec.ringOk) rec.runFailure = failureOf(e);
        else rec.ringFailure = failureOf(e);
      }
      if (run !== null)
        for (const which of ['deck', 'bottom'] as const) rec.fills.push(fillOnce(run, which));
      rec.totalS = (performance.now() - t0) / 1000;
      RECORDS.push(rec);
      write();
      expect(RECORDS.some((r) => r.name === name)).toBe(true);
    }, 3_600_000);
});
