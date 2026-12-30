# Two different sides (formulation 2026-12-24, built 2026-12-26)

Status: **the engine is built** (`packages/board2/src/core/` and `clean/`): the surface with its checks and refusals, triangles, cuts, numbers, the drawing, rail bands, readings, fins, STEP and STL. So are the paper and the DXF (`curves-exports.md`), the store's edits and the switch (`side-edits.ts`, `SideSwitch.tsx`). The switch is hidden until every drawing on the screen goes by both sides. Open: the cut across on the screen (7), and channels on such a board, which are refused. Tags as in `core-design.md`: **M** measured, **S** from a source, **A** argued, **O** our own choice of number. Lengths in cm unless stated.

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

A notch's edge (`core-notch-edges.md`) is one record for the whole cut, and stays one. A side that is not cut has none of its own: it only takes part in the cut side's within 10 of the stringer (3.3).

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

Each side has a line width of its own (rule 4). The board's is nearly their mean where they are nearly the same, and nearly the wider one where one side ends before the other:

```
W = ((left^8 + right^8) / 2)^(1/8)          8 is our own choice (O)
```

The plain mean, which this note had first, is wrong at a tail whose sides end at different places: the lines of the deck run down past the line width, and by the mean the tip of half a fish would lie where deck and bottom have met.

So the deck and the bottom are the same function of the distance from the stringer on both sides. They are level across the stringer, with continuous curvature. What is on one side only, a double concave or a set of channels, comes to nothing before the stringer with its slope and its curvature.

### 3.3 The rails

Each side's five numbers and its hard edges are read at x from its own curves. Round the two ends the one side's go over into the other's: over the last 10 of the outline before the stringer and the first 10 beyond it (O), with `up`, rule 8's step. With d how far the place is from the stringer along its own outline, on either side:

```
t = up((10 - d) / 20)                          0 at 10 and further in, 1/2 on the stringer
every number = (1 - t) · own(x) + t · the other side's(x)
```

The other side's numbers are read at the same x. Only the edge of a notch goes by the place on the outline, and is read on the other side at the same distance d.

On the stringer both sides get the mean of the two, to the last bit. A side whose tail is cut does the same: its rail goes over within 10 of the stringer and not only behind its corner, as this note had it first. This is not only for looks: with each side's own rail right up to the stringer the deck's edge has a step there, and 8 of 90 decks folded; with the change none does (M). The room of rule 6 is worked out over the whole closed line, once.

**The edge of a notch** has one pair of widths for the board, kept within the room of both sides. Where one half is cut and the other is round the slope in the middle starts at the mean of the two sides' own, so a handle there moves half as far as its number (`notchSlope`, `per`).

### 3.4 The ring

Each half of the ring is today's: the exact sections at its stations, and a cubic spline over the outline's length through each of the 33 numbers (x, y and z of eleven controls). Today the two conditions at the stringer are "level" and "straight", which only hold for a mirror. In their place, with f the left half's spline over the outline's length from the nose, L long, and g the right half's, M long:

```
at the nose      f(0) = g(0)      f'(0) = -g'(0)      f''(0) = g''(0)
at the tail      f(L) = g(M)      f'(L) = -g'(M)      f''(L) = g''(M)
```

The first is so by itself: one exact section stands on the stringer. The slopes at the two ends are the two unknowns, and the curvatures the two equations. Both halves are solved by the solver there is (`prepareInterpolation`, with the slope given at each end), and the two slopes come from a system of two by two. On equal sides it gives today's ring.

So the ring is one smooth closed band with continuous curvature all the way round, and nobody has to say what happens at the nose and the tail.

**At a slant the rail's section on the stringer stands at a slant too.** Its widest line is on the stringer there, and the rest of it lies beside: one side's rail covers a little of the other's half. Beside the crotch of half a swallow next to half a round tail that is so for 2.5 along the board (M). A cut across is taken to y = 0 on either side, whichever half of the ring lies there.

### 3.5 The deck and the bottom

Each stays **one** surface from rail to rail. Four things change in `panelOn`:

1. **Four corners of its own.** Each half has its nose and its tail corner where its own foot heads at 45 degrees, as now, and goes on nearer to the board's own direction for 1 at least: a tip beside the stringer can turn back sooner.
2. **Along the board** u is the left side's share of its outline, and the right side's runs evenly beside it between its own corners. The knots are both sides' together.
3. **The two end edges** are the ring's foot from the left corner over the stringer to the right corner, by its length. The stringer is then no longer in the middle of an end edge if one side of it is longer.
4. **The plan.** With L and R the two sides' feet, w from 0 on the left to 1 on the right, and n and t the shares of each end's own shape that are left (today's `ease`):

   ```
   P = (1 - w) L + w R  +  n · offN(w) + t · offT(w)  +  4w(1 - w) · rest(u)
   ```

   `off` is how far an end edge lies off the straight line between its corners. `rest` is what the middle column, w = 1/2, still needs to run evenly in x from the middle of the one end to the middle of the other, as today, **and to lie on y = 0**. On equal sides nothing is needed in y, and this is today's plan.

So the stringer is the middle column, and the stored centre lines come back on it as they do today, but for the stretch at each end over which the end's own shape is eased out (6, or three times its depth). There the stringer is a line beside the middle column if the two sides of the end differ. The height on it is within the panel's limit of 0.02 mm (M: 0.01 mm at most on 26 pairs of tails). Whatever reads the stringer there looks for y = 0 across the row.

The heights are solved as today, over the whole width instead of over one half.

**When it cannot fold across.** With a the left side's width there and b the right side's, y goes from a to -b as `a(1 - w) - bw - 2w(1 - w)(a - b)`. Its slope at the two ends is `b - 3a` and `a - 3b`. So it goes one way only as long as neither side is more than three times as wide as the other. Drawn boards agree: they build up to about 3 times, and fold from 3.2 on (M).

## 4. Continuity, and the special places

| Place           | What holds                                                                                                                                                                                                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stringer        | Deck and bottom are inside one surface, level across it, continuous curvature. The same with a double concave or channels on one side only                                                                                                                                        |
| Nose and tail   | The outline, the ring and its hard edge go over the stringer with continuous curvature, square or at a slant. The rail numbers are smooth there with their first two derivatives                                                                                                  |
| Tips beside it  | A tail whose furthest point is not on the stringer is one of the two halves being longer. Nothing special happens there                                                                                                                                                           |
| Notch           | Its deepest place on the stringer is shared. The two walls and tips may differ. A tail picked for one side sets it for both, and the other side's cut becomes as much deeper or shallower all along. A deepest point beside the stringer is one more point of that side's outline |
| Widest line     | Each side's own outline, upright, as today                                                                                                                                                                                                                                        |
| Panel's corners | Four, each at 180 degrees as now, no longer opposite each other. The joins are judged from 1 off each                                                                                                                                                                             |
| Faces           | A nose, or a tail edge or a crotch that both sides have, is one face over the stringer. Two tails of different kinds end in two faces that meet on the stringer, with a smooth line between them                                                                                  |

## 5. Assumptions and known failure modes

- **The two outlines have the same two points on the stringer.** A pull on the tail's point moves both sides.
- **The outline crosses the stringer less than 45 degrees off square.** Past that one side of an end has no corner for its panel. Refused. Of the 197 boards of 9 one comes to it: half a fish beside half a sharp pin, on the Mid length.
- **Neither side is over three times as wide as the other** (3.5), at the deck's or the bottom's edge. No usual board comes near that: at most 1.4 times (M).
- **Two very different tails** lean the lines across: the corner on the one side stands further forward than on the other. A fold there is found when the board is let go of, as today.
- **A cut beside a round half needs a rounder middle.** The arc there turns less than between two cut halves, and a small one is all but straight. On half a swallow beside half a round pin 3 mm is refused, with the radius it needs (4.2 mm). `side-edits.ts` starts such a tail at 15 mm.
- **A cut across near a slanted crotch** can miss one of the rail's three lines on a side, or meet it twice, because the other side's rail covers the stringer there (3.4). Whoever reads the marks of a cut has to live without them.
- **A hard edge on one side only** goes over to the soft one within 10 of the stringer on either side (3.3), so beside it the other half is not fully soft.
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

Left is y > 0 in every drawing: on the left seen from the tail, and up when the nose is to the right.

**In the store** this takes one idea and few changes. Every edit today is a function from a board to a board. `sideOf(board, 'left')` is the board whose both sides are that one: a plain board of today's kind. So an edit of one side is: take `sideOf`, run today's edit, and put the outline, the rail and the edges back as that side's (`side-edits.ts`).

## 7. Where it is

**One idea carries it:** a side is a half in its own frame, from the nose to the tail and with y outward. What was written for the one half runs once for each. Only what runs over the stringer knows of both. On a board with equal sides nothing of this runs, and its surface is the same to the last bit as before (M: 520 surfaces, 9).

| File                                          | What it does for two sides                                                                                                                                                                                                                                                             |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/types.ts`, `core/board-file.ts`         | The record of 2                                                                                                                                                                                                                                                                        |
| `core/sides.ts`                               | `differs`; `sideOf`, the plain board whose both sides are one of this one's; the rail going over (3.3)                                                                                                                                                                                 |
| `core/meeting.ts`                             | The two slopes on the stringer (3.1, 3.4), for the outline, the ring and an edge's strip                                                                                                                                                                                               |
| `core/outline.ts`, `room.ts`, `line-width.ts` | Both outlines at once; one room round the closed line; the joined line width (3.2)                                                                                                                                                                                                     |
| `core/ring.ts`, `edges.ts`                    | The two halves of the ring, and the hard edges on them                                                                                                                                                                                                                                 |
| `core/panel.ts` on `core/patch.ts`            | The panel between four different edges (3.5)                                                                                                                                                                                                                                           |
| `core/build.ts`                               | `shape.right` and `parts.right`, there only where the sides differ                                                                                                                                                                                                                     |
| `clean/`                                      | The faces, triangles, cuts, drawing and numbers read `right` where it is there, and `cutClean` gives the right half beside the left. `traceClean`, `railAt` and `notchSlope` (both in `core/reading.ts`) and `planBands` take the side as their last argument: the left one without it |
| `store/curves/side-edits.ts`                  | An edit of one side is today's edit of `sideOf`, put back as that side's                                                                                                                                                                                                               |

The fins ask for the outline of their own side, and are looked for over the whole bottom. The surface does not know of them.

**The cut across on the screen** (`workers/nurbs-curves.ts`, `cutOf`) sends both halves, each with its rail, and each side's slope into a notch. The page draws both and takes its points, handles and numbers from the side in hand (`curves/half.ts`).

**The paper** (built, `packages/export/src/sheets/`). The engine hands over each half with its y outward, and the two always meet: both outlines have the same first and last point on the stringer, and so have both halves of a cut (M: to the last bit on 95 cuts of half a swallow beside half a round pin).

- **What to read.** `drawBoard(c)`: `outline` and `right`, and in each cut `line` and `right`. `right` is only there where the sides differ. `planBands(c, ask, right)` gives one side's flats. `planFins` asks for the outline of a side.
- **Two outline templates, LEFT and RIGHT,** each as it lies on the deck with the nose to the right: the left one above its stringer line, the right one below, and on both "This side up". A template that is turned over is the other side's shape, which is wrong here. Each has its own half widths and the fins of its side, and both the centre fin.
- **At the tail both have a mark on the stringer line where the outlines cross it,** and it is where to lay them together. The tail's furthest point can lie beside the stringer: the tip of the half swallow reaches 3.4 further than the crossing (M). So the ticks count from x = 0 on both, and a board's length is `shapeNumbers`', because the nose's furthest point can lie beside the stringer too.
- **The crossing may be at a slant.** There each template ends in an angle that is not square, and the saw line goes on from the one into the other. So the end is cut once the two are laid together, not half by half.
- **Cuts whole:** the left line up and the right one back, one closed line, seen from the tail with left on the left. Where only one side reaches a place, behind a crotch, the other's line is empty, and what is drawn is the loop round that tip.
- **DXF:** the outline out along `outline` and back along `right` with its y turned over, the two shared points once. The cuts as above.
- **Rail bands a side at a time,** a sheet for each, marked. The places along the board are the same for both. `skipped` says where a side does not reach.
- **Words:** "52.1 wide, left 26.4, right 25.7". A board whose sides are equal keeps the paper it has.

## 8. What is refused, and in which words

| When                                                                                  | Words                                                                                                                         |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| The two outlines do not start or end on the same point, or have different radii there | "The two sides of the outline do not meet on the stringer at the tail." Only a file made by hand can say this                 |
| The outline crosses the stringer 45 degrees or more off square                        | "The outline crosses the stringer too flat at the tail. Turn its end more square to the stringer."                            |
| A panel folds where one side is over three times as wide                              | "The left side is more than three times as wide as the right 4.0 cm from the tail. Bring the two nearer to each other there." |
| Everything a side can break by itself                                                 | Today's words with the side before them: "On the right side, the radius of the corner ..."                                    |
| Channels on a board whose sides differ                                                | "This version cannot build channels on a board whose two sides differ yet."                                                   |

## 9. The first test: can it be wrong?

**The plan of the deck and the bottom between two different sides** is the only new shape here. Everything else is today's work done twice, or a small system with one answer. So it was tried first, in throwaway scripts: the outlines and rails of the six starting boards, the room of rule 6 over the whole line, and 3.5's plan on a fine grid.

| Boards (M)                                                                                           | Tried | Folds | Widths differ at most | Slant on the stringer at most |
| ---------------------------------------------------------------------------------------------------- | ----- | ----- | --------------------- | ----------------------------- |
| Two tails of one length that meet on the stringer (squash, square, diamond, round, rounded pin, pin) | 60    | 0     | 1.4 times             | 25 degrees                    |
| Half a fish or a swallow beside a squash, a round tail or a pin                                      | 65    | 0     | 1.2                   | 45                            |
| A tail cut at a slant, one corner 3 to 10 further forward                                            | 52    | 0     | 1.2                   | 37                            |
| Two notches with unlike tips                                                                         | 20    | 0     | 1.1                   | 30                            |

Where the plan is tightest, beside a corner of a panel, its Jacobian is 0.10 to 0.11 of its usual size. The same boards with equal sides go down to 0.11. Not tried: the heights and joins of a finished surface.

**What the finished engine gives** (M):

- **Equal sides stay as they were.** 344 boards (the six starting boards, with eight tails and six rails each, and with a swallow's and a fish's own edge; five test boards with four sets of hard edges) and the drags of 44 of them, 520 surfaces in all: the ring, the panels, the faces, their knots and their joins are the same bits as at `6851ad4`, before anything of this note was built. So are 240 meshes, cuts, volumes, drawings and files of 12 boards, against `ae69c2f`, before the panels and all that hangs on the surface.
- **Two sides written the same** give the board with equal sides: controls within 1e-11, volume and areas within 1e-9.
- **Half of each of two flat planks** has the mean of their volumes and areas within 1e-5.
- **Half a swallow beside half a round tail,** plain and with an edge, a hard tail and a hollow on one side each, and a squash with a wing on its right side: one closed skin inside every limit that goes for equal sides.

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

The first of each is what is built. The panel's corners stay where the foot heads at 45 degrees: half way to the end edge's own direction folds nothing either, but leaves 0.03 to 0.05 at the tightest place instead of 0.10.

**The older note** (`convert-features.md` 3) wanted the ring fitted over the whole loop, and a blend of the two rails at the nose and the tail. The blend stays (3.3). The fit is gone, and so is its worry about a jump in the data.

## 11. What it costs

**A step of a drag,** in ms, on half a swallow beside half a round pin and on the Shortboard with a narrower, softer right side; beside them the boards whose both sides are the left one's (M: one step in ten was faster, of 30; engine only, on a busy machine):

| What is pulled     | Two sides | Equal sides | Of it the surface | Comes out as it was, though worked out again                                                                     |
| ------------------ | --------- | ----------- | ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| One side's outline | 52 to 57  | 22 to 25    | 36 to 43          | The other outline as it is read, its samples and its line width: 1                                               |
| Rocker             | 46 to 49  | 17 to 20    | 33                | The widths, the slope into the notch: 1.5                                                                        |
| Bottom             | 34 to 39  | 13 to 15    | 20 to 22          | The same: 1.5                                                                                                    |
| Deck               | 32 to 35  | 12 to 14    | 19                | The same, and the fins: 3                                                                                        |
| One side's rail    | 32 to 34  | 11 to 14    | 18 to 20          | The fins, the widths, the other side's sections that are not near an end (4 to 6 of 10): 2                       |
| One hard edge      | 17 to 18  | 8 to 10     | 3 to 4            | The fins, all the numbers, the slope: 5 to 6. The other side's strip changes by 0.002 mm, near the stringer only |

- **The other side's rail does change when one outline is pulled,** by a fifth of the pull, because the line width is the board's and not a side's. So both halves of the ring and both panels have to be solved.
- **Keeping what comes out as it was** saves 1 to 3 of a step, and a third of it for a hard edge. It is not built.
- **What costs is the two panels:** 10 to 17 each, against 3 to 4 on equal sides. The whole width is solved and not half of it, on the knots of both outlines: 92 controls along the board and not 48. The numbers on the card take 3.5 against 0.3, because the stringer near the ends is looked for.

An outline of such a board misses the owner's mark of 30. It can still be followed: a board that a newer one overtakes is skipped. Boards with equal sides keep their times.

**Export.** One closed solid of whole four-sided faces, as today: the deck, the bottom, a left and a right rail, and the pieces of the nose and the tail. Nothing is trimmed. The volume, the areas and STL go through the list of faces and need nothing.

## 12. Settled

1. **The two sides are called left and right** (owner), as you stand on the board and look to the nose. It is what a shaper marks on a blank.
2. **A vee belongs to both sides** (O). With more of it on one side its curvature would jump on the stringer, a line you can find with your fingertips but not see.
3. **Half a swallow beside half a round pin** ends on the stringer where the cut is deepest, so the round side is shorter by the depth of the cut (O). The outline stays one line that a saw can follow (A).
4. **Our own choices, for the owner to confirm:** the board's line width goes by the wider side where the other has ended (3.2); one side's rail goes over into the other's within 10 of the stringer (3.3); a width is left and right together, and the widest place is where their sum is greatest; the rail bands of both sides are set out at the same places; each fin of a pair is named and warned of by itself once the sides differ.
