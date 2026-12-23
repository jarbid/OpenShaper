// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail ring as the shaper's faces: rails, tail edge, corner fillets, nose fillet. The ring is one smooth
 * surface round the outline; its faces are exact pieces of it, cut at the outline's own joints. A piece that
 * holds a tip and is not rail is one face across the stringer, joined with its mirror.
 */
import { clampedBasis, splitSurface, surfaceFromHomogeneous } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { mirrored } from './chain';

/** What a stretch of the outline is, by the loop's own labels. */
export type StretchKind = 'nose' | 'rail' | 'corner' | 'wall' | 'crotch';

/** A stretch of the plus half's outline between two of the loop's joints: s in [s0, s1]. */
export interface Stretch {
  readonly kind: StretchKind;
  readonly s0: number;
  readonly s1: number;
}

/** A face of the ring: its name, its stretch and its surface (u its own, v in [1, 3]). */
export interface RingFace {
  readonly name: string;
  readonly kind: StretchKind;
  readonly s0: number;
  readonly s1: number;
  /** Whether the face runs across the stringer (one surface, the plus piece joined with its mirror). */
  readonly across: boolean;
  readonly surface: NurbsSurface;
}

const NAMES: Record<StretchKind, string> = {
  nose: 'nose fillet',
  rail: 'rail',
  corner: 'wing-tip fillet',
  wall: 'notch wall',
  crotch: 'crotch fillet',
};

/**
 * A surface's piece joined with its own mirror across the stringer, as one surface: `end` says
 * which of its u ends lies on the stringer. The mirror's u is reflected about that end, so the
 * joined face runs over `[2 a - b, b]` (start) or `[a, 2 b - a]` (end), with a triple knot on the
 * stringer: the two pieces share that column (the plus piece's, which lies in y = 0).
 */
export function joinMirror(P: NurbsSurface, end: 'start' | 'end'): NurbsSurface {
  if (P.rational) throw new Error('joinMirror: polynomial pieces only');
  const M = mirrored(P);
  const [a, b] = P.u.domain;
  const nu = P.u.count;
  const nv = P.v.count;
  const ku = Array.from(P.u.knots);
  const p = P.u.degree;
  const inner = ku.slice(p + 1, ku.length - p - 1);
  const row = (S: NurbsSurface, i: number): number[] =>
    Array.prototype.slice.call(S.cw, i * nv * 4, (i + 1) * nv * 4) as number[];
  let knots: number[];
  const rows: number[][] = [];
  if (end === 'start') {
    const c = a;
    knots = [
      ...Array<number>(p + 1).fill(2 * c - b),
      ...inner.map((k) => 2 * c - k).reverse(),
      c,
      c,
      c,
      ...inner,
      ...Array<number>(p + 1).fill(b),
    ];
    for (let i = nu - 1; i >= 1; i--) rows.push(row(M, i));
    for (let i = 0; i < nu; i++) rows.push(row(P, i));
  } else {
    const c = b;
    knots = [
      ...Array<number>(p + 1).fill(a),
      ...inner,
      c,
      c,
      c,
      ...inner.map((k) => 2 * c - k).reverse(),
      ...Array<number>(p + 1).fill(2 * c - a),
    ];
    for (let i = 0; i < nu; i++) rows.push(row(P, i));
    for (let i = nu - 2; i >= 0; i--) rows.push(row(M, i));
  }
  if (p !== 3) throw new Error('joinMirror: cubic in u only');
  return surfaceFromHomogeneous({
    u: clampedBasis(p, knots),
    v: P.v,
    cw: Float64Array.from(rows.flat()),
  });
}

/**
 * The ring's faces: `band` cut in u at the stretches' joints. A stretch holding a tip (s = 0 or
 * 1) that is not rail is one face across the stringer ({@link joinMirror}); every other stretch
 * is a plus face and its mirror.
 */
export function ringFaces(band: NurbsSurface, stretches: readonly Stretch[]): RingFace[] {
  const faces: RingFace[] = [];
  let rest = band;
  const pieces: NurbsSurface[] = [];
  for (let k = 0; k < stretches.length; k++) {
    const st = stretches[k]!;
    if (k < stretches.length - 1) {
      const [a, b] = splitSurface(rest, 'u', st.s1);
      pieces.push(a);
      rest = b;
    } else pieces.push(rest);
  }
  const count = new Map<StretchKind, number>();
  for (const st of stretches) count.set(st.kind, (count.get(st.kind) ?? 0) + 1);
  const seen = new Map<StretchKind, number>();
  stretches.forEach((st, k) => {
    const P = pieces[k]!;
    const tip = st.s0 === 0 ? 'start' : st.s1 === 1 ? 'end' : null;
    // a kind met more than once on a half (a squash's two rails, say) is numbered nose to tail
    const m = (seen.get(st.kind) ?? 0) + 1;
    seen.set(st.kind, m);
    const base = NAMES[st.kind] + (count.get(st.kind)! > 1 ? ` ${m}` : '');
    if (tip !== null && st.kind !== 'rail') {
      const name = st.kind === 'wall' ? 'tail edge' : base;
      faces.push({ name, ...st, across: true, surface: joinMirror(P, tip) });
    } else {
      faces.push({ name: `${base} +`, ...st, across: false, surface: P });
      faces.push({ name: `${base} -`, ...st, across: false, surface: mirrored(P) });
    }
  });
  return faces;
}
