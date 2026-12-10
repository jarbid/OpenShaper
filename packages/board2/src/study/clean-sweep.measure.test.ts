// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A sweep of the heights-only fill's two end lengths (round 9; docs/design/clean-ends.md, sections 9 to
 * 11): the plan map's end blend (`HeightsOptions.blend`, FILL_BLEND 6 cm) and the knot refinement's reach
 * and factor (`HeightsOptions.refine`, 3 cm, nose x4 / tail x2), which the stage-1b defaults fix at lengths
 * chosen on the Shortboard. Per board the ring, the authored section and today's 1/8 mesh rays are built
 * once (test-support/clean-run.ts); per setting both fills are built and read against the family's table
 * (clean-rows.ts), plus where each end's side-seam G1 peaks and the knot spans there. No fill code, option
 * or constant changes: the options are the existing ones. Settings: the defaults (blend and refine
 * omitted), then blend x reach x one uniform factor. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_SWEEP='["funboard"]'] [SWEEP_BLENDS='[6,12,24]'] \
 *     [SWEEP_REACHES='[3,10]'] [SWEEP_FACTORS='[1,2,4,8]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-sweep.measure.test.ts
 *
 * Output, in COMPILE_OUT and per board (so that boards can run in parallel processes): sweep-<board>.jsonl
 * (a ring record, a K record, one record per setting; NaN is written as null) and
 * sweep-<board>-default-rows.json (the defaults' full table, to compare with the family's rows).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { DEG, OUT, emit, study } from './test-support/clean-gates';
import type { GateRow, Seam } from './test-support/clean-gates';
import { heightsOf } from './test-support/clean-heights';
import type { Heights, HeightsOptions } from './test-support/clean-heights';
import { fillRows, pairRows } from './test-support/clean-rows';
import { boardRunOf, msgOf, seamsCacheOf, sinkOf, vizGroups } from './test-support/clean-run';
import type { BoardRun } from './test-support/clean-run';

const env = <T>(key: string, fallback: T): T => {
  const v = process.env[key];
  return v === undefined ? fallback : (JSON.parse(v) as T);
};
const NAMES = env<string[]>('CLEAN_SWEEP', ['shortboard', 'funboard', 'longboard']);
const BLENDS = env<number[]>('SWEEP_BLENDS', [6, 12, 24]);
const REACHES = env<number[]>('SWEEP_REACHES', [3, 10]);
const FACTORS = env<number[]>('SWEEP_FACTORS', [1, 2, 4, 8]);

interface Setting {
  readonly label: string;
  readonly blend: number | null;
  readonly reach: number | null;
  readonly factor: number | null;
}

/** The defaults first (blend and refine omitted), then every blend x reach x uniform factor. */
const SETTINGS: Setting[] = [
  { label: 'default', blend: null, reach: null, factor: null },
  ...BLENDS.flatMap((blend) =>
    REACHES.flatMap((reach) =>
      FACTORS.map((factor) => ({
        label: `blend ${blend} reach ${reach} x${factor}`,
        blend,
        reach,
        factor,
      })),
    ),
  ),
];

const optionsOf = (s: Setting): Pick<HeightsOptions, 'blend' | 'refine'> =>
  s.blend === null || s.reach === null || s.factor === null
    ? {}
    : { blend: s.blend, refine: { factor: s.factor, reach: s.reach } };

type Knots = { readonly knots: ArrayLike<number> };
const distinct = (b: Knots): number[] => [...new Set(Array.from(b.knots))].sort((a, c) => a - c);

/** The width (cm of outline) of the knot span of `b` that holds u. */
function spanAt(b: Knots, u: number, half: number): number {
  const ks = distinct(b);
  for (let k = 0; k + 1 < ks.length; k++)
    if (u >= ks[k]! && u <= ks[k + 1]!) return (ks[k + 1]! - ks[k]!) * half;
  return NaN;
}

/** Where a side seam's G1 peaks outside cornerZone at one end, and the knot spans there. */
interface Peak {
  /** The peak (deg). */
  readonly out: number;
  /** G1 is over the budget out to this plan distance (cm) from the corner. */
  readonly reach: number;
  /** The peak's plan distance and its distance along the outline from the corner (cm). */
  readonly dist: number;
  readonly arc: number;
  /** The span (cm of outline) of the ring's K, and of the fill's own u basis, at the peak. */
  readonly kSpan: number;
  readonly fSpan: number;
}

function peakOf(run: BoardRun, F: Heights, S: Seam, e: 0 | 1): Peak {
  const a = S.profile.normalAngle;
  let top = -1;
  for (let i = 0; i < a.length; i++)
    if (S.end[i] === e && S.dist[i]! >= CLEAN_BUDGET.cornerZone && (top < 0 || a[i]! > a[top]!))
      top = i;
  const reach = S.ends[e]!.reach;
  if (top < 0) return { out: NaN, reach, dist: NaN, arc: NaN, kSpan: NaN, fSpan: NaN };
  const u = S.profile.t[top]!;
  return {
    out: a[top]! * DEG,
    reach,
    dist: S.dist[top]!,
    arc: (e === 0 ? u - F.sN : F.sT - u) * run.half,
    kSpan: spanAt(run.band.u, u, run.half),
    fSpan: spanAt(F.surface.u, u, run.half),
  };
}

const num = (rows: readonly GateRow[], re: RegExp): number => {
  const r = rows.find((x) => re.test(x.name));
  return r === undefined ? NaN : Number.parseFloat(r.value);
};

/** What one fill of one setting reads (the rows' leading numbers; the seams' peaks). */
interface FillRec {
  /** Side-seam G1 outside cornerZone, plus side. */
  readonly nose: Peak;
  readonly tail: Peak;
  /** The minus side's, nose and tail (the mirror check). */
  readonly minus: readonly [number, number];
  /** End-seam G1 outside cornerZone, nose and tail (reported, not gated). */
  readonly endG1: readonly [number, number];
  /** End-seam curvature jump peak outside cornerZone (/cm), nose and tail (reported). */
  readonly endJump: readonly [number, number];
  readonly body: number;
  readonly e6Tail: number;
  readonly e6Nose: number;
  readonly e6Tip: number;
  readonly folds: number;
  readonly nu: number;
  readonly nv: number;
  readonly ms: number;
}

function fillRec(run: BoardRun, F: Heights, seams: Seam[], rows: readonly GateRow[]): FillRec {
  const n = (re: string): number => num(rows, new RegExp(`^${F.which} ${re}`));
  const jump = 'curvature jump peak outside cornerZone, ';
  return {
    nose: peakOf(run, F, seams[0]!, 0),
    tail: peakOf(run, F, seams[0]!, 1),
    minus: [seams[1]!.ends[0]!.out, seams[1]!.ends[1]!.out],
    endG1: [seams[2]!.out, seams[3]!.out],
    endJump: [n(`${jump}u=sN`), n(`${jump}u=sT`)],
    body: n('body against the authored panel'),
    e6Tail: n('E6 tail stations'),
    e6Nose: n('E6 nose stations'),
    e6Tip: n('E6 nose tip'),
    folds: n('folds'),
    nu: F.surface.u.count,
    nv: F.surface.v.count,
    ms: F.ms,
  };
}

interface Rec {
  readonly kind: 'setting';
  readonly board: string;
  readonly label: string;
  readonly blend: number | null;
  readonly reach: number | null;
  readonly factor: number | null;
  readonly status: 'measured' | 'refused';
  /** The refusal's message verbatim. */
  readonly message: string;
  readonly deck: FillRec | null;
  readonly bottom: FillRec | null;
  /** Thickness less the authored panels, inside both fills, tail x 0.5 / 1 / 2 / 3 (cm; null: no point). */
  readonly thick: readonly number[];
  readonly closure: boolean | null;
  /** The Shortboard table's own grouping: rows met of rows judged, and the groups not met. */
  readonly met: number;
  readonly of: number;
  readonly notMet: readonly string[];
  /** Wall time of the whole setting (s). */
  readonly wall: number;
}

/** Both fills of a setting, then every row the family's table reads, and the sweep's own numbers. */
function measureSetting(run: BoardRun, s: Setting): { rec: Rec; rows: GateRow[]; deck?: Heights } {
  const t0 = performance.now();
  const head = {
    kind: 'setting',
    board: run.name,
    label: s.label,
    blend: s.blend,
    reach: s.reach,
    factor: s.factor,
  } as const;
  const rows: GateRow[] = [];
  const sink = sinkOf(rows);
  const seamsFor = seamsCacheOf();
  let fills: [Heights, Heights];
  try {
    fills = (['deck', 'bottom'] as const).map((which) =>
      heightsOf(run.band, run.rr.pb.O, { ...run.base(which), ...optionsOf(s) }),
    ) as [Heights, Heights];
  } catch (e) {
    const rec: Rec = {
      ...head,
      status: 'refused',
      message: msgOf(e),
      deck: null,
      bottom: null,
      thick: [],
      closure: null,
      met: 0,
      of: 0,
      notMet: [],
      wall: (performance.now() - t0) / 1000,
    };
    return { rec, rows };
  }
  const [deck, bottom] = fills;
  for (const F of fills) fillRows(run, F, seamsFor, sink);
  pairRows(run, deck, bottom, seamsFor, sink);
  const vg = vizGroups(rows).filter((g) => g.met !== null);
  const notMet = vg.filter((g) => g.met === false).map((g) => g.name);
  const rec: Rec = {
    ...head,
    status: 'measured',
    message: '',
    deck: fillRec(run, deck, seamsFor(deck), rows),
    bottom: fillRec(run, bottom, seamsFor(bottom), rows),
    thick: [0.5, 1, 2, 3].map((dx) => num(rows, new RegExp(`tail x ${dx}, inside both fills`))),
    closure: rows.find((r) => /^solid closure/.test(r.name))?.met ?? null,
    met: vg.length - notMet.length,
    of: vg.length,
    notMet,
    wall: (performance.now() - t0) / 1000,
  };
  return { rec, rows, deck };
}

study('the fill end lengths: blend, refine reach, refine factor', () => {
  for (const name of NAMES)
    it(`${name}: the ring once, then every setting`, () => {
      const file = `sweep-${name}.jsonl`;
      if (OUT !== undefined) {
        mkdirSync(OUT, { recursive: true });
        writeFileSync(join(OUT, file), '');
      }
      const run = boardRunOf(name);
      emit(
        file,
        JSON.stringify({
          kind: 'ring',
          board: name,
          ms: run.rr.ms,
          band: [run.band.u.count, run.band.v.count],
          half: run.half,
          to: run.to,
        }),
      );
      let n = 0;
      for (const s of SETTINGS) {
        const { rec, rows, deck } = measureSetting(run, s);
        emit(file, JSON.stringify(rec));
        n++;
        if (deck !== undefined && s.label === 'default') {
          // the ring's K and the default fill's own u knots, in cm of outline from the nose end of the half outline
          const cm = (b: Knots): number[] => distinct(b).map((k) => k * run.half);
          emit(
            file,
            JSON.stringify({
              kind: 'K',
              board: name,
              half: run.half,
              sN: deck.sN * run.half,
              sT: deck.sT * run.half,
              kCm: cm(run.band.u),
              fillCm: cm(deck.surface.u),
            }),
          );
          if (OUT !== undefined)
            writeFileSync(
              join(OUT, `sweep-${name}-default-rows.json`),
              JSON.stringify(rows, null, 1),
            );
        }
      }
      expect(n).toBe(SETTINGS.length);
    }, 7_200_000);
});
