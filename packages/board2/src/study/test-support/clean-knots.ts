// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the ring's knot vector `K` grown where a law misses its budget (docs/design/clean-ends-resolution.md,
 * Q1, as amended for round R1). Off by default: `probeFrom` runs `growK` only when its option `grow` is set; the study
 * tests set it from the environment (`GROW`: CLEAN_GROW=1).
 *
 * The start is today's `K` (`k: 'rail'`). `fitOn` fits every law and every contour law on a `K`: it is the very function
 * `probeFrom` builds the ring's curves with, so the loop's fit IS the final fit. Each curve's error is read at ALL of
 * today's entries (the fit's and the held-out ones: both directions) against its own tolerance; a (law, span) pair's
 * ratio is the worst |law - value| / tolerance over the entries in the span. Each round the pair with the largest ratio
 * over 1 asks for a knot at its span's midpoint. geom's rules (`unionKnots`: `minData` fit entries in each half, near
 * knots merged) may refuse it: the span is then EXHAUSTED, the data are what limits the fit there, and it is set aside
 * while the loop goes on with the rest (it never stops there). A refusal is a property of the span, so every law over
 * budget in it is set aside with it; a span a later knot splits makes two new spans, which start unexhausted.
 * Deterministic (ties: the smaller s), monotone (K only grows), terminating (every round adds a knot or sets a span
 * aside); stops FAILED when the interior count passes `cap` times its start (default 2).
 * No least squares and no basis here: the fits are `fitLaw` (geom's `approximateCurve`), the knots geom's.
 */
import { curvePoint } from '@openshaper/geom';
import type { ClampedBasis, NurbsCurve } from '@openshaper/geom';
import { cubicKnots, unionKnots } from './clean-curves';
import type { LawName, Today } from './clean-curves';

/**
 * `grow: true` when CLEAN_GROW=1, for a study test to spread into its options; nothing otherwise. With
 * CLEAN_CARRY (a comma list of law names, e.g. `sigD,sigB`) as well, those laws are carried over from the fit on
 * today's K by exact knot insertion instead of refit on the grown K (round A's discriminator, T4).
 */
export const GROW: { readonly grow?: true; readonly carry?: readonly LawName[] } =
  process.env.CLEAN_GROW === '1'
    ? {
        grow: true,
        ...(process.env.CLEAN_CARRY !== undefined && process.env.CLEAN_CARRY !== ''
          ? { carry: process.env.CLEAN_CARRY.split(',') as LawName[] }
          : {}),
      }
    : {};

/** A fitted curve the loop watches: its name, its tolerance, its data at today's entries and its fit on K. */
export interface Watched {
  readonly name: string;
  readonly tol: number;
  readonly values: Float64Array;
  readonly curve: NurbsCurve<1>;
}

export interface GrowInput<F> {
  readonly today: Today;
  /** The dense outline's polyline: s to cm. */
  readonly dense: { readonly x: ArrayLike<number>; readonly y: ArrayLike<number> };
  /** The parameters of the entries a fit uses: what `unionKnots` counts a span's data by. */
  readonly fitParams: ArrayLike<number>;
  /** Today's interior knots. */
  readonly interior: readonly number[];
  /** The fewest fit entries a half of a bisected span holds (today's `minData`). */
  readonly minData: number;
  /** Every law and contour law fitted on `K`: the fit the ring is built from. */
  readonly fitOn: (K: ClampedBasis) => F;
  readonly watch: (fitted: F) => readonly Watched[];
  /** The loop stops FAILED when the interior count passes this many times its start (default 2). */
  readonly cap?: number;
}

/** One curve's worst reading on one span [a, b): over every entry of today in it, fit and held-out. */
export interface SpanRead {
  readonly name: string;
  readonly a: number;
  readonly b: number;
  readonly ratio: number;
  /** |curve - value| at the worst entry, the data's value, its s, its outline x, its cm from the nearest tip. */
  readonly error: number;
  readonly value: number;
  readonly at: number;
  readonly x: number;
  readonly cm: number;
  readonly entries: number;
}

/** A knot the loop placed (the span's midpoint, in s), and the curve whose span asked for it. */
export interface Placed {
  readonly s: number;
  readonly cm: number;
  readonly ask: string;
  readonly ratio: number;
}

/** A span whose bisection the data refuse; `read` is the pair that asked first. */
export interface Refused {
  readonly read: SpanRead;
  readonly why: string;
}

export interface GrowReport {
  readonly status: 'met' | 'exhausted' | 'FAILED (cap)';
  /** Interior knot counts: today's K, and the grown one. */
  readonly start: number;
  readonly end: number;
  readonly interior: readonly number[];
  readonly placed: readonly Placed[];
  readonly refused: readonly Refused[];
  /** The worst reading of every curve (all entries, all spans) on today's K and on the grown K. */
  readonly before: readonly SpanRead[];
  readonly after: readonly SpanRead[];
  /** The (law, span) pairs still over budget on the grown K. */
  readonly left: readonly SpanRead[];
  readonly fits: number;
  readonly ms: number;
  readonly halfLength: number;
}

const spanKey = (r: { readonly a: number; readonly b: number }): string => `${r.a}|${r.b}`;

const worstFirst = (p: SpanRead, q: SpanRead): number => q.ratio - p.ratio || p.a - q.a;

/** Every watched curve's worst reading on every span of `edges` (a span is [a, b); the last takes s = 1). */
function readSpans(
  today: Today,
  watched: readonly Watched[],
  edges: readonly number[],
  L: number,
): SpanRead[] {
  const m = today.s.length;
  const n = edges.length - 1;
  const span = new Int32Array(m);
  for (let e = 0, j = 0; e < m; e++) {
    while (j + 1 < n && today.s[e]! >= edges[j + 1]!) j++;
    span[e] = j;
  }
  const reads: SpanRead[] = [];
  for (const w of watched) {
    const worst = Array.from({ length: n }, () => ({ ratio: 0, e: -1, n: 0 }));
    for (let e = 0; e < m; e++) {
      const c = worst[span[e]!]!;
      c.n++;
      const ratio = Math.abs((curvePoint(w.curve, today.s[e]!) as number) - w.values[e]!) / w.tol;
      if (ratio > c.ratio || c.e < 0) [c.ratio, c.e] = [ratio, e];
    }
    worst.forEach((c, j) => {
      const s = c.e < 0 ? 0 : today.s[c.e]!;
      reads.push({
        name: w.name,
        a: edges[j]!,
        b: edges[j + 1]!,
        ratio: c.ratio,
        error: c.ratio * w.tol,
        value: c.e < 0 ? 0 : w.values[c.e]!,
        at: s,
        x: c.e < 0 ? 0 : today.ox[c.e]!,
        cm: Math.min(s, 1 - s) * L,
        entries: c.n,
      });
    });
  }
  return reads;
}

/** The worst reading of each watched curve over all its spans. */
function worstOf(reads: readonly SpanRead[]): SpanRead[] {
  const by = new Map<string, SpanRead>();
  for (const r of reads) {
    const w = by.get(r.name);
    if (w === undefined || r.ratio > w.ratio) by.set(r.name, r);
  }
  return [...by.values()];
}

const count = (ps: ArrayLike<number>, a: number, b: number): number => {
  let n = 0;
  for (let i = 0; i < ps.length; i++) if (ps[i]! >= a && ps[i]! < b) n++;
  return n;
};

/** Grow `K` as the module comment says; returns the report, the grown `K` and the fit on it. */
export function growK<F>(g: GrowInput<F>): { report: GrowReport; K: ClampedBasis; fitted: F } {
  const t0 = performance.now();
  let L = 0;
  for (let j = 1; j < g.dense.x.length; j++)
    L += Math.hypot(g.dense.x[j]! - g.dense.x[j - 1]!, g.dense.y[j]! - g.dense.y[j - 1]!);
  const start = g.interior.length;
  const cap = Math.floor((g.cap ?? 2) * start);
  let interior = [...g.interior];
  let K = cubicKnots(interior);
  let fitted = g.fitOn(K);
  let watched = g.watch(fitted);
  let fits = 1;
  let reads = readSpans(g.today, watched, [0, ...interior, 1], L);
  const before = worstOf(reads);
  const placed: Placed[] = [];
  const refused: Refused[] = [];
  const spent = new Set<string>();
  let failed = false;
  for (;;) {
    let next: number[] | null = null;
    let ask: SpanRead | null = null;
    for (const c of reads.filter((r) => r.ratio > 1).sort(worstFirst)) {
      if (spent.has(spanKey(c))) continue;
      const mid = 0.5 * (c.a + c.b);
      const u = unionKnots([interior, [mid]], g.fitParams, g.minData);
      if (u.length > interior.length) {
        [next, ask] = [u, c];
        break;
      }
      spent.add(spanKey(c));
      const [nl, nr] = [
        count(g.fitParams, c.a, mid),
        count(g.fitParams, mid, c.b + (c.b >= 1 ? 1e-12 : 0)),
      ];
      refused.push({
        read: c,
        why:
          nl < g.minData || nr < g.minData
            ? `a half would hold fewer than ${g.minData} fit entries (${nl} + ${nr})`
            : 'the midpoint merged into a neighbouring knot (geom mergeNearKnots)',
      });
    }
    if (next === null || ask === null) break;
    if (next.length > cap) {
      failed = true;
      break;
    }
    interior = next;
    K = cubicKnots(interior);
    fitted = g.fitOn(K);
    watched = g.watch(fitted);
    fits++;
    const s = 0.5 * (ask.a + ask.b);
    placed.push({ s, cm: Math.min(s, 1 - s) * L, ask: ask.name, ratio: ask.ratio });
    reads = readSpans(g.today, watched, [0, ...interior, 1], L);
  }
  const left = reads.filter((r) => r.ratio > 1).sort(worstFirst);
  return {
    report: {
      status: failed ? 'FAILED (cap)' : left.length === 0 ? 'met' : 'exhausted',
      start,
      end: interior.length,
      interior,
      placed,
      refused,
      before,
      after: worstOf(reads),
      left,
      fits,
      ms: performance.now() - t0,
      halfLength: L,
    },
    K,
    fitted,
  };
}
