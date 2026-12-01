// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Stage 1 of the compile study (docs/design/compile-study.md): is the rail strip, as the
 * kernel builds it, a rational B-spline along the loop, and how far from it is the nearest
 * strip that is one by construction? Printed, not asserted.
 *
 * A study, run on demand and not by the package's suite:
 *
 *   COMPILE_STUDY=1 pnpm --filter @openshaper/board2 exec vitest run src/study/rail-strip.measure.test.ts
 *
 * With `COMPILE_OUT` set to a directory, the per-board numbers are also written there as JSON.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileChain, funcEval } from '../chain';
import { probeRails } from '../trim/probe';
import { railsAlong } from '../trim/keys';
import type { RailLawsAlong } from '../trim/keys';
import type { RailPlace } from '../trim/solid';
import { TRIM } from '../params';
import { BOARD_NAMES, mm, stats, studyBoard } from './test-support/boards';
import type { Stats } from './test-support/boards';
import { triangleIndex } from './test-support/distance';
import {
  INDEX_CELL,
  builtPlace,
  kernelOf,
  kernelStrip,
  limitFlags,
  rawPlace,
  sectionStrip,
} from './test-support/strip';
import type { Kernel } from './test-support/strip';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');

/** The outer length (cm) of each end that is reported apart from the body, as the Board Lab did. */
const END = 5;
/** Points across each half of a strip. */
const STEPS = 24;
/** A candidate point farther than this (cm) from the kernel's surface reads as off it. */
const FAR = 5;
/** Probe points per section. */
const PROBE = 64;
/** Outline angle bins (degrees from the stringer's direction) the section-plane strip is reported in. */
const PHI_BINS = [0, 5, 15, 30, 60, 90] as const;

const DEG = 180 / Math.PI;

/** The laws of one place, as constant laws along x (the edge angles back in degrees). */
function placeLaws(p: RailPlace): RailLawsAlong {
  const c = (v: number) => () => v;
  return {
    band: c(p.deckWidth),
    hardness: c(p.deckRho),
    tuck: c(p.tuckWidth),
    tuckShape: c(p.tuckRho),
    bottomEdge: c(Math.atan(p.bottomEdge) * DEG),
    deckEdge: c(Math.atan(p.deckEdge) * DEG),
    apex: c(p.apex),
  };
}

/** Loop sample `i` is in the body: away from both ends, on an outer rail, off a corner arc. */
function inBody(k: Kernel, i: number): boolean {
  const loop = k.mesh.loop;
  const x = loop.x[i]! - k.built.xiMin;
  return x >= END && x <= k.length - END && loop.kind[i] === 0 && loop.corner[i] === 0;
}

/** The outline's angle to the stringer's direction at sample `i`, degrees. */
const phiOf = (k: Kernel, i: number): number =>
  Math.asin(Math.min(1, Math.abs(k.mesh.loop.nx[i]!))) * DEG;

interface BoardRow {
  readonly name: string;
  readonly samples: number;
  readonly limits: Record<string, number>;
  readonly lawEffect: { body: Stats; ends: Stats };
  readonly candidate: {
    toKernel: { body: Stats; ends: Stats; phi: Stats[] };
    fromKernel: {
      body: Stats;
      ends: Stats;
      worst: { d: number; x: number; phi: number; t: number; side: number };
      phi: Stats[];
    };
    undefinedSamples: number;
  };
  readonly planeOnly: { body: Stats; ends: Stats };
  readonly squareWidths: Stats;
  readonly squareFrom: Stats;
  readonly converted: { to: Stats; from: Stats };
  readonly relief: number;
  readonly loopNormalDeg: number;
  readonly loopPosition: number;
  readonly floor: number;
  readonly probe: { x: number; side: number; max: number; rail: number }[];
}

/**
 * The side's laws with each key's band and tuck converted to a width across the board at that
 * key's x (divided by the cosine of the outline's angle there, floored at `TRIM.skewMin` as the
 * kernel's `builtWidth` floors it), then interpolated between the keys as the kernel
 * interpolates the recipe numbers.
 */
function convertedLaws(k: Kernel, side: 0 | 1): RailLawsAlong {
  const keys = side === 1 ? (k.board.rails.minus ?? k.board.rails.plus) : k.board.rails.plus;
  const chain = compileChain(
    side === 1 ? (k.board.outline.minus ?? k.board.outline.plus) : k.board.outline.plus,
  );
  const out = new Float64Array(3);
  return railsAlong(
    keys.map((key) => {
      funcEval(chain, key.x, out, 0);
      const cos = Math.max(TRIM.skewMin, 1 / Math.hypot(1, out[1]!));
      return {
        ...key,
        rail: { ...key.rail, band: key.rail.band / cos, tuck: key.rail.tuck / cos },
      };
    }),
  );
}

/** A triangle index over strip rows at the loop samples, joined between neighbours on one side. */
function rowsIndex(
  ys: ArrayLike<number>,
  rows: readonly ({ deck: Float64Array; tuck: Float64Array } | null)[],
): ReturnType<typeof triangleIndex> {
  const n = rows.length;
  const pos: number[] = [];
  const tri: number[] = [];
  const base = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const c = rows[i];
    if (c === null || c === undefined) continue;
    base[i] = pos.length / 3;
    for (const r of [c.deck, c.tuck]) for (const v of r) pos.push(v);
  }
  for (let i = 0; i < n; i++) {
    const a = base[i]!;
    const b = base[(i + 1) % n]!;
    if (a < 0 || b < 0 || Math.sign(ys[i]!) !== Math.sign(ys[(i + 1) % n]!)) continue;
    for (let half = 0; half < 2; half++) {
      for (let j = 0; j < STEPS; j++) {
        const o = half * (STEPS + 1) + j;
        tri.push(a + o, b + o, b + o + 1, a + o, b + o + 1, a + o + 1);
      }
    }
  }
  return triangleIndex(pos, tri, INDEX_CELL);
}

function measureBoard(name: string): BoardRow {
  const k = kernelOf(studyBoard(name));
  const loop = k.mesh.loop;
  const n = loop.n;
  const limits = { width: 0, hard: 0, floor: 0, rho: 0, apex: 0, wall: 0 };
  const lawBody: number[] = [];
  const lawEnds: number[] = [];
  const toBody: number[] = [];
  const toEnds: number[] = [];
  const toPhi: number[][] = PHI_BINS.slice(1).map(() => []);
  const fromBody: number[] = [];
  const fromEnds: number[] = [];
  const planeBody: number[] = [];
  const planeEnds: number[] = [];
  const floor: number[] = [];
  let undef = 0;
  const squareBody: number[] = [];
  const convBody: number[] = [];
  const convFrom: number[] = [];
  const convOf: ({ deck: Float64Array; tuck: Float64Array } | null)[] = new Array(n).fill(null);
  const convLaws = [convertedLaws(k, 0), convertedLaws(k, 1)];
  const squareFrom: number[] = [];
  const squareOf: ({ deck: Float64Array; tuck: Float64Array } | null)[] = new Array(n).fill(null);
  const rowsOf: ({ deck: Float64Array; tuck: Float64Array } | null)[] = new Array(n).fill(null);
  let relief = 0;
  const lift = new Float64Array(3);
  const reliefOf = k.mesh.panels.relief;
  for (let i = 0; i < n; i++) {
    const body = inBody(k, i);
    const f = limitFlags(k, i);
    for (const key of Object.keys(limits) as (keyof typeof limits)[]) if (f[key]) limits[key]++;
    const built = builtPlace(k, i);
    const raw = rawPlace(k, i);
    // the laws: the same strip from the keys' numbers and from the kernel's limited ones, point for point
    for (const side of [0, 1] as const) {
      const a = kernelStrip(k.strips, built, side, STEPS);
      const b = kernelStrip(k.strips, raw, side, STEPS);
      let worst = 0;
      for (let j = 0; j < a.length; j += 3) {
        worst = Math.max(
          worst,
          Math.hypot(a[j]! - b[j]!, a[j + 1]! - b[j + 1]!, a[j + 2]! - b[j + 2]!),
        );
      }
      (body ? lawBody : lawEnds).push(worst);
      // the reference's own rounding: exact strip points half way between its rows
      if (body) {
        const rows = side === 0 ? k.mesh.deckRows : k.mesh.tuckRows;
        const half = kernelStrip(k.strips, built, side, 2 * rows);
        for (let j = 3; j < half.length; j += 6) {
          floor.push(k.index.distance(half[j]!, half[j + 1]!, half[j + 2]!, FAR));
        }
      }
    }
    if (reliefOf !== undefined && body) {
      const s = k.strips.section(built);
      reliefOf(s.tuck.qx, s.tuck.qy, lift);
      relief = Math.max(relief, Math.abs(lift[0]!));
    }
    // the candidate: the section-plane strip from the keys, its wall on the outline
    const sideIndex = loop.y[i]! >= 0 ? 0 : 1;
    const sign = sideIndex === 0 ? 1 : -1;
    const laws = sideIndex === 0 ? k.plus : k.minus;
    const x = loop.x[i]!;
    const wall = k.built.halfWidth[sideIndex]!(x);
    const cand = sectionStrip(k.mesh.panels, laws, x, wall, sign, STEPS);
    if (cand === null) {
      undef++;
    } else {
      for (const c of [cand.deck, cand.tuck]) {
        for (let j = 0; j < c.length; j += 3) {
          const d = k.index.distance(c[j]!, c[j + 1]!, c[j + 2]!, FAR);
          (body ? toBody : toEnds).push(d);
          if (body) {
            const phi = phiOf(k, i);
            const found = PHI_BINS.findIndex((v, q) => q > 0 && phi < v);
            toPhi[found < 0 ? toPhi.length - 1 : found - 1]!.push(d);
          }
        }
      }
    }
    // the same plane with the kernel's own laws at this sample: what the plane alone changes
    const plane = sectionStrip(k.mesh.panels, placeLaws(built), x, wall, sign, STEPS);
    if (plane !== null) {
      for (const c of [plane.deck, plane.tuck]) {
        for (let j = 0; j < c.length; j += 3) {
          (body ? planeBody : planeEnds).push(k.index.distance(c[j]!, c[j + 1]!, c[j + 2]!, FAR));
        }
      }
    }
    rowsOf[i] = cand;
    const cosPhi = Math.max(TRIM.skewMin, Math.abs(loop.ny[i]!));
    const sq = sectionStrip(k.mesh.panels, laws, x, wall, sign, STEPS, 1 / cosPhi);
    squareOf[i] = sq;
    const conv = sectionStrip(k.mesh.panels, convLaws[sideIndex]!, x, wall, sign, STEPS);
    convOf[i] = conv;
    if (conv !== null && body) {
      for (const c of [conv.deck, conv.tuck]) {
        for (let j = 0; j < c.length; j += 3) {
          convBody.push(k.index.distance(c[j]!, c[j + 1]!, c[j + 2]!, FAR));
        }
      }
    }
    if (sq !== null && body) {
      for (const c of [sq.deck, sq.tuck]) {
        for (let j = 0; j < c.length; j += 3) {
          squareBody.push(k.index.distance(c[j]!, c[j + 1]!, c[j + 2]!, FAR));
        }
      }
    }
  }

  // the kernel to the candidate: each kernel point against the candidate's surface, its rows at
  // the loop samples joined between neighbouring samples on one side
  const candIndex = rowsIndex(loop.y, rowsOf);
  const squareIndex = rowsIndex(loop.y, squareOf);
  const convIndex = rowsIndex(loop.y, convOf);
  let worstFrom = { d: 0, x: 0, phi: 0, t: 0, side: 0 };
  const fromPhi: number[][] = PHI_BINS.slice(1).map(() => []);
  for (let i = 0; i < n; i++) {
    const body = inBody(k, i);
    const built = builtPlace(k, i);
    for (const side of [0, 1] as const) {
      const pts = kernelStrip(k.strips, built, side, STEPS);
      for (let j = 0; j < pts.length; j += 3) {
        const d = candIndex.distance(pts[j]!, pts[j + 1]!, pts[j + 2]!, FAR);
        (body ? fromBody : fromEnds).push(d);
        if (body) squareFrom.push(squareIndex.distance(pts[j]!, pts[j + 1]!, pts[j + 2]!, FAR));
        if (body) convFrom.push(convIndex.distance(pts[j]!, pts[j + 1]!, pts[j + 2]!, FAR));
        if (body) {
          const phi = phiOf(k, i);
          const found = PHI_BINS.findIndex((v, q) => q > 0 && phi < v);
          fromPhi[found < 0 ? fromPhi.length - 1 : found - 1]!.push(d);
        }
        if (body && d > worstFrom.d)
          worstFrom = { d, x: loop.x[i]!, phi: phiOf(k, i), t: j / 3 / STEPS, side };
      }
    }
  }

  // the loop against the outline chain it was sampled from, in the body
  let normalDeg = 0;
  let position = 0;
  const out = new Float64Array(3);
  const chains = [
    compileChain(k.board.outline.plus),
    compileChain(k.board.outline.minus ?? k.board.outline.plus),
  ];
  for (let i = 0; i < n; i++) {
    if (!inBody(k, i)) continue;
    const side = loop.y[i]! >= 0 ? 0 : 1;
    const sign = side === 0 ? 1 : -1;
    funcEval(chains[side]!, loop.x[i]!, out, 0);
    position = Math.max(position, Math.abs(sign * out[0]! - loop.y[i]!));
    // the inward normal of y = sign·f(x): (f', −sign) normalised
    const l = Math.hypot(out[1]!, 1);
    const ex = out[1]! / l;
    const ey = -sign / l;
    const c = Math.min(1, ex * loop.nx[i]! + ey * loop.ny[i]!);
    normalDeg = Math.max(normalDeg, Math.acos(c) * DEG);
  }

  // probeRails against the kernel, at every station and on both sides
  const probe: BoardRow['probe'] = [];
  const rocker = compileChain(k.board.rocker);
  for (const st of k.board.stations) {
    for (const side of [0, 1] as const) {
      if (side === 1 && k.board.symmetry !== 'asymmetric') continue;
      const pts = probeRails(k.built, side, st.x, PROBE);
      funcEval(rocker, st.x, out, 0);
      const sign = side === 0 ? 1 : -1;
      let worst = 0;
      let rail = 0;
      const w = k.built.halfWidth[side]!(st.x);
      for (let j = 0; j < pts.length; j += 2) {
        const d = k.index.distance(st.x, sign * pts[j]!, pts[j + 1]! + out[0]!, FAR);
        worst = Math.max(worst, d);
        // within 5 cm of the wall: the rail and the band edge
        if (pts[j]! > w - END) rail = Math.max(rail, d);
      }
      probe.push({ x: st.x, side, max: worst, rail });
    }
  }

  return {
    name,
    samples: n,
    limits,
    lawEffect: { body: stats(lawBody), ends: stats(lawEnds) },
    candidate: {
      toKernel: { body: stats(toBody), ends: stats(toEnds), phi: toPhi.map(stats) },
      fromKernel: {
        body: stats(fromBody),
        ends: stats(fromEnds),
        worst: worstFrom,
        phi: fromPhi.map(stats),
      },
      undefinedSamples: undef,
    },
    planeOnly: { body: stats(planeBody), ends: stats(planeEnds) },
    squareWidths: stats(squareBody),
    squareFrom: stats(squareFrom),
    converted: { to: stats(convBody), from: stats(convFrom) },
    relief,
    loopNormalDeg: normalDeg,
    loopPosition: position,
    floor: stats(floor).max,
    probe,
  };
}

study('stage 1: the rail strip', () => {
  it('measures the strip on the nine boards', () => {
    const rows: BoardRow[] = [];
    for (const name of BOARD_NAMES) rows.push(measureBoard(name));
    const line = (cells: (string | number)[]): string => `| ${cells.join(' | ')} |`;
    const s = (v: Stats): string =>
      `${mm(v.max)} / ${mm(v.p99)} / ${mm(v.mean)}${v.far > 0 ? ` (${v.far} of ${v.n + v.far} off)` : ''}`;
    const print: string[] = [];
    print.push(
      'Limits active (loop samples): width, hard, floor, rho, apex, wall; law effect max mm body / ends',
    );
    for (const r of rows) {
      const l = r.limits;
      print.push(
        line([
          r.name,
          r.samples,
          l.width!,
          l.hard!,
          l.floor!,
          l.rho!,
          l.apex!,
          l.wall!,
          mm(r.lawEffect.body.max),
          mm(r.lawEffect.ends.max),
        ]),
      );
    }
    print.push(
      'Candidate (section plane, keys) to kernel, mm max / p99 / mean: body, ends; kernel to candidate body, ends; undefined samples',
    );
    for (const r of rows) {
      const c = r.candidate;
      print.push(
        line([
          r.name,
          s(c.toKernel.body),
          s(c.toKernel.ends),
          s(c.fromKernel.body),
          s(c.fromKernel.ends),
          c.undefinedSamples,
          `worst at x ${c.fromKernel.worst.x.toFixed(1)}, ${c.fromKernel.worst.phi.toFixed(1)} deg, ${c.fromKernel.worst.side ? 'tuck' : 'deck'} t ${c.fromKernel.worst.t.toFixed(2)}`,
        ]),
      );
    }
    print.push(
      `Candidate to kernel in the body by outline angle, max mm (bins ${PHI_BINS.join(', ')} deg), and the plane alone (kernel laws): body, ends; widths read square to the outline, body, to and from the kernel`,
    );
    for (const r of rows) {
      print.push(
        line([
          r.name,
          ...r.candidate.toKernel.phi.map((v) => (v.n === 0 ? '-' : `${mm(v.max)} (${v.n})`)),
          s(r.planeOnly.body),
          s(r.planeOnly.ends),
          s(r.squareWidths),
          s(r.squareFrom),
        ]),
      );
    }
    print.push(
      'Keys converted to widths across the board at each key, body: to the kernel, from the kernel',
    );
    for (const r of rows) print.push(line([r.name, s(r.converted.to), s(r.converted.from)]));
    print.push(
      `Kernel to candidate in the body by outline angle, max mm (bins ${PHI_BINS.join(', ')} deg)`,
    );
    for (const r of rows) {
      print.push(
        line([
          r.name,
          ...r.candidate.fromKernel.phi.map((v) =>
            v.n === 0 ? '-' : `${mm(v.max)} / p99 ${mm(v.p99)} (${v.n})`,
          ),
        ]),
      );
    }
    print.push(
      'Relief at the tuck foot max mm; loop normal vs outline max deg; loop position mm; reference floor mm',
    );
    for (const r of rows) {
      print.push(
        line([
          r.name,
          mm(r.relief),
          r.loopNormalDeg.toExponential(2),
          mm(r.loopPosition),
          mm(r.floor),
        ]),
      );
    }
    print.push('probeRails to kernel by station: x, side, max mm, max mm within 5 cm of the wall');
    for (const r of rows) {
      print.push(
        line([
          r.name,
          r.probe
            .map((p) => `${p.x.toFixed(1)}${p.side ? '-' : ''}: ${mm(p.max)} (${mm(p.rail)})`)
            .join('; '),
        ]),
      );
    }
    console.log(print.join('\n'));
    const dir = process.env.COMPILE_OUT;
    if (dir !== undefined && dir !== '') {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'stage1.json'), JSON.stringify(rows, null, 1));
      writeFileSync(join(dir, 'stage1.md'), print.join('\n'));
    }
    expect(rows.length).toBe(BOARD_NAMES.length);
  });
});
