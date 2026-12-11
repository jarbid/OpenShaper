// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The notch as the fill's own edge, with heights (docs/design/clean-ends.md, section 12.2): the deck and
 * bottom heights-only fills of fish-shortboard and swallow-shortboard on clean-notch.ts's plan map, no trim. The
 * fill's tail corner is the point on the wing-tip fillet where the fill's own foot heads -135 degrees (`footCorner`;
 * each foot its own, or one shared by both for the closed solid) and its tail blend is `k` times the notch depth
 * (`heightsOf`'s `tailCorner` and `tailBlend`). The rows are the Shortboard's table (clean-rows.ts, read on the same
 * code) plus the notch rows (clean-notch-rows.ts). The criteria were written before the run (PREREG.md). A study:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_NOTCH='["fish-shortboard"]'] [CLEAN_NOTCH_VARIANTS='["own-3","shared-3"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-notch-fill.measure.test.ts
 *
 * A variant is `<own|shared>-<k>`: the corner each foot's own or one shared, the blend k notch depths.
 * Output (in COMPILE_OUT): notch-<board>-<variant>.md (the rows) and notch-fills.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { surfaceDerivatives, surfacePoint } from '@openshaper/geom';
import { expect, it } from 'vitest';
import { OUT, emit, f, study } from './test-support/clean-gates';
import type { GateRow } from './test-support/clean-gates';
import { heightsOf } from './test-support/clean-heights';
import type { Heights } from './test-support/clean-heights';
import { footCorner, wingCorner } from './test-support/clean-notch';
import { notchFillRows, notchPairRows } from './test-support/clean-notch-rows';
import { boardRunOf, seamsCacheOf, sinkOf } from './test-support/clean-run';
import { fillRows, pairRows } from './test-support/clean-rows';

const NAMES = JSON.parse(
  process.env.CLEAN_NOTCH ?? '["fish-shortboard","swallow-shortboard"]',
) as string[];
const VARIANTS = JSON.parse(
  process.env.CLEAN_NOTCH_VARIANTS ?? '["own-3","shared-3","own-2.5","own-4"]',
) as string[];

const FOOT = { deck: 1, bottom: 3 } as const;

interface VariantRecord {
  readonly board: string;
  readonly variant: string;
  readonly facts: string[];
  readonly rows: GateRow[];
}
const RECORDS: VariantRecord[] = [];

const tableOf = (rows: readonly GateRow[]): string[] => [
  '| Row | Value | Budget | Met |',
  '| --- | --- | --- | --- |',
  ...rows.map(
    (r) =>
      `| ${r.name} | ${r.value} | ${r.budget} | ${r.met === null ? 'reported' : r.met ? 'met' : '**NOT met**'} |`,
  ),
];

function write(): void {
  if (OUT === undefined) return;
  mkdirSync(OUT, { recursive: true });
  for (const r of RECORDS) {
    const judged = r.rows.filter((x) => x.met !== null);
    const unmet = judged.filter((x) => x.met === false);
    writeFileSync(
      join(OUT, `notch-${r.board}-${r.variant}.md`),
      [
        `# ${r.board}, ${r.variant}`,
        '',
        ...r.facts.map((x) => `- ${x}`),
        '',
        `Judged rows met: ${judged.length - unmet.length} of ${judged.length}. Not met: ${unmet.map((x) => x.name).join('; ') || 'none'}`,
        '',
        ...tableOf(r.rows),
        '',
      ].join('\n'),
    );
  }
  writeFileSync(join(OUT, 'notch-fills.json'), JSON.stringify(RECORDS, null, 1));
}

study('the notch as the fill edge: heights, no trim', () => {
  for (const name of NAMES)
    it(`${name}: the heights fills on the notch plan map`, () => {
      const run = boardRunOf(name);
      const { band, half } = run;
      const O = run.rr.pb.O;
      const wc = wingCorner(O, run.rr.half);
      const own = {
        deck: footCorner(band, FOOT.deck, wc.s0, wc.s1, (-3 * Math.PI) / 4),
        bottom: footCorner(band, FOOT.bottom, wc.s0, wc.s1, (-3 * Math.PI) / 4),
      };
      for (const variant of VARIANTS) {
        const [kind, kStr] = variant.split('-') as [string, string];
        const k = Number(kStr);
        const corner = {
          deck: kind === 'shared' ? 0.5 * (own.deck + own.bottom) : own.deck,
          bottom: kind === 'shared' ? 0.5 * (own.deck + own.bottom) : own.bottom,
        };
        const facts: string[] = [
          `${name}: half outline ${f(half, 2)} cm; wing-tip fillet s [${f(wc.s0, 5)}, ${f(wc.s1, 5)}]; corners ${kind}: deck s ${f(corner.deck, 5)}, bottom s ${f(corner.bottom, 5)} (own: ${f(own.deck, 5)} / ${f(own.bottom, 5)})`,
        ];
        const rows: GateRow[] = [];
        const sink = sinkOf(rows);
        const seamsFor = seamsCacheOf();
        const fills: Heights[] = [];
        const ctx: Record<string, { l: number; d: number }> = {};
        for (const which of ['deck', 'bottom'] as const)
          sink.attempt(`${which} fill`, () => {
            const v = FOOT[which];
            const s = corner[which];
            const foot = surfacePoint(band, s, v);
            const crotch = surfacePoint(band, 1, v);
            const d = crotch.x - foot.x;
            const heading = surfaceDerivatives(band, s, v, 1).Su;
            ctx[which] = { l: k * d, d };
            facts.push(
              `${which}: corner foot (${f(foot.x)}, ${f(foot.y)}), heading ${f((Math.atan2(heading.y, heading.x) * 180) / Math.PI, 2)} deg; crotch foot x ${f(crotch.x)}; notch depth d ${f(d)} cm; blend l = ${k} d = ${f(k * d, 2)} cm`,
            );
            fills.push(heightsOf(band, O, { ...run.base(which), tailCorner: s, tailBlend: k * d }));
          });
        for (const F of fills) {
          fillRows(run, F, seamsFor, sink, (w, lines) =>
            emit(`notch-${name}-${variant}-lines.txt`, `${w}:${lines.join('\n')}`),
          );
          notchFillRows(run, F, seamsFor, sink, ctx[F.which]!);
        }
        const deck = fills.find((F) => F.which === 'deck');
        const bottom = fills.find((F) => F.which === 'bottom');
        if (deck !== undefined && bottom !== undefined) {
          pairRows(run, deck, bottom, seamsFor, sink);
          notchPairRows(run, deck, bottom, sink);
        } else
          sink.row(
            'solid closure and thickness',
            'not read: a fill was refused (above)',
            '-',
            null,
          );
        RECORDS.push({ board: name, variant, facts, rows });
        write();
        const judged = rows.filter((x) => x.met !== null);
        console.log(
          `[${name} ${variant}] judged ${judged.length}, not met ${judged.filter((x) => x.met === false).length}`,
        );
      }
      expect(RECORDS.some((r) => r.board === name)).toBe(true);
    }, 7_200_000);
});
