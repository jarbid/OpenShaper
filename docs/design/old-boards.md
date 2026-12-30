# Old boards on the new engine

A board of the older editor, or a file of BoardCAD, Shape3D or SurfCAD, is converted **once, when it is opened**, into
the stored board of `core-design.md` 2. The screen then says how far the board moved and what was left out. After that
the new board is the board: nothing of the old one is kept, and nothing is fitted again.

Limits (owner): 3 mm at most and 1 mm typical (what 95% of the surface is within), both ways, and the bottom's own shape
within 0.5 mm (`CONVERSION_BUDGET`). The fewest points that keep to that, as wide apart as it allows.

The code is `packages/board2/src/convert/`: `readDocument` for a `.board` of the older editor, whether it comes from a file or
is one that the browser still keeps, `readKernel` (`src/classic/old-board.ts`) for a board that `packages/io` has read, and
`convert` for both. Its constants are `CONVERSION` in `clean/budget.ts`. On the screen all of it is in a worker of its own
(`apps/web/src/workers/old-boards.ts`), which is loaded with the first such file and is its only way to the older engine.

## 1. What is read of an old board

One narrow interface, `OldBoard`, and one adapter for each kind of original. All of it is the left half (y >= 0), in cm,
tail at x = 0. The original is read directly, and what is measured against is the original's own surface.

| Read                                                 | Older editor's document               | Kernel board (`.brd`, `.s3d`, `.s3dx`, `.srf`) |
| ---------------------------------------------------- | ------------------------------------- | ---------------------------------------------- |
| Outline: its smooth pieces, its corners              | its chain; the radii its engine used  | its Bezier curve; a corner is a break in it    |
| Heights of deck and bottom at (x, y)                 | rocker, deck, station curves, records | the lofted section at x                        |
| Rail at x: five numbers, and the angles of its edges | its rail keys                         | read off the lofted section (`sectionRail`)    |
| Vees, hollows and fins on record                     | its records                           | the fin setup; the rest is in the sections     |
| Its own surface, as triangles                        | the older engine's mesh               | the kernel's mesh                              |

A board of the older editor may have a right side of its own. That is read in the same way, as a mirror shows it.

An older document of sections becomes one of rails first, as in the older editor. Past where the rail starts, the deck and the
bottom are read straight on.

## 2. Each curve

Every curve is the stored kind: a cubic spline with continuous curvature through its points (`core-design.md` 2.1, rule
1). So whatever is read, the new board is as smooth as any board of the new engine. **Nothing is fitted** but the bottom of
some boards (below): a point has the old board's own value at its place, and what is chosen is only where the points are.

- **Outline.** One curve for each smooth piece, through points on the old outline, ends and corners among them, and one
  at the widest place, which a shaper takes hold of first. An end that crosses the stringer squarely (within 6 degrees)
  stays smooth there; any other end is a corner, and so is a turn of 10 degrees or more elsewhere. A corner keeps the older
  editor's radius, smaller where it has no room, as in that editor. A kernel board's corners are sharp and get the usual
  radius, or less where that cuts more off than 1.5 mm. None is under 2.5 mm: a sharper one folds the rail on some boards.
  Files often write a point twice, which is then one, or end a little beside the stringer: such an outline runs straight on
  to it, as a cut tail where that turns a corner with room for its radius, or else comes in to it over its last centimetre.
  Points are chosen among places 2 mm apart, a piece under 1 mm is left out, and so is an end that turns out again by less.
- **A cut through the tail** that a Shape3D file has as a 3D layer: the outline goes round it. It must be on both sides, reach
  from the stringer to the corner of a tail that is straight across (or the board would get shorter), and lean by 1 mm at most.
- **Rocker and deck.** The heights on the stringer, points at the same places, as the editor moves them together. The
  stored rocker is the bottom's line less what the contours lift at the stringer (a concave adds its full depth there).
- **Lines beside the centre,** at 1/2, 3/4 and 9/10 of the line width as on the starting boards, the three of a panel with
  points at the same places. They are read so that the new panel goes through the old one at 0.55, 0.8 and 0.95 of the half
  width, which starts the rail at the right height. In the last 2 cm of an end a line keeps its value. A deck that is more
  than 1 mm off typically with these gets one more line, at 1/4, and goes through the old one there too.
- **One more line on the bottom,** at 0.15, where the finished bottom is more than 0.5 mm off with these and gets nearer with
  it. Old bottoms often rise straight from the stringer or curl up late, which three lines cannot follow. Then the panel does
  not go through the old one at fixed places, but is as near to it as four lines can be:
  - _Solved_ at each place along the board: the four values with which the greatest of `|new - old| / limit` is least. The
    panel is the sum of four fixed curves across, one for each line; the shapes of the contours are taken off the old one. It
    is compared at 20 places from the stringer to where the old rail starts, limit 0.45 mm, and once read straight on to the
    outline, limit 0.8 mm, or a quarter of the rail's height there where that is less. The 20 stand closer together towards
    the rail: with even ones up to 0.2 mm more hid between the last two.
  - _Why the outline too:_ the rail hangs on the panel there, and may be 2 mm off by itself. By plain least squares the inside
    gets nearer at the rail's cost: one board's rail was then 3.8 mm off instead of 2.7.
  - _How:_ `minimaxFit` of the geometry package, least squares by Householder QR over and over, a place counting more the
    farther it is off. It also gives a bound that no four values can get under, and stops within 1/50 of the limit of that.
  - _Continuity_ is that of any lines: curvature across and along, level at the stringer. The values of neighbouring places are
    not tied to each other. They are only what is aimed at: the lines go through the fewest of them that keep the panel within
    the limits at every place, or within 1.1 times what the values themselves reach where that is more. In the last 2 cm of an
    end they keep their value.
  - _Assumed:_ the compared places tell the four curves apart. On the real boards the condition number is 1.6 to 95, mostly 2,
    and it takes 1 to 28 passes. Where QR finds them dependent, or the engine refuses the board, the bottom keeps its three
    lines and its flag.
  - _How it fails:_ four lines are not enough either (at best 1.3 and 1.4 times the limits on two of these boards), or 14
    points cannot follow them where a vee, a concave and a double change over at once; and in the last 2 cm. The line stays
    wherever the bottom gets nearer with it, also where the rail moves more for it: up to 0.3 mm more on these boards.
- **Rail.** The five numbers at places they share. They mean nearly the same in both engines: the older rail is a conic
  from the panel to the widest line, the new one a cubic that at 1/2 is that conic. The new one also has the same
  curvature on both sides of the widest line, stands square to the outline and narrows smoothly where the outline turns,
  and that is most of what a board moves by. The widest line stays at its height where a vee lifts the bottom.
- **A right side of its own** (`core-two-sides.md`) gets its outline if that is anywhere more than 0.8 mm beside the left one,
  or a corner rounded off by that much more or less, its rail if the left one is not as near there as a rail has to be, and its
  hard edges. If nothing is left of it, the board has two equal sides.
  - _On the stringer_ it is the turn from the one side into the other that makes a corner, not each side's own direction: a
    tail cut straight at a slant goes over smoothly, and a square side beside a slanted one meets it in a corner, which has
    one radius.
  - _Deck and bottom_ are one for both sides, at the same distance from the stringer equally high. The older editor stretches
    them over each side's own width, so on two widths they were not. The new ones are half way between the two, so that
    neither side is off by more than the other; past the narrower side's edge they go on as the wider one's do. With the
    left side's alone the sample's right side had no thickness left at its rail.
  - _What that costs:_ a side 6% wider than the other (1.4 cm) puts a board 3 mm off at most and 1.5 typical, 12% puts it 5 and
    3 off. The report says so, over both halves. A fourth line of the deck does not help there, and is not tried.
  - _How it fails:_ the deck and the bottom of the sample swallow, run on to the outline, are 0.5 to 1.1 mm apart there in the
    last 9 cm. Half way to those of a side 6% wider they cross before they reach it. Then the engine refuses the board, and it
    opens with its left side on both.
- **Vees and hollows on record** become contours of their kind with their widths, as near as the new formulas are to the
  older ones. One depth that comes in and goes stays that; any other is followed along the board.
- **Channels** become the new set by their own numbers, with nothing fitted: the count, the width, the flat between two, the
  depth at each of its points, and the four places along the board, but for a fade under 5 cm, which gets 5. The older editor
  cannot start them nearer to the tail than 5 mm and says that they run off it there: so they do.
  - _Shape across:_ round, a parabola. The old one is that parabola squared, so the new is up to a quarter of the depth deeper
    on its flanks, and has an edge where the old one ran out level. The other two shapes are farther off.
  - _In plan:_ the old ones keep their distance from the outline and the new ones are straight. They agree where the set starts
    and where it ends. Between those the outline bends away: by 12 mm on 42 cm of the sample shortboard, by 24 on 64. The report
    says how far. Lines through where they are fully deep would be nearer there, but on that second set they start outside the
    bottom, and the engine refuses it.
  - _On the stringer_ there are none. _At the ends_ see the set's own note (`core-channels.md`).
  - _How it fails:_ what the engine has no room for, such as a channel under 8 mm wide, and every set after the first, is left out
    and said, and the board opens without.
- **Vees and hollows that were drawn into the sections** (all kernel boards, and the older editor's own templates) are looked
  for beside those on record: a vee where the bottom rises to the rail, a concave where it falls to it, and a double in
  either. The widths are the ones of a short list that leave least. The depth at each place is the middle of all those that
  keep the bottom there within 0.5 mm, and its curve goes through the fewest points inside that. What is left is for the
  lines, or nothing: then they lie at 0. A belly that rolls up to the rail is none of these, and stays in the lines.
- **Hard edge.** Where the tail's tuck is 1 mm or less the older board had a hard tail: it becomes a hard edge from the tail
  to where the tuck passes 1 mm, gone where it is a usual one (2 mm), and the rail gets that tuck under it. An edge stored
  as an angle keeps its angle (35 degrees is 0.71 to 0.84 hard) and its places. So does a line between bottom and rail that
  was drawn into the sections, if it turns by 10 degrees or more over more than 15 cm of the board. An edge at the tail
  follows the fins where it fades within 1 cm of where the editor would have it.
- **Fins.** The back of the base, the inset there and the sizes, from the old record, which has the inset at the middle of
  the base and turns the fin about it. A fin on the left and one on the right with the same numbers are a pair; any other
  stands alone. Each is as far in from its own side's outline as its record says. In both engines the left is where y is plus,
  looking to the nose, whatever today's fin panel calls it.

## 3. The ends, the stringer and the widest line

- Nose and tail: the last points are at the very ends. The kernel makes every section at least 5 mm thick, and at the end
  itself a false one, so it is read 0.2 mm inside. A section with no width, which it cannot widen, is not used.
- On the stringer both panels are level across, as in the new engine by its rule 5. A keel drawn sharp is rounded.
- At the widest line both engines have an upright tangent; an undercut (a rail that turns in under itself) is lost.
- A notch is a corner on the stringer. A classic board has it cut square, and gets the squarest edge that the editor's numbers
  for a notch allow: a rail would be up to 4 mm off, a new fish's edge 14. The older editor's own has a rail, and keeps it.

## 4. How the points are chosen

For a group of curves that share their places (`places.ts`): the fewest places, from two up, for which they are near enough;
the places are moved one at a time until that is so, and then spread apart while it stays so. The starting boards are made in
the same way. Near enough is 0.8 mm for the outline, the rocker and the deck. The lines and the rail count by what they
do to the surface: at most 2 mm, and 0.7 mm over 95% of it. What those numbers cost, as points together before the drawn-in
shapes were taken out, and mm most/typical:

| Board       | 0.5; 1.2/0.4   | **0.8; 2/0.7 (chosen)** | 1; 2.5/0.9    | 1.5; 3/1.2      |
| ----------- | -------------- | ----------------------- | ------------- | --------------- |
| shortboard  | 96, 1.21/0.39  | 68, 1.83/0.63           | 65, 1.94/0.71 | 63, 1.91/0.88   |
| fish        | 106, 2.18/0.50 | 67, 2.00/0.68           | 63, 1.99/0.88 | 59, 2.24/_1.11_ |
| funboard    | 134, 2.13/0.48 | 92, 2.08/0.64           | 75, 2.40/0.90 | 72, 2.76/_1.05_ |
| longboard   | 128, 1.99/0.54 | 87, 1.98/0.63           | 68, 2.09/0.90 | 67, 2.26/_1.34_ |
| N-longboard | 142, 1.97/0.47 | 93, 1.58/0.72           | 88, 1.80/0.89 | 74, _3.67/1.25_ |

Below 0.8 the engines themselves differ by 1 to 2 mm, so more points buy nothing; above it some boards pass the limit.

## 5. How far it moved

The new half and the old one, each as triangles. From the points of the new surface to the old triangles, and from the old
points to the new ones, over the whole half and with the channels, so that neither can hide what the other lacks. A right side
of its own is measured too, and each number is the larger of the two halves'. That is the way to the nearest place of the
other: channels that lie beside the old ones are off by no more than their depth. The most is the largest of all; typical is
the larger of the two 95th percentiles by area. The points measured from are the meshes' own, not the places the curves were
read at. What is left out is taken off the old board first, as the report says. The bottom's own shape is its height over the
stringer, compared at 50 places out to where the rail starts on either board, wherever the board is over 4 cm wide; they are not
the places its lines were found at, and 97 of them find at most 0.02 mm more. Thickness is the finished one, over a hollow.

## 6. Left out, flagged, refused

- Left out and said: channels that the new board has no room for, and all of them where its two sides differ, which the engine
  does not build yet; a right side only where no board can be made with it; the 3D layers of a Shape3D board, by what each is,
  but for such a cut through the tail; fins that the new board cannot have.
- Flagged, and opened all the same: a board that moved more than the limits, and a bottom more than 0.5 mm off.
- Refused: a file that cannot be read, and a board that the new engine does not build, with the engine's own sentence, or
  that the normal editor can still open it.

## 7. Results

Points: outline, rocker and deck, deck lines, bottom lines, rail, and all with those of the contours. Most/typical and bottom
in mm, _over the limit_ in italics. `N-`: the older editor's new boards, with its usual rail, bottom and fins.

| Board                              | Points                  | All      | Most/typical                | Bottom         | Litres                         | Found, mm                                                                | s           |
| ---------------------------------- | ----------------------- | -------- | --------------------------- | -------------- | ------------------------------ | ------------------------------------------------------------------------ | ----------- |
| asymmetric                         | 11+13 6 6 14 3+3        | 56       | 2.16/0.80                   | _0.77_         | 27.39 → 27.40                  | left out: 4 channels                                                     | 6.9         |
| fish                               | 15 6 5 14 3             | 45       | 2.10/0.64                   | 0.36           | 28.46 → 28.51                  | concave 3.5                                                              | 5.4         |
| fish-shortboard                    | 12 8 5 2 3              | 33       | 1.87/0.54                   | 0.40           | 28.02 → 27.99                  | concave 2.6                                                              | 1.5         |
| funboard                           | 11 8 7 7 3              | 43       | 2.30/0.71                   | 0.45           | 47.46 → 47.52                  | vee 2.9, double 1.3, edge                                                | 3.5         |
| longboard                          | 14 9 8 8 4              | 46       | 1.98/0.58                   | 0.46           | 66.32 → 66.34                  | vee 3.6, edge                                                            | 3.0         |
| shortboard, mirror                 | 11 8 5 3 3              | 33       | 2.11/0.62                   | 0.39           | 27.38 → 27.28                  | concave 2.6, edge                                                        | 1.5         |
| swallow                            | 16 6 5 12 3             | 46       | 2.39/0.65                   | 0.42           | 28.86 → 28.89                  | vee 2.0, double 3.0                                                      | 4.1         |
| swallow-shortboard                 | 10 8 5 2 3              | 31       | 1.96/0.51                   | 0.39           | 27.68 → 27.64                  | concave 2.6                                                              | 1.1         |
| N-fish-shortboard                  | 12 6 5 3 6              | 38       | 2.51/0.70                   | 0.45           | 28.76 → 28.78                  | concave 2.4, vee 5.0, edge, twins                                        | 1.5         |
| N-funboard                         | 11 9 5 8 8              | 52       | 2.18/0.62                   | 0.45           | 48.34 → 48.24                  | vee 2.7, double 1.4, concave 3.0, vee 5.0, edge, 2+1                     | 5.2         |
| N-longboard                        | 15 8 5 6 10             | 56       | 1.93/0.71                   | _0.70_         | 67.49 → 67.46                  | vee 3.9, concave 3.0, vee 5.0, edge, 2+1                                 | 6.5         |
| N-shortboard                       | 10 8 5 3 8              | 42       | 2.18/0.50                   | 0.36           | 27.82 → 27.80                  | concaves 2.6 and 3.0, double 3.0, edge, thruster                         | 1.6         |
| N-swallow-shortboard               | 10 7 4 3 8              | 39       | 2.04/0.53                   | 0.44           | 27.66 → 27.66                  | concaves 2.6 and 3.0, double 3.0, edge, thruster                         | 1.9         |
| funboard.brd                       | 11 8 7 8 4              | 45       | 2.06/0.79                   | 0.45           | 47.51 → 47.62                  | vee 2.8, double 1.3, edge                                                | 4.8         |
| longboard.brd                      | 14 9 5 9 4              | 46       | 2.13/0.60                   | 0.48           | 66.38 → 66.30                  | vee 3.4, edge                                                            | 3.4         |
| shortboard.brd                     | 11 8 5 3 4              | 34       | 1.85/0.60                   | 0.39           | 27.46 → 27.33                  | concave 2.5, edge                                                        | 1.7         |
| seven made-up `.s3dx`              | 3-7 5-14 4-14 2-3 2     | 26 to 44 | _6.16 to 7.94_/0.60 to 0.97 | 0.50 to _1.27_ | 15.63 → 15.73 to 26.33 → 26.38 | vee 4.9 to 9.2, edge                                                     | 0.9 to 7.0  |
| three `.brd` made fish and swallow | 16 8-9 4-6 3-8 3-4      | 39 to 48 | 2.20 to _3.96_/0.60 to 0.85 | 0.40 to 0.45   | 28.92 → 28.81 to 58.50 → 58.46 | concaves 2.5, vees 2.8 to 3.4, doubles 1.3, edge, notch                  | 1.8 to 4.3  |
| one real BoardCAD board            | 11 8 5 11 3             | 38       | 2.56/0.76                   | 0.45           | 47.95 → 47.90                  | edge at the tail, and one from there to the nose                         | 5.7         |
| eight real Shape3D boards          | 9-13 8-11 5-14 5-14 3-7 | 47 to 71 | 1.82 to _3.12_/0.58 to 0.94 | 0.45 to _0.83_ | 29.66 → 29.62 to 80.29 → 80.13 | vees 0.4 to 5.3, concaves 2.6 to 5.2, doubles 1.0 to 2.2, edges, a notch | 4.6 to 11.6 |

With three lines all nine real boards were flagged for their bottom, up to 1.3 mm off a quarter of the way out, and 9 of the 16
at the top. With four these are left: one real board (0.83), one that is 0.71 off only 2 mm from its tail, N-longboard, and the
made-up files, which a fourth line does not help. It costs between 6 points fewer and 11 more, and 1 to 6 seconds. Along the
board the lines are nearly as calm as four that go through the old bottom at fixed places: on the nine real boards the
greatest second difference over 2 cm is the same or up to 0.04 mm more, and its sign changes 55 times instead of 49.

One real board has a deck that is raised in its middle and gets one more line there: 1.32 mm typical was too much, now it is
0.74. The made-up files have needle-sharp ends, which lose 6 to 8 mm to the corner's radius.

150 boards changed as people change them (size, rail numbers, sharper corners, one more vee or hollow), before there was a
fourth line: all but one opened, 142 of them inside the limits. That one's deck and bottom already met at its rail. 51 more
since then, the three `.brd` in other widths and thicknesses, half of them with a bottom that bends 4 mm more beside the
stringer: all opened, 47 inside the limits. Those bends are more than four lines can follow, and are flagged.

## 8. What must stay of the older code

`packages/io`'s readers; the kernel's board, loft and mesh; in `packages/board2/src`: `convert/`, `classic/old-board.ts`,
`classic/layers.ts`, `doc.ts`, `doc-shape.ts`, `features.ts`, `freeze.ts`, `issues.ts`, and of `trim/`: `convert`,
`curvature`, `doc`, `loft`, `native`, `relief`, `same`, `seams`, `solid` and `station`, with what `clean/` and `core/` use
of it.
