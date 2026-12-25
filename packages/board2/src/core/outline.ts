// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A stored outline read exactly at any place along it (docs/design/core-design.md, 2.1, rules 2 and 3): its
 * smooth pieces, each the curve through its points, joined by true arcs.
 *
 * It is read on the plus side, from the stringer at the nose round to the stringer at the tail, by the length
 * run, as the rail ring is. Travelled that way the board is on the left: `(-ty, tx)` points into it, and a
 * positive curvature turns toward it. A round corner is positive, the crotch of a notch negative.
 *
 * Two different sides (core-two-sides.md, 3.1) are read like that each by itself, the right one as its mirror, so that
 * y points outward on both. Only where they meet on the stringer are they worked out together.
 */
import {
  arcLengthTable,
  createScratch,
  curveEvalInto,
  DEFAULT_TOLERANCES,
  gaussLegendre,
  lengthAtParam,
  makeCurve,
  paramAtLength,
} from '@openshaper/geom';
import type { ClampedCurve } from '@openshaper/geom';
import { CURVES_LIMITS } from '../clean/budget';
import type { Stretch, StretchKind } from '../clean/faces';
import {
  breaksOf,
  chordsTo,
  curvesThrough,
  planCurve,
  planThrough,
  readerOf,
  turnsOf,
} from './curve';
import { SAME, slopesBetween, TURNED } from './meeting';
import type { AtEnds, Bends, Sign } from './meeting';
import { onSide, placeOf, Refused } from './refuse';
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

type Heading = Readonly<Pick<PlanPoint, 'tx' | 'ty'>>;
const cross = (a: Heading, b: Heading): number => a.tx * b.ty - a.ty * b.tx;
/** The angle turned from one heading to another, to the left. */
const turnOf = (a: Heading, b: Heading): number =>
  Math.atan2(cross(a, b), a.tx * b.tx + a.ty * b.ty);

/** The outline's headings where it leaves the stringer at the nose and comes back to it at the tail, on equal sides. */
const OUT: Heading = { tx: 0, ty: 1 };
const BACK: Heading = { tx: 0, ty: -1 };

/** One smooth piece, and what is left of it between its corners' arcs: `[from, to]` of its parameter. */
interface Piece {
  readonly part: OutlinePart;
  readonly curve: ClampedCurve<2>;
  readonly at: (t: number) => Frame;
  /** How fast it runs over its parameter at t. */
  readonly speed: (t: number) => number;
  readonly domain: readonly [number, number];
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
  const { domain } = curve.basis;
  return { part, curve, at, speed, domain, from: domain[0], to: domain[1] };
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
  pieces: readonly Pick<Piece, 'at' | 'domain'>[],
  start: number[],
  step: (at: number[]) => number[],
): number[] | null {
  const ends = pieces.map((p) => p.domain);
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

/** One of the two arms of a corner: as much of a piece as it takes to round it. */
type Arm = Pick<Piece, 'at' | 'domain' | 'from' | 'to'>;

/** The corner between the end of `A` and the start of `B`, rounded to `r`: both are cut back to its circle. */
function roundCorner(A: Arm, B: Arm, r: number): Circle {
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

/** How the outline meets the stringer at the nose or the tail: its corner's arc there, if it has one, and its heading. */
interface Tip {
  readonly circle: Circle | null;
  readonly heading: Heading;
}

/** A piece of the other side as the outline runs on into it over the stringer: from the left, and the other way along. */
const seenOver = (P: Arm): Arm => ({
  at(t) {
    const p = P.at(-t);
    return { ...p, y: -p.y, tx: -p.tx };
  },
  domain: [-P.domain[1], -P.domain[0]],
  from: -P.to,
  to: -P.from,
});

/** Where two different sides meet on the stringer, as each of them has it. A corner there is one arc, on both sides of it. */
function sharedTip(
  left: Piece,
  right: Piece,
  end: 'nose' | 'tail',
  corner: number | undefined,
): [Tip, Tip] {
  const nose = end === 'nose';
  let circle: Circle | null = null;
  let heading: Heading = left.at(nose ? left.from : left.to);
  if (corner !== undefined) {
    const over = seenOver(right);
    circle = nose ? roundCorner(over, left, corner) : roundCorner(left, over, corner);
    if (nose) right.from = -over.to;
    else right.to = -over.from;
    // where the arc goes over the stringer
    const tx = (circle.turn * circle.cy) / circle.r;
    heading = { tx, ty: (nose ? 1 : -1) * Math.sqrt(1 - tx * tx) };
  }
  const { tx, ty } = heading;
  if (!(Math.abs(tx) < Math.abs(ty)))
    throw new Refused(
      'outline',
      `The outline crosses the stringer too flat at the ${end}. Turn its end more square to the stringer.`,
      left.at(nose ? left.from : left.to).x,
    );
  return [
    { circle, heading: { tx, ty } },
    { circle: circle && { ...circle, cy: -circle.cy }, heading: { tx: -tx, ty } },
  ];
}

/** Fewest steps over an arc or between two knots, however near they are. */
const LEAST_STEPS = 8;
const stepsOver = (length: number, step: number): number =>
  Math.max(LEAST_STEPS, Math.ceil(length / step));

/** The arc of `c` between two headings, starting at `l0`. */
function arcSegment(
  kind: StretchKind,
  c: Circle,
  from: Heading,
  to: Heading,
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

/** A piece's points, nose to tail, and whether it runs smoothly over the stringer at its start and at its end. */
interface Run extends Omit<OutlinePiece, 'curve'> {
  readonly points: readonly (readonly [x: number, y: number])[];
  readonly over: readonly [boolean, boolean];
}

function runsOf({ points, parts }: OutlineCurve, length: number): Run[] {
  const last = points.length - 1;
  const cuts = [last];
  for (let i = last - 1; i > 0; i--) if (points[i]!.corner !== undefined) cuts.push(i);
  cuts.push(0);
  const over = (i: number): boolean => (i === 0 || i === last) && points[i]!.corner === undefined;
  return [...parts].reverse().map((part, k) => {
    const [from, to] = [cuts[k]!, cuts[k + 1]!];
    const through = points.slice(to, from + 1).reverse();
    return {
      part,
      from,
      to,
      points: through.map((p) => [p.at * length, p.out]),
      over: [over(from), over(to)],
    };
  });
}

/** The pieces of an outline between its corners, nose to tail. */
export const piecesOf = (outline: OutlineCurve, length: number): OutlinePiece[] =>
  runsOf(outline, length).map(({ points, over, ...run }) => ({
    ...run,
    curve: planThrough(points, over),
  }));

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 2 });

/**
 * The pieces of two different sides. Where both run smoothly over the stringer they do so as one line, with one slope
 * and one curvature (meeting.ts): at a slant, if they differ.
 */
export function piecesOfTwo(
  sides: readonly [OutlineCurve, OutlineCurve],
  length: number,
): [OutlinePiece[], OutlinePiece[]] {
  const halves = sides.map((o) => {
    const runs = runsOf(o, length);
    const splines = runs.map(({ points, over }) =>
      curvesThrough(chordsTo(points), [over[0] ? 'level' : 'free', over[1] ? 'level' : 'free']),
    );
    const last = runs.length - 1;
    /** The controls of piece k with these values at its points, and these slopes at the half's two ends. */
    const solve = (k: number, values: readonly number[], [nose, tail]: AtEnds): Float64Array =>
      splines[k]!.solve(values, [k === 0 ? nose : 0, k === last ? tail : 0]);
    /** The second derivatives at the half's two ends. */
    const bent = (axis: 0 | 1 | null, slopes: AtEnds): AtEnds => {
      const at = (k: number, end: 0 | 1): number => {
        const values = runs[k]!.points.map((p) => (axis === null ? 0 : p[axis]));
        const { basis } = splines[k]!;
        const d = new Float64Array(3);
        const c = makeCurve({ dim: 1, basis, points: solve(k, values, slopes) });
        curveEvalInto(c, basis.domain[end], 2, d, 0, SCRATCH);
        return d[2]!;
      };
      return [at(0, 0), at(last, 1)];
    };
    return { runs, splines, solve, bent };
  });
  const [left, right] = halves as [(typeof halves)[0], (typeof halves)[0]];
  const units = ({ bent }: typeof left): Bends => [bent(null, [1, 0]), bent(null, [0, 1])];
  const open = [left.runs[0]!.over[0], left.runs[left.runs.length - 1]!.over[1]] as const;
  const between = slopesBetween(units(left), units(right), open);
  /** The slopes of the one coordinate over the stringer, for the left and for the right. */
  const slopes = (axis: 0 | 1, sign: Sign): readonly [AtEnds, AtEnds] => {
    const [nose, tail] = between(left.bent(axis, [0, 0]), right.bent(axis, [0, 0]), sign);
    return [
      [nose, tail],
      [sign * nose, sign * tail],
    ];
  };
  const [x, y] = [slopes(0, SAME), slopes(1, TURNED)];
  const pieces = ({ runs, splines, solve }: typeof left, side: 0 | 1): OutlinePiece[] =>
    runs.map(({ points, over: _, ...run }, k) => {
      const controls = (axis: 0 | 1, at: AtEnds): Float64Array =>
        solve(
          k,
          points.map((p) => p[axis]),
          at,
        );
      return {
        ...run,
        curve: planCurve(splines[k]!.basis, controls(0, x[side]), controls(1, y[side])),
      };
    });
  return [pieces(left, 0), pieces(right, 1)];
}

/** Rounds the corners between a side's pieces, nose to tail, by the radii of its points. */
const roundInner = (
  pieces: readonly Piece[],
  stored: readonly OutlinePiece[],
  { points }: OutlineCurve,
): Circle[] =>
  pieces.slice(1).map((B, i) => roundCorner(pieces[i]!, B, points[stored[i]!.to]!.corner!));

/** The outline of a board of this length. Its points are taken to be in order and on the stringer at both ends (validate.ts). */
export function planOf(outline: OutlineCurve, length: number): Plan {
  const { points } = outline;
  const stored = piecesOf(outline, length);
  const pieces = stored.map(({ part, curve }) => pieceOf(part, curve));
  const tip = (P: Piece, end: 'nose' | 'tail', corner: number | undefined): Tip => ({
    circle: corner === undefined ? null : roundTip(P, end, corner),
    heading: end === 'nose' ? OUT : BACK,
  });
  const nose = tip(pieces[0]!, 'nose', points[points.length - 1]!.corner);
  const circles = roundInner(pieces, stored, outline);
  const tail = tip(pieces[pieces.length - 1]!, 'tail', points[0]!.corner);
  return planFrom(pieces, circles, [nose, tail], length);
}

/**
 * The outlines of two different sides, left and right, the right one as its mirror. They are taken to start and end on
 * the same two points of the stringer, with the same radius (validate.ts).
 */
export function plansOf(
  sides: readonly [OutlineCurve, OutlineCurve],
  length: number,
): [Plan, Plan] {
  const [{ points }] = sides;
  const stored = piecesOfTwo(sides, length);
  const [left, right] = stored.map((side) =>
    side.map(({ part, curve }) => pieceOf(part, curve)),
  ) as [Piece[], Piece[]];
  const noses = sharedTip(left[0]!, right[0]!, 'nose', points[points.length - 1]!.corner);
  const circles = [
    onSide('left', () => roundInner(left, stored[0], sides[0])),
    onSide('right', () => roundInner(right, stored[1], sides[1])),
  ] as const;
  const tails = sharedTip(
    left[left.length - 1]!,
    right[right.length - 1]!,
    'tail',
    points[0]!.corner,
  );
  return [
    onSide('left', () => planFrom(left, circles[0], [noses[0], tails[0]], length)),
    onSide('right', () => planFrom(right, circles[1], [noses[1], tails[1]], length)),
  ];
}

/** Pieces cut back to the circles of their corners as one outline: `circles` between them, and the `tips` at its ends. */
function planFrom(
  pieces: readonly Piece[],
  circles: readonly Circle[],
  [nose, tail]: readonly [Tip, Tip],
  length: number,
): Plan {
  const [head, end] = [pieces[0]!, pieces[pieces.length - 1]!];
  const segments: PlanSegment[] = [];
  const from = (): number => segments[segments.length - 1]?.l1 ?? 0;
  const add = (q: PlanSegment, short: (x: number) => Refused): void => {
    const p = planPoint();
    q.at(q.l0, p);
    if (!(q.l1 - q.l0 >= CURVES_LIMITS.piece)) throw short(p.x);
    segments.push(q);
  };
  const kindOf = (c: Circle): StretchKind => (c.turn > 0 ? 'corner' : 'crotch');
  const round = (kind: StretchKind, c: Circle, ...headings: readonly [Heading, Heading]): void => {
    const q = arcSegment(kind, c, ...headings, from());
    add(q, (x) => tooShort(x, (q.l1 - q.l0) / c.r));
  };
  if (nose.circle) round('nose', nose.circle, nose.heading, head.at(head.from));
  pieces.forEach((P, i) => {
    if (!(P.to > P.from)) throw crowded(P.at(P.from).x);
    checkPiece(P, length, [i === 0 && !nose.circle, i === pieces.length - 1 && !tail.circle]);
    add(pieceSegment(P, from()), crowded);
    const [c, next] = [circles[i], pieces[i + 1]];
    if (c && next) round(kindOf(c), c, P.at(P.to), next.at(next.from));
  });
  if (tail.circle) round(kindOf(tail.circle), tail.circle, end.at(end.to), tail.heading);

  const total = from();
  return {
    segments,
    length: total,
    rails: pieces.filter((P) => P.part === 'rail').map((P) => P.curve),
    at(l, out) {
      let i = 0;
      while (i + 1 < segments.length && l >= segments[i]!.l1) i++;
      segments[i]!.at(l, out);
      // on the stringer to the last bit, with the heading of both sides there: they share that point
      if (l <= 0 || l >= total) {
        const { heading } = l <= 0 ? nose : tail;
        out.y = 0;
        out.tx = heading.tx;
        out.ty = heading.ty;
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
