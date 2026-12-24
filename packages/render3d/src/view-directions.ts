// SPDX-License-Identifier: GPL-3.0-or-later
/** Where the camera goes to look at the board from a side of the view cube, or from the other side of the board. Pure. */

export type Direction = readonly [number, number, number];

/** The cube's half width is 0.5 and an edge's or a corner's band is the outer 0.125 of it and what is over: past this. */
const BAND = 0.25;
/**
 * Straight above or below the board, up on the screen is not settled. The camera stands this much to the right rail's
 * side there, so that the nose is on the right of the screen from both, as it is from the right rail.
 */
const LEAN = 1e-3;

const unit = ([x, y, z]: Direction): Direction => {
  const long = Math.hypot(x, y, z);
  return [x / long, y / long, z / long];
};

const settled = ([x, y, z]: Direction): Direction =>
  Math.hypot(x, y) < LEAN * Math.abs(z) ? unit([0, -LEAN * Math.abs(z), z]) : unit([x, y, z]);

/** The way to look from for a click at `at` on the cube, a box of side 1 about the origin: a face, an edge or a corner. */
export const cubeDirection = (at: Direction): Direction | null => {
  const [x, y, z] = at.map((c) => (Math.abs(c) > BAND ? Math.sign(c) : 0)) as [
    number,
    number,
    number,
  ];
  return x === 0 && y === 0 && z === 0 ? null : settled([x, y, z]);
};

/** From where the camera is about the board, the place across the water line: the deck's view becomes the bottom's. */
export const otherSide = ([x, y, z]: Direction): Direction => settled([x, y, -z]);

export type BoardSide = 'deck' | 'bottom';
/** Nearer the water line than this, the sine of 15 degrees, the board is seen from its rail: neither side is behind it. */
const BESIDE = 0.26;

/** Where to look from to see that side of the board, or null: it is not behind the other. */
export const toSee = (side: BoardSide, [x, y, z]: Direction): Direction | null => {
  const up = z / Math.hypot(x, y, z);
  return (side === 'deck' ? up < -BESIDE : up > BESIDE) ? otherSide([x, y, z]) : null;
};
