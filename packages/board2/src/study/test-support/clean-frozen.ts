// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the frozen-K re-solve of the clean compile, measured (docs/design/compile-perf.md, "The drag
 * floor"). The approved speed target is "drag at most 30 ms p99 by frozen-K local re-solve, exact rebuild on
 * release in a worker". Frozen K: the knot vector K (so U and W), every data PARAMETER and every column's
 * prepared solver (its rows, its metric) stay as the last exact compile left them; an edit changes data
 * VALUES only, and the ring's columns and the fills' columns are re-solved against their kept factors.
 *
 * Method, with no study code changed to keep a solver: clean-frozen-rec.ts records every `prepareFairSolver`
 * (the solver) and every `solveFairInto` (its values and its output) of a compile, in call order. Three
 * compiles per edit: BASELINE (the board, its own K), REBUILD (the edited board on the baseline's K,
 * `compileOf(..., { frozenK })`: a from-scratch rebuild at the same K) and NATURAL (the edited board with its
 * own K, to say whether K itself moved). The kept re-solve replays each REBUILD call's values against the
 * BASELINE's solver of the same call index: that is what a drag does (new values, old factor). Then:
 *   (i) the time of all columns, (ii) of the columns whose values changed (bitwise; also above 1e-9 cm),
 *   the difference of the kept result from the rebuild's (the staleness of `lams` and of the scaled
 *   reference, the only parameters a frozen ring keeps that a rebuild recomputes), the columns the support
 *   misses (unchanged values, changed rebuild), and the height gap of frozen K against the edited board's own K.
 *
 * FALSIFIER, stated before the first run: the idea ends if, for an edit that leaves K as it is, a kept
 * column differs from the rebuild by more than CLEAN_BUDGET.curveFit (0.005 cm), or if the changed columns'
 * kept solves alone take more than 30 ms. Not measured: the chain through the ring (the fills' values come
 * from the REBUILD's ring, not from the kept ring), p99 over many edits, the time to make the new values.
 */
import { surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import type { RailsBoard } from '../../trim/board';
import type { ChainKnot } from '../../types';
import { compileOf } from './clean-compile';
import type { CompileOptions, Compiled } from './clean-compile';
import { REC } from './clean-frozen-rec';
import type { PrepRec, SolveRec } from './clean-frozen-rec';
import { CLEAN_BUDGET } from './clean-budget';
import { lapLines, ms, timed } from './clean-prof';

export interface Edit {
  readonly name: string;
  readonly what: string;
  readonly apply: (b: RailsBoard) => RailsBoard;
}

const moveKnot = (k: ChainKnot, dy: number, all: boolean): ChainKnot =>
  all
    ? {
        ...k,
        p: [k.p[0], k.p[1] + dy],
        in: [k.in[0], k.in[1] + dy],
        out: [k.out[0], k.out[1] + dy],
      }
    : { ...k, out: [k.out[0], k.out[1] + dy] };

/** The synthetic edits: a control (no change), one outline handle, one station's deck knot. */
export const EDITS: readonly Edit[] = [
  { name: 'identity (control)', what: 'no change: the replay must be bit-equal', apply: (b) => b },
  {
    name: 'outline handle',
    what: 'the out-handle of the middle knot of the plus outline moved 0.5 cm in y',
    apply: (b) => ({
      ...b,
      outline: {
        ...b.outline,
        plus: {
          knots: b.outline.plus.knots.map((k, i) => (i === 1 ? moveKnot(k, 0.5, false) : k)),
        },
      },
    }),
  },
  {
    name: 'station deck knot',
    what: 'knot 1 of the deck chain of the middle station (point and handles) moved +0.05 in v (about 0.3 cm of a 6 to 7 cm section)',
    apply: (b) => {
      const mid = Math.floor(b.stations.length / 2);
      return {
        ...b,
        stations: b.stations.map((s, i) =>
          i !== mid
            ? s
            : {
                ...s,
                plus: {
                  ...s.plus,
                  deck: {
                    knots: s.plus.deck.knots.map((k, j) => (j === 1 ? moveKnot(k, 0.05, true) : k)),
                  },
                },
              },
        ),
      };
    },
  },
];

interface Recorded {
  readonly compiled: Compiled;
  readonly preps: PrepRec[];
  readonly solves: SolveRec[];
}

/** One compile with the recorder on; each solve is tagged with the open stage (ring, deck fill, bottom fill). */
function record(board: RailsBoard, o: CompileOptions): Recorded {
  REC.preps = [];
  REC.solves = [];
  REC.ids = new Map();
  REC.on = true;
  REC.site = '';
  try {
    const compiled = compileOf(board, {
      ...o,
      stage: (name, f) => {
        const prev = REC.site;
        REC.site = name;
        try {
          return f();
        } finally {
          REC.site = prev;
        }
      },
    });
    return { compiled, preps: REC.preps, solves: REC.solves };
  } finally {
    REC.on = false;
    REC.site = '';
  }
}

const sameKnots = (a: { knots: ArrayLike<number> }, b: { knots: ArrayLike<number> }): boolean =>
  a.knots.length === b.knots.length && Array.from(a.knots).every((x, i) => x === b.knots[i]);

/** The largest distance of two surfaces at identical (u, v) over the common domain. */
function gap(a: NurbsSurface, b: NurbsSurface): string {
  const dom = (S: NurbsSurface): number[] => [
    S.u.knots[S.u.degree]!,
    S.u.knots[S.u.count]!,
    S.v.knots[S.v.degree]!,
    S.v.knots[S.v.count]!,
  ];
  const [a0, a1, c0, c1] = dom(a) as [number, number, number, number];
  const [b0, b1, e0, e1] = dom(b) as [number, number, number, number];
  const [u0, u1, v0, v1] = [Math.max(a0, b0), Math.min(a1, b1), Math.max(c0, e0), Math.min(c1, e1)];
  let dz = 0;
  let d3 = 0;
  for (let i = 0; i <= 400; i++) {
    for (let j = 0; j <= 24; j++) {
      const u = u0 + ((u1 - u0) * i) / 400;
      const v = v0 + ((v1 - v0) * j) / 24;
      const p = surfacePoint(a, u, v);
      const q = surfacePoint(b, u, v);
      dz = Math.max(dz, Math.abs(p.z - q.z));
      d3 = Math.max(d3, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
    }
  }
  return `u [${a0.toFixed(3)}, ${a1.toFixed(3)}] against [${b0.toFixed(3)}, ${b1.toFixed(3)}]: max |dz| ${dz.toExponential(2)} cm, max 3-D ${d3.toExponential(2)} cm`;
}

interface Agg {
  calls: number;
  changed: number;
  big: number;
  bud: number;
  cp: number;
  equal: number;
  miss: number;
  all: number;
  sup: number;
  supBig: number;
  supBud: number;
  /** per call: [call index within the site, largest kept-against-rebuild difference, where along the output it sits (0..1)] */
  top: Array<[number, number, number]>;
}

export interface EditReport {
  readonly lines: string[];
  readonly control: boolean;
  /** Largest kept-against-rebuild difference and the number of changed columns. */
  readonly cp: number;
  readonly changed: number;
}

const f2 = (x: number): string => x.toFixed(2);

function oneEdit(base: Recorded, e: Edit, reps: number, timing: boolean): EditReport {
  const lines: string[] = [];
  const say = (s: string): void => void lines.push(s);
  const done = (cp = Number.NaN, changed = Number.NaN): EditReport => ({
    lines,
    control: e.name.startsWith('identity'),
    cp,
    changed,
  });
  const real = REC.real;
  if (real === undefined) throw new Error('the recorder is not installed (vi.mock or the shim)');
  const b1 = e.apply(base.compiled.board);
  const K0 = base.compiled.pb.K;
  say(`## ${e.name}: ${e.what}`);
  const nat = record(b1, { construction: true });
  const sameK = sameKnots(K0, nat.compiled.pb.K);
  say(
    `K: baseline ${K0.count} controls; the edited board's own fits ${nat.compiled.pb.K.count}, ${sameK ? 'the same knots' : 'DIFFERENT knots'}; half outline length ${base.compiled.halfLength.toFixed(4)} -> ${nat.compiled.halfLength.toFixed(4)} cm`,
  );
  let fro: Recorded;
  try {
    fro = record(b1, { frozenK: K0 });
  } catch (err) {
    say(`the rebuild of the edited board on the baseline's K FAILED: ${(err as Error).message}`);
    return done();
  }
  // the height gap of frozen K against the board's own K needs no pairing of the columns
  const nc = nat.compiled;
  const fc = fro.compiled;
  say(
    `  frozen K against the edited board's own K, at identical (u, v): ring band ${gap(fc.ring.band, nc.ring.band)}`,
  );
  say(`    deck ${gap(fc.deck.surface, nc.deck.surface)}`);
  say(`    bottom ${gap(fc.bottom.surface, nc.bottom.surface)}`);
  const unpaired =
    base.preps.length !== fro.preps.length || base.solves.length !== fro.solves.length;
  if (unpaired) {
    say(
      `call sequences differ: ${base.preps.length} / ${base.solves.length} prepares / solves against ${fro.preps.length} / ${fro.solves.length} on the baseline's K: the edit changes parameters, not only values; no column-by-column replay`,
    );
    return done();
  }
  const agg = new Map<string, Agg>();
  for (let j = 0; j < base.solves.length; j++) {
    const s0 = base.solves[j]!;
    const s1 = fro.solves[j]!;
    if (
      s0.prep !== s1.prep ||
      s0.site !== s1.site ||
      s0.values.length !== s1.values.length ||
      s0.out.length !== s1.out.length
    ) {
      say(`solve ${j} does not pair (solver ${s0.prep}/${s1.prep}, ${s0.site}/${s1.site})`);
      return done();
    }
    const a = agg.get(s0.site) ?? {
      calls: 0,
      changed: 0,
      big: 0,
      bud: 0,
      cp: 0,
      equal: 0,
      miss: 0,
      all: 0,
      sup: 0,
      supBig: 0,
      supBud: 0,
      top: [],
    };
    agg.set(s0.site, a);
    let dv = 0;
    for (let k = 0; k < s0.values.length; k++)
      dv = Math.max(dv, Math.abs(s1.values[k]! - s0.values[k]!));
    const anyChange = s0.values.some((x, k) => x !== s1.values[k]);
    const kept = base.preps[s0.prep]!.solver;
    const tmp = new Float64Array(s1.out.length);
    let t = Number.POSITIVE_INFINITY;
    for (let r = 0; r < (timing ? reps : 1); r++) {
      const t0 = performance.now();
      real.solveFairInto(kept, s1.values, tmp);
      t = Math.min(t, performance.now() - t0);
    }
    let d = 0;
    let d0 = 0;
    let kd = 0;
    for (let k = 0; k < tmp.length; k++) {
      const dk = Math.abs(tmp[k]! - s1.out[k]!);
      if (dk > d) {
        d = dk;
        kd = k;
      }
      d0 = Math.max(d0, Math.abs(s1.out[k]! - s0.out[k]!));
    }
    a.top.push([a.calls, d, kd / tmp.length]);
    a.calls++;
    a.cp = Math.max(a.cp, d);
    if (d === 0) a.equal++;
    a.all += t;
    if (anyChange) {
      a.changed++;
      a.sup += t;
      if (dv > 1e-9) {
        a.big++;
        a.supBig += t;
      }
      if (dv > CLEAN_BUDGET.curveFit) {
        a.bud++;
        a.supBud += t;
      }
    } else a.miss = Math.max(a.miss, d0);
  }
  let all = 0;
  let sup = 0;
  let supBig = 0;
  let supBud = 0;
  let cp = 0;
  let changed = 0;
  for (const [site, a] of agg) {
    const note =
      site === 'ring' ? '' : ' [per-column fill: the architecture the single 2-D solve replaces]';
    say(
      `  ${site.padEnd(11)} ${a.calls} solves; values changed in ${a.changed} (${a.big} by more than 1e-9, ${a.bud} by more than curveFit ${CLEAN_BUDGET.curveFit} cm); kept against rebuild at the same K: max control difference ${a.cp.toExponential(2)} cm, bit-equal in ${a.equal} of ${a.calls}; unchanged-value columns, rebuild against baseline: max ${a.miss.toExponential(2)} cm; kept solves of all ${f2(a.all)} ms, of the changed ${f2(a.sup)} ms (> 1e-9: ${f2(a.supBig)} ms; > curveFit: ${f2(a.supBud)} ms)${note}`,
    );
    const worst = a.top
      .slice()
      .sort((x, y) => y[1] - x[1])
      .slice(0, 3);
    say(
      `    worst three of ${a.calls} calls, kept against rebuild (call index, position along u, difference, where along the column): ${worst.map(([j, dd, fr]) => `${j} (u ${(j / Math.max(1, a.calls - 1)).toFixed(2)}): ${dd.toExponential(2)} cm at ${fr.toFixed(2)}`).join('; ')}`,
    );
    all += a.all;
    sup += a.sup;
    supBig += a.supBig;
    supBud += a.supBud;
    cp = Math.max(cp, a.cp);
    changed += a.changed;
  }
  say(
    `  total       kept solves of all columns ${f2(all)} ms; of the changed ${f2(sup)} ms (> 1e-9: ${f2(supBig)} ms; > curveFit: ${f2(supBud)} ms)${timing ? `; best of ${reps} per call` : '; NOT a timing run'}`,
  );
  if (timing) {
    const runs = Array.from({ length: reps }, () =>
      timed((stage) => void compileOf(b1, { frozenK: K0, stage })),
    );
    const best = runs.reduce((x, y) => (y.wall < x.wall ? y : x));
    const part = (n: string): number => best.laps.get(n)?.wall ?? 0;
    const rebuilt = part('ring') + part('deck fill') + part('bottom fill');
    say(
      `  the edited board's compile at the baseline's K, best of ${reps}: total ${ms(best.wall)} ms, of which ring and fills (what kept solves replace) ${ms(rebuilt)} ms, everything else ${ms(best.wall - rebuilt)} ms; load ${best.loadBefore} -> ${best.loadAfter}`,
    );
    for (const l of lapLines(best)) say(l);
  }
  return done(cp, changed);
}

/** The whole report for one board: the baseline once, then each edit. */
export function frozenReports(
  label: string,
  board: RailsBoard,
  edits: readonly Edit[],
  reps: number,
  timing: boolean,
): EditReport[] {
  const base = record(board, { construction: true });
  const reports = edits.map((e) => oneEdit(base, e, reps, timing));
  reports[0] = {
    ...reports[0]!,
    lines: [
      `# ${label}: baseline K ${base.compiled.pb.K.count} controls, ${base.preps.length} prepared solvers, ${base.solves.length} solves`,
      ...reports[0]!.lines,
    ],
  };
  return reports;
}
