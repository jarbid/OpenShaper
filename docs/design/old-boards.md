# Old boards on the new engine

A board of the older editor, or a file of BoardCAD, Shape3D or SurfCAD, is converted **once, when it is opened**, into
the stored board of `core-design.md` 2. The screen then says how far the board moved and what was left out. After that
the new board is the board: nothing of the old one is kept, and nothing is fitted again.

Limits (owner): 3 mm at most and 1 mm typical (what 95% of the surface is within), both ways (`CONVERSION_BUDGET`); a
bottom within 0.5 mm of its features. The fewest points that keep to that, as wide apart as it allows.

## 1. What is read of an old board

One narrow interface, `OldBoard`, and one adapter for each kind of original. All of it is the left half (y >= 0), in cm,
tail at x = 0. The original is read directly; what is measured against is the original's own surface.

| Read                                                 | Rails document (older editor)        | Kernel board (`.brd`, `.s3d`, `.s3dx`, `.srf`) |
| ---------------------------------------------------- | ------------------------------------ | ---------------------------------------------- |
| Outline: its smooth pieces, its corners              | its chain; the radii its engine used | its Bezier curve; a corner is a break in it    |
| Heights of deck and bottom at (x, y)                 | rocker, deck and station curves      | the lofted section at x                        |
| Rail at x: five numbers, and the angles of its edges | its rail keys                        | read off the lofted section (`sectionRail`)    |
| Features and fins                                    | its records                          | drawn into the sections; the fin setup         |
| Its own surface, as triangles                        | the older engine's mesh              | the kernel's mesh                              |

Past the place where the rail starts, the deck and the bottom are read straight on: beyond it the section is the rail.

## 2. Each curve

Every curve is the stored kind: a cubic spline with continuous curvature through its points (`core-design.md` 2.1, rule
1). So whatever is read, the new board is as smooth as any board of the new engine. **Nothing is fitted:** a point has
the old board's own value at its place, and what is chosen is only where the points are.

- **Outline.** One curve for each smooth piece, through points on the old outline, ends and corners among them, and one
  at the widest place, which a shaper takes hold of first. An end that crosses the stringer squarely (within 2 degrees)
  stays smooth there; any other end is a corner. A corner keeps the older editor's radius. A kernel board's corners are
  sharp and need one: the usual radius, or less where that cuts more off the corner than 1.5 mm. In a notch the first
  piece runs from the crotch to the tip. A piece that runs more across than along is the tail's or the nose's edge.
- **Rocker and deck.** The heights on the stringer, points at the same places, as the editor moves them together. The
  stored rocker is the bottom's line less what the contours lift at the stringer (a concave adds its full depth there).
- **Lines beside the centre,** at 1/2, 3/4 and 9/10 of the line width as on the starting boards, the three of a panel with
  points at the same places. A deck line is a share of the thickness, a bottom line cm. Near the tips a line runs past
  the panel: its value there is the panel carried straight on, and nothing on the board is held to it.
- **Rail.** The five numbers at places they share. They mean in both engines nearly the same: the older rail is a conic
  from the panel to the widest line, the new one a cubic that at 1/2 is that conic. The new one also has the same
  curvature on both sides of the widest line, stands square to the outline and narrows smoothly where the outline turns,
  and that is most of what a board moves by.
- **Contours.** A stored concave, double or vee becomes a contour of its kind, at the same places. What is drawn into the
  sections (all kernel boards, and the older editor's own templates) is taken out as one of: a vee or a concave, by
  whether the bottom rises or falls to the rail, and a double. Depths are read at one place across for each kind; the
  widths and those places are chosen from a short list, the ones that leave the least. What is left stays in the lines
  beside the centre, or is nothing where it is under the limit, and then the bottom is flat but for its features.
- **Hard edge.** Where the tail's tuck is 1 mm or less the older board had a hard tail: a hard edge from the tail to where
  the tuck passes 1 mm, gone where it reaches the usual one, and the rail gets the usual tuck under it (2 mm, as on the
  starting boards). An edge that is stored as an angle keeps its angle and its places. It follows the fins only where
  it fades from the front of the front fins, over the usual length.
- **Fins.** The back of the base, the inset there and the sizes, from the old record, which has the inset at the middle of
  the base and turns the fin about it.

## 3. The ends, the stringer and the widest line

- Nose and tail: the last points are at the very ends. The kernel makes every section at least 5 mm thick, and at the end
  itself a false one, so it is read 0.2 mm inside.
- A square tail's whole end stands at x = 0, so all of its edge is served by the rail's point at the tail. Rail places are
  therefore compared along the outline and not along the board.
- On the stringer both panels are level across, as in the new engine by its rule 5. A keel drawn sharp is rounded.
- At the widest line both engines have an upright tangent; an undercut (a rail that turns in under itself) is lost.

## 4. How the points are chosen

For a group of curves that share their places: the fewest places, from two up, for which the curves are within a
tolerance of the old ones on the surface; the places are moved one at a time until that is so, and then spread apart while it
stays so. It is how the starting boards are made (`starters`). "On the surface" means: a deck line's miss counts
times the thickness and only where the line is on the panel, and the rail's five numbers count by how far they move the
rail's section.

## 5. How far it moved

The new half and the old one, each as triangles. From every point of the new surface to the old triangles, and from the
old points to the new ones, over the whole half, so that neither can hide what the other lacks. The most is the largest
of all; typical is the larger of the two 95th percentiles by area. The points measured from are the meshes' own, not the
places the curves were read at. A channel and a right side of its own are taken off the old board first, as the report says.

## 6. Left out, flagged, refused

- Left out and said: channels; a right side that differs from the left (the left is taken); a side fin without its pair.
- Flagged: a bottom that is more than 0.5 mm off its features; a board that moved more than the limits. It still opens.
- Refused, with a sentence: a file that cannot be read, and a board the new engine would not build, with its reason.

## 7. First measurement: the easiest route

The test-only converter (`study/test-support/curves-convert.ts`): one point at a time where a curve is farthest off, no
contours, no edges. Against the old surface, new to old, mm, most / 95%.

| Rails document           | Curves within 0.05 mm | 0.3 mm         | 0.6 mm         |
| ------------------------ | --------------------- | -------------- | -------------- |
| shortboard (= mirror)    | 0.9/0.3, 180 points   | 1.1/0.4, 128   | 1.5/0.5, 112   |
| fish-shortboard          | 1.1/0.2, 183          | 1.4/0.3, 123   | 1.5/0.5, 103   |
| swallow-shortboard       | 1.1/0.2, 175          | 1.2/0.3, 122   | 1.5/0.5, 102   |
| funboard                 | 1.8/0.5, 227          | 1.7/0.5, 167   | 1.5/0.7, 141   |
| longboard                | refused               | 2.0/0.4, 162   | 1.9/0.6, 134   |
| asymmetric (left)        | 2.1/0.8, 214          | 2.1/0.7, 159   | 2.4/0.7, 132   |
| fish, swallow (features) | 3.5/1.9, 240          | 3.5/2.0, 169   | 3.7/2.0, 141   |
| the five new boards      | 3.7 to 5.5/2.8        | 3.7 to 6.4/2.8 | 3.7 to 6.7/3.1 |

The five templates measure as the fixtures of their names. "New boards" are those templates with the older editor's usual
rail, bottom and fins on them, so contours up to 5 mm deep are what is missing. `.brd` files through the older chain
(classic, sections, rails, curves) against the kernel's mesh: 1.9 to 2.3 / 0.4 to 0.6, of which the older chain alone
makes 1.7 to 2.3 / 0.3 to 0.5.

What it says: the two engines differ by 1 to 2 mm at most and 0.2 to 0.7 typical, whatever the number of points, so
keeping the single curves nearer than about half a millimetre buys nothing. The contours have to be there.
