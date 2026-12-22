// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board's own few numbers, each set by one dial: its thickness, the rocker at each end and the radius of
 * the nose. Pure edits of a `RailsBoard`. Each moves the control points of the curves the shaper drew; nothing
 * is fitted, no knot is added, and a part an edit does not touch is passed through by reference.
 *
 * **A lift.** Thickness and rocker move a curve up or down by an amount `a` times a lift `h(x)`: each knot by
 * `a h(x)`, and each of its handles by that plus `a h'(x)` times how far along the board the handle reaches
 * ({@link lifted}). A knot's two handles stay in one line, so a smooth knot stays smooth. The control points move
 * in proportion to `a`, and not at all along x, so the height at any one place does too: the amount that gives
 * a wanted number is a division, exact, with no search.
 *
 * - **Thickness**: the lift is the thickness itself, `deck(x) - rocker(x)`, on the deck. Every place gets the
 *   same share thicker, the foil keeps its character, and the rocker does not move. The number is the thickness
 *   at the middle of the board, as the specs give it.
 * - **Rocker**: the lift is the rocker's height over the board's lowest point, times the share of the way from
 *   there to the end. It starts from zero with zero slope and zero curvature at the lowest point, so the bend
 *   there does not jump; the end keeps the shaper's own curve; and since the lift is a share of what is there, a
 *   rocker brought down never dips under the lowest point. The deck takes the same lift, which keeps the
 *   thickness. The number is the height of the end, as the specs give it.
 *
 * Between its knots a curve follows the lift to the extent its knots let it, as when a knot is dragged; the
 * tests hold how far the thickness moves under a rocker edit.
 */
import type { Chain, ChainKnot, Pair, RailsBoard } from '@openshaper/board2';
import { RADIUS_TAIL } from '@openshaper/board2/defaults';
import { chainHeightAt, chainLowest, chainSlopeAt, thicknessAt } from './measure';
import { CORNER_LISTED_TURN, TIP_RADIUS_MIN, headings, turnBetween } from './tail-shapes';

/** A number a dial sets, cm, and the range it is held to. The range always holds the number the board has. */
export interface BoardDial {
  readonly value: number;
  readonly min: number;
  readonly max: number;
}

/** The thinnest and the thickest a dial makes a board at its middle, cm: a thin kneeboard to a thick SUP. */
export const THICKNESS_RANGE = { min: 3, max: 12 } as const;

/** The least and the most rocker a dial gives an end, as a share of the board's length. */
export const ROCKER_SHARE = {
  nose: { min: 0.005, max: 0.12 },
  tail: { min: 0.005, max: 0.07 },
} as const;

/** The least height (cm) of an end over the lowest point for which there is a curve to scale. */
export const ROCKER_LEAST = 0.05;

/** The largest radius a dial rounds a pointed or a blunt nose to, cm. A round nose has its own most ({@link noseRadius}). */
export const NOSE_RADIUS_MAX = 4;

/**
 * The least radius (cm) of an outline that is round at the nose. Under about this the rail's band is wider than
 * the nose is round, and the panels fold where it turns.
 */
export const NOSE_ROUND_MIN = 1;

export type BoardEnd = 'nose' | 'tail';

const hold = (v: number, r: { readonly min: number; readonly max: number }): number =>
  Math.min(r.max, Math.max(r.min, v));

const lengthOf = (doc: RailsBoard): number => doc.outline.plus.knots.at(-1)!.p[0];

/** A lift's height and slope at x (module comment). */
type Lift = (x: number) => { readonly h: number; readonly slope: number };

/** `chain` moved up by `amount` of `lift` (module comment). */
function lifted(chain: Chain, lift: Lift, amount: number): Chain {
  return {
    knots: chain.knots.map((k): ChainKnot => {
      const { h, slope } = lift(k.p[0]);
      const move = (q: Pair): Pair => [q[0], q[1] + amount * (h + slope * (q[0] - k.p[0]))];
      return { ...k, p: move(k.p), in: move(k.in), out: move(k.out) };
    }),
  };
}

// --- thickness ---------------------------------------------------------------------------------------

/** The thickness at the middle of the board. */
export function boardThickness(doc: RailsBoard): BoardDial {
  const value = thicknessAt(doc.rocker, doc.deck, lengthOf(doc) / 2);
  return {
    value,
    min: Math.min(value, THICKNESS_RANGE.min),
    max: Math.max(value, THICKNESS_RANGE.max),
  };
}

/** `doc` made `thickness` cm thick at its middle, held to the dial's range; every other place by the same share. */
export function setBoardThickness(doc: RailsBoard, thickness: number): RailsBoard {
  const dial = boardThickness(doc);
  if (!Number.isFinite(thickness) || !(dial.value > 0)) return doc;
  const to = hold(thickness, dial);
  if (to === dial.value) return doc;
  const lift: Lift = (x) => ({
    h: thicknessAt(doc.rocker, doc.deck, x),
    slope: chainSlopeAt(doc.deck, x) - chainSlopeAt(doc.rocker, x),
  });
  const middle = lengthOf(doc) / 2;
  const each = chainHeightAt(lifted(doc.deck, lift, 1), middle) - chainHeightAt(doc.deck, middle);
  return { ...doc, deck: lifted(doc.deck, lift, (to - dial.value) / each) };
}

// --- rocker ------------------------------------------------------------------------------------------

/** The rocker's height at an end, or null where the end is no higher than the rest: a flat end has no curve to scale. */
export function boardRocker(doc: RailsBoard, end: BoardEnd): BoardDial | null {
  const value = (end === 'nose' ? doc.rocker.knots.at(-1)! : doc.rocker.knots[0]!).p[1];
  const low = chainLowest(doc.rocker).z;
  if (!(value - low >= ROCKER_LEAST)) return null;
  const { min, max } = ROCKER_SHARE[end];
  const L = lengthOf(doc);
  return { value, min: Math.min(value, low + min * L), max: Math.max(value, low + max * L) };
}

/**
 * `doc` with its nose or tail at `height` cm, held to the dial's range, the deck going with it. The other end and
 * the lowest point stay. The board itself where the end is flat ({@link boardRocker}).
 */
export function setBoardRocker(doc: RailsBoard, end: BoardEnd, height: number): RailsBoard {
  const dial = boardRocker(doc, end);
  if (dial === null || !Number.isFinite(height)) return doc;
  const to = hold(height, dial);
  if (to === dial.value) return doc;
  const low = chainLowest(doc.rocker);
  const run = (end === 'nose' ? lengthOf(doc) : 0) - low.x;
  const lift: Lift = (x) => {
    const share = (x - low.x) / run;
    if (!(share > 0)) return { h: 0, slope: 0 };
    const h = chainHeightAt(doc.rocker, x) - low.z;
    return { h: h * share, slope: chainSlopeAt(doc.rocker, x) * share + h / run };
  };
  const amount = (to - dial.value) / (dial.value - low.z);
  return {
    ...doc,
    rocker: lifted(doc.rocker, lift, amount),
    deck: lifted(doc.deck, lift, amount),
  };
}

// --- the nose ----------------------------------------------------------------------------------------

/** What makes a nose the shape it is: the outline's own curve, a short flat with a corner each side, or a point. */
type NoseKind = 'round' | 'blunt' | 'point';

const sidesOf = (doc: RailsBoard): readonly Chain[] =>
  doc.outline.minus === undefined ? [doc.outline.plus] : [doc.outline.plus, doc.outline.minus];

function noseKind(doc: RailsBoard): NoseKind {
  const chains = sidesOf(doc);
  const last = (c: Chain): number => c.knots.length - 1;
  const [a, b] = [chains[0]!, chains.at(-1)!].map((c) => headings(c, last(c)).into);
  if (!a || !b) return 'point';
  // the outline arrives along the plus side and leaves along the minus side, which is stored with y >= 0 too
  if (turnBetween(a, [-b[0], b[1]]).sine >= CORNER_LISTED_TURN) return 'point';
  // a straight run up to the stringer, square to it, from a corner on each side
  const flat = chains.every((c) => {
    const [from, to] = [c.knots.at(-2)!, c.knots.at(-1)!];
    return last(c) > 1 && !from.smooth && [from.p, from.out, to.in].every((q) => q[0] === to.p[0]);
  });
  return flat ? 'blunt' : 'round';
}

/** The last segment's handles at a round nose: how high the last one stands, and how far back and how high the one before. */
function noseHandles(c: Chain): { readonly h: number; readonly back: number; readonly up: number } {
  const [before, tip] = [c.knots.at(-2)!, c.knots.at(-1)!];
  return { h: tip.in[1], back: tip.p[0] - before.out[0], up: before.out[1] };
}

/**
 * The radius of the nose and its range, or null where the outline has none to set.
 *
 * - **Round**, the two sides meeting in one curve: the outline's radius of curvature on the stringer. The last
 *   segment's end handle stands upright, `h` high, and the control point before it is `back` behind the nose, so
 *   the radius is `3 h^2 / (2 back)` exactly, and the dial sets `h`. Both sides get one radius, so the curvature
 *   does not jump at the stringer. The most is where `h` reaches the height of the control point before it: the
 *   controls still come down all the way, and the outline has no bulge.
 * - **Blunt**, a flat across the stringer with a corner each side: the corners' radius, the flat growing with it.
 * - **A point**: the radius its corner is rounded to.
 */
export function noseRadius(doc: RailsBoard): BoardDial | null {
  const chains = sidesOf(doc);
  const kind = noseKind(doc);
  let value: number;
  let [min, max] = [TIP_RADIUS_MIN, NOSE_RADIUS_MAX];
  if (kind === 'round') {
    const handles = chains.map(noseHandles);
    if (!handles.every(({ h, back, up }) => h > 0 && back > 0 && up > 0)) return null;
    const radius = (h: number, back: number): number => (1.5 * h * h) / back;
    value = radius(handles[0]!.h, handles[0]!.back);
    min = NOSE_ROUND_MIN;
    max = Math.min(...handles.map(({ back, up }) => radius(up, back)));
  } else if (kind === 'blunt') {
    value = doc.corners.plus.at(-1) ?? RADIUS_TAIL;
    if (!(value > 0)) return null;
  } else {
    value = doc.corners.nose;
  }
  return { value, min: Math.min(value, min), max: Math.max(value, max) };
}

/** `doc` with its nose at `radius` cm, held to the dial's range ({@link noseRadius}). */
export function setNoseRadius(doc: RailsBoard, radius: number): RailsBoard {
  const dial = noseRadius(doc);
  if (dial === null || !Number.isFinite(radius)) return doc;
  const to = hold(radius, dial);
  if (to === dial.value) return doc;
  const kind = noseKind(doc);
  if (kind === 'point') return { ...doc, corners: { ...doc.corners, nose: to } };

  const { plus, minus } = doc.outline;
  const outlineWith = (edit: (c: Chain) => Chain): RailsBoard['outline'] => ({
    plus: edit(plus),
    ...(minus === undefined ? {} : { minus: edit(minus) }),
  });
  if (kind === 'round') {
    return {
      ...doc,
      outline: outlineWith((c) => {
        const tip = c.knots.at(-1)!;
        const h = Math.sqrt((to * noseHandles(c).back) / 1.5);
        return { knots: [...c.knots.slice(0, -1), { ...tip, in: [tip.in[0], h] }] };
      }),
    };
  }
  const share = to / dial.value;
  const scaled = (q: Pair): Pair => [q[0], q[1] * share];
  const withLast = (radii: readonly number[]): readonly number[] => [...radii.slice(0, -1), to];
  return {
    ...doc,
    outline: outlineWith((c) => {
      const [corner, tip] = [c.knots.at(-2)!, c.knots.at(-1)!];
      return {
        knots: [
          ...c.knots.slice(0, -2),
          { ...corner, p: scaled(corner.p), out: scaled(corner.out) },
          { ...tip, in: scaled(tip.in) },
        ],
      };
    }),
    corners: {
      ...doc.corners,
      plus: withLast(doc.corners.plus),
      ...(doc.corners.minus === undefined ? {} : { minus: withLast(doc.corners.minus) }),
    },
  };
}
