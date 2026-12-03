// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The native source (clean-native.ts, docs/design/clean-native.md): a board's clean-model laws
 * read from its authored data alone. Three kinds of test:
 *
 * 1. What it reads. The source, the shared fit-and-net and the curve code import no part of
 *    today's engine (its rail limiter, loft, strips, mesh or fit layout): a scan of their
 *    imports and of their code's identifiers, comments aside.
 * 2. The helpers against closed forms: a circle's curvature, a quadratic through the Gaussian,
 *    the soft minimum's limits, a station read exactly at its own x.
 * 3. The three short boards. The authored data is the oracle: the net's deck and bottom panels
 *    against the authored heights at arbitrary points (not the samples the fits used), its
 *    outline against the authored loop, the rail numbers against the authored keys away from the
 *    corners, the feet against the stringer, and the fits' held-out errors against the budget,
 *    with the few misses that are known, and why, pinned so that none grows and none is added.
 */
import { readFileSync } from 'node:fs';
import { curvePoint, isoCurve, surfacePoint } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { compileChain, funcEval } from '../../chain';
import { railsAlong } from '../../trim/keys';
import { studyBoard } from './boards';
import { CLEAN_BUDGET } from './clean-budget';
import { containFace, containTolerance, distanceToLoop, planLoopOf } from './clean-contain';
import type { PlanLoop } from './clean-contain';
import { denseOutline, tolOf } from './clean-curves';
import type { DenseOutline } from './clean-curves';
import {
  arcLengths,
  convexCurvature,
  dilateAlong,
  NATIVE_RAIL,
  nativeSource,
  planCurvature,
  runNative,
  sectionOf,
  smoothAlong,
  yieldCurvature,
  yieldWidth,
} from './clean-native';
import type { ProbeBase } from './clean-assemble';
import { autoNotchZone, chainLayout, elementsOf, tailSeam } from './clean-patches';

const read = (name: string): string => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

/** A source file's code: block comments and line comments removed. */
const codeOf = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const importsOf = (code: string): string[] => [
  ...new Set([...code.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]!)),
];

describe("the native source reads no part of today's engine", () => {
  /** What each file may import. A new import is a decision: add it here, with its reason. */
  const ALLOWED: Record<string, readonly string[]> = {
    // the authored data: curves, the keys' own interpolation, the outline's half width
    'clean-native.ts': [
      '../../chain',
      '../../trim/along',
      '../../trim/board',
      '../../trim/keys',
      '../../trim/outline',
      './boards',
      './clean-assemble',
      './clean-curves',
      './clean-net',
    ],
    // the fit and the net: geometry's curve fitting and the clean model's own rules
    'clean-assemble.ts': [
      '@openshaper/geom',
      '../../trim/board',
      './clean-budget',
      './clean-curves',
      './clean-net',
    ],
    // the curve fits, and the authored outline as a loop (corner radii applied)
    'clean-curves.ts': [
      '@openshaper/geom',
      '../../trim/board',
      '../../trim/loop',
      '../../trim/outline',
      './bspline-ops',
      './clean-budget',
    ],
  };

  /** The names of today's engine: its limiter, loft, strips, mesh, fit layout and site data. */
  const ENGINE = [
    'kernelOf',
    'todayAlong',
    'stationDrops',
    'isoOf',
    'railLaws',
    'lawsFromKeys',
    'railPlace',
    'railStrips',
    'loftPanels',
    'buildLoft',
    'buildRails',
    'meshRails',
    'halfLayout',
    'siteData',
    'evenTaus',
  ];

  for (const [file, allowed] of Object.entries(ALLOWED)) {
    it(`${file} imports only what the authored data and the fit need`, () => {
      expect(importsOf(codeOf(read(file))).sort()).toEqual([...allowed].sort());
    });
    it(`${file} names none of the engine's functions`, () => {
      const code = codeOf(read(file));
      for (const name of ENGINE) expect(code, name).not.toMatch(new RegExp(`\\b${name}\\b`));
    });
  }
});

/** A dense outline made of points `x`, `y` (the helpers read nothing else). */
const outlineOf = (x: number[], y: number[]): DenseOutline => ({ x, y }) as unknown as DenseOutline;

/** A circle of radius `r` run `ccw` or not, `n` vertices a chord `h` apart. */
function circle(r: number, h: number, n: number, ccw: boolean): DenseOutline {
  const x: number[] = [];
  const y: number[] = [];
  const step = 2 * Math.asin(h / (2 * r)) * (ccw ? 1 : -1);
  for (let i = 0; i < n; i++) {
    x.push(r * Math.cos(i * step));
    y.push(r * Math.sin(i * step));
  }
  return outlineOf(x, y);
}

describe('the plan curvature', () => {
  it('is (1 / r) a / sin a on a circle run counter-clockwise (the board on the left), minus that clockwise', () => {
    // a is the angle one chord of the two-step stencil subtends: exactly 1 / r as it goes to 0
    for (const r of [0.6, 2, 10]) {
      const h = 0.05;
      const a = 2 * Math.asin(h / (2 * r));
      const exact = a / Math.sin(a) / r;
      const ccw = planCurvature(circle(r, h, 80, true));
      const cw = planCurvature(circle(r, h, 80, false));
      for (let j = 2; j < 78; j++) {
        expect(ccw[j]).toBeCloseTo(exact, 9);
        expect(cw[j]).toBeCloseTo(-exact, 9);
      }
      expect(exact * r).toBeLessThan(1.0012);
    }
  });

  it("takes its neighbour's value at the two vertices of each end", () => {
    const k = planCurvature(circle(2, 0.05, 40, true));
    expect(k[0]).toBe(k[2]);
    expect(k[1]).toBe(k[2]);
    expect(k[39]).toBe(k[37]);
    expect(k[38]).toBe(k[37]);
  });

  it('counts only the turns toward the interior as convex', () => {
    const ccw = convexCurvature(circle(2, 0.05, 40, true));
    const cw = convexCurvature(circle(2, 0.05, 40, false));
    for (let j = 0; j < 40; j++) {
      expect(ccw[j]!).toBeGreaterThan(0.49);
      expect(cw[j]).toBe(0);
    }
  });

  it('is 0 on a straight line', () => {
    const x = Array.from({ length: 30 }, (_, i) => 0.05 * i);
    const k = planCurvature(
      outlineOf(
        x,
        x.map(() => 1),
      ),
    );
    for (const v of k) expect(v).toBeCloseTo(0, 12);
  });
});

/** Vertices `0, h, 2h ...` of arc: n of them. */
const arcOf = (n: number, h: number): Float64Array =>
  Float64Array.from({ length: n }, (_, i) => i * h);

describe('smoothing and holding along the arc', () => {
  it('keeps a constant, ends included', () => {
    const arc = arcOf(401, 0.01);
    const out = smoothAlong(arc, new Float64Array(401).fill(3), 0.2);
    for (const v of out) expect(v).toBeCloseTo(3, 12);
  });

  it('keeps a straight line away from the ends', () => {
    const arc = arcOf(401, 0.01);
    const out = smoothAlong(
      arc,
      Float64Array.from(arc, (a) => 2 * a + 1),
      0.2,
    );
    for (let j = 70; j < 330; j++) expect(out[j]).toBeCloseTo(2 * arc[j]! + 1, 9);
  });

  it("continues the data evenly across both ends: a quadratic even about an end gains the Gaussian's variance", () => {
    // f = min(a, L - a)^2 is even about both ends; away from its crease at L / 2 the Gaussian of
    // width sigma, cut at 3 sigma and renormalised, adds the truncated variance sigma^2 (1 - 6 phi(3) / (2 Phi(3) - 1))
    const L = 4;
    const sigma = 0.2;
    const arc = arcOf(401, 0.01);
    const out = smoothAlong(
      arc,
      Float64Array.from(arc, (a) => Math.min(a, L - a) ** 2),
      sigma,
    );
    const variance = sigma * sigma * 0.973338;
    for (const j of [0, 1, 2, 5, 50]) expect(out[j]! - arc[j]! ** 2).toBeCloseTo(variance, 3);
    for (const j of [400, 399, 398, 395, 350]) {
      const a = L - arc[j]!;
      expect(out[j]! - a * a).toBeCloseTo(variance, 3);
    }
  });

  it('holds the greatest value within the reach, and mirrors it at the ends', () => {
    const arc = arcOf(101, 0.01);
    const v = new Float64Array(101);
    v[50] = 5;
    v[0] = 2;
    const out = dilateAlong(arc, v, 0.2);
    for (let j = 0; j < 101; j++) {
      const near = Math.abs(arc[j]! - 0.5) <= 0.2 + 1e-12;
      const atNose = arc[j]! <= 0.2 + 1e-12;
      expect(out[j], `vertex ${j}`).toBe(near ? 5 : atNose ? 2 : 0);
    }
  });
});

describe('the yield of a rail width', () => {
  it('leaves the authored width where the plan is straight', () => {
    for (const a of [0.05, 0.4, 1.034, 3]) expect(yieldWidth(a, 0)).toBeCloseTo(a, 12);
  });

  it('is the share of the radius where the radius is the smaller', () => {
    for (const kappa of [50, 200, 1e3]) {
      expect(yieldWidth(1.034, kappa) * kappa).toBeCloseTo(NATIVE_RAIL.yield, 6);
    }
  });

  it('is the soft minimum: below both bounds, 2^(-1/p) of either where they meet, falling with the curvature', () => {
    const auth = 1.034;
    const kappa = NATIVE_RAIL.yield / auth;
    expect(yieldWidth(auth, kappa)).toBeCloseTo(auth * 2 ** (-1 / NATIVE_RAIL.soft), 12);
    let last = Infinity;
    for (let i = 0; i <= 200; i++) {
      const k = i * 0.05;
      const w = yieldWidth(auth, k);
      expect(w).toBeLessThanOrEqual(
        Math.min(auth, k > 0 ? NATIVE_RAIL.yield / k : Infinity) + 1e-12,
      );
      expect(w).toBeLessThanOrEqual(last);
      last = w;
    }
  });
});

describe('the authored heights', () => {
  const board = studyBoard('shortboard');
  const sec = sectionOf(board, 0, 187.96);
  const R = compileChain(board.rocker);
  const D = compileChain(board.deck);
  const f = new Float64Array(3);
  const at = (c: ReturnType<typeof compileChain>, x: number): number => {
    funcEval(c, x, f, 0);
    return f[0]!;
  };

  it('are the authored curves exactly at a station: z = R + T v(u)', () => {
    for (const st of board.stations) {
      const w = sec.width(st.x);
      for (const u of [0, 0.1, 0.3, 0.5, 0.7, 0.9, 0.99]) {
        const rocker = at(R, st.x);
        const thick = at(D, st.x) - rocker;
        funcEval(compileChain(st.plus.deck), u, f, 0);
        const deck = rocker + thick * f[0]!;
        funcEval(compileChain(st.plus.bottom), u, f, 0);
        const bottom = rocker + thick * f[0]!;
        expect(sec.height('deck', st.x, u * w), `deck x ${st.x} u ${u}`).toBeCloseTo(deck, 9);
        expect(sec.height('bottom', st.x, u * w), `bottom x ${st.x} u ${u}`).toBeCloseTo(bottom, 9);
      }
    }
  });

  it('are the deck and the rocker on the stringer, between the stations too', () => {
    for (let x = 1; x < 187; x += 7.3) {
      expect(sec.height('deck', x, 0)).toBeCloseTo(at(D, x), 9);
      expect(sec.height('bottom', x, 0)).toBeCloseTo(at(R, x), 9);
    }
  });

  it('are mirrored: the height is even in y and its slope across is odd', () => {
    const a = new Float64Array(3);
    const b = new Float64Array(3);
    for (const [x, y] of [
      [20, 5],
      [60, 12],
      [120, 18],
    ] as const) {
      for (const which of ['deck', 'bottom'] as const) {
        sec.panel(which, x, y, a);
        sec.panel(which, x, -y, b);
        expect(b[0]).toBe(a[0]);
        expect(b[1]).toBeCloseTo(a[1]!, 9);
        expect(b[2]).toBeCloseTo(-a[2]!, 9);
      }
    }
  });
});

const GS = [0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 0.95];
const RAIL_TS = [0.25, 0.5, 0.75];
const OPTIONS = { gs: GS, railTs: RAIL_TS, tuckTs: RAIL_TS, contours: 'lines' as const };

/** The authored outline as a plan loop, built once per board (0.05 cm chords: its sagitta is in the tolerance). */
const loops = new Map<string, PlanLoop>();
const loopOf = (name: string): PlanLoop => {
  let L = loops.get(name);
  if (L === undefined) {
    L = planLoopOf(studyBoard(name), 0.05);
    loops.set(name, L);
  }
  return L;
};

const probes = new Map<string, ProbeBase>();
const probeOf = (board: string): ProbeBase => {
  let p = probes.get(board);
  if (p === undefined) {
    p = runNative({ ...OPTIONS, board });
    probes.set(board, p);
  }
  return p;
};

/**
 * The held-out fits that exceed their tolerance, and by how much at most: every other curve of
 * every board is within its tolerance. Each is a known, explained miss (docs/design/clean-native.md,
 * section 6); the bound is the measured worst, with a third more, so that none can grow.
 *
 *  - `sigD`, `sigB`: the panel's slope at the foot is read across a corner that the authored
 *    station curves have (the shortboard's tail station at u = 0.9613, the bottom stations'
 *    rail edge at u = 0.927 to 0.979): where the foot line crosses that corner the slope
 *    jumps, and a smooth law cannot follow a jump. The fish's and the swallow's `sigD` at the
 *    nose tip (s 0.004) is a knee in the data with no authored corner; its cause is not traced.
 *  - `outline`, `band`, `tuck`: within 22 % of the budget, at the nose tip's ramp (s 0.009) or
 *    the crotch (s 0.999).
 */
const KNOWN_MISSES: Record<string, Readonly<Record<string, number>>> = {
  shortboard: { sigD: 6e-2, sigB: 4e-2 },
  'fish-shortboard': { outline: 7.5e-3, band: 8e-3, tuck: 8e-3, sigD: 1.4e-2, sigB: 3.8e-2 },
  'swallow-shortboard': { band: 8e-3, tuck: 8e-3, sigD: 1.4e-2, sigB: 3.8e-2 },
};

/** The most control points the shared knot vector may have (a cost guard, measured 109, 156, 160). */
const KNOT_COUNT: Record<string, number> = {
  shortboard: 125,
  'fish-shortboard': 175,
  'swallow-shortboard': 185,
};

describe.each(['shortboard', 'fish-shortboard', 'swallow-shortboard'])('%s, natively', (name) => {
  const board = studyBoard(name);

  it('is fitted within the budget but for the known misses, none of which grew', () => {
    const p = probeOf(name);
    expect(p.K.count).toBeLessThanOrEqual(KNOT_COUNT[name]!);
    const known = KNOWN_MISSES[name]!;
    for (const r of p.reports) {
      const bound = known[r.name] ?? r.tol;
      expect(r.max, `${r.name} at s ${r.at.toFixed(3)}`).toBeLessThanOrEqual(bound);
    }
    // the table is not stale: each listed miss is a real one
    for (const k of Object.keys(known)) {
      const r = p.reports.find((q) => q.name === k)!;
      expect(r.max, `${k} no longer misses: remove it from the table`).toBeGreaterThan(r.tol);
    }
  });

  it('builds a net that meets its own constraints', () => {
    expect(probeOf(name).builder.residual).toBeLessThan(1e-9);
  });

  it("is the authored board: the net's deck and bottom panels against the authored heights", () => {
    const p = probeOf(name);
    const sec = sectionOf(board, 0, Math.max(...denseOutline({ board }, 0.5).x));
    const vOf = (n: string): number => p.across.lines.find((l) => l.name === n)!.v;
    const ranges = {
      deck: [vOf('deck stringer'), vOf('deck band edge')],
      bottom: [vOf('tuck edge'), vOf('bottom stringer')],
    } as const;
    for (const which of ['deck', 'bottom'] as const) {
      const [a, c] = ranges[which];
      let worst = 0;
      for (let i = 0; i <= 120; i++) {
        for (let j = 0; j <= 12; j++) {
          const pt = surfacePoint(p.net, i / 120, a + ((c - a) * j) / 12);
          worst = Math.max(worst, Math.abs(pt.z - sec.height(which, pt.x, pt.y)));
        }
      }
      // measured 4.7e-3 to 5.5e-3 (the nose tip's ramp); the budget's curveFit is 5e-3
      expect(worst, `${which} panel`).toBeLessThan(6e-3);
    }
  });

  it("is the authored outline: the net's apex line against the authored loop", () => {
    const p = probeOf(name);
    const L = loopOf(name);
    const apex = isoCurve(p.net, 'v', p.across.lines.find((l) => l.name === 'apex')!.v);
    let worst = 0;
    for (let i = 0; i <= 300; i++) {
      const pt = curvePoint(apex, i / 300) as { x: number; y: number };
      worst = Math.max(worst, distanceToLoop(L, pt.x, pt.y));
    }
    expect(worst).toBeLessThan(containTolerance(L));
  });

  describe('the rail numbers it reads', () => {
    const dense = denseOutline({ board }, 0.05);
    const arc = arcLengths(dense);
    const kappa = yieldCurvature(dense, arc);
    const A = railsAlong(board.rails.plus);
    const src = nativeSource(board, OPTIONS);
    const t = src.today;
    const at = new Map<number, number>(Array.from(dense.s, (s, j): [number, number] => [s, j]));

    it('are the authored keys where the plan does not curve, and never wider anywhere', () => {
      let straight = 0;
      for (let e = 0; e < t.s.length; e++) {
        const j = at.get(t.s[e]!)!;
        const authBand = A.band(t.ox[e]!);
        const authTuck = A.tuck(t.ox[e]!);
        expect(t.laws.band[e]!).toBeLessThanOrEqual(authBand + 1e-12);
        expect(t.laws.tuck[e]!).toBeLessThanOrEqual(authTuck + 1e-12);
        expect(t.laws.band[e]!).toBeGreaterThan(0);
        expect(t.laws.tuck[e]!).toBeGreaterThan(0);
        // where the bound lambda / kappa is five times the authored width the soft minimum takes
        // at most (1/5)^5 / 5 = 6e-5 of it
        if (kappa[j]! * authBand < 0.2 * NATIVE_RAIL.yield) {
          straight++;
          expect(authBand - t.laws.band[e]!, `band at s ${t.s[e]}`).toBeLessThan(1e-4 * authBand);
          expect(authTuck - t.laws.tuck[e]!, `tuck at s ${t.s[e]}`).toBeLessThan(1e-4 * authTuck);
          expect(t.laws.rhoD[e]).toBe(A.hardness(t.ox[e]!));
          expect(t.laws.rhoT[e]).toBe(A.tuckShape(t.ox[e]!));
          expect(t.laws.apex[e]).toBe(A.apex(t.ox[e]!));
        }
      }
      expect(straight).toBeGreaterThan(0.5 * t.s.length);
    });

    it('put the feet on their side of the stringer, and turn where the outline turns and not otherwise', () => {
      // x runs nose to tail, falling; where the outline's own x turns back (a notched tail's
      // wing tip: the notch's walls run toward the nose) the feet's does, once, and nowhere else.
      // Steps under 10 micrometres are not counted: the notch's crotch is a concave corner of
      // radius 0.2 cm whose crossing of the stringer is 4 micrometres short of its apex.
      const reversals = (xs: ArrayLike<number>): number => {
        let n = 0;
        let sign = 0;
        for (let e = 1; e < xs.length; e++) {
          const d = xs[e]! - xs[e - 1]!;
          if (Math.abs(d) < 1e-3) continue;
          if (sign !== 0 && Math.sign(d) !== sign) n++;
          sign = Math.sign(d);
        }
        return n;
      };
      const outlineTurns = reversals(t.ox);
      expect(outlineTurns).toBe(name === 'shortboard' ? 0 : 1);
      for (const feet of [t.qd, t.qb]) {
        for (let e = 0; e < t.s.length; e++) expect(feet[1][e]!).toBeGreaterThan(-1e-9);
        expect(reversals(feet[0])).toBe(outlineTurns);
      }
    });

    it("leave a wall between the band's edge and the tuck's", () => {
      let least = Infinity;
      for (let e = 0; e < t.s.length; e++) {
        const tauD = t.laws.zqd[e]! + t.laws.band[e]! * t.laws.sigD[e]!;
        const tauB = t.laws.zqb[e]! + t.laws.tuck[e]! * t.laws.sigB[e]!;
        least = Math.min(least, tauD - tauB);
      }
      // measured 0.514 cm on the three boards
      expect(least).toBeGreaterThan(0.4);
    });
  });
});

describe('a notched tail is not covered by the deck', () => {
  // the owner's complaint: "the top deck runs over the V cut-out in the tail". The faces of the
  // per-element board, built on the natively authored fish and swallow, against the outline
  for (const name of ['fish-shortboard', 'swallow-shortboard']) {
    it(`${name}: no face of the ten has a sample outside the authored outline`, () => {
      const p = probeOf(name);
      const lay = chainLayout(GS, RAIL_TS, RAIL_TS);
      const cuts: [number, number] = [0.05, tailSeam(p.O, autoNotchZone(p.k.board.outline), 0.95)];
      const el = elementsOf(p.builder, lay, 'column', 'scaled', cuts);
      const L = loopOf(name);
      const tol = containTolerance(L);
      expect(el.faces.length).toBe(10);
      for (const F of el.faces) {
        const r = containFace(F.name, F.surface, L, 100, 36, tol);
        expect(r.outside, `${F.name}: worst ${r.worst} cm at ${JSON.stringify(r.at)}`).toBe(0);
      }
    }, 120_000);
  }
});

describe('the budget the tests above are held to', () => {
  it("is the clean budget's, not a loosened copy", () => {
    expect(CLEAN_BUDGET.curveFit).toBe(0.005);
    expect(CLEAN_BUDGET.lawFit).toBe(1e-3);
    expect(tolOf('band')).toBe(CLEAN_BUDGET.curveFit);
    expect(tolOf('sigD')).toBe(CLEAN_BUDGET.lawFit);
  });
});
