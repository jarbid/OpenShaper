// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where does the Funboard's tail miss start? (docs/design/clean-ends.md, sections 9 to 11.) Round 7 read
 * the ring's foot, the fill's tail edge, +5.15e-2 cm over the authored deck at x 0.32 on the Funboard
 * (Shortboard +1.25e-3, Longboard +2.0e-3). H1: a fit error of the ring's foot row against the authored
 * panel. H2: a measurement cause (the foot read at one plan point, the authored height at another: slope
 * x offset). H3: the board's own data (sections steep or degenerate toward x = 0). A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [RINGTAIL_BOARDS='["funboard","longboard","shortboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-ringtail.measure.test.ts
 *
 * Per board and side (deck: the ring's v = 1; bottom: v = 3; plus side, the minus side is the mirror), along
 * the ring's foot row from the tail tip out to x = 7 cm. P is the foot, Z its height, h the authored height
 * (`sectionOf`), q the data the foot was built from at the same s (`today`'s band-edge or tuck-edge foot,
 * linear between its samples):
 *   d1 = Z - h(P)       what the E6 rows read (the same plan point)
 *   d2 = Z - h(x, hw)   the authored height at the same x on the outline (y = the section's half width)
 *   d3 = Z - h(Po)      the authored height at the outline point nearest the foot; dOut = |P - Po|,
 *                       drop = h(P) - h(Po) (the slope across the offset times the offset)
 *   A  = Z - h(q)       the foot's height against the data's own (the law's fit error)
 *   B  = h(q) - h(P)    the plan offset plan = |q - P| (tau along the foot, nu across) times the slope; d1 = A + B
 * Then the same on a counterfactual ring: the builder's second-to-last column takes the normal every other
 * interior column takes (central difference of the outline's control polygon) in place of the tip's (1, 0).
 * A study variant built here from a copy of the builder; no ring file changes, and it is no proposal (the
 * tip normal is what makes the ring meet the stringer plane square).
 *
 * Output (COMPILE_OUT): ringtail-<board>.md.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  closestPointOnCurve,
  curveDerivatives,
  curveLength,
  curvePoint,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { studyBoard } from './test-support/boards';
import { CLEAN_BUDGET } from './test-support/clean-budget';
import { DEVICE } from './test-support/clean-gates';
import { cubicKnots, fitEntries, fitLaw, interiorOf, lawError } from './test-support/clean-curves';
import { RING_LINES, ringLayout, ringOf, runRing } from './test-support/clean-ends';
import type { RingRun } from './test-support/clean-ends';
import { fillCorners } from './test-support/clean-fills';
import { GROW } from './test-support/clean-knots';
import { sectionOf } from './test-support/clean-native';
import type { Section } from './test-support/clean-native';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const OUT = process.env.COMPILE_OUT;
const NAMES = JSON.parse(
  process.env.RINGTAIL_BOARDS ?? '["funboard","longboard","shortboard"]',
) as string[];
const STATIONS = [0.05, 0.1, 0.2, 0.32, 0.5, 1, 2, 3, 5];
const SIDES = ['deck', 'bottom'] as const;
type Side = (typeof SIDES)[number];
type P3 = { readonly x: number; readonly y: number; readonly z: number };
/** One reading of the foot at u; `interp` is |the data's own height interpolated between samples - h(q)|. */
type Read = { readonly u: number; readonly P: P3 } & Readonly<
  Record<'hP' | 'hq' | 'd1' | 'A' | 'B' | 'plan' | 'interp', number>
>;
type Full = Read &
  Readonly<
    Record<'d2' | 'd3' | 'dOut' | 'drop' | 'tau' | 'nu' | 'slopeT' | 'slopeN' | 'hx' | 'hy', number>
  >;

const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));
const f = (x: number, d = 3): string => x.toFixed(d);
const DEG = 180 / Math.PI;
const line = (c: readonly string[]): string => `| ${c.join(' | ')} |`;
const table = (head: string, rows: readonly (readonly string[])[]): string[] => {
  const h = head.split('|').map((s) => s.trim());
  return [line(h), line(h.map(() => '---')), ...rows.map(line)];
};

interface Study {
  readonly name: string;
  readonly rr: RingRun;
  readonly sec: Section;
  /** The half outline's length (cm), the tail corner's s, and the s where the outline passes x = 7. */
  readonly half: number;
  readonly sT: number;
  readonly uLo: number;
}

function setup(name: string): Study {
  const rr = runRing({ board: name, ...RING_LINES, contours: 'lines', ...DEVICE, ...GROW });
  const d = rr.half.dense;
  const sec = sectionOf(studyBoard(name), 0, Math.max(...d.x));
  let j = d.x.length - 1;
  while (j > 0 && d.x[j]! < 7) j--;
  return {
    name,
    rr,
    sec,
    half: curveLength(rr.pb.O).value,
    sT: fillCorners(rr.pb.O)[1],
    uLo: d.s[j]!,
  };
}

const foot = (band: NurbsSurface, side: Side, u: number): P3 =>
  surfacePoint(band, u, side === 'deck' ? 1 : 3);

/** The data the foot was built from at s: the sample's foot and its height, linear between the two samples round s. */
function dataAt(S: Study, side: Side, s: number): P3 {
  const T = S.rr.pb.today;
  const [qx, qy] = side === 'deck' ? T.qd : T.qb;
  const qz = T.laws[side === 'deck' ? 'zqd' : 'zqb'];
  let lo = 0;
  let hi = T.s.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (T.s[mid]! <= s) lo = mid;
    else hi = mid;
  }
  const t = (s - T.s[lo]!) / (T.s[hi]! - T.s[lo]!);
  const at = (a: Float64Array): number => a[lo]! + t * (a[hi]! - a[lo]!);
  return { x: at(qx), y: at(qy), z: at(qz) };
}

function lite(S: Study, band: NurbsSurface, side: Side, u: number): Read {
  const P = foot(band, side, u);
  const q = dataAt(S, side, u);
  const hP = S.sec.height(side, P.x, P.y);
  const hq = S.sec.height(side, q.x, q.y);
  const [d1, A, B] = [P.z - hP, P.z - hq, hq - hP];
  return {
    u,
    P,
    hP,
    hq,
    d1,
    A,
    B,
    plan: Math.hypot(q.x - P.x, q.y - P.y),
    interp: Math.abs(q.z - hq),
  };
}

function full(S: Study, band: NurbsSurface, side: Side, u: number): Full {
  const r = lite(S, band, side, u);
  const { P } = r;
  const q = dataAt(S, side, u);
  const g = new Float64Array(3);
  S.sec.panel(side, P.x, P.y, g);
  const a = foot(band, side, Math.max(S.uLo, u - 1e-6));
  const b = foot(band, side, Math.min(1, u + 1e-6));
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  const t = [(b.x - a.x) / l, (b.y - a.y) / l] as const;
  const n = [-t[1], t[0]] as const;
  const po = closestPointOnCurve(S.rr.pb.O, { x: P.x, y: P.y }, { seed: u });
  const hOut = S.sec.height(side, po.point.x, po.point.y);
  return {
    ...r,
    d2: P.z - S.sec.height(side, P.x, S.sec.width(P.x)),
    d3: P.z - hOut,
    dOut: po.distance,
    drop: r.hP - hOut,
    tau: (q.x - P.x) * t[0] + (q.y - P.y) * t[1],
    nu: (q.x - P.x) * n[0] + (q.y - P.y) * n[1],
    slopeT: g[1]! * t[0] + g[2]! * t[1],
    slopeN: g[1]! * n[0] + g[2]! * n[1],
    hx: g[1]!,
    hy: g[2]!,
  };
}

/** The first u from the tail tip, going toward the nose, at which the foot's x is `xs`; null where it never is. */
function crossing(S: Study, band: NurbsSurface, side: Side, xs: number): number | null {
  const g = (u: number): number => foot(band, side, u).x - xs;
  const N = 6000;
  let ua = 1;
  let ga = g(1);
  for (let k = 1; k <= N; k++) {
    if (ga === 0) return ua;
    const ub = 1 - ((1 - S.uLo) * k) / N;
    const gb = g(ub);
    if (ga * gb < 0) {
      let [lo, hi] = [ub, ua];
      for (let i = 0; i < 60; i++) {
        const mid = 0.5 * (lo + hi);
        if (g(mid) * gb > 0) lo = mid;
        else hi = mid;
      }
      return 0.5 * (lo + hi);
    }
    [ua, ga] = [ub, gb];
  }
  return null;
}

/** The tail edge (s from the tail corner to the tip) read at 20 001 points: the worst d1, A and B, and the interpolation error. */
function scan(S: Study, band: NurbsSurface, side: Side) {
  const N = 20000;
  const first = lite(S, band, side, S.sT);
  let [worst, maxA, maxB] = [first, first, first];
  let interp = 0;
  for (let k = 1; k <= N; k++) {
    const r = lite(S, band, side, S.sT + ((1 - S.sT) * k) / N);
    if (Math.abs(r.d1) > Math.abs(worst.d1)) worst = r;
    if (Math.abs(r.A) > Math.abs(maxA.A)) maxA = r;
    if (Math.abs(r.B) > Math.abs(maxB.B)) maxB = r;
    interp = Math.max(interp, r.interp);
  }
  return { worst, maxA, maxB, interp };
}

/** A copy of the builder whose second-to-last column takes the interior columns' normal, and its ring (study variant only). */
function counterfactual(S: Study): { band: NurbsSurface; was: number; now: number } {
  const b = S.rr.pb.builder;
  const O = b.design.O;
  const i = b.design.K.count - 2;
  const dx = O[2 * (i + 1)]! - O[2 * (i - 1)]!;
  const dy = O[2 * (i + 1) + 1]! - O[2 * (i - 1) + 1]!;
  const l = Math.hypot(dx, dy);
  const normals = Float64Array.from(b.normals);
  [normals[2 * i], normals[2 * i + 1]] = [-dy / l, dx / l];
  const lay = ringLayout(RING_LINES.gs, RING_LINES.railTs, RING_LINES.tuckTs);
  const ring = ringOf({ ...b, normals }, lay, 'scaled', 'column', 'g2', DEVICE.footTie, true);
  return {
    band: ring.band,
    was: Math.atan2(b.normals[2 * i + 1]!, b.normals[2 * i]!) * DEG,
    now: Math.atan2(normals[2 * i + 1]!, normals[2 * i]!) * DEG,
  };
}

const HEAD =
  'x | u | foot x | foot y | d1 | d2 | d3 | dOut | drop | A | B | plan | tau | nu | slopeT | slopeN | h | hx | hy';

function stationRows(S: Study, band: NurbsSurface, side: Side): string[][] {
  const rows: string[][] = [];
  const xTip = foot(band, side, 1).x;
  for (const x of [...STATIONS, 'tip'] as const) {
    const u = x === 'tip' ? 1 : crossing(S, band, side, x);
    if (u === null) {
      rows.push([String(x), `no foot point (tip at x ${f(xTip)})`]);
      continue;
    }
    const r = full(S, band, side, u);
    rows.push([String(x), f(u, 5), f(r.P.x), f(r.P.y), e2(r.d1), e2(r.d2), e2(r.d3), f(r.dOut)]);
    rows[rows.length - 1]!.push(e2(r.drop), e2(r.A), e2(r.B), e2(r.plan), e2(r.tau), e2(r.nu));
    rows[rows.length - 1]!.push(f(r.slopeT), f(r.slopeN), f(r.hP), f(r.hx), f(r.hy));
  }
  return rows;
}

function scanLines(S: Study, band: NurbsSurface, side: Side, tag: string): string {
  const s = scan(S, band, side);
  const w = full(S, band, side, s.worst.u);
  const at = (r: Read): string => `x ${f(r.P.x, 2)} y ${f(r.P.y, 2)}`;
  const gr = Math.hypot(w.hx, w.hy);
  return (
    `- ${tag} ${side}, tail edge (s ${f(S.sT, 4)} to 1, 20 001 points): worst |d1| ${e2(w.d1)} at ${at(w)} (u ${f(w.u, 5)}): ` +
    `A ${e2(w.A)}, B ${e2(w.B)} (B along the foot ${e2(w.slopeT * w.tau)}, across ${e2(w.slopeN * w.nu)}); plan offset ${e2(w.plan)} (tau ${e2(w.tau)}, nu ${e2(w.nu)}); ` +
    `slope along ${f(w.slopeT)}, across ${f(w.slopeN)}, |grad h| ${f(gr)}; the plan shift d1 alone would need ${e2(Math.abs(w.d1) / gr)}; ` +
    `d2 ${e2(w.d2)}, d3 ${e2(w.d3)} (dOut ${f(w.dOut)}, drop ${e2(w.drop)}); max |A| ${e2(s.maxA.A)} at ${at(s.maxA)}; ` +
    `max |B| ${e2(s.maxB.B)} at ${at(s.maxB)}; interpolation error of the data ${e2(s.interp)}`
  );
}

/** The foot's residual against the data at the data's own samples in the window (x <= 7 cm). */
function sampleLines(S: Study, side: Side): string {
  const T = S.rr.pb.today;
  const key = side === 'deck' ? 'zqd' : 'zqb';
  const [qx, qy] = side === 'deck' ? T.qd : T.qb;
  const law = S.rr.pb.laws[key];
  let [n, dz, dzAt, dp, dpAt, gap] = [0, 0, 0, 0, 0, 0];
  for (let e = 0; e < T.s.length; e++) {
    if (T.s[e]! < S.uLo) continue;
    const P = foot(S.rr.ring.band, side, T.s[e]!);
    n++;
    gap = Math.max(gap, Math.abs(P.z - (curvePoint(law, T.s[e]!) as number)));
    if (Math.abs(P.z - T.laws[key][e]!) > dz) [dz, dzAt] = [Math.abs(P.z - T.laws[key][e]!), P.x];
    const d = Math.hypot(P.x - qx[e]!, P.y - qy[e]!);
    if (d > dp) [dp, dpAt] = [d, P.x];
  }
  return `- ${side}, ${n} data samples with x <= 7: height residual of the foot ${e2(dz)} (at x ${f(dzAt, 2)}), plan residual |P - q| ${e2(dp)} (at x ${f(dpAt, 2)}), foot height less the fitted law ${e2(gap)}`;
}

/** The last five columns: where they act, the normal each was given, the outline's own there, and the shift of that column's foot. */
function columnRows(S: Study): string[][] {
  const b = S.rr.pb.builder;
  const K = b.design.K;
  const rows: string[][] = [];
  for (let i = K.count - 5; i < K.count; i++) {
    const g = (K.knots[i + 1]! + K.knots[i + 2]! + K.knots[i + 3]!) / 3;
    const d = curveDerivatives(S.rr.pb.O, g, 1)[1]!;
    const l = Math.hypot(d.x, d.y);
    const stored = Math.atan2(b.normals[2 * i + 1]!, b.normals[2 * i]!);
    const truth = Math.atan2(d.x / l, -d.y / l);
    const band = b.design.laws.band[i]!;
    rows.push([
      String(i),
      f((1 - g) * S.half, 2),
      f(b.design.O[2 * i]!),
      f(b.design.O[2 * i + 1]!),
    ]);
    rows[rows.length - 1]!.push(f(stored * DEG, 2), f(truth * DEG, 2), f(band));
    rows[rows.length - 1]!.push(e2(band * 2 * Math.sin(Math.abs(stored - truth) / 2)));
  }
  return rows;
}

/** A diagnostic refit (clean-curves' own fitLaw; nothing is adopted): a height law on K plus one knot at its worst held-out entry in the tail window. */
function refit(S: Study, key: 'zqd' | 'zqb'): string {
  const { today, laws } = S.rr.pb;
  const { fit, held } = fitEntries(today);
  const tail = held.filter((e) => today.s[e]! >= S.uLo);
  const was = lawError(laws[key], today.laws[key], today, tail);
  const K2 = cubicKnots([...interiorOf(laws[key]), was.at].sort((a, b) => a - b));
  const law = fitLaw(today.laws[key], today, fit, K2, CLEAN_BUDGET.curveFit);
  const now = lawError(law, today.laws[key], today, tail);
  const cm = (s: number): string => f((1 - s) * S.half, 2);
  return `- ${key}, held-out entries with x <= 7: max ${e2(was.max)} at ${cm(was.at)} cm of arc from the tip on K (${laws[key].basis.count} controls); with one knot added there (${K2.count} controls) ${e2(now.max)} at ${cm(now.at)} cm`;
}

function report(S: Study): string[] {
  const { pb, ring } = S.rr;
  const board = studyBoard(S.name);
  const K = pb.design.K;
  const stations = board.stations.map((s) => s.x).sort((a, b) => a - b);
  const tail = Array.from(K.knots)
    .filter((k) => k > 0.9 && k < 1)
    .map((k) => f((1 - k) * S.half, 2));
  const md = [
    `# ${S.name}`,
    '',
    `half outline ${f(S.half, 2)} cm; tail corner s ${f(S.sT, 4)} = ${f((1 - S.sT) * S.half, 2)} cm of arc from the tip; K ${K.count} controls, interior knots in the last 10% (cm of arc from the tip) ${tail.join(', ')}; ` +
      `window u >= ${f(S.uLo, 4)} (x <= 7); ring constraint residual ${e2(ring.residual)}; authored stations at x ${stations.slice(0, 4).join(', ')}, ... (${stations.length}); ` +
      `budgets lawFit ${CLEAN_BUDGET.lawFit}, curveFit ${CLEAN_BUDGET.curveFit}, endThickness ${CLEAN_BUDGET.endThickness} cm`,
    '',
    '## authored data at x (H3): rocker, deck, thickness, half width, d(thickness)/dx',
    ...table(
      'x | rocker | deck | thickness | half width | dt/dx',
      STATIONS.map((x) => {
        const t = (xx: number): number => S.sec.deck(xx) - S.sec.rocker(xx);
        const [x0, x1] = [Math.max(0, x - 1e-3), x + 1e-3];
        const row = [String(x), f(S.sec.rocker(x)), f(S.sec.deck(x)), f(t(x)), f(S.sec.width(x))];
        return [...row, f((t(x1) - t(x0)) / (x1 - x0))];
      }),
    ),
    '',
    "## the last five columns (deg: the normal the column was given, the outline's own at its Greville s; shift = band x chord of that angle)",
    ...table('column | arc from tip | O x | O y | given | true | band | shift', columnRows(S)),
    '',
    '## the fits, held out (budget: lengths curveFit, the rest lawFit); at = cm of arc from the tail tip, so 200 means the nose; own = control count the law needs alone',
    ...table(
      'curve | tol | max | p99 | at | own | on K',
      pb.reports.map((r) =>
        [r.name, e2(r.tol), e2(r.max), e2(r.p99), f((1 - r.at) * S.half, 2)].concat(
          String(r.ownCount),
          String(r.onK),
        ),
      ),
    ),
  ];
  const cf = counterfactual(S);
  md.push(
    '',
    '## the height laws refitted on K plus one knot (a diagnostic; nothing adopted)',
    refit(S, 'zqd'),
    refit(S, 'zqb'),
  );
  md.push(
    '',
    `## the real ring, then the counterfactual (column n-2 normal ${f(cf.was, 2)} deg, now ${f(cf.now, 2)} deg)`,
  );
  for (const side of SIDES) {
    md.push('', `### ${side}`, sampleLines(S, side), scanLines(S, ring.band, side, 'real'));
    md.push(scanLines(S, cf.band, side, 'counterfactual'), '', `real ring, ${side}, by x`);
    md.push(
      ...table(HEAD, stationRows(S, ring.band, side)),
      '',
      `counterfactual ring, ${side}, by x`,
    );
    md.push(...table(HEAD, stationRows(S, cf.band, side)));
  }
  return md;
}

study('where the Funboard tail miss starts: the ring foot against the authored panel', () => {
  for (const name of NAMES)
    it(`${name}: the foot row, the data it was built from, a counterfactual`, () => {
      const md = report(setup(name));
      if (OUT !== undefined) {
        mkdirSync(OUT, { recursive: true });
        writeFileSync(join(OUT, `ringtail-${name}.md`), md.join('\n') + '\n');
      } else console.log(md.join('\n'));
      expect(md.length).toBeGreaterThan(10);
    }, 3_600_000);
});
