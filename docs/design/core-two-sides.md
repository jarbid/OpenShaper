# Two different sides (formulation, 2026-12-24)

Status: a design, nothing is built. **The only new shape in it, the plan of a deck between two different sides, is tried in throwaway scripts and does not fold** (9). Tags as in `core-design.md`: **M** measured, **S** from a source, **A** argued, **O** our own choice of number, **P** proposal. Lengths in cm unless stated. File and line numbers are those of commit `a1d7ea4`, and for the fins, which came later, of `93a05f2`.

## 1. In plain words

- **The two sides of a board may differ** in their outline and tail, their rails and hard edges, what is cut into the bottom beside the stringer, and their fins. Everything on the stringer is one: length, rocker, deck line, thickness.
- **Deck and bottom are shared.** Lay a straightedge across the board anywhere: at the same distance from the stringer both sides are equally high. The wider side just goes on a little further.
- **The two outlines meet on the stringer**, at the nose and at the tail, in one point, and run through it as one line. Or they meet in a corner there, with one radius. The furthest point of the tail may lie beside the stringer: half a fish on one side and half a round pin on the other is one board.
- **Round the tail and the nose the one rail becomes the other**, gradually, so there is no step on the stringer.
- **Fins can differ on a board whose sides are equal.** That needs nothing of the rest and can be built first.
- **A board you do not split stays exactly as it is,** and files saved before stay the boards they were.
- **On screen** there is a switch, _Both sides the same_. Turn it off and work on one half at a time. You can copy one side to the other at any time, or make both the same again.

## 2. What is stored

What the board says today goes for both sides. Only what differs is written down as well. In `core/types.ts`:

```ts
/** Left and right as you stand on the board and look to the nose. */
export type Side = 'left' | 'right';

/** What the right side has of its own. What is not here is the left side's, mirrored. */
export interface OtherSide {
  /** From the same point on the stringer to the same point as the left side's. */
  readonly outline?: OutlineCurve;
  readonly rail?: RailCurves;
}

export interface CurvesBoard {
  // ...
  /** Without it both sides have the one outline and the one rail. */
  readonly right?: OtherSide;
}
```

A list of records does not need a second list. A record that is on one side only says so:

- `HardEdge` gets `side?: Side`. Without it the edge is on both sides.
- `Contour` gets the same, in the kinds that come to nothing on the stringer: `double`, and `channels` when they are built (then a board has one set to a side). A single concave lies across the stringer and a vee turns on it, so both belong to both sides.
- `Fin.where` gets two more words, `'left'` and `'right'`, for a fin that stands alone. A pair stays one record: on a board with two outlines each of its fins stands as far in from its own side's rail, at the same place along the board.

A notch's edge (`core-notch-edges.md`) is one record for the whole cut, and stays one. It does nothing on a side that is not cut.

**In a file.** In `core/board-file.ts`:

```ts
const side = word<Side>({ left: true, right: true });

// in the table `edge`, and in `double` of the table `contour`
  side: { optional: side },
// in the table `fin`
  where: word({ centre: true, pair: true, left: true, right: true }),
// in the table `board`
  right: {
    optional: object<OtherSide>({ outline: { optional: outline }, rail: { optional: rail } }),
  },
```

Nothing a file says today changes its meaning, so `BOARD_FILE_VERSION` stays 1. Files saved before read as before. An older app meets a field or a word it does not know and refuses the file with "This board was made with a newer OpenShaper. Reload the page to get it." That is the point of these places: an older app that dropped the right side would show a different board.

## 3. The formulation

`y` is positive on the left and negative on the right, `x` runs to the nose and `z` up. The engine makes two halves, each from the nose to the tail as today's one is, and the right half of a board with equal sides is the mirror of the left, as now.

### 3.1 The outline is one closed line

Each side is read as today (rules 2 and 3), but for the two places where it meets the other:

- **A smooth crossing.** The two pieces that meet there share their slope and their curvature. A piece is a cubic spline over the length of its chords, for x and for y, and it is linear in its end slopes. So there is one unknown slope and one equation, the two curvatures being equal, for x and again for y. On equal sides the answer is today's rule: x level and y straight, which means square across the stringer. On sides that differ the line may cross at a slant.
- **A corner on the stringer** is a corner like any other: one arc that touches both sides' pieces. On equal sides its centre lies on the stringer, as today.

Two outlines without any corner make one smooth closed line this way.

### 3.2 The line width

W is the mean of the two sides' own (rule 4 says so already). So the deck and the bottom are the same function of the distance from the stringer on both sides. They are level across the stringer, with continuous curvature. What is on one side only, a double concave or a set of channels, comes to nothing before the stringer with its slope and its curvature.

### 3.3 The rails

Each side's five numbers and its hard edges are read at x from its own curves. Round the two ends they are mixed. Let l run along the outline from the left side over the stringer to the right side, from `l0` to `l1`, and `up` be rule 8's step:

```
m = up((l - l0) / (l1 - l0))          0 on the left, 1 on the right
every number = (1 - m) · left(x) + m · right(x)
```

On a side whose tail is cut, the change ends at its corner: that side has its own rail right up to there, and the change runs over the tail's edge. On a round side it ends 10 from the stringer, along the outline (O). The nose is the same. This is not only for looks: with each side's own rail right up to the stringer the deck's edge has a step there, and 8 of 90 decks folded; with the change none does (M). The room of rule 6 is worked out over the whole closed line, once.

### 3.4 The ring

Each half of the ring is today's: the exact sections at its stations, and a cubic spline over the outline's length through each of the 33 numbers (x, y and z of eleven controls). Today the two conditions at the stringer are "level" and "straight", which only hold for a mirror. In their place, with f the left half's spline over the outline's length from the nose, L long, and g the right half's, M long:

```
at the nose      f(0) = g(0)      f'(0) = -g'(0)      f''(0) = g''(0)
at the tail      f(L) = g(M)      f'(L) = -g'(M)      f''(L) = g''(M)
```

The first is so by itself: one exact section stands on the stringer. The slopes at the two ends are the two unknowns, and the curvatures the two equations. Both halves are solved by the solver there is (`prepareInterpolation`, with the slope given at each end), and the two slopes come from a system of two by two. On equal sides it gives today's ring.

So the ring is one smooth closed band with continuous curvature all the way round, and nobody has to say what happens at the nose and the tail.

### 3.5 The deck and the bottom

Each stays **one** surface from rail to rail. Four things change in `panelOn`:

1. **Four corners of its own.** Each half has its nose and its tail corner where its own foot heads at 45 degrees, as now.
2. **Along the board** u runs from 0 to 1 on both sides, each side spread evenly by its own outline between its corners. The knots are both sides' together.
3. **The two end edges** are the ring's foot from the left corner over the stringer to the right corner, by its length. The stringer is then no longer in the middle of an end edge if one side of it is longer.
4. **The plan.** With L and R the two sides' feet, w from 0 on the left to 1 on the right, and n and t the shares of each end's own shape that are left (today's `ease`):

   ```
   P = (1 - w) L + w R  +  n · offN(w) + t · offT(w)  +  4w(1 - w) · rest(u)
   ```

   `off` is how far an end edge lies off the straight line between its corners. `rest` is what the middle column, w = 1/2, still needs to run evenly in x from the middle of the one end to the middle of the other, as today, **and to lie on y = 0**. On equal sides nothing is needed in y, and this is today's plan.

So the stringer is the middle column, and the stored centre lines come back on it as they do today, but for the stretch at each end over which the end's own shape is eased out (6, or three times its depth). There the stringer is a line beside the middle column if the two sides of the end differ, and the height on it is within the panel's limit of 0.02 mm.

The heights are solved as today, over the whole width instead of over one half.

**When it cannot fold across.** With a the left side's width there and b the right side's, y goes from a to -b as `a(1 - w) - bw - 2w(1 - w)(a - b)`. Its slope at the two ends is `b - 3a` and `a - 3b`. So it goes one way only as long as neither side is more than three times as wide as the other. Drawn boards agree: they build up to about 3 times, and fold from 3.2 on (M).

## 4. Continuity, and the special places

| Place           | What holds                                                                                                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stringer        | Deck and bottom are inside one surface, level across it, continuous curvature. The same with a double concave or channels on one side only                                                            |
| Nose and tail   | The outline, the ring and its hard edge go over the stringer with continuous curvature, square or at a slant. The rail numbers are smooth there with their first two derivatives                      |
| Tips beside it  | A tail whose furthest point is not on the stringer is one of the two halves being longer. Nothing special happens there                                                                               |
| Notch           | Its deepest place on the stringer is shared. The two walls and tips may differ. A deepest point beside the stringer is one more point of that side's outline                                          |
| Widest line     | Each side's own outline, upright, as today                                                                                                                                                            |
| Panel's corners | Four, each at 180 degrees as now, no longer opposite each other. The joins are judged from 1 off each                                                                                                 |
| A side's faces  | The tail edge is one face over the stringer if both sides have one. If one side is cut and the other round, it ends on the stringer, with a smooth edge there, and the other side's rail begins at it |

## 5. Assumptions and known failure modes

- **The two outlines have the same two points on the stringer.** A pull on the tail's point moves both sides.
- **The outline crosses the stringer less than 45 degrees off square.** Past that one side of an end has no corner for its panel. Refused. Of the 197 boards of 9 one comes to it: half a fish beside half a sharp pin, on the Mid length.
- **Neither side is over three times as wide as the other** (3.5), at the deck's or the bottom's edge. No usual board comes near that: at most 1.4 times (M).
- **Two very different tails** lean the lines across: the corner on the one side stands further forward than on the other. A fold there is caught as today, on release.
- **A hard edge on one side only** ends at the tail's stringer by m, so the other half of the tail's edge is not fully soft until its corner.
- **More knots, but not many.** On six pairs of tails the deck asks for no more controls than the worse of the two has with equal sides, and the bottom once for half as many again (M).

## 6. What the shaper sees

- **The switch** _Both sides the same_ stands in the outline's and in the rail's panel, on. It is one switch. When something differs it is off.
- **Off:** the drawing from above shows the half you work on strong and the other thin, and says _Left_ and _Right_. Touch the other half, or choose **Left · Both · Right**. What you pull, type or pick is for that side: a point, a corner, the tail, the rails, the hard edge. _Both_ moves the two together, as long as the two are still the same in it.
- **What is always for both does not ask:** length, thickness, rocker, deck, the lines, a concave, a vee.
- **Width** is left and right together: "52.1 wide, left 26.4, right 25.7". Typing a width scales both sides.
- **Fins** have their own switch, at the fin: _The fin on the other side does the same_. Turned off, the pair becomes a left and a right fin with the same numbers, each to pull by itself. Turned on again, it asks which one to keep.
- **Copy to the other side** stands in both panels and copies that part only: the outline with its tail, or the rail with its hard edges.
- **Make both sides the same** asks which side to keep. It is one step of undo.
- **The cut across** shows both rails, and either can be taken hold of. It is seen from the tail, so left is on the left.

**Left and right are the wrong way round in two drawings today.** The 3D cube calls y > 0 the left side (`packages/render3d/src/ViewCube.tsx` 10, 11), and that is correct. The cut across and the small outline beside it draw the same half on the right and call it the right rail (`SectionView.tsx` 23, `CutPlan.tsx` 53, 109). With equal sides nobody can tell. They have to be turned over before anything else is built on them.

**In the store** this takes one idea and few changes. Every edit today is a function from a board to a board. `sideOf(board, 'left')` is the board whose both sides are that one: a plain board of today's kind. So an edit of one side is: take `sideOf`, run today's edit, and put the outline, the rail and the edges back as that side's. When the other side had none of its own, it first gets a copy of what it had.

## 7. Every place that takes the mirror for granted

"Per side" below means: called twice, once for each half, with today's code inside. On a board with equal sides the second call is left out and its answer mirrored, as now, so nothing about such a board changes, to the last bit.

**`packages/board2/src/core/`**

| File and lines                                                              | Takes for granted                                                     | Instead                                                                                                                  |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `types.ts` 31 to 36, 69 to 104, 109, 133 to 148                             | One outline, one rail; an edge, a hollow and a pair are on both sides | The record of 2                                                                                                          |
| `board-file.ts` 149 to 165, 176 to 193                                      | The same                                                              | The lines of 2                                                                                                           |
| `sides.ts`, new                                                             |                                                                       | `sideOf`, `differs`, and the mix of 3.3                                                                                  |
| `validate.ts` 65 to 95                                                      | One outline reaches from 0 to 1 by itself                             | Each side starts and ends on the same points; the two together reach from 0 to 1                                         |
| `validate.ts` 189 to 200, 215 to 218, 248 to 260                            | Edges, fins and rails are checked once                                | Per side: two edges may lie over each other if they are on different sides                                               |
| `outline.ts` 69 to 70, 201 to 215, 387, 395                                 | It leaves the stringer square; a corner there has its centre on it    | `roundCorner` between the left's piece and the right's                                                                   |
| `outline.ts` 305 to 322                                                     | y > 0 between the ends                                                | Per side, with its sign                                                                                                  |
| `outline.ts` 344 to 349, 407 to 411; `curve.ts` 24 to 26, 92 to 107         | Level in x and straight in y on the stringer                          | An end whose slope is given, and the slope of 3.1                                                                        |
| `outline-reader.ts` 62 to 171                                               | One side is read                                                      | Per side                                                                                                                 |
| `line-width.ts` 70 to 102                                                   | One side's rail                                                       | The mean of the two, as its rule says                                                                                    |
| `room.ts` 89 to 131, 144 to 185                                             | The other half is `-y`; the room is even over the stringer            | The samples of both halves in one closed run                                                                             |
| `section.ts` 155 to 183                                                     | The five numbers and the hard edges depend on x alone                 | On the side and l too (3.3). The same change as a notch's own edge needs, so it is made once                             |
| `ring.ts` 31 to 74, 77 to 90, 136 to 169                                    | Level and straight at the ends                                        | Slopes given at the ends; both halves chosen together, then the two by two of 3.4                                        |
| `edges.ts` 69 to 94, 107 to 140, 154 to 194                                 | One half's places; its spline is level and straight at the ends       | Per side, with the stretch that runs over the stringer solved as the ring is                                             |
| `heights.ts` 127, 142                                                       | Even in y                                                             | Nothing: that stays true                                                                                                 |
| `heights.ts` 89 to 108, 136 to 137                                          | A contour is on both sides                                            | It reads the sign of y                                                                                                   |
| `foam.ts` 39 to 40                                                          | One half is looked at                                                 | The whole width                                                                                                          |
| `knots.ts` 16 to 39                                                         | Knots across run to the stringer; one outline's joints                | Across the whole width; the right half's own beside the left's                                                           |
| `panel.ts` 72 to 117                                                        | An end edge is a half and its mirror; so are the knots across         | An end edge is the two halves of the foot, joined; the knots across are both sides'                                      |
| `panel.ts` 159 to 233                                                       | One pair of corners, one side, y = 0 in the middle by hand            | The plan of 3.5                                                                                                          |
| `panel.ts` 236 to 344                                                       | Heights solved on one half and copied                                 | On the whole width. `rise` reads the ring's half the place lies on                                                       |
| `panel.ts` 356 to 410, 443 to 446                                           | Misses and seams are looked for up to w = 1/2                         | Up to 1, and both seams                                                                                                  |
| `build.ts` 124 to 163, 199 to 206, 209 to 257, 260 to 286, 336              | One plan, one set of places, one ring, one length                     | A pair of each; the board starts and ends at the least and the greatest x of both. A step takes over the side not pulled |
| `reading.ts` 22 to 48                                                       | A place is a share of the one half                                    | A side and a share                                                                                                       |
| `run.ts`, `refuse.ts`, `heights.ts` else, rocker, deck and lines everywhere |                                                                       | Nothing                                                                                                                  |

**`packages/board2/src/clean/`**

| File and lines                                                           | Takes for granted                                                                    | Instead                                                                                                                                              |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `finish.ts` 38 to 49, 62                                                 | One ring and one pair of corners stand for both sides                                | `ring` for the left and `right?` beside it; a panel has a second pair of corners                                                                     |
| `finish.ts` 115 to 121, 160 to 180                                       | One seam, one ring to check                                                          | Per side                                                                                                                                             |
| `finish.ts` 141, 148                                                     | A face whose name ends in " -" is a mirror and points the other way                  | Each half's own normal                                                                                                                               |
| `faces.ts` 40 to 92, 99 to 130                                           | A tip's face is a piece and its mirror; every other face is there twice              | The left's piece joined with the right's, the lengths along made to agree; else each half's own faces, named left and right                          |
| `corners.ts` 32 to 60                                                    | The foot goes straight across at both ends                                           | Per side. It finds the corner at any slant under 45 degrees (5)                                                                                      |
| `seam.ts` 8 to 13, 30 to 68                                              | An end edge is met at w up to 1/2, in the middle on the stringer                     | Per side, with where the stringer lies on that end edge                                                                                              |
| `folds.ts` 208 to 234                                                    | The whole panel is looked at already                                                 | Nothing; the length is the mean of the two                                                                                                           |
| `mesh.ts` 74 to 83, 185 to 244, 257 to 352                               | One ring net; the panel's rows and its edge's points are mirrored                    | A net for each ring; the panel's edge takes its points from the ring of that side                                                                    |
| `mesh.ts` 416 to 449, 456, 460 to 525                                    | Half a panel ends at w = 1/2; the second ring is the first with -y                   | The whole panel; each ring as it is                                                                                                                  |
| `section.ts` 19 to 77, 114 to 212                                        | A cut is made through one half, and ends twice on the stringer                       | Through the whole board, one closed line. It is handed on as two halves, each from the bottom's middle round its rail to the deck's, so callers stay |
| `section.ts` 219, 252 to 275, 298, 359 to 371                            | A line `[y, z]` with y > 0                                                           | One for each side                                                                                                                                    |
| `drawing.ts` 30 to 50, 158 to 193                                        | Half an outline, half a cut; the stringer is w = 1/2; the widest place is one side's | Both halves; the stringer is found where y = 0, as a cut is where x is; the widest place is where left and right together are widest                 |
| `measure.ts` 99 to 107                                                   | The area is twice one side's                                                         | The sum of the two. Volume, centre and surface go through all the faces already                                                                      |
| `numbers.ts` 106, 124, 132 (`93a05f2`)                                   | The stringer is w = 1/2; a width is twice one side's                                 | As in `drawing.ts`; left and right together                                                                                                          |
| `chain.ts` 96 to 100                                                     | The mirror                                                                           | Stays, for boards with equal sides                                                                                                                   |
| `surface.ts`, `source.ts` and the rest of the older route in this folder | Refuse such a board (`surface.ts` 42)                                                | Nothing: they go with the old engine                                                                                                                 |

**`packages/store/src/curves/`**

| File and lines                                                                          | Takes for granted                                   | Instead                                                                                                                           |
| --------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `outline-edits.ts` 41 to 88, 187 to 235                                                 | A point is a point of the one outline               | Run on `sideOf`. The two points on the stringer are written to both sides, with their radius                                      |
| `outline-edits.ts` 91 to 105, 133 to 184                                                | The width is twice the half; an end's too           | Left and right added at one place along the board; scaling scales both                                                            |
| `tail-edits.ts` 77 to 215, 218 to 273, 286 to 301                                       | Every tail is drawn and recognised as a mirror pair | Run on `sideOf`, with the point on the stringer given by the side that is cut deeper (12, question 3)                             |
| `rail-edits.ts` 36 to 87, 104 to 140; `section-edits.ts` part `'rail'`; `rail-bends.ts` | One rail, one tail edge                             | Run on `sideOf`; an edge that was on both sides becomes two                                                                       |
| `curves-store.ts` 141 to 186                                                            | No action says which side                           | Those for the outline, the rail and the edges get one. Four new ones: split, copy across, make the same, and the side of a hollow |

**`apps/web/src/workers/`, `packages/export/src/sheets/`**

| File and lines                                 | Takes for granted                                                             | Instead                                                                                                    |
| ---------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `nurbs-curves.ts` 45 to 54, 82 to 109          | A cut is half a line with one rail                                            | Two halves, a rail each                                                                                    |
| `nurbs-curves-export.ts` 50, 64, 76 to 98, 107 | The length is the half outline's last point; the width is twice; "half width" | Both halves; "left 26.4, right 25.7"                                                                       |
| `sheets/board.ts` 10 to 11, 16 to 32           | Half an outline and half cuts                                                 | One of each for a side                                                                                     |
| `sheets/pdf.ts` 112 to 133, 164 to 175         | One half template for both sides                                              | Two, marked LEFT and RIGHT with "this side up". A half template that is turned over is the wrong side here |
| `sheets/dxf.ts` 75 to 79, 93 to 104            | Out along the outline and back along its mirror                               | Back along the other side; the cuts whole                                                                  |
| `docs/design/curves-exports.md` 29             | "The two sides never differ on this engine"                                   | Changes with it                                                                                            |

**`apps/web/src/curves/`**

| File and lines                                                                       | Takes for granted                                                 | Instead                                                               |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------- |
| `outline-view.ts` 21 to 24, 35 to 40, 51, 74 to 87, 95 to 98, 107 to 109, 121 to 136 | One side has points and a comb, the other is drawn as `-y`        | Both from the board; the side worked on is strong and has the handles |
| `board-points.ts` 32, 39 to 60                                                       | A point of the outline is its number                              | A side and a number                                                   |
| `OutlinePanel.tsx` 174; `outline-view.ts` 137                                        | "Width" is twice a point's distance                               | The point's own distance from the stringer, once the sides differ     |
| `CutPlan.tsx` 53 to 71, 99 to 121, 212 to 217                                        | One outline, and the left half drawn on the right                 | Each side's, and turned over (6)                                      |
| `section-view.ts` 51 to 55, 156 to 157, 179 to 206, 219 to 230                       | Half a cut and its mirror, for the drawing and for the tape in 3D | The two halves                                                        |
| `SectionView.tsx` 2, 23, 35                                                          | "The right rail"; the width is twice the half                     | The side it is                                                        |
| `use-curves-surface.ts` 83 to 87; `CurvesApp.tsx` 105                                | The width is twice the greatest y                                 | The greatest less the least                                           |
| `CurvesApp.tsx` 637                                                                  | "The other side does the same"                                    | Only while the switch is on                                           |
| `outline-pictures.ts`, `section-pictures.ts`                                         | Little pictures of equal sides                                    | Nothing                                                               |

`side-view.ts`, `RockerPanel.tsx` and `DeckPanel.tsx` know nothing of sides and stay.

**The fins** (commit `93a05f2`). The surface does not know of them. So the third column is all that fins which differ on equal sides need. The last one comes with two outlines.

| File and lines                                                      | Takes for granted                                                                                    | Different fins, equal sides                                                                              | Two outlines                                                                                          |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `core/types.ts` 109, `core/board-file.ts` 165                       | A fin is in the centre or one of a pair                                                              | The two words of 2. `checkFins` stays as it is                                                           | Nothing more                                                                                          |
| `core/fin-plan.ts` 83 to 131                                        | The right fin is the left one's mirror. Front, rear and a quad's shallow boxes are told by the pairs | A fin alone gives one plan, with its side. Front and rear go by the fins of its own side                 | `outAt` is asked for a side                                                                           |
| `core/fins.ts` 262 to 311                                           | The right fin's body, pockets and warning are the left one's                                         | A fin alone is checked by itself: "The front left fin: its box hangs over the rail."                     | Each fin has its own body, and is looked for over the whole bottom and not over half of it (45 to 81) |
| `store/curves/fin-edits.ts` 38 to 106                               | What is done to one side is done to the other. A setup is known by its count of pairs                | A pair turned into a left and a right fin, and back. A set with a fin alone is "one of the shaper's own" | A fin is held inside its own side's rail                                                              |
| `store/curves/rail-edits.ts` 44, 73 to 81                           | A hard edge that follows the fins ends at the front pair                                             | At the front fin that stands furthest forward (O)                                                        | Each side's edge at its own front fin                                                                 |
| `fins-view.ts` 26, 48 to 50, 117 to 121; `FinsPanel.tsx` 169 to 177 | A pull moves both                                                                                    | The switch of 6                                                                                          | Nothing more                                                                                          |
| `sheets/pdf.ts` 132                                                 | The half template shows the left side's fins                                                         | It says for each fin which side it is on                                                                 | Two templates (above)                                                                                 |

The drawing for a cutter and `sheets/board.ts` give every fin its side already.

**The paper.** The engine hands over each half with its y outward, and the two always meet: both outlines have the same first and last point on the stringer, and so have both halves of a cut (M: 0 on the 96 cuts of half a swallow beside half a round pin).

- **What to read.** `drawBoard(c)`: `outline` and `right`, and in each cut `line` and `right`. `right` is only there where the sides differ. `planBands(c, ask, right)` gives one side's flats. `planFins` asks for the outline of a side.
- **Two outline templates, LEFT and RIGHT,** each as it lies on the deck with the nose to the right: the left one above its stringer line, the right one below, and on both "This side up". A template that is turned over is the other side's shape, which is wrong here. Each has its own half widths and the fins of its side, and both the centre fin.
- **At the tail both have a mark on the stringer line where the outlines cross it,** and it is where to lay them together. The tail's furthest point can lie beside the stringer: the tip of the half swallow reaches 3.4 further than the crossing (M). So the ticks count from the tail's tip on both, and a board's length is `shapeNumbers`' and not the outline's last point.
- **The crossing may be at a slant.** There each template ends in an angle that is not square, and the saw line goes on from the one into the other. So the end is cut once the two are laid together, not half by half.
- **Cuts whole:** the left line up and the right one back, one closed line, seen from the tail with left on the left. Where only one side reaches a place, behind a crotch, the other's line is empty, and what is drawn is the loop round that tip.
- **DXF:** the outline out along `outline` and back along `right` with its y turned over, the two shared points once. The cuts as above.
- **Rail bands a side at a time,** a sheet for each, marked. The places along the board are the same for both. `skipped` says where a side does not reach.
- **Words:** "52.1 wide, left 26.4, right 25.7". A board whose sides are equal keeps the paper it has.

**When this is built,** `core-design.md` changes with it: rule 2 ("crosses the stringer squarely") and the nose and the tail in 3.2.

## 8. What is refused, and in which words

| When                                                           | Words                                                                                                                                                          |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The two outlines do not start or end on the same point         | "The two sides of the outline do not meet on the stringer at the tail." Only a file made by hand can say this                                                  |
| The outline crosses the stringer 45 degrees or more off square | "The outline crosses the stringer too flat at the tail. Turn its end more square to the stringer."                                                             |
| One side is over three times as wide as the other              | "The left side is more than three times as wide as the right 4.0 cm from the tail. Bring the two nearer to each other there."                                  |
| Everything a side can break by itself                          | Today's words with the side: "The corner 2.0 cm from the tail, on the right side, has no room for a radius of 1.5 cm. Make it smaller, or the corner sharper." |

## 9. The first test: can it be wrong?

**The plan of the deck and the bottom between two different sides** is the only new shape here. Everything else is today's work done twice, or a small system with one answer. So it was tried first, in throwaway scripts: the outlines and rails of the six starting boards, the room of rule 6 over the whole line, and 3.5's plan on a fine grid.

| Boards (M)                                                                                           | Tried | Folds | Widths differ at most | Slant on the stringer at most |
| ---------------------------------------------------------------------------------------------------- | ----- | ----- | --------------------- | ----------------------------- |
| Two tails of one length that meet on the stringer (squash, square, diamond, round, rounded pin, pin) | 60    | 0     | 1.4 times             | 25 degrees                    |
| Half a fish or a swallow beside a squash, a round tail or a pin                                      | 65    | 0     | 1.2                   | 45                            |
| A tail cut at a slant, one corner 3 to 10 further forward                                            | 52    | 0     | 1.2                   | 37                            |
| Two notches with unlike tips                                                                         | 20    | 0     | 1.1                   | 30                            |

Where the plan is tightest, beside a corner of a panel, its Jacobian is 0.10 to 0.11 of its usual size. The same boards with equal sides go down to 0.11. Not tried: the heights and joins of a finished surface.

**The first test of real code** is the outline and the ring of 3.1 and 3.4 on a board with equal sides, written as two sides, against today's. **They must agree to rounding** (1e-9). That checks the two by two systems, their signs and the mean of rule 4 in one go. Then half a fish beside half a round tail as one closed skin, with its joins within 0.05 degrees.

## 10. What was weighed

**The record.**

|                              | Only what differs is added (this note)                 | A left and a right with everything in them  | `right` holds lists too                     |
| ---------------------------- | ------------------------------------------------------ | ------------------------------------------- | ------------------------------------------- |
| Files saved before           | Read as they are                                       | Need version 2 and a rule to turn them over | Read as they are                            |
| An edge that both sides have | Is one record                                          | Is two, and has to be changed twice         | The same, as soon as one other edge differs |
| A concave over the stringer  | Cannot be stored for one side                          | Can, and has to be refused                  | The same                                    |
| "Both the same"              | Take out `right` and what says it is on the other side | Copy                                        | Take out `right`                            |

**The ring.**

|              | Two halves that share slope and curvature on the stringer (this note)  | One closed loop                         |
| ------------ | ---------------------------------------------------------------------- | --------------------------------------- |
| The surface  | The same                                                               | The same                                |
| Solver       | The one there is                                                       | A closed spline, new in `packages/geom` |
| Today's code | Keeps its place from the nose (0) to the tail (1), and is called twice | Every place gets another meaning        |
| Equal sides  | The second half is the mirror, as now                                  | A path of its own, or other last digits |

**Across the deck** (M, on 90 pairs of tails).

|                             | The middle column lies on the stringer (this note)                              | Spread evenly from rail to rail |
| --------------------------- | ------------------------------------------------------------------------------- | ------------------------------- |
| The centre line             | Comes back as stored, but for the two ends                                      | Within 0.02 mm, everywhere      |
| Whatever reads the stringer | Finds it at w = 1/2, as today                                                   | Has to look for y = 0           |
| Folds                       | None. The tightest place keeps 0.77 of what the worse tail has with equal sides | None, 0.67                      |
| Controls                    | The same, within 10%                                                            | The same                        |
| Can fail                    | One side over three times the other                                             | Nothing of this kind            |

The first of each is recommended. The panel's corners stay where the foot heads at 45 degrees: half way to the end edge's own direction folds nothing either, but leaves 0.03 to 0.05 at the tightest place instead of 0.10.

**The older note** (`convert-features.md` 3) wanted the ring fitted over the whole loop, and a blend of the two rails at the nose and the tail. The blend stays (3.3). The fit is gone, and so is its worry about a jump in the data.

## 11. What it costs

**Work.** The order that keeps every step small: the fins by themselves, whenever they are wanted; then the pair of halves inside the engine with the second one still the mirror, which changes no board by a bit; then two outlines and two rails; then the cut, the drawings and the paper; then the screen and the file.

**A step of a drag** (A, from `core-design.md` 3.4), once the sides differ:

| Work              | Today, ms | Two sides | Why                                                   |
| ----------------- | --------- | --------- | ----------------------------------------------------- |
| The ring          | 1 to 2    | 2 to 4    | Two halves                                            |
| The two panels    | 0 to 6    | 0 to 14   | The whole width in place of half, and a few more rows |
| The room          | 1 to 2    | 2 to 4    | Twice the samples                                     |
| The hard edge     | 1         | 2         | Two halves                                            |
| The triangles     | 2 to 4    | 3 to 6    | The panels are drawn whole already                    |
| **At the median** | 7 to 17   | 11 to 32  |                                                       |

So the outline of such a board, which takes 33 to 39 ms at the 99th percentile today, will take about twice that and miss the owner's mark of 30. It can still be followed: a board that a newer one overtakes is skipped. Boards with equal sides keep today's times.

**Export.** One closed solid of whole four-sided faces, as today: the deck, the bottom, a left and a right rail, and the pieces of the nose and the tail. Nothing is trimmed. The volume, the areas and STL go through the list of faces and need nothing.

## 12. Settled

1. **The two sides are called left and right** (owner), as you stand on the board and look to the nose. It is what a shaper marks on a blank.
2. **A vee belongs to both sides** (O). With more of it on one side its curvature would jump on the stringer, a line you can find with your fingertips but not see.
3. **Half a swallow beside half a round pin** ends on the stringer where the cut is deepest, so the round side is shorter by the depth of the cut (O). The outline stays one line that a saw can follow (A).
