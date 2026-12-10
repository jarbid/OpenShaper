// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Round R1, step 0 (docs/design/clean-ends-resolution.md, Q1 and ladder R1): what the authored data say at
 * the places where the ring's laws miss their budget on any K. The data are read densely (a second
 * `nativeSource`, `spacing` = `step` = DATA_STEP, 0.01 cm by default) with the ring's own options (the
 * skirt panel and the feature width rule), so a law here is the law the ring is fitted to, at 5 to 10
 * times its sampling. Per board: the stations and how `sectionOf` reads below the first and beyond the
 * last; per place the law's value, whether the x it reads at lies inside the stations, the slopes either
 * side of a station edge and the largest second derivative against the median; per tip and law a scan of
 * the first 10 cm of outline for a spike in the second derivative. A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [DATA_BOARDS='["funboard"]'] [DATA_STEP=0.01] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-data.measure.test.ts
 *
 * Output (COMPILE_OUT): step0-<board>.txt, data/place-<board>-<law>-<end>.csv.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { studyBoard } from './test-support/boards';
import type { LawName, Today } from './test-support/clean-curves';
import {
  featureWidthRule,
  halfLoopOf,
  RING_LINES,
  RING_SKIRT,
  skirtPanel,
} from './test-support/clean-ends';
import { e2, f, OUT, study } from './test-support/clean-gates';
import { nativeSource, RING_RAIL, sectionOf } from './test-support/clean-native';

const NAMES = JSON.parse(
  process.env.DATA_BOARDS ?? '["shortboard","funboard","longboard"]',
) as string[];
const SP = Number(process.env.DATA_STEP ?? '0.01');
/** Half the window (cm of outline) read round a place, the length of a tip scan, the span of a slope. */
const WIN = 1;
const SCAN = 10;
const SLOPE = 0.3;
const DATA_LAWS = ['zqd', 'sigD', 'zqb', 'sigB', 'zd', 'zr'] as const;

type End = 'tail' | 'nose';
const PLACES: Readonly<Record<string, readonly { law: LawName; end: End; cm: number }[]>> = {
  shortboard: [
    { law: 'sigD', end: 'tail', cm: 4.9 },
    { law: 'zr', end: 'nose', cm: 0.75 },
  ],
  funboard: [
    { law: 'zqd', end: 'tail', cm: 1.77 },
    { law: 'sigB', end: 'nose', cm: 6 },
  ],
  longboard: [{ law: 'sigD', end: 'nose', cm: 6.7 }],
};

const median = (a: readonly number[]): number => {
  const s = [...a].sort((p, q) => p - q);
  return s.length === 0 ? 0 : s[Math.floor(s.length / 2)]!;
};

/** The x at which law `law`'s entry `e` reads the panel: the foot, or the skirt's inner end for zd and zr. */
function readX(T: Today, law: LawName, e: number): number {
  const [ox, qx, px] = [T.ox[e]!, T.qd[0][e]!, T.qb[0][e]!];
  switch (law) {
    case 'zqd':
    case 'sigD':
      return qx;
    case 'zqb':
    case 'sigB':
      return px;
    case 'zd':
      return qx + (RING_SKIRT * (qx - ox)) / T.laws.band[e]!;
    case 'zr':
      return px + (RING_SKIRT * (px - ox)) / T.laws.tuck[e]!;
    default:
      return ox;
  }
}

/** One law from a tip outward: cm of outline from the tip, the x it reads at, its value, its second derivative. */
interface Series {
  readonly cm: number[];
  readonly xe: number[];
  readonly v: number[];
  readonly k: number[];
  /** The outline's own x at each sample. */
  readonly ox: number[];
}

function seriesOf(T: Today, L: number, law: LawName, end: End, reach: number): Series {
  const order = Array.from({ length: T.s.length }, (_, e) => e);
  if (end === 'tail') order.reverse();
  const [cm, xe, v, ox]: [number[], number[], number[], number[]] = [[], [], [], []];
  for (const e of order) {
    const c = end === 'nose' ? T.s[e]! * L : (1 - T.s[e]!) * L;
    if (c > reach) break;
    cm.push(c);
    xe.push(readX(T, law, e));
    v.push(T.laws[law][e]!);
    ox.push(T.ox[e]!);
  }
  const k = v.map((_, i) => {
    if (i === 0 || i === v.length - 1) return 0;
    const h0 = cm[i]! - cm[i - 1]!;
    const h1 = cm[i + 1]! - cm[i]!;
    return (2 * ((v[i + 1]! - v[i]!) / h1 - (v[i]! - v[i - 1]!) / h0)) / (h0 + h1);
  });
  return { cm, xe, v, k, ox };
}

const nearest = (S: Series, c: number): number =>
  S.cm.reduce((b, x, i) => (Math.abs(x - c) < Math.abs(S.cm[b]! - c) ? i : b), 0);

/** The first crossing, from the tip, of each station's x by the x the law reads at: its cm. */
function edgesOf(S: Series, xs: readonly number[]): { x: number; cm: number }[] {
  const r: { x: number; cm: number }[] = [];
  for (const x of xs)
    for (let i = 1; i < S.xe.length; i++) {
      const [a, b] = [S.xe[i - 1]! - x, S.xe[i]! - x];
      if (a * b < 0 || b === 0) {
        r.push({ x, cm: S.cm[i - 1]! + (a / (a - b)) * (S.cm[i]! - S.cm[i - 1]!) });
        break;
      }
    }
  return r;
}

/** The largest spike of the second derivative over its local median (+-0.25 cm, the nearest samples left out), past 0.1 cm. */
function topSpike(S: Series): { ratio: number; i: number } {
  const hw = Math.round(0.25 / SP);
  let best = { ratio: 0, i: -1 };
  for (let i = 2; i < S.k.length - 2; i++) {
    if (S.cm[i]! < 0.1) continue;
    const loc: number[] = [];
    for (let j = Math.max(1, i - hw); j <= Math.min(S.k.length - 2, i + hw); j++)
      if (Math.abs(j - i) > 2) loc.push(Math.abs(S.k[j]!));
    const ratio = Math.abs(S.k[i]!) / Math.max(median(loc), 1e-6);
    if (ratio > best.ratio) best = { ratio, i };
  }
  return best;
}

const slope = (S: Series, c0: number, c1: number): number => {
  const [i0, i1] = [nearest(S, c0), nearest(S, c1)];
  return (S.v[i1]! - S.v[i0]!) / (S.cm[i1]! - S.cm[i0]!);
};

const knotXs = (c: unknown): number[] =>
  ((c as { knots?: readonly { p: readonly number[] }[] }).knots ?? []).map((k) => k.p[0]!);

study('R1 step 0: the authored data at the places the data-limited laws miss', () => {
  for (const name of NAMES)
    it(`${name}: stations, extrapolation, the places, the tip scans`, () => {
      const board = studyBoard(name);
      const out: string[] = [];
      const say = (l: string): void => void out.push(l);
      const xs = board.stations.map((s) => s.x).sort((a, b) => a - b);
      const [x0, xN] = [xs[0]!, xs[xs.length - 1]!];
      const t0 = performance.now();
      const half = halfLoopOf(board, SP, RING_RAIL);
      const src = nativeSource(board, {
        gs: RING_LINES.gs,
        railTs: RING_LINES.railTs,
        tuckTs: RING_LINES.tuckTs,
        spacing: SP,
        step: SP,
        panelAt: skirtPanel(),
        widthRule: featureWidthRule(half, RING_RAIL),
      });
      const [T, d] = [src.today, src.dense];
      let L = 0;
      for (let j = 1; j < d.x.length; j++)
        L += Math.hypot(d.x[j]! - d.x[j - 1]!, d.y[j]! - d.y[j - 1]!);
      const sec = sectionOf(board, 0, Math.max(...d.x));
      say(
        `# ${name}: the authored data (R1 step 0). Native route, spacing = step = ${SP} cm, the ring's skirt (${RING_SKIRT} cm) and width rule; ${T.s.length} samples; half outline ${f(L, 3)} cm; read in ${f(performance.now() - t0, 0)} ms`,
      );
      say(
        `stations: ${xs.length}; first x ${x0}, then ${xs.slice(1, 4).join(', ')}; last x ${xN}, before it ${xs.slice(-4, -1).join(', ')}; the board's nose tip x ${f(Math.max(...d.x), 3)}`,
      );
      for (const [what, c] of [
        ['rocker chain', board.rocker],
        ['deck chain', board.deck],
        ['outline plus', board.outline.plus],
      ] as const) {
        const ks = knotXs(c);
        say(
          `${what}: ${ks.length} knots, x ${ks
            .slice(0, 4)
            .map((x) => f(x, 4))
            .join(', ')} ... ${ks
            .slice(-3)
            .map((x) => f(x, 4))
            .join(', ')}${ks.length === 0 ? ` (keys ${Object.keys(c as object).join(',')})` : ''}`,
        );
      }
      say(
        `sectionOf below the first station and beyond the last (trim/along.ts alongAt): the stations' v(u) is held at the end station's values, slope 0 (C2 join); rocker, deck and half width follow their authored chains; probe of the held shape (deck v at u 0.5): ` +
          [0, 0.32, 0.66, x0, x0 + 0.01, x0 + 1, xN - 0.01, xN, xN + 1]
            .map((x) => `x ${f(x, 4)} -> ${f(sec.shape('deck', x, 0.5), 6)}`)
            .join('; '),
      );
      say(
        `chains at x: ` +
          [0, 0.32, 0.66, x0]
            .map(
              (x) =>
                `x ${f(x, 4)}: rocker ${f(sec.rocker(x), 4)}, deck ${f(sec.deck(x), 4)}, half width ${f(sec.width(x), 4)}`,
            )
            .join('; '),
      );
      say('');
      say(
        '## the places (law, cm of outline from its tip; window +-1 cm; second derivative per cm^2)',
      );
      for (const p of PLACES[name] ?? []) {
        const S = seriesOf(T, L, p.law, p.end, p.cm + WIN + 0.05);
        const i = nearest(S, p.cm);
        const inWin = S.cm
          .map((c, j) => [c, j] as const)
          .filter(([c]) => Math.abs(c - p.cm) <= WIN);
        const ks = inWin.map(([, j]) => Math.abs(S.k[j]!));
        const jMax = inWin.reduce(
          (b, [, j]) => (Math.abs(S.k[j]!) > Math.abs(S.k[b]!) ? j : b),
          inWin[0]![1],
        );
        const status =
          S.xe[i]! < x0
            ? `BELOW the first station (x ${x0}): extrapolated, the station shape held flat`
            : S.xe[i]! > xN
              ? `BEYOND the last station (x ${xN}): extrapolated, held flat`
              : `inside the stations [${x0}, ${xN}]`;
        say(
          `- ${name} ${p.law}, ${p.end} ${p.cm} cm: at cm ${f(S.cm[i]!, 3)} reads at x ${f(S.xe[i]!, 3)} (outline x ${f(S.ox[i]!, 3)}): ${status}; value ${e2(S.v[i]!)}; slope over +-${SLOPE} cm ${e2(slope(S, S.cm[i]! - SLOPE, S.cm[i]!))} / ${e2(slope(S, S.cm[i]!, S.cm[i]! + SLOPE))}; window max |v''| ${e2(S.k[jMax]!)} at cm ${f(S.cm[jMax]!, 3)} (x ${f(S.xe[jMax]!, 3)}), median |v''| ${e2(median(ks))}, ratio ${f(Math.abs(S.k[jMax]!) / Math.max(median(ks), 1e-12), 1)}`,
        );
        for (const e of edgesOf(S, xs).filter((g) => Math.abs(g.cm - p.cm) <= 3))
          say(
            `    station edge x ${e.x} at cm ${f(e.cm, 3)}: slope tip side ${e2(slope(S, e.cm - SLOPE, e.cm))}, far side ${e2(slope(S, e.cm, e.cm + SLOPE))}`,
          );
        const dir = join(OUT ?? '.', 'data');
        if (OUT !== undefined) {
          mkdirSync(dir, { recursive: true });
          writeFileSync(
            join(dir, `place-${name}-${p.law}-${p.end}.csv`),
            [
              'cm,x_read,value,second_derivative',
              ...inWin.map(
                ([c, j]) =>
                  `${c.toFixed(4)},${S.xe[j]!.toFixed(5)},${S.v[j]!.toPrecision(10)},${S.k[j]!.toPrecision(6)}`,
              ),
            ].join('\n') + '\n',
          );
        }
      }
      say('');
      say(
        `## tip scans: the first ${SCAN} cm of outline from each tip, per law: the largest spike of |v''| over its local median (past 0.1 cm), and the station edges in the scan`,
      );
      for (const end of ['tail', 'nose'] as const)
        for (const law of DATA_LAWS) {
          const S = seriesOf(T, L, law, end, SCAN);
          const t = topSpike(S);
          const ed = edgesOf(S, xs)
            .map((g) => `x ${g.x} at ${f(g.cm, 2)}`)
            .join(', ');
          say(
            `- ${end} ${law}: spike ${f(t.ratio, 1)} at cm ${f(S.cm[t.i]!, 3)} (read x ${f(S.xe[t.i]!, 3)}, |v''| ${e2(S.k[t.i]!)}); max |v''| ${e2(Math.max(...S.k.map(Math.abs)))}; edges: ${ed || 'none'}`,
          );
        }
      if (OUT !== undefined) {
        mkdirSync(OUT, { recursive: true });
        writeFileSync(join(OUT, `step0-${name}.txt`), out.join('\n') + '\n');
      } else console.log(out.join('\n'));
      expect(out.length).toBeGreaterThan(8);
    }, 3_600_000);
});
