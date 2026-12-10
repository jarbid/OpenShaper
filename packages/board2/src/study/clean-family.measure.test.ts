// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The round-tail family (docs/design/clean-ends.md, sections 9 to 11): the ring and the heights-only
 * fills at the stage-1b defaults (the smooth stringer, the refined U, FILL_BLEND, the device ring),
 * run unchanged and untuned on boards other than the Shortboard, and the Shortboard's gate table
 * (clean-heights.measure.test.ts, part `vizfills`) read off each. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_FAMILY='["funboard","longboard","mirror"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-family.measure.test.ts
 *
 * Per board: its facts first (length, width, tail and nose type, the ring's stretch kinds). A board
 * with a notch, or one that is not a mirror board, is skipped (notched tails have their own probe;
 * the ring joins mirrored halves). A ring or fill refusal (an exception) is recorded as data. Per fill
 * (deck, bottom) the rows are the Shortboard's judged rows against CLEAN_BUDGET, plus the reported
 * ones. An unmet row is reported, never failed: the test fails only if a board leaves no record.
 *
 * Output (in COMPILE_OUT): family.md (facts, a table per board, the judged rows by board), family.json,
 * family-facts.txt, family-lines.txt (the against-the-authored-panel reports per fill).
 * The gate helpers are shared with clean-heights.measure.test.ts: test-support/clean-gates.ts (the study's
 * output, the seams, the folds) and clean-gates-authored.ts (the fill against the authored panel).
 * The run (ring, section, rays) and the rows are shared with clean-sweep.measure.test.ts:
 * test-support/clean-run.ts (one board's run, the row sink, the table's grouping) and clean-rows.ts
 * (a fill's rows, a deck and bottom pair's).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { curvePoint } from '@openshaper/geom';

import { beforeAll, expect, it } from 'vitest';
import { studyBoard } from './test-support/boards';
import { halfLoopOf, stretchesOf } from './test-support/clean-ends';
import { fillCorners } from './test-support/clean-fills';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { study, OUT, emit, f } from './test-support/clean-gates';
import type { GateRow } from './test-support/clean-gates';
import {
  boardRunOf,
  msgOf,
  seamsCacheOf,
  sinkOf,
  vizGroups,
  widthAt,
} from './test-support/clean-run';
import { fillRows, pairRows } from './test-support/clean-rows';

const NAMES = JSON.parse(
  process.env.CLEAN_FAMILY ?? '["funboard","longboard","mirror"]',
) as string[];

// ---------------------------------------------------------------------------------------------
// The round-tail family
// ---------------------------------------------------------------------------------------------

interface Facts {
  readonly name: string;
  readonly title: string;
  readonly symmetry: string;
  readonly features: number;
  readonly length: number;
  readonly width: number;
  readonly tail: string;
  readonly nose: string;
  readonly kinds: string;
  readonly keep: boolean;
  readonly why: string;
}

interface BoardRecord {
  readonly name: string;
  readonly facts: Facts | null;
  readonly status: 'measured' | 'skipped' | 'refused';
  /** Why skipped, or the refusal's message verbatim. */
  readonly message: string;
  readonly rows: GateRow[];
}

const RECORDS: BoardRecord[] = [];

/** What the board is: its size, ends and the ring's stretches, and whether this study keeps it. */
function factsOf(name: string): Facts {
  const board = studyBoard(name);
  const half = halfLoopOf(board);
  const d = half.dense;
  let length = 0;
  let width = 0;
  for (let j = 0; j < d.x.length; j++) {
    length = Math.max(length, d.x[j]!);
    width = Math.max(width, 2 * d.y[j]!);
  }
  const stretches = stretchesOf(half);
  const kinds = stretches.map((s) => s.kind);
  const knots = board.outline.plus.knots;
  const first = knots[0]!;
  const last = knots[knots.length - 1]!;
  const notched = first.p[0] > 0 || kinds.includes('wall') || kinds.includes('crotch');
  const tail = notched
    ? `notched (first knot at x ${f(first.p[0], 2)}; stretches ${kinds.join(', ')})`
    : first.smooth === false
      ? `corner tail (tail knot not smooth, corners.tail radius ${board.corners.tail} cm; half width ${f(widthAt(d, 1), 2)} at 1 cm, ${f(widthAt(d, 5), 2)} at 5 cm)`
      : `round tail (smooth tail knot; half width ${f(widthAt(d, 1), 2)} at 1 cm, ${f(widthAt(d, 5), 2)} at 5 cm)`;
  const nose =
    last.smooth === false
      ? `blunt nose (nose knot not smooth, corners.nose radius ${board.corners.nose} cm; half width ${f(widthAt(d, length - 1), 2)} at 1 cm, ${f(widthAt(d, length - 5), 2)} at 5 cm from the tip)`
      : `round nose (smooth nose knot; half width ${f(widthAt(d, length - 1), 2)} at 1 cm, ${f(widthAt(d, length - 5), 2)} at 5 cm from the tip)`;
  const mirror = board.symmetry === 'mirror';
  return {
    name,
    title: board.meta.name,
    symmetry: board.symmetry,
    features: board.features.length,
    length,
    width,
    tail,
    nose,
    kinds: stretches.map((s) => `${s.kind} [${f(s.s0, 3)}, ${f(s.s1, 3)}]`).join(', '),
    keep: !notched && mirror,
    why: notched
      ? 'notched tail'
      : mirror
        ? ''
        : 'not a mirror board (the ring joins mirrored halves)',
  };
}

const factsLine = (a: Facts): string =>
  `${a.name} ("${a.title}"): symmetry ${a.symmetry}, ${a.features} bottom features, length ${f(a.length, 2)} cm, width ${f(a.width, 2)} cm; tail: ${a.tail}; nose: ${a.nose}; ring stretches (nose to tail, in s of the half outline): ${a.kinds}; ${a.keep ? 'KEPT' : `SKIPPED (${a.why})`}`;

/** The ring and the heights-only fills on one board; `rows` fills as it goes, so an exception keeps what was read. */
function measure(name: string, rows: GateRow[]): void {
  const sink = sinkOf(rows);
  const { row, attempt } = sink;
  const run = boardRunOf(name, (rr) =>
    row(
      'ring build: native + ring (ms)',
      `${f(rr.ms.native, 0)} + ${f(rr.ms.ring, 0)}`,
      'reported',
      null,
    ),
  );
  const { rr, band, half } = run;
  row(
    'ring band controls u x v (the fills start from this u)',
    `${band.u.count} x ${band.v.count}`,
    'reported',
    null,
  );
  attempt('fill corners', () => {
    const [sN, sT] = fillCorners(rr.pb.O);
    const pN = curvePoint(rr.pb.O, sN);
    const pT = curvePoint(rr.pb.O, sT);
    row(
      'fill corners (fillCorners): tail corner x, y; nose corner x, y (cm); the nose corner from the tip; s nose / s tail; half outline',
      `tail ${f(pT.x, 3)}, ${f(pT.y, 3)}; nose ${f(pN.x, 3)}, ${f(pN.y, 3)}; ${f(run.to - pN.x, 3)} cm from the tip; s ${f(sN, 4)} / ${f(sT, 4)}; ${f(half, 2)} cm`,
      'reported',
      null,
    );
  });
  const fills: Heights[] = [];
  for (const which of ['deck', 'bottom'] as const)
    attempt(`${which} fill`, () => {
      fills.push(heightsOf(band, rr.pb.O, run.base(which)));
    });
  const seamsFor = seamsCacheOf();
  for (const F of fills)
    fillRows(run, F, seamsFor, sink, (w, lines) => {
      for (const l of lines) emit('family-lines.txt', `${name} ${w}:${l}`);
    });
  const deck = fills.find((F) => F.which === 'deck');
  const bottom = fills.find((F) => F.which === 'bottom');
  if (deck === undefined || bottom === undefined) {
    row('solid closure and thickness', 'not read: a fill was refused (above)', '-', null);
    return;
  }
  pairRows(run, deck, bottom, seamsFor, sink);
}

const cellOf = (r: GateRow | undefined): string =>
  r === undefined ? '-' : r.met === null ? r.value : `${r.value} ${r.met ? '(met)' : '(NOT met)'}`;

const tableOf = (rows: readonly GateRow[]): string[] => [
  '| Row | Value | Budget | Met |',
  '| --- | --- | --- | --- |',
  ...rows.map(
    (r) =>
      `| ${r.name} | ${r.value} | ${r.budget} | ${r.met === null ? 'reported' : r.met ? 'met' : '**NOT met**'} |`,
  ),
];

function render(): string {
  const out: string[] = ['# The round-tail family', ''];
  for (const r of RECORDS) {
    const judged = r.rows.filter((x) => x.met !== null);
    const unmet = judged.filter((x) => x.met === false).map((x) => x.name);
    out.push(`## ${r.name}: ${r.status}${r.message === '' ? '' : ` (${r.message})`}`, '');
    if (r.facts !== null) out.push(factsLine(r.facts), '');
    if (r.rows.length > 0) {
      const vg = vizGroups(r.rows).filter((g) => g.met !== null);
      const vgUnmet = vg.filter((g) => g.met === false).map((g) => g.name);
      out.push(
        `Judged rows met: ${judged.length - unmet.length} of ${judged.length}; not met: ${unmet.join('; ') || 'none'}`,
        `In the Shortboard table's own grouping (vizfills): met ${vg.length - vgUnmet.length} of ${vg.length}; not met: ${vgUnmet.join('; ') || 'none'}`,
        '',
        ...tableOf(r.rows),
        '',
      );
    }
  }
  const read = RECORDS.filter((r) => r.rows.length > 0);
  const names: string[] = [];
  for (const r of read)
    for (const x of r.rows) if (x.met !== null && !names.includes(x.name)) names.push(x.name);
  out.push(
    '## Judged rows by board',
    '',
    `| Row | ${read.map((r) => r.name).join(' | ')} |`,
    `| --- |${read.map(() => ' --- |').join('')}`,
    ...names.map(
      (n) => `| ${n} | ${read.map((r) => cellOf(r.rows.find((x) => x.name === n))).join(' | ')} |`,
    ),
    '',
  );
  return out.join('\n');
}

function writeOutputs(): void {
  if (OUT === undefined) {
    console.log(render());
    return;
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, 'family.md'), render());
  writeFileSync(join(OUT, 'family.json'), JSON.stringify(RECORDS, null, 1));
}

study('the round-tail family: the ring and the heights-only fills at the defaults', () => {
  beforeAll(() => {
    if (OUT === undefined) return;
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'family-facts.txt'), '');
    writeFileSync(join(OUT, 'family-lines.txt'), '');
  });
  for (const name of NAMES)
    it(`${name}: facts, then the ring and both fills`, () => {
      const rows: GateRow[] = [];
      let facts: Facts | null = null;
      let rec: BoardRecord;
      try {
        facts = factsOf(name);
        emit('family-facts.txt', factsLine(facts));
        if (!facts.keep) rec = { name, facts, status: 'skipped', message: facts.why, rows };
        else {
          measure(name, rows);
          rec = { name, facts, status: 'measured', message: '', rows };
        }
      } catch (e) {
        // a refusal is data: its message, verbatim, and the rows read before it
        emit('family-facts.txt', `${name}: REFUSED: ${msgOf(e)}`);
        rec = { name, facts, status: 'refused', message: msgOf(e), rows };
      }
      RECORDS.push(rec);
      writeOutputs();
      expect(RECORDS.some((r) => r.name === name)).toBe(true);
    }, 3_600_000);
});
