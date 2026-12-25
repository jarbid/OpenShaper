// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail ring as the shaper's faces: rails, tail edge, corner fillets, nose fillet. The ring is one smooth
 * surface round the outline; its faces are exact pieces of it, cut at the outline's own joints. A piece that
 * holds a tip and is not rail is one face across the stringer, joined with the other side's.
 */
import { clampedBasis, splitSurface, surfaceFromHomogeneous } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { mirrored } from './chain';

/** What a stretch of the outline is, by the loop's own labels. */
export type StretchKind = 'nose' | 'rail' | 'corner' | 'wall' | 'crotch';

/** A stretch of a half outline between two of the loop's joints: s in [s0, s1]. */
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
  /** Whether the face runs across the stringer. Then its stretch is the left side's. */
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
 * A piece of the left half that ends on the stringer, joined over it with the right half's: with its own mirror, or with
 * the mirror of `right`. `end` says which of its u ends lies there. The right piece's u is reflected about that end and
 * runs on past it, `scale` times as fast, so that a cm along the outline is the same on both. The two have a triple knot
 * between them, whose controls are the left's.
 */
export function joinMirror(
  P: NurbsSurface,
  end: 'start' | 'end',
  right: NurbsSurface = P,
  scale = 1,
): NurbsSurface {
  if (P.rational || right.rational) throw new Error('joinMirror: polynomial pieces only');
  const p = P.u.degree;
  if (p !== 3) throw new Error('joinMirror: cubic in u only');
  const M = mirrored(right);
  const nv = P.v.count;
  const c = P.u.domain[end === 'start' ? 0 : 1];
  const over = (k: number): number => (1 + scale) * c - scale * k;
  const inner = (S: NurbsSurface): number[] => Array.from(S.u.knots).slice(p + 1, -(p + 1));
  const past = inner(M).map(over).reverse();
  const row = (S: NurbsSurface, i: number): number[] =>
    Array.prototype.slice.call(S.cw, i * nv * 4, (i + 1) * nv * 4) as number[];
  let knots: number[];
  const rows: number[][] = [];
  if (end === 'start') {
    const [a, b] = [over(M.u.domain[1]), P.u.domain[1]];
    knots = [...Array<number>(p + 1).fill(a), ...past, c, c, c, ...inner(P)];
    knots.push(...Array<number>(p + 1).fill(b));
    for (let i = M.u.count - 1; i >= 1; i--) rows.push(row(M, i));
    for (let i = 0; i < P.u.count; i++) rows.push(row(P, i));
  } else {
    const [a, b] = [P.u.domain[0], over(M.u.domain[0])];
    knots = [...Array<number>(p + 1).fill(a), ...inner(P), c, c, c, ...past];
    knots.push(...Array<number>(p + 1).fill(b));
    for (let i = 0; i < P.u.count; i++) rows.push(row(P, i));
    for (let i = M.u.count - 2; i >= 0; i--) rows.push(row(M, i));
  }
  return surfaceFromHomogeneous({
    u: clampedBasis(p, knots),
    v: P.v,
    cw: Float64Array.from(rows.flat()),
  });
}

/** The right half of the ring where it is not the left's mirror, with its y outward. */
export interface RightRing {
  readonly band: NurbsSurface;
  readonly stretches: readonly Stretch[];
  /** How long its outline is, as a share of the left's. */
  readonly length: number;
}

/** A stretch's own piece of a half of the ring. */
interface Piece extends Stretch {
  readonly name: string;
  readonly surface: NurbsSurface;
  /** Which of its ends lies on the stringer, if it may be joined there with the other half's. */
  readonly tip: 'start' | 'end' | null;
}

/** `band` cut in u at the stretches' joints. */
function piecesOf(band: NurbsSurface, stretches: readonly Stretch[]): Piece[] {
  const count = new Map<StretchKind, number>();
  for (const st of stretches) count.set(st.kind, (count.get(st.kind) ?? 0) + 1);
  const seen = new Map<StretchKind, number>();
  let rest = band;
  return stretches.map((st, k) => {
    let surface = rest;
    if (k < stretches.length - 1) [surface, rest] = splitSurface(rest, 'u', st.s1);
    const tip = st.kind === 'rail' ? null : st.s0 === 0 ? 'start' : st.s1 === 1 ? 'end' : null;
    // a kind met more than once on a half (a squash's two rails, say) is numbered nose to tail
    const m = (seen.get(st.kind) ?? 0) + 1;
    seen.set(st.kind, m);
    const base = NAMES[st.kind] + (count.get(st.kind)! > 1 ? ` ${m}` : '');
    const name = tip !== null && st.kind === 'wall' ? 'tail edge' : base;
    return { ...st, name, surface, tip };
  });
}

/**
 * The ring's faces: `band` cut in u at the stretches' joints, and the right half's in the same way. A stretch that holds
 * a tip (s = 0 or 1) and is not rail is one face across the stringer ({@link joinMirror}), if it is of the same kind on
 * both sides; every other stretch is a face of its own on each side.
 */
export function ringFaces(
  band: NurbsSurface,
  stretches: readonly Stretch[],
  right?: RightRing,
): RingFace[] {
  const left = piecesOf(band, stretches);
  const other = right ? piecesOf(right.band, right.stretches) : left;
  const meets = (P: Piece, all: readonly Piece[]): Piece | undefined =>
    P.tip === null ? undefined : all.find((q) => q.tip === P.tip && q.kind === P.kind);
  const minus = ({ tip: _, name, surface, ...st }: Piece): RingFace => ({
    name: `${name} -`,
    ...st,
    across: false,
    surface: mirrored(surface),
  });
  const faces: RingFace[] = [];
  for (const P of left) {
    const { tip, name, surface, ...st } = P;
    const over = meets(P, other);
    if (over)
      faces.push({
        name,
        ...st,
        across: true,
        surface: joinMirror(surface, tip!, over.surface, right?.length),
      });
    else {
      faces.push({ name: `${name} +`, ...st, across: false, surface });
      if (!right) faces.push(minus(P));
    }
  }
  if (right) faces.push(...other.filter((P) => !meets(P, left)).map(minus));
  return faces;
}
