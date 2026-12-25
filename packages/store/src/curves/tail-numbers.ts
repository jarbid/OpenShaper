// SPDX-License-Identifier: GPL-3.0-or-later
/** The numbers of the usual tails, with their sources in `docs/design/feature-presets.md` 4. Lengths in cm. */

/** The corners of a squash: real ones are rounded by 1 to 1½ in. */
export const SQUASH_RADIUS = 3;
/** A corner that is sharp to the eye: of a square or a diamond, at a tip, and at the end of a pin. */
export const TIP_RADIUS = 0.6;
/** The bottom of a notch. */
export const CROTCH_RADIUS = 0.3;
/** A tail straight across with corners sharper than this is a square and no squash. */
export const SQUARE_BELOW = 1.5;

/** How far a diamond's point stands past its corners, as a share of the board: 1½ in on two boards of 1971. */
export const DIAMOND_POINT = 0.017;
/** How deep a swallow is cut, as a share of the board: 0.9 to 2 in. */
export const SWALLOW_DEPTH = 0.02;
/** Where along a fish's cheek, as a share of the cut, it is halfway out: each cheek is one hollow curve. */
export const FISH_CHEEK = 0.387;
/**
 * A bat tail's two notches: how deep, as a share of the board; how far out their bottoms are, as a share of the outer
 * tips; and how round. Ours (docs/design/wings.md): no source gives numbers, and these are what the engine builds on
 * every starting board.
 */
export const BAT_DEPTH = 0.012;
export const BAT_NOTCH = 0.5;
export const BAT_RADIUS = 4;
/** On a narrow tail they are no rounder than this share of the half width between the tips. */
export const BAT_RADIUS_SHARE = 0.4;
/**
 * A half moon's and a crescent's depth, as a share of the board, and how round the middle of each is: cm, but no more
 * than a share of the half width between the tips. Ours (docs/design/wings.md).
 */
export const MOON = {
  'half-moon': { depth: 0.03, round: 3, share: 0.4 },
  crescent: { depth: 0.022, round: 1.5, share: 0.2 },
};
/** Deeper than this share of the board a round scoop is a half moon, else a crescent. */
export const HALF_MOON_DEEP = 0.026;
/**
 * The way point of a cut says by where it is along its depth what the cut is: hollow cheeks are a fish's, a round scoop
 * bulges past the straight line, and between the two is a cut of the shaper's own.
 */
export const CHEEK_HOLLOW = 0.45;
export const CHEEK_ROUND = 0.65;
export const MOON_CHEEK = 0.7;
/** A cut drawn into a tail that closes on the stringer takes this share of the board off its end. Ours. */
export const OWN_CUT_OFF = 0.03;
/** A stored point of the rail no farther than this ahead of a pulled tip is cut away with what is behind it, cm. */
export const TIP_CLEAR = 3;
/** A cut or a point this shallow is a tail straight across. */
export const STRAIGHT = 0.5;

/** How much of a pin's bend a rounded pin has before it turns in: 0 is a round tail and 1 a pin. Ours. */
export const ROUNDED_PIN = 0.6;
/** The bluntest a pin may be, from the stringer to its side: a real one is a little over a right angle from side to side. */
export const PIN_BLUNT = (65 * Math.PI) / 180;

/** A cut or a corner is a usual one's where it is no farther off than this: 3 mm, what a tape on foam is read to. */
export const SAME_CUT = 0.3;
/** And the block and the rail behind the foot where they are no farther in or out than this: real squashes differ by that. */
export const SAME_BLOCK = 1.5;
