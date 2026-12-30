# Wings and the bat tail on the new engine

Built on 2026-12-25. Code: `packages/store/src/curves/wing-edits.ts`, `wing-numbers.ts`, `tail-edits.ts`.

## A wing is a step the engine already makes

Two corners of the outline with a 5 mm piece of rail between them (`core-design.md` 2). A step square to the stringer
folds the surface beside it, so the piece runs a little along the board. The surface needs nothing new.

- **The board keeps its rail.** Behind a wing the rail, the tail's cut and the points are moved in by its depth. Taking
  the wing off moves them back, to the last digit.
- **A point each side holds the shape.** Splitting a curve at a corner changes it between points that stand far apart,
  so one point is put 6 to 10 cm each side of a wing. With it the rail stays within about 1.5 mm of its line on the
  starting boards (6 mm on the Mid length's tail). A pair at equal distances from the wing is recognised as its own and
  goes with it; a point the shaper drags stops being one.
- The nearest corner to the tail is where the tail is measured, so a tail choice takes the wings off, draws the tail
  and puts them back.

## Numbers

| Choice    | Place from the tail, of the length | Depth each, of the width | Source                                |
| --------- | ---------------------------------- | ------------------------ | ------------------------------------- |
| One pair  | 14.5 %                             | 1.5 %                    | `feature-presets.md` 4 (12 to 17 %)   |
| Two pairs | 6.5 % and 14 %                     | 1.5 %                    | `feature-presets.md` 4 (double wings) |

Corner radius 3 mm (ours).

More pairs are added one at a time under Fine tune. A new one stands between the foremost pair and the wide point as
that pair stands between the one behind it (or the tail) and the wide point, and is cut as it is (ours).

## Bat tail

Three points level with each other and a shallow notch each side of the middle one, with straight sides to the notches.
[SurferToday](https://www.surfertoday.com/surfing/the-different-types-of-surfboard-tails/amp): like a swallow with a
point of contact in the middle (excerpt). A forum post says it is cut with little or no curve
([Swaylocks](https://swaylocks.com/t/depth-of-crack-swallow-tail-formula/33282), excerpt; the site refuses automated
reading). **No source gives numbers**, so these are ours: notches 1.2 % of the length deep (2 cm on 6 feet, shallower
than a swallow), their bottoms halfway out, rounded to 4 cm or 0.4 of the half width between the tips. They are what
the engine builds on every starting board at every usual tail width; deeper or rounder ones fold the deck on narrow
tails.

## Half moon, crescent and a cut of your own

Both moons are a round scoop with a point on the way bulging past the straight line: 3 % of the length deep (half moon)
and 2.2 % (crescent), ours. _Your own cut_ starts as a swallow's straight cut with a point on the way, and its points are
pulled to any other shape. Its bottom is rounded to 2 cm, for a corner needs an arc: with a swallow's 3 mm most pulls
toward the nose were refused, with 2 cm few are (three starting boards, 35 places each: 17, 19 and 13 refused before, 5, 4
and 6 now). Its tips stay at the end of the board: a tip that ran along the outline would change the
length a shaper has typed. All three have a swallow's edge on the cut (`notch-numbers.ts`).

## One side only

With one side in hand (`core-two-sides.md`) a choice, and one wing more, are of that side.
