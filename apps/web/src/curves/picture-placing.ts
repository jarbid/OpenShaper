// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where a picture to trace lies under a drawing, from the places a shaper marked in it. A board's own ends are known, so
 * marking them in the picture is enough: they say how large the picture is, where it is and which way round.
 *
 * Under the outline the picture is seen square from above, so it is only scaled, turned and moved: the two marks go onto
 * the stringer, at their places from the tail.
 *
 * Under the side view a photo is level, the ground along its width. The two ends of a board stand at different heights,
 * so the line between them is not level and the picture is not turned to it. Its size is the *level* distance between the
 * marks, which is what a length is measured along; only how far along each end mark is counts, so it does not matter
 * whether the deck or the bottom was tapped at a tip. A third mark, where the bottom is lowest, gives the height alone:
 * it is put on the height the board stands at. The same mark says which way up the picture is, being below the ends.
 */

/** A place in a picture: both as shares of its width, `u` to the right and `v` down. */
export interface Mark {
  readonly u: number;
  readonly v: number;
}

/** What was marked in a picture, and what of the board each mark stands for, cm. */
export interface Marks {
  readonly a: Mark;
  readonly b: Mark;
  /** A place on the ground, under the side view. */
  readonly low: Mark;
  /** How far from the tail `a` and `b` are. */
  readonly from: number;
  readonly to: number;
  /** The height of the ground, under the side view. */
  readonly ground: number;
}

export type PictureView = 'outline' | 'side';

export interface Turned {
  /** Seen from its other side: flipped over the line the marks give (the stringer, or the ground). */
  readonly mirrored: boolean;
  /** A small turn, degrees, anticlockwise. */
  readonly turn: number;
}

interface Vec {
  readonly x: number;
  readonly y: number;
}

/** A picture in the drawing's own cm: where its top left corner is, and what one width of it across and down are. */
export interface Frame {
  readonly at: Vec;
  readonly u: Vec;
  readonly v: Vec;
}

/** The picture by itself, one width wide, its top left corner at the origin: what it is marked on. */
export const OWN_FRAME: Frame = { at: { x: 0, y: 0 }, u: { x: 1, y: 0 }, v: { x: 0, y: -1 } };

export const placeIn = ({ at, u, v }: Frame, m: Mark): Vec => ({
  x: at.x + u.x * m.u + v.x * m.v,
  y: at.y + u.y * m.u + v.y * m.v,
});

const turned = ({ x, y }: Vec, angle: number): Vec => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return { x: c * x - s * y, y: s * x + c * y };
};

/** A mark this near the line between the ends, as a share of their distance, does not say which way up. */
const ON_THE_LINE = 0.005;

/** Where the picture lies; null where the marks cannot say (both ends at one place). */
export function frameOf(
  view: PictureView,
  { a, b, low, from, to, ground }: Marks,
  { mirrored, turn }: Turned,
): Frame | null {
  const flat = (m: Mark): Vec => ({ x: m.u, y: -m.v });
  const from_a = (m: Mark): Vec => ({ x: flat(m).x - a.u, y: flat(m).y + a.v });
  const d = from_a(b);
  const apart = Math.hypot(d.x, d.y);
  if (!(apart > 1e-6)) return null;
  const angle = Math.atan2(d.y, d.x);
  // the outline is turned all the way to the stringer; a side photo only by quarters, to stay level
  const quarter = view === 'side' ? Math.round(angle / (Math.PI / 2)) : 0;
  const back = view === 'side' ? (quarter * Math.PI) / 2 : angle;
  let flip = false;
  if (view === 'side') {
    const along = turned(d, -back);
    const under = turned(from_a(low), -back);
    const above = (along.x * under.y - along.y * under.x) / (apart * apart);
    flip = Math.abs(above) > ON_THE_LINE ? above > 0 : Math.abs(quarter) === 2;
  }
  const linear = (p: Vec): Vec => {
    const q = turned(p, -back);
    return turned({ x: q.x, y: flip !== mirrored ? -q.y : q.y }, (turn * Math.PI) / 180);
  };
  // along the board: the whole distance on the outline, the level part of it in a side photo
  const along = view === 'side' ? linear(d).x : apart;
  if (!(along > 1e-6)) return null;
  const scale = (to - from) / along;
  const place = (p: Vec): Vec => {
    const q = linear(p);
    return { x: scale * q.x, y: scale * q.y };
  };
  const zero = from_a({ u: 0, v: 0 });
  const corner = place(zero);
  const foot = view === 'side' ? place(from_a(low)) : { x: 0, y: 0 };
  return {
    at: { x: from + corner.x, y: (view === 'side' ? ground : 0) + corner.y - foot.y },
    u: place({ x: 1, y: 0 }),
    v: place({ x: 0, y: -1 }),
  };
}
