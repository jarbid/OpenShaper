// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A stored outline as an editor reads it: the line to draw, how wide the board is at a place, where a pointer is on it,
 * and how it bends. All of it is read off the curves the surface is made from (`outline.ts`), so a drawing is of the board
 * and of nothing like it. Unlike a build it answers for an outline that cannot be built, which a hand may pass through.
 */
import { breaksOf, chordsTo, readerOf, turnsOf } from './curve';
import { piecesOf, planOf, type OutlinePiece } from './outline';
import { Refused } from './refuse';
import type { CurvePoint, OutlineCurve } from './types';

/** A place on the outline, cm. */
export interface LinePoint {
  readonly x: number;
  readonly y: number;
}

/** A place on the outline between two of its stored points. */
export interface OutlineSpot {
  /** The stored point before it, on the tail's side. */
  readonly after: number;
  /** Its share of the length, and how far out it is, cm. */
  readonly at: number;
  readonly out: number;
}

/** A place on the rail, which way is out from the board there, and how it bends (1/cm, plus round the board). */
export interface BendPoint extends LinePoint {
  readonly nx: number;
  readonly ny: number;
  readonly k: number;
}

export interface OutlineReader {
  /** The widest place of the rail: its share of the length, and how far out it is. */
  readonly widest: CurvePoint;
  /** How far out the rail is at a share of the length, or 0 where there is none. */
  outAt(at: number): number;
  /** The place nearest to (x, y), and how far off it is, cm. */
  nearest(x: number, y: number): { readonly spot: OutlineSpot; readonly off: number };
  /** The place a share of the way from stored point `i` to the next one toward the nose. */
  between(i: number, share: number): OutlineSpot;
  /** One side from nose to tail in steps of about `step` cm, its corners rounded where they can be. */
  line(step: number): readonly LinePoint[];
  /** The rail's smooth pieces, each in steps of about `step` cm. */
  bends(step: number): readonly (readonly BendPoint[])[];
}

/** Looks between two points of the outline: enough that the line between two looks passes for the curve in a search. */
const LOOKS = 16;
/** Halvings of such a look: past the last digit. */
const HALVINGS = 50;

/** The places a piece is looked at, its own points `ks` among them. */
function looksOf(ks: readonly number[]): number[] {
  const out = [ks[0]!];
  for (let i = 1; i < ks.length; i++)
    for (let n = 1; n <= LOOKS; n++) out.push(ks[i - 1]! + ((ks[i]! - ks[i - 1]!) * n) / LOOKS);
  return out;
}

export function readOutline(outline: OutlineCurve, length: number): OutlineReader {
  const pieces = piecesOf(outline, length).map((piece: OutlinePiece) => {
    const read = readerOf(piece.curve);
    const d = new Float64Array(6);
    const at = (t: number): LinePoint => (read(t, d), { x: d[0]!, y: d[1]! });
    /** Where each of its stored points is on it, the one nearest the nose first. */
    const own = chordsTo(
      outline.points
        .slice(piece.to, piece.from + 1)
        .reverse()
        .map((p) => [p.at * length, p.out] as const),
    );
    return { ...piece, own, looks: looksOf(own), at, read };
  });
  type Piece = (typeof pieces)[number];
  const rails = pieces.filter((p) => p.part === 'rail');

  const spotOf = (piece: Piece, t: number): OutlineSpot => {
    let k = 1;
    while (k < piece.own.length - 1 && t > piece.own[k]!) k++;
    const { x, y } = piece.at(t);
    return { after: piece.from - k, at: x / length, out: y };
  };

  let widest: CurvePoint | null = null;
  return {
    get widest() {
      if (widest) return widest;
      let best = { x: 0, y: 0 };
      for (const { curve, at } of rails)
        for (const t of [...breaksOf(curve.basis), ...turnsOf(curve, 1)]) {
          const p = at(t);
          if (p.y > best.y) best = p;
        }
      return (widest = [best.x / length, best.y]);
    },
    outAt(share) {
      const x = share * length;
      let out = 0;
      for (const { looks, at } of rails) {
        for (let i = 1; i < looks.length; i++) {
          let [a, b] = [looks[i - 1]!, looks[i]!];
          const rises = at(b).x > at(a).x;
          if (at(a).x > x === at(b).x > x) continue;
          for (let n = 0; n < HALVINGS; n++) {
            const mid = (a + b) / 2;
            if (at(mid).x > x === rises) b = mid;
            else a = mid;
          }
          out = Math.max(out, at(a).y);
        }
      }
      return out;
    },
    nearest(x, y) {
      let best = { piece: pieces[0]!, t: 0, off: Infinity };
      for (const piece of pieces) {
        const { looks } = piece;
        for (let i = 1; i < looks.length; i++) {
          const [a, b] = [piece.at(looks[i - 1]!), piece.at(looks[i]!)];
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const share = Math.min(
            1,
            Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)),
          );
          const off = Math.hypot(a.x + share * dx - x, a.y + share * dy - y);
          if (off < best.off)
            best = { piece, t: looks[i - 1]! + share * (looks[i]! - looks[i - 1]!), off };
        }
      }
      return { spot: spotOf(best.piece, best.t), off: best.off };
    },
    between(i, share) {
      const piece = pieces.find((p) => i >= p.to && i < p.from)!;
      const k = piece.from - i;
      const [nose, tail] = [piece.own[k - 1]!, piece.own[k]!];
      return spotOf(piece, tail + share * (nose - tail));
    },
    line(step) {
      const out: LinePoint[] = [];
      try {
        for (const q of planOf(outline, length).segments)
          q.walk(step, (_, p) => void out.push({ x: p.x, y: p.y }));
        return out;
      } catch (e) {
        if (!(e instanceof Refused)) throw e;
        // a corner with no room for its radius: the pieces as they meet
        return pieces.flatMap(({ looks, at }) => looks.map(at));
      }
    },
    bends(step) {
      return rails.map(({ curve, read }) => {
        const [from, to] = curve.basis.domain;
        const n = Math.max(2, Math.ceil((to - from) / step));
        const d = new Float64Array(6);
        return Array.from({ length: n + 1 }, (_, i) => {
          read(from + ((to - from) * i) / n, d);
          const v = Math.hypot(d[2]!, d[3]!);
          return {
            x: d[0]!,
            y: d[1]!,
            nx: d[3]! / v,
            ny: -d[2]! / v,
            k: (d[2]! * d[5]! - d[3]! * d[4]!) / v ** 3,
          };
        });
      });
    },
  };
}
