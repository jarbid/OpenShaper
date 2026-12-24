// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A stored outline read exactly at any place along it (docs/design/core-design.md, 2.1, rules 2 and 3): its
 * smooth pieces, each the curve through its points, joined by true arcs.
 *
 * It is read on the plus side, from the stringer at the nose round to the stringer at the tail, by the length
 * run, as the rail ring is. Travelled that way the board is on the left: `(-ty, tx)` points into it, and a
 * positive curvature turns toward it. A round corner is positive, the crotch of a notch negative.
 */
import {
  arcLengthTable,
  DEFAULT_TOLERANCES,
  gaussLegendre,
  lengthAtParam,
  paramAtLength,
} from '@openshaper/geom';
import type { ClampedCurve } from '@openshaper/geom';
import { CURVES_LIMITS } from '../clean/budget';
import type { Stretch, StretchKind } from '../clean/faces';
import { breaksOf, planThrough, readerOf, turnsOf } from './curve';
import { placeOf, Refused } from './refuse';
import type { OutlineCurve, OutlinePart } from './types';

/** A place on the outline: where it is, which way it runs there (a unit vector) and its curvature, 1/cm. */
export interface PlanPoint {
  x: number;
  y: number;
  tx: number;
  ty: number;
  k: number;
}

export interface PlanSegment {
  readonly kind: StretchKind;
  /** Where it starts and ends, cm along the outline from the nose. */
  readonly l0: number;
  readonly l1: number;
  at(l: number, out: PlanPoint): void;
  /**
   * Visits places about `step` cm apart, among them both ends and every knot between: a spline's curvature may peak
   * there and nowhere near it.
   */
  walk(step: number, visit: (l: number, p: Readonly<PlanPoint>) => void): void;
}

export interface Plan {
  readonly segments: readonly PlanSegment[];
  /** The half outline's length, cm. */
  readonly length: number;
  /** The rail's pieces as they are stored, before their corners are rounded, nose to tail. */
  readonly rails: readonly ClampedCurve<2>[];
  at(l: number, out: PlanPoint): void;
}

export const planPoint = (): PlanPoint => ({ x: 0, y: 0, tx: 0, ty: 0, k: 0 });

/** A place on a piece, with how fast it runs over the piece's parameter. */
interface Frame extends PlanPoint {
  readonly v: number;
}

const cross = (a: Pick<PlanPoint, 'tx' | 'ty'>, b: Pick<PlanPoint, 'tx' | 'ty'>): number =>
  a.tx * b.ty - a.ty * b.tx;
/** The angle turned from one heading to another, to the left. */
const turnOf = (a: Pick<PlanPoint, 'tx' | 'ty'>, b: Pick<PlanPoint, 'tx' | 'ty'>): number =>
  Math.atan2(cross(a, b), a.tx * b.tx + a.ty * b.ty);

/** The outline's headings where it leaves the stringer at the nose and comes back to it at the tail. */
const OUT = { tx: 0, ty: 1 } as const;
const BACK = { tx: 0, ty: -1 } as const;

/** One smooth piece, and what is left of it between its corners' arcs: `[from, to]` of its parameter. */
interface Piece {
  readonly part: OutlinePart;
  readonly curve: ClampedCurve<2>;
  readonly at: (t: number) => Frame;
  /** How fast it runs over its parameter at t. */
  readonly speed: (t: number) => number;
  from: number;
  to: number;
}

function pieceOf(part: OutlinePart, curve: ClampedCurve<2>): Piece {
  const read = readerOf(curve);
  const d = new Float64Array(6);
  const at = (t: number): Frame => {
    read(t, d);
    const v = Math.hypot(d[2]!, d[3]!);
    return {
      x: d[0]!,
      y: d[1]!,
      tx: d[2]! / v,
      ty: d[3]! / v,
      k: (d[2]! * d[5]! - d[3]! * d[4]!) / v ** 3,
      v,
    };
  };
  const speed = (t: number): number => {
    read(t, d);
    return Math.hypot(d[2]!, d[3]!);
  };
  const [from, to] = curve.basis.domain;
  return { part, curve, at, speed, from, to };
}

/** A round corner: its circle, and which way it turns (1 toward the board, -1 away from it). */
interface Circle {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly turn: 1 | -1;
}

/** The circle of radius `r` that touches a piece at `p`, on the side it turns to. */
const circleAt = (p: PlanPoint, r: number, turn: 1 | -1): Circle => ({
  cx: p.x - turn * r * p.ty,
  cy: p.y + turn * r * p.tx,
  r,
  turn,
});

const { newtonMaxIter, constraint } = DEFAULT_TOLERANCES;

/**
 * Newton's method for the places where a corner's circle touches its pieces: `step` gives the moves (cm) and
 * how the places change. A place held at a piece's end while the step still points past it never settles, so a
 * circle that does not fit is `null`.
 */
function touch(
  pieces: readonly Piece[],
  start: number[],
  step: (at: number[]) => number[],
): number[] | null {
  const ends = pieces.map((p) => p.curve.basis.domain);
  const held = (at: number[]): number[] =>
    at.map((t, i) => Math.min(ends[i]![1], Math.max(ends[i]![0], t)));
  let at = held(start);
  for (let n = 0; n < newtonMaxIter; n++) {
    const move = step(at);
    if (!move.every(Number.isFinite)) return null;
    const to = at.map((t, i) => t - move[i]! / pieces[i]!.at(t).v);
    const next = held(to);
    const settled = move.every((m) => Math.abs(m) <= constraint);
    if (settled) return next.every((t, i) => Math.abs(t - to[i]!) <= constraint) ? next : null;
    at = next;
  }
  return null;
}

const noRoom = (x: number, r: number): Refused =>
  new Refused(
    'outline',
    `The corner ${placeOf(x)} has no room for a radius of ${r.toFixed(1)} cm. Make it smaller, or the corner sharper.`,
    x,
  );

const crowded = (x: number): Refused =>
  new Refused(
    'outline',
    `The corners ${placeOf(x)} leave nothing of the outline between them. Make a radius smaller.`,
    x,
  );
/** A corner that turns less than this is a slip of the hand on a smooth line, radians (3 degrees). */
const HARDLY = 0.05;
/** A corner whose arc would be shorter than a piece may be: it hardly turns, or its radius is too small. */
const tooShort = (x: number, angle: number): Refused =>
  new Refused(
    'outline',
    Math.abs(angle) < HARDLY
      ? `The corner ${placeOf(x)} is all but straight. Make it a smooth point.`
      : `The radius of the corner ${placeOf(x)} is too small. Make it at least ${(Math.ceil((100 * CURVES_LIMITS.piece) / Math.abs(angle)) / 10).toFixed(1)} mm.`,
    x,
  );

/** The corner between the end of `A` and the start of `B`, rounded to `r`: both are cut back to its circle. */
function roundCorner(A: Piece, B: Piece, r: number): Circle {
  const a = A.at(A.to);
  const b = B.at(B.from);
  const angle = turnOf(a, b);
  if (!(Math.abs(angle) * r >= CURVES_LIMITS.piece)) throw tooShort(a.x, angle);
  const turn = angle > 0 ? 1 : -1;
  const back = r * Math.tan(Math.abs(angle) / 2);
  const at = touch([A, B], [A.to - back / a.v, B.from + back / b.v], ([ta, tb]) => {
    const [p, q] = [A.at(ta!), B.at(tb!)];
    const [c, e] = [circleAt(p, r, turn), circleAt(q, r, turn)];
    // the two circles' centres run along their pieces' headings; they must meet
    const [dx, dy] = [c.cx - e.cx, c.cy - e.cy];
    const s = cross(p, q);
    return [
      (dx * q.ty - dy * q.tx) / (s * (1 - turn * r * p.k)),
      (dx * p.ty - dy * p.tx) / (s * (1 - turn * r * q.k)),
    ];
  });
  if (at === null) throw noRoom(a.x, r);
  A.to = at[0]!;
  B.from = at[1]!;
  return circleAt(A.at(A.to), r, turn);
}

/** The corner where `P` meets the stringer, at the nose or the tail, rounded to `r` by a circle centred on it. */
function roundTip(P: Piece, end: 'nose' | 'tail', r: number): Circle {
  const e = P.at(end === 'nose' ? P.from : P.to);
  const angle = end === 'nose' ? turnOf(OUT, e) : turnOf(e, BACK);
  if (!(Math.abs(angle) * r >= CURVES_LIMITS.piece)) throw tooShort(e.x, angle);
  const turn = angle > 0 ? 1 : -1;
  const back = (r * Math.tan(Math.abs(angle) / 2)) / e.v;
  const at = touch([P], [end === 'nose' ? P.from + back : P.to - back], ([t]) => {
    const p = P.at(t!);
    return [circleAt(p, r, turn).cy / (p.ty * (1 - turn * r * p.k))];
  });
  if (at === null) throw noRoom(e.x, r);
  if (end === 'nose') P.from = at[0]!;
  else P.to = at[0]!;
  return { ...circleAt(P.at(at[0]!), r, turn), cy: 0 };
}

/** Fewest steps over an arc or between two knots, however near they are. */
const LEAST_STEPS = 8;
const stepsOver = (length: number, step: number): number =>
  Math.max(LEAST_STEPS, Math.ceil(length / step));

/** The arc of `c` between two headings, starting at `l0`. */
function arcSegment(
  kind: StretchKind,
  c: Circle,
  from: Pick<PlanPoint, 'tx' | 'ty'>,
  to: Pick<PlanPoint, 'tx' | 'ty'>,
  l0: number,
): PlanSegment {
  let angle = turnOf(from, to) * c.turn;
  if (angle < 0) angle += 2 * Math.PI;
  const l1 = l0 + angle * c.r;
  const heading = Math.atan2(from.ty, from.tx);
  const at = (l: number, out: PlanPoint): void => {
    const a = heading + (c.turn * (l - l0)) / c.r;
    out.tx = Math.cos(a);
    out.ty = Math.sin(a);
    out.x = c.cx + c.turn * c.r * out.ty;
    out.y = c.cy - c.turn * c.r * out.tx;
    out.k = c.turn / c.r;
  };
  return {
    kind,
    l0,
    l1,
    at,
    walk(step, visit) {
      const p = planPoint();
      const n = stepsOver(l1 - l0, step);
      for (let i = 0; i <= n; i++) {
        const l = i === n ? l1 : l0 + ((l1 - l0) * i) / n;
        at(l, p);
        visit(l, p);
      }
    },
  };
}

const KIND: Record<OutlinePart, StretchKind> = { tail: 'wall', rail: 'rail', nose: 'nose' };
/** Gauss points for the length of a step between two knots, where the speed is smooth. */
const STEP = gaussLegendre(3);

/** What is left of a piece, starting at `l0`. */
function pieceSegment(P: Piece, l0: number): PlanSegment {
  const table = arcLengthTable(P.curve);
  const s0 = lengthAtParam(P.curve, table, P.from);
  const s1 = lengthAtParam(P.curve, table, P.to);
  const l1 = l0 + s1 - s0;
  const put = (f: Frame, out: PlanPoint): void => {
    out.x = f.x;
    out.y = f.y;
    out.tx = f.tx;
    out.ty = f.ty;
    out.k = f.k;
  };
  return {
    kind: KIND[P.part],
    l0,
    l1,
    at(l, out) {
      const t = l <= l0 ? P.from : l >= l1 ? P.to : paramAtLength(P.curve, table, s0 + l - l0);
      put(P.at(Math.min(P.to, Math.max(P.from, t))), out);
    },
    walk(step, visit) {
      visit(l0, P.at(P.from));
      let [a, l] = [P.from, l0];
      for (const b of [...breaksOf(P.curve.basis).filter((t) => t > P.from && t < P.to), P.to]) {
        const end = b === P.to ? l1 : l0 + lengthAtParam(P.curve, table, b) - s0;
        const n = stepsOver(end - l, step);
        const half = (b - a) / (2 * n);
        for (let i = 1; i < n; i++) {
          const mid = a + (2 * i - 1) * half;
          for (let q = 0; q < STEP.nodes.length; q++)
            l += half * STEP.weights[q]! * P.speed(mid + half * STEP.nodes[q]!);
          visit(l, P.at(a + 2 * i * half));
        }
        visit(end, P.at(b));
        [a, l] = [b, end];
      }
    },
  };
}

/** Refuses a piece that leaves the board's half, or runs past its tail or nose, between its corners. */
function checkPiece(P: Piece, length: number, squareTips: readonly [boolean, boolean]): void {
  const turns = (axis: 0 | 1): number[] =>
    turnsOf(P.curve, axis).filter((t) => t > P.from && t < P.to);
  const ends = [P.from, P.to].filter((_, i) => !squareTips[i]);
  for (const t of [...ends, ...turns(1)]) {
    const { x, y } = P.at(t);
    if (!(y > 0))
      throw new Refused('outline', `The outline crosses the stringer ${placeOf(x)}.`, x);
  }
  for (const t of [P.from, P.to, ...turns(0)]) {
    const { x } = P.at(t);
    if (!(x >= -CURVES_LIMITS.past && x <= length + CURVES_LIMITS.past))
      throw new Refused(
        'outline',
        `The outline runs past the ${x < 0 ? 'tail' : 'nose'} of the board. Move its points in, or make the board longer.`,
        x,
      );
  }
}

/** A smooth piece of the outline as it is stored, its corners not rounded. */
export interface OutlinePiece {
  readonly part: OutlinePart;
  /** Nose to tail, over the length of the chords between its points: each point is one of its knots, or an end. */
  readonly curve: ClampedCurve<2>;
  /** The stored points it runs from and to: the first is the one nearer the nose, and has the higher number. */
  readonly from: number;
  readonly to: number;
}

/** The pieces of an outline between its corners, nose to tail. */
export function piecesOf({ points, parts }: OutlineCurve, length: number): OutlinePiece[] {
  const last = points.length - 1;
  const cuts = [last];
  for (let i = last - 1; i > 0; i--) if (points[i]!.corner !== undefined) cuts.push(i);
  cuts.push(0);
  return [...parts].reverse().map((part, k) => {
    const [from, to] = [cuts[k]!, cuts[k + 1]!];
    const through = points.slice(to, from + 1).reverse();
    const square = (i: number): boolean =>
      (i === 0 || i === last) && points[i]!.corner === undefined;
    const curve = planThrough(
      through.map((p) => [p.at * length, p.out] as const),
      [square(from), square(to)],
    );
    return { part, curve, from, to };
  });
}

/** The outline of a board of this length. Its points are taken to be in order and on the stringer at both ends (validate.ts). */
export function planOf(outline: OutlineCurve, length: number): Plan {
  // stored tail to nose, travelled nose to tail
  const points = [...outline.points].reverse();
  const last = points.length - 1;
  const cuts = [0];
  for (let i = 1; i < last; i++) if (points[i]!.corner !== undefined) cuts.push(i);
  const [nose, tail] = [points[0]!.corner, points[last]!.corner];
  const pieces = piecesOf(outline, length).map(({ part, curve }) => pieceOf(part, curve));
  const [head, end] = [pieces[0]!, pieces[pieces.length - 1]!];
  const noseCircle = nose === undefined ? null : roundTip(head, 'nose', nose);
  const circles = pieces
    .slice(1)
    .map((B, i) => roundCorner(pieces[i]!, B, points[cuts[i + 1]!]!.corner!));
  const tailCircle = tail === undefined ? null : roundTip(end, 'tail', tail);

  const segments: PlanSegment[] = [];
  const from = (): number => segments[segments.length - 1]?.l1 ?? 0;
  const add = (q: PlanSegment, short: (x: number) => Refused): void => {
    const p = planPoint();
    q.at(q.l0, p);
    if (!(q.l1 - q.l0 >= CURVES_LIMITS.piece)) throw short(p.x);
    segments.push(q);
  };
  const kindOf = (c: Circle): StretchKind => (c.turn > 0 ? 'corner' : 'crotch');
  const round = (
    kind: StretchKind,
    c: Circle,
    ...headings: readonly [Pick<PlanPoint, 'tx' | 'ty'>, Pick<PlanPoint, 'tx' | 'ty'>]
  ): void => {
    const q = arcSegment(kind, c, ...headings, from());
    add(q, (x) => tooShort(x, (q.l1 - q.l0) / c.r));
  };
  if (noseCircle) round('nose', noseCircle, OUT, head.at(head.from));
  pieces.forEach((P, i) => {
    if (!(P.to > P.from)) throw crowded(P.at(P.from).x);
    checkPiece(P, length, [i === 0 && !noseCircle, i === pieces.length - 1 && !tailCircle]);
    add(pieceSegment(P, from()), crowded);
    const [c, next] = [circles[i], pieces[i + 1]];
    if (c && next) round(kindOf(c), c, P.at(P.to), next.at(next.from));
  });
  if (tailCircle) round(kindOf(tailCircle), tailCircle, end.at(end.to), BACK);

  const total = from();
  return {
    segments,
    length: total,
    rails: pieces.filter((P) => P.part === 'rail').map((P) => P.curve),
    at(l, out) {
      let i = 0;
      while (i + 1 < segments.length && l >= segments[i]!.l1) i++;
      segments[i]!.at(l, out);
      // on the stringer to the last bit, and square across it: the mirrored half shares that point
      if (l <= 0 || l >= total) {
        out.y = 0;
        out.tx = 0;
        out.ty = l <= 0 ? 1 : -1;
      }
    },
  };
}

/** How far from the tail the outline is at the share s of its half, cm. */
export function xAt(plan: Plan, s: number): number {
  const p = planPoint();
  plan.at(s * plan.length, p);
  return p.x;
}

/** The plan's stretches as shares of its length, neighbours of one kind made one: what the ring's faces are cut at. */
export function stretchesOf(plan: Plan): Stretch[] {
  const out: Stretch[] = [];
  for (const q of plan.segments) {
    const s1 = q.l1 === plan.length ? 1 : q.l1 / plan.length;
    const last = out[out.length - 1];
    if (last?.kind === q.kind) out[out.length - 1] = { ...last, s1 };
    else out.push({ kind: q.kind, s0: q.l0 / plan.length, s1 });
  }
  return out;
}
