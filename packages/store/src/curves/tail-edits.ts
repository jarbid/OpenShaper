// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The usual tails of a board of curves (docs/design/core-design.md 5, "The tail"). A tail is what is cut into the end of the
 * rail. The rail up to a foot from the end is the board's own, and so is its width there; from that place on it carries on
 * the way it bends. A chosen tail has a point at that place, so what is behind it has no say in the next choice, and one
 * choice after another is the same as the last alone. A board that was never given a usual tail may have no point there, and
 * its first choice reads the rail as the tail there was had bent it.
 *
 * A swallow and a fish come with the usual edge of a cut (`notch-numbers.ts`); no other tail has one.
 */
import type { CurvesBoard, OutlinePoint } from '@openshaper/board2/core';
import { TAIL_CHOICES, type TailPresetId } from './tail-choices';
import type { CurveReader } from './edits';
import { findPair, FOUND } from './find';
import { usualNotch } from './notch-numbers';
import { FROM_END } from './outline-numbers';
import { evenRail } from './rail-bends';
import {
  BAT_DEPTH,
  BAT_NOTCH,
  BAT_RADIUS,
  BAT_RADIUS_SHARE,
  CHEEK_HOLLOW,
  CHEEK_ROUND,
  CROTCH_RADIUS,
  DIAMOND_POINT,
  FISH_CHEEK,
  HALF_MOON_DEEP,
  MOON,
  MOON_CHEEK,
  OWN_CUT_OFF,
  PIN_BLUNT,
  ROUNDED_PIN,
  SAME_BLOCK,
  SAME_CUT,
  SQUARE_BELOW,
  SQUASH_RADIUS,
  STRAIGHT,
  SWALLOW_DEPTH,
  TIP_CLEAR,
  TIP_RADIUS,
} from './tail-numbers';
import { railStart, readWings, setWings, withoutWings } from './wing-edits';

/** A stored point this near the place a foot from the end, cm, gives way to one at it. */
const CLEAR = 12;
/** The longest way from there to the next stored point, cm. On a longer one the tail's own points had a say in the rail. */
const REACH = 40;

/** The rail a foot from the end, seen walking to the tail: how far out it is, its heading in (radians) and its bend, 1/cm. */
interface Foot {
  readonly out: number;
  readonly heading: number;
  readonly bend: number;
  /** The stored points ahead of it, which a tail leaves alone. */
  readonly ahead: readonly OutlinePoint[];
}

/** Null where the board has no rail there. */
function footOf({ outline, length }: CurvesBoard, r: CurveReader): Foot | null {
  const at = FROM_END / length;
  const now = r.outline(outline, length);
  const out = now.outAt(at);
  const ahead = outline.points.filter((p) => (p.at - at) * length > CLEAR);
  if (!(out > 0) || ahead.length < 2) return null;
  const [next] = ahead as [OutlinePoint];
  if ((next.at - at) * length > REACH) {
    const between = (at + next.at) / 2;
    ahead.unshift({ at: between, out: now.outAt(between) });
  }
  // the line through the kept points alone, so that the tail there is now has no say. A corner is what leaves its end free
  const alone = { points: [{ at, out, corner: TIP_RADIUS }, ...ahead], parts: railOn(outline) };
  const end = r.outline(alone, length).bends(1).at(-1)!.at(-1)!;
  return { out, heading: Math.atan2(-end.nx, end.ny), bend: end.k, ahead };
}

const railOn = ({ parts }: CurvesBoard['outline']) => parts.slice(parts.indexOf('rail'));

/**
 * How far out the rail is `along` cm on from the foot, turning as it does there: a circle's chord runs at its mean heading.
 * Not a number where it has turned square before that.
 */
function carriedOn({ out, heading, bend }: Foot, along: number): number {
  const end = Math.asin(Math.sin(heading) + bend * along);
  return out - along * Math.tan((heading + end) / 2);
}

/** Steps a closing rail is walked in. */
const STEPS = 100;

/** A rail that closes on the stringer: its bend is the foot's, and `a s + b sⁿ` more after s cm of its length S. */
interface Closing {
  readonly S: number;
  readonly a: number;
  readonly b: number;
  readonly n: number;
}

const headingAt = (f: Foot, { a, b, n }: Closing, s: number): number =>
  f.heading + f.bend * s + (a * s * s) / 2 + (b * s ** (n + 1)) / (n + 1);

/** How far along and in from the foot it is after `s` cm. */
function walk(f: Foot, c: Closing, s: number): readonly [along: number, inward: number] {
  let [x, y] = [0, 0];
  const step = s / STEPS;
  for (let i = 0; i < STEPS; i++) {
    const h = headingAt(f, c, (i + 0.5) * step);
    x += Math.cos(h) * step;
    y += Math.sin(h) * step;
  }
  return [x, y];
}

/** The closing that `of` makes of two numbers and that ends on the stringer at the end of the board. */
function closingBy(f: Foot, of: (v: number, S: number) => Closing, v: number): Closing | null {
  const chord = Math.hypot(FROM_END, f.out);
  const found = findPair(
    (value, share) => {
      const c = of(value, share * chord);
      const [x, y] = walk(f, c, c.S);
      return [x - FROM_END, y - f.out];
    },
    [v, 1.05],
  );
  return found && of(found[0], found[1] * chord);
}

/** The bend grows evenly to a point. */
const pinned = (f: Foot): Closing | null => {
  const chord = Math.hypot(FROM_END, f.out);
  return closingBy(f, (v, S) => ({ S, a: v / chord ** 2, b: 0, n: 1 }), 1);
};

/** The bend grows by `a` and by a power of the way that brings the rail square to the stringer. */
const rounded = (f: Foot, a: number): Closing | null =>
  closingBy(
    f,
    (n, S) => ({
      S,
      a,
      n,
      b: ((Math.PI / 2 - f.heading - f.bend * S - (a * S * S) / 2) * (n + 1)) / S ** (n + 1),
    }),
    4,
  );

/** The tail's stored points from the stringer to the foot, and whether its first piece is a cut edge. */
interface Tail {
  readonly points: readonly OutlinePoint[];
  readonly cut: boolean;
}

/**
 * Where between the foot (0) and the tip (1) a closing rail has its points: closer together where it turns. They are the
 * fewest that leave no wave in its bend on any starting board at any usual width.
 */
const PLACES = {
  pin: [0.25, 0.5, 0.75],
  round: [0.3, 0.6, 0.83, 0.95],
} as const;

function closed(f: Foot, id: 'round' | 'rounded-pin' | 'pin', length: number): Tail | null {
  const pin = pinned(f);
  if (!pin) return null;
  const blunt = headingAt(f, pin, pin.S);
  // a point as blunt as that is no pin
  if (id !== 'round' && blunt > PIN_BLUNT) return null;
  const c = id === 'pin' ? pin : rounded(f, id === 'round' ? 0 : ROUNDED_PIN * pin.a);
  if (!c) return null;
  const tip: OutlinePoint = { at: 0, out: 0, ...(id === 'pin' && { corner: TIP_RADIUS }) };
  const points = PLACES[id === 'pin' ? 'pin' : 'round'].map((t): OutlinePoint => {
    const [along, inward] = walk(f, c, t * c.S);
    return { at: (FROM_END - along) / length, out: f.out - inward };
  });
  return { cut: false, points: [tip, ...points.reverse()] };
}

const CLOSED: readonly TailPresetId[] = ['round', 'rounded-pin', 'pin'];

function tailOn(f: Foot, id: TailPresetId, length: number): Tail | null {
  const out = carriedOn(f, FROM_END);
  const middle = { at: 0, out: 0 };
  // a rail that is on the stringer by then leaves nothing to cut
  if (!(out > TIP_RADIUS) && !CLOSED.includes(id)) return null;
  const cut = (...points: OutlinePoint[]): Tail => ({ cut: true, points });
  switch (id) {
    case 'squash':
      return cut(middle, { at: 0, out, corner: SQUASH_RADIUS });
    case 'square':
      return cut(middle, { at: 0, out, corner: TIP_RADIUS });
    case 'diamond': {
      const past = DIAMOND_POINT * length;
      const corner = { out: carriedOn(f, FROM_END - past), corner: TIP_RADIUS };
      return cut({ ...middle, corner: TIP_RADIUS }, { at: DIAMOND_POINT, ...corner });
    }
    case 'swallow':
      return cut(
        { at: SWALLOW_DEPTH, out: 0, corner: CROTCH_RADIUS },
        { at: 0, out, corner: TIP_RADIUS },
      );
    case 'fish': {
      // cut half as deep as the tips are apart
      const deep = out / length;
      return cut(
        { at: deep, out: 0, corner: CROTCH_RADIUS },
        { at: FISH_CHEEK * deep, out: out / 2 },
        { at: 0, out, corner: TIP_RADIUS },
      );
    }
    case 'bat':
      // three points level with each other, and a shallow notch each side of the middle one
      return cut(
        { ...middle, corner: TIP_RADIUS },
        {
          at: BAT_DEPTH,
          out: BAT_NOTCH * out,
          corner: Math.min(BAT_RADIUS, BAT_RADIUS_SHARE * out),
        },
        { at: 0, out, corner: TIP_RADIUS },
      );
    case 'half-moon':
    case 'crescent': {
      const { depth, round, share } = MOON[id];
      return cut(
        { at: depth, out: 0, corner: Math.min(round, share * out) },
        { at: MOON_CHEEK * depth, out: out / 2 },
        { at: 0, out, corner: TIP_RADIUS },
      );
    }
    case 'own':
      return null;
    default:
      return closed(f, id, length);
  }
}

/** Whether the tail is cut inward, from the stringer to one tip each side. */
const cutInward = ({ outline: { points, parts }, length }: CurvesBoard): boolean =>
  parts[0] === 'tail' &&
  parts[1] === 'rail' &&
  (points[0]!.at - points[railStart({ outline: { points, parts }, length } as CurvesBoard)]!.at) *
    length >=
    STRAIGHT;

/** The rail from `x` cm ahead of the tail on: how far out it is there, and the points that stay. */
function railFrom(board: CurvesBoard, x: number, r: CurveReader) {
  const { length, outline } = board;
  const start = railStart(board);
  const tip = outline.points[start]!;
  const from = tip.at * length;
  const rest = outline.points.slice(start + 1);
  if (x >= from) {
    // at the tip itself the line reads the cut as well as the rail
    const out = x === from ? tip.out : r.outline(outline, length).outAt(x / length);
    return { out, ahead: rest.filter((p) => p.at * length - x > TIP_CLEAR) };
  }
  // behind the tip there is no rail: it carries on the way it bends there
  const alone = { points: [{ ...tip, corner: TIP_RADIUS }, ...rest], parts: railOn(outline) };
  const end = r.outline(alone, length).bends(1).at(-1)!.at(-1)!;
  const foot = { out: tip.out, heading: Math.atan2(-end.nx, end.ny), bend: end.k, ahead: rest };
  return { out: carriedOn(foot, from - x), ahead: rest };
}

/**
 * The board cut off so that its tail is where `x` cm ahead of it was, with `cut` from the stringer to the tip there: what
 * lies behind the tips is gone, and the board is that much shorter. Each place of `cut` is cm ahead of the tips and a
 * share of their half width. Null where there is no rail there.
 */
function cutOffAt(
  board: CurvesBoard,
  x: number,
  cut: readonly OutlinePoint[],
  r: CurveReader,
): CurvesBoard | null {
  const { out, ahead } = railFrom(board, x, r);
  const length = board.length - x;
  if (!(out > TIP_RADIUS) || !(length > 0) || ahead.length < 2) return null;
  const moved = (p: OutlinePoint): OutlinePoint => ({
    ...p,
    at: (p.at * board.length - x) / length,
  });
  return {
    ...board,
    length,
    outline: {
      parts: ['tail', ...railOn(board.outline)],
      points: [
        ...cut.map((p) => ({ ...p, at: p.at / length, out: p.out * out })),
        ...ahead.map(moved),
      ],
    },
  };
}

/** The cut as `cutOffAt` takes it: cm ahead of the tips, and shares of their half width. */
function cutShape({ length, outline }: CurvesBoard, tipAt: number): readonly OutlinePoint[] {
  const tip = outline.points[tipAt]!;
  return outline.points
    .slice(0, tipAt + 1)
    .map((p) => ({ ...p, at: (p.at - tip.at) * length, out: p.out / tip.out }));
}

/**
 * The board with a cut of the shaper's own laid into the tail it has: a shallow straight one, with a point on the way. The
 * board itself where it is cut already.
 */
function layCut(board: CurvesBoard, r: CurveReader): CurvesBoard | null {
  if (cutInward(board)) return board;
  const { length, outline } = board;
  const tip = outline.parts[0] === 'tail' ? outline.points[railStart(board)]!.at : OWN_CUT_OFF;
  const deep = SWALLOW_DEPTH * length;
  const next = cutOffAt(
    board,
    tip * length,
    [
      { at: deep, out: 0, corner: CROTCH_RADIUS },
      { at: deep / 2, out: 0.5 },
      { at: 0, out: 1, corner: TIP_RADIUS },
    ],
    r,
  );
  return next && { ...next, notch: usualNotch('rolled', 'swallow') };
}

/**
 * The board with the tip of its cut pulled to `x` cm ahead of the tail, along the outline: behind it all is cut away, or,
 * pulled back, the rail carries on. Null where the tail is not cut or there is no rail there.
 */
export function pullTip(winged: CurvesBoard, x: number, r: CurveReader): CurvesBoard | null {
  const board = withoutWings(winged);
  if (!cutInward(board)) return null;
  const tip = railStart(board);
  const next = cutOffAt(board, x, cutShape(board, tip), r);
  const wings = readWings(winged).map((w) => ({ ...w, at: w.at - x }));
  return next && setWings(next, wings, r);
}

/** The board with a usual tail, or null where its rail cannot have one. */
function withTail(board: CurvesBoard, id: TailPresetId, r: CurveReader): CurvesBoard | null {
  if (id === 'own') return layCut(board, r);
  const { notch: _, ...rest } = board;
  const { length, outline } = rest;
  const foot = footOf(board, r);
  const tail = foot && tailOn(foot, id, length);
  if (!foot || !tail) return null;
  const parts = railOn(outline);
  // one piece of the cut up to each of its corners
  const pieces = tail.points.filter((p, i) => i > 0 && p.corner !== undefined).length;
  return {
    ...rest,
    // every cut inward from tips has the edge of the nearer of a swallow's and a fish's
    ...((id === 'swallow' || id === 'fish' || id === 'half-moon' || id === 'crescent') && {
      notch: usualNotch('rolled', id === 'fish' ? 'fish' : 'swallow'),
    }),
    outline: {
      parts: tail.cut ? [...Array<'tail'>(pieces).fill('tail'), ...parts] : parts,
      points: [...tail.points, { at: FROM_END / length, out: foot.out }, ...foot.ahead],
    },
  };
}

/** What the tail is, as the list names it, by its corners and its cut alone; null where it is none of them. */
function kindOf(board: CurvesBoard, r: CurveReader): TailPresetId | null {
  const { length, outline } = board;
  const { points, parts } = outline;
  const first = points[0]!;
  if (parts[0] === 'rail') {
    if (first.corner !== undefined) return 'pin';
    // round, or nearer to a pin: by the width halfway to the foot
    const half = (b: CurvesBoard): number =>
      r.outline(b.outline, length).outAt(FROM_END / 2 / length);
    const far = (id: TailPresetId): number => {
      const usual = withTail(board, id, r);
      return usual ? Math.abs(half(usual) - half(board)) : Infinity;
    };
    return far('rounded-pin') < far('round') ? 'rounded-pin' : 'round';
  }
  const tip = points[railStart(board)]!;
  if (parts[0] === 'tail' && parts[1] === 'tail' && parts[2] === 'rail') {
    const notch = points[1]!;
    return notch.at > first.at && notch.at > tip.at ? 'bat' : null;
  }
  if (parts[0] !== 'tail' || parts[1] !== 'rail') return null;
  const deep = (first.at - tip.at) * length;
  if (Math.abs(deep) < STRAIGHT) return tip.corner! < SQUARE_BELOW ? 'square' : 'squash';
  if (deep < 0) return 'diamond';
  const way = points[1]!;
  if (railStart(board) === 2 && way.corner === undefined) {
    const q = ((way.at - tip.at) * length) / deep;
    if (q >= CHEEK_ROUND) return deep > HALF_MOON_DEEP * length ? 'half-moon' : 'crescent';
    if (q > CHEEK_HOLLOW) return 'own';
  }
  return deep < (SWALLOW_DEPTH * length + tip.out) / 2 ? 'swallow' : 'fish';
}

/** The stored points of a tail's cut edge, from the stringer to the corner the rail starts at. */
const cutOf = (board: CurvesBoard): readonly OutlinePoint[] =>
  board.outline.points.slice(0, 1 + railStart(board));

/** Whether two boards of one length have the same tail: its cut to `cut` cm, and how far out its rail is to `rail` cm. */
function sameTail(a: CurvesBoard, b: CurvesBoard, r: CurveReader, cut: number, rail: number) {
  const [p, q] = [cutOf(a), cutOf(b)];
  const near = (u: OutlinePoint, v: OutlinePoint): boolean =>
    Math.abs(u.at - v.at) * a.length <= cut + Math.abs(u.out - v.out) &&
    Math.abs(u.out - v.out) <= rail &&
    Math.abs((u.corner ?? 0) - (v.corner ?? 0)) <= cut;
  if (p.length !== q.length || !p.every((u, i) => near(u, q[i]!))) return false;
  const [m, n] = [a, b].map((x) => r.outline(x.outline, x.length));
  return [0.2, 0.4, 0.6, 0.8].every((s) => {
    const at = (s * FROM_END) / a.length;
    return Math.abs(m!.outAt(at) - n!.outAt(at)) <= rail;
  });
}

export interface TailRead {
  /** What the tail is, or null where it is none of the usual ones. */
  readonly id: TailPresetId | null;
  /** It is about as wide as that one would be drawn here, and its cut and corners are that one's. */
  readonly usual: boolean;
}

export function readTail(winged: CurvesBoard, r: CurveReader): TailRead {
  const board = withoutWings(winged);
  const id = kindOf(board, r);
  // a cut of one's own has no usual numbers
  if (id === 'own') return { id, usual: true };
  const drawn = id && withTail(board, id, r);
  return { id, usual: !!drawn && sameTail(board, drawn, r, SAME_CUT, SAME_BLOCK) };
}

/**
 * The board with a usual tail, its wings kept. The board itself where it has just that already, or its rail cannot have
 * it.
 */
export function setTail(winged: CurvesBoard, id: TailPresetId, r: CurveReader): CurvesBoard {
  const board = withoutWings(winged);
  const next = withTail(board, id, r);
  if (!next) return winged;
  if (kindOf(board, r) === id && sameTail(board, next, r, FOUND, FOUND)) return winged;
  return setWings(next, readWings(winged), r) ?? winged;
}

/**
 * `next`, which is `was` in another size, with a fish's cut grown as one with the width between its tips: it stays half as
 * deep. Every other tail only stretches along with the board. A size typed and typed back is the board it was.
 */
export function keepCut(was: CurvesBoard, next: CurvesBoard): CurvesBoard {
  const { points, parts } = was.outline;
  const i = railStart(was);
  // a fish's cut is one piece: the other cuts only stretch
  if (next === was || parts[1] !== 'rail' || i === 0) return next;
  if (points[i]!.at !== 0 || !(points[i]!.out > 0)) return next;
  if (Math.abs(points[0]!.at * was.length - points[i]!.out) > SAME_CUT) return next;
  const by = next.outline.points[i]!.out / points[i]!.out;
  const cut = points.slice(0, i).map((p) => ({
    ...p,
    at: (p.at * was.length * by) / next.length,
    out: p.out * by,
  }));
  return {
    ...next,
    outline: { ...next.outline, points: [...cut, ...next.outline.points.slice(i)] },
  };
}

/** The usual tails this board's rail cannot have, or only with a hollow or a lump in it. */
export function spoiltTails(winged: CurvesBoard, r: CurveReader): readonly TailPresetId[] {
  const board = withoutWings(winged);
  return TAIL_CHOICES.map(({ id }) => id).filter((id) => {
    const next = withTail(board, id, r);
    return !next || !evenRail(next, r);
  });
}
