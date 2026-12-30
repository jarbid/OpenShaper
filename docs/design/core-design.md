# The stored board, direct editing and hard edges (design, 2026-12-23)

Status: approved by the owner on 2026-12-23 (C1 to C3, the Longboard's edge, and where the deck is edited). **C1, C2 and C3 are built**, in `packages/board2/src/core/`: a stored board to its surface, hard edges included, fast enough to follow a drag. The first editor on it, the side view, is online at `/app?engine=curves` (section 5). Sections 2 to 4 say what it does; 3.6 and the end of 4 say what changed since the approval. It covers step 2 of `engine-requirements.md` 2, and the owner's answers there are its brief. Tags: **M** measured (3.4 says which numbers committed code gives; the rest came from throwaway scripts), **A** argued, **P** proposal. Lengths in cm unless stated.

## 1. In plain words

- **A board is a short list of curves.** You drag points that lie on them. Nothing else is stored: no mesh, no grid of surface points, no separate sections.
- **The surface is worked out from the curves**, the same way every time. It passes through them. Nothing is fitted to an older shape while you edit.
- **The deck and the bottom are each shaped by lines running nose to tail**: the centre line, and three more between it and the rail. You shape them in the cross-section: pick a deck shape, or drag the dots.
- **A hard edge is an angle along the line where the rail meets the bottom.** Zero is a smooth rail. You say where it is fully hard and where it has faded out. The bottom does not move when you change it, and nor does the deck side of the rail.
- **Old boards are converted once**, with a report of how far they moved.

## 2. What is stored

| Part                      | Stored as                                                                                                                                                                                               | Notes                                                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rocker, deck centre line  | A curve through points, side view                                                                                                                                                                       | The deck line is the height; thickness is shown and can be typed                                                                                    |
| Deck lines, bottom lines  | Three each: a share of the way from the centre to the rail, and a curve: how far the deck has fallen there, as a share of the board's thickness, or how far the bottom has risen, cm                    | Shared by both sides. The share is of the line width (2.1)                                                                                          |
| Outline, one or two sides | Smooth pieces, each a curve through points and marked rail, tail edge or nose edge, with a corner radius between pieces                                                                                 | The tail shape is pieces and corners: square, pin, diamond, notch, bat, and a **wing** (a step between two pieces), any number, on one side or both |
| Rail, one or two sides    | Five numbers along the board, each a curve through points: its width and hardness on the deck side, its width and shape under the board, and the height of its widest line                              | The zone editor writes all five at once; opening one shows its own curve. Today's two edge angles belong to the edges' record                       |
| Edges, one or two sides   | A record per hard line: which seam, how hard (0 to 1), and four places along the board (rule 8)                                                                                                         | Seams: rail to bottom, rail to deck, and later a vee's crest                                                                                        |
| Edge of a notch           | How far in from the cut the deck starts to run down into it, beside the tips and in the middle; how full that slope is, whether it starts with a line, and how high the upright edge under it is        | For a swallow, a fish or a bat. Without it the rail runs on round the cut (rule 10)                                                                 |
| Features                  | The record of `bottom-features-authoring.md` 2, with a side and, at the tail, "runs off" or "fades"                                                                                                     | Concave, vee, channels                                                                                                                              |
| Fins                      | What holds them, and for each fin or pair: where the back of its base is (a share of the length, and cm in from the outline), its base and depth, sweep, toe and cant, its blade's outline and its foil | A pair is one record, the same on both sides, and a fin may stand alone on one. The surface does not know of them                                   |
| Notes, build settings     | As today                                                                                                                                                                                                |                                                                                                                                                     |

- **Places along the board are shares of its length**, and widths are shares of the width where the shaper thinks of them that way (features, lines). So a resized board keeps its proportions. The app still shows and accepts inches or cm.
- **A place can be tied to something else.** The hard edge starts tied to the front fins; dragging it unties it. The tie is stored, so moving the fins moves the edge.
- **Two sides.** Outline, rail, edges, features and fins may have a second side. Rocker, deck and the lines may not (owner). How that is written: `core-two-sides.md` 2.
- **A new file version.** Files saved by today's app open through the one-time conversion. A board saved by the new engine does not open in an older app; the file says so.

### 2.1 What the numbers in a file mean

These rules turn a file into a shape. Changing one would change every saved board, so it needs a new file version.

**The stored length runs to the point where the outline's curves meet at the nose, before the nose is rounded**, as in today's app. The finished board is shorter by what the rounding takes off: a stored 188 with a nose radius of 0.8 is built 187.36 long (M). Which of the two is shown is for C4.

1. **A curve along the board** is the cubic spline with continuous curvature through its points, whose knots are the points ("not a knot" at both ends). Its first point is at the tail and its last at the nose. An outline may bulge up to 1 past either; there a curve's last piece carries on. A point added on the curve leaves the curve exactly as it was.
2. **An outline piece** is the same spline for x and for y, over the length of the chords between its points. Two points are a straight line. Where a piece crosses the stringer squarely, x is level there and y is odd, so the two halves are one smooth curve. Two different sides share their slope and their curvature there, square or at a slant (`core-two-sides.md` 3.1).
3. **A corner radius** is a true arc touching both pieces. One that does not fit is refused, never shrunk.
4. **The line width W** is what the lines' shares are taken of. The outline's rail pieces are cut into twelve stretches from their tail end to their nose end (at 0, 5, 10, 20, 30 ... 90, 95 and 100%); the mean half width of each stretch is a point at its middle; W is the smooth curve through them, straight on past the first and the last, and never under about 15% of the board's mean half width: `W = (w^4 + (0.15 mean)^4)^(1/4)`. Means, not readings at places, so a wing or a corner dragged past a place does not make the deck jump. With two sides it is nearly the mean of the two, and nearly the wider one where one side ends before the other (`core-two-sides.md` 3.2).
5. **The deck** is `z = deck(x) - T(x) F(x, |y| / W(x))`, where `T(x) = deck(x) - rocker(x)` is the thickness on the stringer, and **the bottom** `z = rocker(x) + G(x, |y| / W(x))`. Across the board F and G are the cubic splines with continuous curvature through 0 at the centre, level there, and the three lines. Their last piece carries on past the last line, to a share of 1.4; a board that asks for more is refused.
6. **The rail's widths** are the stored ones, narrowed where the outline has no room for them: `(width^-5 + (0.72 room)^-5)^(-1/5)`. The room at a place is the radius of the largest circle inside the outline that touches it there. It may grow by at most 0.3 per cm along the outline, and is averaged over a bell curve 0.35 cm wide. These are the numbers of `clean-ends.md` 3.1.1.
7. **The rail's section** stands square to the outline. It is two quarters that meet at the widest line, the upper from the deck's edge and the lower from the bottom's. A quarter lies in the corner of its two tangents: its panel's own slope at the edge, and upright at the widest line. Its fullness ρ is the stored hardness or tuck shape: how far it passes from the middle of its chord toward that corner, 0.5 a parabola and near 1 a box. It is one smooth cubic curve of three even spans, with six controls, each given by its shares of the way from the corner to the panel's edge and to the widest line:

   ```
   (1, 0)   (1 - h, 0)   (n - p, q)   (p, n - q)   (0, 1 - k)   (0, 1)

   h = 4ρ/9      q = 8(1 - ρ)²/27      n = 1 - 28ρ/27
   g = ((1 - ρ)/ρ)²/2      p = 3 g r k²      1/k² = (1 - r)/0.5² + r/h²
   ```

   **Both quarters have the same curvature at the widest line:** the mean of what each would have by itself, `g · width / height²` in the quarter's own width and height. r is that mean over the quarter's own, so it is never under a half.

8. **A hard edge** is a record: a seam, how hard it is, and four places. Its strength h where the outline is x from the tail is

   ```
   h(x) = hard · up((x - start) / (full - start)) · (1 - up((x - fade) / (end - fade)))
   up(t) = t³ (10 - 15t + 6t²), 0 before t = 0 and 1 after t = 1
   ```

   With `start` and `full` both at the tail it is hard from the tail itself, all the way round its end; with `fade` and `end` both at the nose, to the nose. A section takes the h of the outline's own point it stands at. In it, the quarter on that seam leaves its panel's edge at the angle hθ from the panel's slope, and not along it. θ is the angle at which it would point two thirds of the way from the quarter's corner up to the widest line. So its corner moves up that far, a share λ of the way to the widest line (λ is two thirds where h is 1), and the quarter is rule 7's from there on, with two numbers changed:

   ```
   its fullness   ρ + 1.5 λ (0.65 - ρ)
   its ratio r    the same curvature at the widest line as without the edge, over its own there
   ```

9. **The contours of the bottom** (concave, double concave, vee) are records too, each with a depth in cm, a curve along the board like any other, and the four places of rule 8. Each adds to rule 5's bottom

   ```
   depth(x) · h(x) · p(|y| / W(x)),   h as in rule 8 with `hard` = 1
   ```

   so where several lie over each other they add up. Across the board, with g the share of the line width:

   ```
   concave   p = bell(g / out)
   double    p = bell(|g - c| / r),   c = (from + to) / 2,   r = (to - from) / 2
   vee       p = (k round(g / k) - k/3) / (1 - k/3),   k its keel

   bell(t)  = 1 - 6t² + 6t³ up to t = 1/2,  2(1 - t)³ up to 1,  0 from there on
   round(t) = 1/3 + t² - t³/3 up to t = 1,  t from there on
   ```

   So a hollow is as deep as it says in its middle and comes to nothing at its edges, and a vee is 0 on the stringer and as high as it says at the line width, which is about the rail. The deck does not know of them: the thickness of rule 5 is the one between the two stored centre lines.

10. **The edge of a notch.** Round a cut into the tail the numbers of rules 6 to 8 go over from the rail's to the cut's own, by the place along the outline and not along the board. Sections 3 and 4 of `core-notch-edges.md` say how, and are part of these rules.

11. **Channels** are one more kind of contour, a set on each side of the stringer, with real edges. They start at x1, the last of the four places, and their other end is at x0, the first, or at the tail where the first two are both 0. With W1 the line width at x1, the set's inner line runs straight in plan from `W1 front[0]` out at x1 to `W1 back[0]` at x0, its outer one between the second numbers, and both go straight on past x0. Between the two, n channels and the flats between them share the room: a channel takes `1 / (n + (n - 1) land)` of it and a flat `land` times that. Across a channel t runs from 0 at its inner edge to 1 at its outer one, square to the stringer, and its floor is

    ```
    B(x, y) + depth(x) · h(x) · p(t),   B the bottom of rules 5 and 9, h as in rule 8 with `hard` = 1

    round   p = 4t(1 - t)
    wedge   p = t / (1 - wall) up to t = 1 - wall,  (1 - t) / wall from there on
    flat    p = t / wall up to t = wall,  1 from there on,  (1 - t) / wall from t = 1 - wall on
    ```

    The rail, the deck and rule 6 read B. So the rail over a channel is the one the board has without it, and ends where the floor comes out through it.

### 2.2 Is a short list of points enough? (M)

Each curve of six gallery boards, rebuilt as one smooth curve through points, adding a point at the worst miss until it was within 1 mm:

| Curve                                 | Points needed for 1 mm | For 0.5 mm |
| ------------------------------------- | ---------------------- | ---------- |
| Rocker                                | 6 to 8                 | 7 to 11    |
| Deck centre line                      | 5 to 7                 | 7 to 10    |
| Outline, one side between its corners | 9 to 16                | 11 to 18   |
| A line along the deck or bottom       | 4 to 9                 | not run    |

Across the board, from the centre to where the rail starts, level at the stringer:

| Lines each side of the centre | Worst miss, six boards | 95% of places within |
| ----------------------------- | ---------------------- | -------------------- |
| Two                           | 2.0 mm                 | 0.9 to 1.6 mm (deck) |
| **Three**                     | **1.1 mm**             | **0.7 mm**           |

So three, against the conversion limits of 3 mm at most and 1 mm typical. Whole boards, ends included, are in 3.4.

## 3. From the curves to the surface

### 3.1 Formulation

The surface is as before the rail ring and two panels, each one untrimmed cubic B-spline surface. Nothing in it is a fit: every number comes from a square system with one answer.

**The ring.** At any place on the outline the section of 2.1 can be worked out exactly from the stored curves: eleven controls, written down and not solved for. Along the outline each of them is a cubic spline in arc length, on one knot vector K, **through its exact values** at K's Greville points. So the ring is the exact section at as many stations as K has points, and between them it is the smoothest cubic there is.

**A rail cannot go hollow.** A curve whose controls only ever turn one way does the same. A quarter's six controls do, for every fullness a rail may have (0.05 to 0.95) and every r from a half up (M), and the mean in rule 7 never gives less than a half. So every station's section is free of hollows, and between two stations the ring is within its limit of one that is.

**The panels.** The plan is the ring's inner edge spread evenly across the board, eased into each end's own shape (`clean-ends.md` 3.2) over 6 from that end, or over three times the end's depth from its tip to its corners if that is more. Along the stringer it then **runs exactly evenly from tip to tip**: each row across bows by what x still needs there, `4w(1 - w)` times it, nothing at the rail and all of it on the stringer. A cubic through a cubic's values at even spacing is that cubic, so the centre line comes back with its curvature and no ripple of its own (3.6, item 7). One half is worked out and the other is its mirror. The height is a cubic spline in both directions **through the exact heights of 2.1 at the crossings** of the two directions' Greville points. The edge row is the ring's own edge, and the row beside it lies in the ring's tangent plane.

**The knots.** K starts at the outline's joints, with spans of at most 16. The surface is compared with the exact shape between its stations, square to itself, and each span that is off by more than the limit is halved: 0.001 for the ring, 0.002 for the panels, whose edge is the ring's. A panel can be off because its spans along the board are too long, or those across it: it goes up and down in the direction to blame, and only that one's span is halved, the wider one where two meet. A panel's span is also halved where its seam is over 0.05 degrees. A span is halved at most eight times; a board that needs more is refused, with the place. Limits are never widened to let a board through.

**Where the ring's limit is not kept.** The smooth rail and what a hard edge adds are each checked at three places in a span, and each by itself. A step of the smooth rail along its own surface counts for nothing there, but it is a real distance once an edge has turned the rail. Measured between those places on 120 boards, the six starting boards with every tail, wings and notch edges, 49 are over 0.001 somewhere, in 126 of 10,458 spans, by up to 0.0042 (M, 2026-12-30). All of the boards with a bevelled notch and with wings are among them. It is a few hundredths of a millimetre, on the way from the sections to the surface: whatever reads the board reads that surface. More places alone do not cure it. The cure is one check of the finished rail against the exact one, by true distance, closer beside corners and notches. Near the tip of a notch that comparison is not worked out yet. It moves every board with a hard edge a little, so it comes after the owner's test (`engine-requirements.md` 11).

**During a drag** the knots are held and only the numbers are solved again. An edge's own are held as places between its posts (section 4). What a step leaves as it was is taken over from the step before: the bottom while the deck is dragged, both panels while an edge is, and everything that follows from the outline unless the outline changes. The numbers are the same to the last bit as without that (tested).

**A step of a drag is not checked** for folds, joins or a deck that meets the bottom. A fold may show for a moment, and a step may be drawn of a board that is refused when it is let go of; then the last good board comes back, with the reason. On release the board is always built afresh, checked, and drawn in full. Nothing is stored, measured or exported from a step.

**The room is sampled** every 0.2 along the outline, with a sample at every knot, where the outline's curvature can peak. Over 325 outlines, the gallery's and others changed at random, the rail's widths are then within 0.0012 mm of a sampling sixteen times finer on 95 of 100, and 0.015 mm at worst (M). That comes on top of the ring's own limit, which is judged against a section that already holds it. C1 sampled every 0.05 without the knots and was up to 0.05 mm off.

### 3.2 Continuity, and the special places

| Place                  | What holds                                                                                                                                                                                                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inside each face       | Continuous curvature                                                                                                                                                                                                                                                                  |
| The widest line        | Exactly upright everywhere. Curvature continuous at the stations. Between them the two sides differ by at most 0.07% on the Shortboard, Funboard and Longboard, 0.35% on the arcs round the Fish's tips, and 0.6% on the worst of the hundred boards; with a hard tail 0.8% there (M) |
| Deck or bottom to rail | The edges are the same curve, to rounding. Tangent planes within 0.05 degrees, not judged within 1 of a panel's corners, as now                                                                                                                                                       |
| Nose, tail             | The outline crosses the stringer squarely, or on its radius. Along the outline the ring's x and z are even there and y is odd, so the mirrored half carries on with continuous curvature and no triple knots. Two different sides do so at a slant too (`core-two-sides.md` 3.4)      |
| Stringer               | The panels are symmetric and level across it, with continuous curvature                                                                                                                                                                                                               |
| Outline joints         | Where a straight side meets an arc the outline's own curvature jumps. The ring turns that into a ramp over one or two short spans, with an overshoot of up to about 60% of the arc's curvature; today's preview overshoots by 5 to 13 times it (M)                                    |

### 3.3 Assumptions and known failure modes

- **Assumed:** points on a curve keep their order; an outline piece does not cross itself; the deck's edge is above the bottom's; every rail number stays in its range along the whole curve and not only at its points, because a smooth curve can dip between two uneven points. Also: points of a curve at least 0.1 apart, lines at least 2% of the line width apart, an outline that reaches from the tail to the nose and no further than 1 past them, and the deck over the bottom everywhere. Each is checked, and a board that breaks one is refused with the place. While editing, the last good board stays.
- **A curve can be wavy.** The surface follows its curves faithfully, so it shows their waviness. The editor shows the curvature comb, and points closer than a set distance are refused.
- **Three lines cannot follow a curl in the last 2 or 3 before the rail.** Today's Longboard bottom has one; the new board has a straighter bottom there and a slightly different tuck (3.4).
- **A rail wider than its place** is narrowed by rule 6. Where a radius is too small for the rail, a panel can still fold; the fold check refuses it, as now. On the 6'2 squash and swallow of the tests the least radius that builds is 0.25 at the corners of a square tail, 0.2 at a swallow's tips and at the nose, and 0.15 in its notch (M).
- **A wing's step square to the stringer** is refused with the radii tried: a panel folds beside it. One that takes 0.1 along the board builds, with radii of 0.2 to 0.5 for a step of 0.6 or 1 (M).
- **A line's last points can lie off the board**, where it narrows at the tips, and the outer line can lie under a wide rail. They still shape the deck inside. How to show that is a matter for the editor (C4).

### 3.4 Whole boards (M)

**The five gallery boards.** Concaves and hard edges are taken off first, because this engine did not have them yet. The plain board is then stored as curves by a script, which adds points at the worst miss until every curve is within 0.3 mm; it is built, and measured against the surface today's engine makes of the same plain board, both ways, by area, ends included. `packages/board2/src/study/curves.test.ts` checks this on every push; `CURVES_STUDY=1` prints the numbers.

| Board      | Points: outline | rocker, deck | deck lines | bottom lines | Worst, mm | 95% within | Half within | Rail alone, 95% | Last 5 cm at each end, 95% |
| ---------- | --------------- | ------------ | ---------- | ------------ | --------- | ---------- | ----------- | --------------- | -------------------------- |
| Shortboard | 16              | 9, 9         | 10, 11, 13 | 4, 7, 7      | 1.1       | 0.4        | 0.1         | 0.9             | 0.3                        |
| Funboard   | 17              | 11, 11       | 11, 16, 18 | 8, 9, 9      | 1.7       | 0.5        | 0.1         | 0.9             | 0.6                        |
| Longboard  | 21              | 11, 11       | 13, 16, 19 | 4, 6, 9      | 2.0       | 0.4        | 0.1         | 1.3             | 0.6                        |
| Swallow    | 15              | 9, 9         | 7, 11, 13  | 4, 7, 7      | 1.2       | 0.3        | 0.1         | 0.8             | 0.2                        |
| Fish       | 17              | 9, 9         | 7, 11, 12  | 4, 7, 7      | 1.4       | 0.3        | 0.1         | 0.9             | 0.2                        |

All are inside the limits (3 at most, 95% within 1). With curves kept to 0.6 mm instead, most lines needed 4 to 9 points and every board was still inside them (measured before change 8 of 3.6). Two places are past 1 at 95%, though their boards are not: the Longboard's rail, from the curl described in 3.3, and the last 5 at each end of a sixth board, the Shortboard with a diamond tail.

**A hundred boards.** The five gallery boards with each of the eight tail choices, and at their least and greatest sizes, each with the soft 60/40 and the soft 50/50 rail. All build, smooth and again with the hard tail of the app's pick list: no fold, no refusal, every join within 0.05 degrees and every surface within its limit. `apps/web/src/curves.measure.test.ts` repeats it on demand. On the first eighty that were run both ways, today's preview engine refuses one and has joins over 0.05 degrees on twenty more.

**Along the stringer**, end to end, the deck and the bottom are the stored centre lines to within 0.006 mm, 0.03 degrees and 6.6e-4 per cm of curvature on the five boards, and 0.01 mm, 0.05 degrees and 1e-3 on the hundred. What is left is near the nose, where the curve bends 0.02 per cm and a script's points make its own curvature turn corners. On boards typed by hand it is 0.003 mm, 0.006 degrees and 7e-5.

**Waviness**, measured before change 8 of 3.6. Swings of curvature were counted along five lines of the ring and six of the panels, on six boards, away from the corners. At the limits above, the surface has the same number as the stored curves on 64 of 66 lines, one more on one and one fewer on the other. At 0.005, the limit first approved, more lines gained swings; that is why the limits are tighter. Against today's preview 32 lines are calmer, 22 the same and 12 wavier. Those 12 are as wavy as the curves they came from, whose points a script placed. (Counted, like the times below, by a script that is not committed, on the committed engine.)

**Time**, on this machine (a 2.1 GHz server processor), five boards with a hard tail:

| Step                                               | ms        | Before C3   |
| -------------------------------------------------- | --------- | ----------- |
| A whole build, knots chosen, all checks            | 80 to 115 | 113 to 171  |
| The same board in today's preview engine           |           | 490 to 1170 |
| A step of a drag, solved and meshed, at the median | 7 to 17   | 95 to 190   |
| of it: the ring                                    | 1 to 2    | 2 to 3      |
| the two panels                                     | 0 to 6    | 9 to 17     |
| the room, only when the outline changes            | 1 to 2    | 14 to 23    |
| the hard edge                                      | 1         | 1           |
| the triangles                                      | 2 to 4    | 36 to 83    |
| A step whose knots are all chosen again            | 60 to 98  |             |

**In a browser**, the pointer moving once a frame, from each move to its triangles being on the page, ms. Six things are dragged on each of the five boards; the engine is in a worker and a board that a newer one overtakes is skipped. Two runs on 2026-12-25 with nothing beside them, on a 2.3 GHz server processor; beside them the slowed run of the first timing, four times slower:

| Dragged                  | Half | 95%      | 99%      | Slowed: half | Slowed: 99% |
| ------------------------ | ---- | -------- | -------- | ------------ | ----------- |
| The deck line            | 8    | 12       | 14 to 19 | 38           | 75          |
| The lift of the tail     | 9    | 15 to 16 | 18 to 20 | 46           | 119         |
| A line beside the centre | 9    | 15       | 19 to 21 | 36           | 67          |
| The rail's width         | 9    | 14 to 16 | 20 to 24 | 38           | 59          |
| The end of a hard edge   | 6    | 10 to 11 | 14       | 25           | 56          |
| The outline              | 11   | 17 to 18 | 22 to 24 | 58           | 97          |
| **All**                  | 9    | 15       | 20       | 39           | 110         |

- That is 61 boards a second at full speed and 22 slowed. After letting go the checked board is there in about 0.15 seconds, 0.22 at most; slowed 0.5, 0.9 at most. In the editor it also works out the curvature for the looks and the volume, and is there in about 0.18 seconds, 0.21 at most (M, three boards).
- **Against the owner's mark** (at most 30 ms at the 99th percentile, nine boards, a mid-range laptop): all six drags are inside it, on this processor and on no laptop, with five boards. The Fine tune panel times a board on whatever computer it runs on.
- **The first timing** (three runs on a 2.1 GHz processor, which takes 1.2 times as long for a fixed piece of work) had the outline at 33 to 39 ms and the lift of the tail at 28 to 35. Their slow steps were mostly waiting: when one runs past a frame the next waits for it.
- **With the board cut across on screen** (section 5) every step is cut too, which adds about 2 ms (M, 2026-12-24).
- The time to put the triangles on the screen is not in these numbers: this machine has no graphics card.
- A browser's slow-down does not reach a worker, so in the slowed run the engine ran on the page's own thread.
- `apps/web/tools/perf/curves-drag.mjs` repeats this.

**What a drag draws.** The same surface with about 6,500 to 11,600 triangles, against 80,000 to 165,000 when it is let go of. Every point and normal is exact; the straight edges between them stray by about 0.2 mm.

**How far a long drag drifts.** A drag keeps the knots it started with; a release chooses them afresh. Twelve very long drags on each of the five boards, the last step against the board built on release (M):

- Rocker, deck, lines, rail, edge and length (the deck 3 higher, the nose 5, the board 25 longer, an edge 60 longer): within 0.12 mm, but for one line beside the centre pulled down 1.5 on the Swallow, 0.30 at one spot.
- The outline: 0.17 to 0.66 mm at one spot where the board is made 10 wider, 0.27 where the Funboard's tail point moves 3, under 0.08 where a point is moved 20 along.
- 95% of the surface is within 0.04 mm in every one.
- Four of the sixty were refused during the drag already, with the reason.
- **Five of the sixty were drawn and then refused on release**: the tail point pushed 3 out on the Shortboard, Longboard and Fish, and the widest point moved 20 along on the Swallow and Fish. The rail would change too suddenly there, or the deck fold. The board would snap back when let go of. So the editors (C4) run the checked build whenever the pointer pauses, and show the refusal before the release (P).

### 3.5 What C1 has to prove, and did

- **What is exact comes back exactly.** Every section at a station, and a deck or bottom that is a tilted plane: to rounding.
- **The rest closes in.** Halving the spans brings the rail 15 times nearer. It brings the panels 15 times nearer once a span is shorter than the 6 over which their plan eases into the ends, and 8 times beside a point of the outline, where the outline's own curvature turns a corner.
- **The centre lines come back** with their slope and curvature, end to end, notches and round noses included (3.4).
- **Volume and area.** A flat plank with round corners and one rail all round, against its closed form: both within 2 parts in ten million, and 12 to 14 times nearer with each halving.
- **A small change stays small.** With the knots held, moving a point by a hundredth of a millimetre moves no control further than twice that, and twice the change moves them twice as far. (Hardness, a plain number: 3.6 cm of movement per 1.)
- **One closed skin** on a squash, a swallow, a round tail and a winger; the knots of a finished board, given back, make the same surface to the last bit.
- The table and the hundred boards of 3.4, from committed code.

### 3.6 What changed since the approval

1. The approved text read each rail number at a station and then combined the numbers' curves. Now the whole section is worked out at each station and the sections are interpolated. On the same knots the first is off by up to 0.024 mm, over twice the ring's limit, and halving every span makes it only about three times better (M), where the second gains about sixteen times (A).
2. The panels' heights come from the stored lines directly. Three fits and one smoothing solve that stood between them are gone.
3. The limits are 0.001 and 0.002, not 0.005 (waviness, above).
4. The room is worked out from the exact outline. Today's reads it from a polyline, and finer samples made it noisier, not better: at small corners the band changed by up to 3 mm with the spacing. At the spacing it uses, today's rule is within 0.09 mm of the exact one, so boards look the same.
5. "A board of known shape comes back exactly" was too strong. 3.5 says what is exact.
6. **The rail's section is written down, and cannot go hollow.** It was two conics, read at 17 points, with one curvature forced on both at the widest line. Each conic has its own there, so the forced one bent the rail hollow beside it: at 14 of 61 places round the Shortboard and 21 of 61 round the Funboard, with 17 to 20 swings of curvature down a section (M). The rules of 2.1 are fixed once boards are saved, so this was the time to put it right. Now both quarters take the mean of the two, on a curve that can hold it: never hollow, and never more than three swings (M). Against the old section half of a rail is within 0.17 mm and all of it within 0.24 mm on six boards, and within 0.41 mm over the app's rail choices (M). The ring has 11 rows across, not 25, and is solved about fifteen times faster.
7. **The deck and the bottom run evenly along the stringer.** The first version spread their rows as the outline's own are spread. Beside a notch or a round nose that spacing changes quickly, and a cubic through heights at uneven places ripples: by 0.00055 per cm on the Fish's bottom near the tail, a quarter of all the bend it has there (M). The rows of 3.1 are even from tip to tip, and the ripple is gone.
8. **The deck falls by shares of the thickness, and not by centimetres (2026-12-24).** The approved text stored how far each deck line lies below the centre line in cm. On real boards the fall is about the same share of the thickness from the nose to the tail (M, `feature-presets.md` 13), so a usual deck is now one number a line, stored at its two ends, where it took three or four points; and it stays the same deck when the thickness, the foil, the length or the width is changed. No board had been saved, so no file version is needed.
   - **The formula** is rule 5 of 2.1. T is the stored deck line less the stored rocker line: a concave or a vee added to the bottom later does not move the deck.
   - **Smoothness.** T and the lines are cubic splines along the board and F one across it, so the deck's curvature is continuous in both directions as before, and it is level across the stringer.
   - **At the nose and the tail** the fall goes with the thickness, so a tip made thinner cannot push the deck through the bottom at the rail, as a fall in cm could. On the stringer F is 0 and nothing changed. At the rail and its widest line only the deck's own height and slope come in, as before.
   - **Assumed:** the board has a thickness all along the stringer, which is checked.
   - **Where it fails:** where a line's share comes to 1 the deck has fallen all the way to the bottom. The board is refused with the place.
   - **What it costs:** the deck is solved again when the rocker alone changes, which no edit does, since bending the board carries the deck along; and a converted old board needs up to 5 points more on a line, for near its tips a fall in cm is the smoother curve of the two. The worst place of two of the five converted boards moved from 1.4 and 1.6 to 1.7 and 2 mm.

## 4. Hard edges

**In the section** (rule 8) the strip between the bottom's edge and the widest line starts at an angle, instead of along the bottom's own slope. The deck's and the bottom's surfaces do not know of it: they are the same numbers, bit for bit. The line the rail shares with them, the widest line, its curvature at every station, and so the whole of the rail on the other side of it, stay where they were to rounding. The same rule at the other end of the rail gives a hard deck edge.

**On the ring.** The smooth ring is built first and the two panels on it, as if there were no edge. The rail's own surface is that ring with a change added to four rows of its controls: those of the strip, between the panel's edge and the widest line. The change is again a spline through its exact values at the stations. Its knots are the ring's, one at every place where the outline goes past one of the edge's four (its **posts**), and more where they are needed. Only splines whose whole reach lies inside the edge's stretch are used, so at a fade's end the change is gone with its slope and its curvature, and past it the rail is the smooth rail.

**How exact.** Between the stations the strip is compared with the smooth ring plus the exact change: its angle is within 0.05 degrees, the limit of a smooth join, and its place within 0.001. A span that is off by more is halved. What the smooth ring itself is off comes on top, and where the rail is narrowest a hard edge shows more of it than a smooth join does. Against the section's own angle the built one is within 0.04 degrees over 95% of an edge, and at most 0.21, over a few millimetres beside a tight corner of the outline (M).

**During a drag** the added knots are held as places between two posts, so they travel with the edge. When it meets the outline more times or fewer than before, as when a fade moves into a swallow's notch, they are chosen afresh. Dragged 30 cm in one go with its knots held, an edge stays within 0.15 mm of the one built afresh, which it becomes on release (M). An edge brought in from nothing chooses its knots at the first step, when it is hardly there, and at fully hard is then within 0.2 mm of the finished one (M, the six starting boards).

| Place                | What holds                                                                                                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Along the edge       | As smooth as the rail: continuous curvature, the edge's four places among them                                                                                                                |
| Across it            | A true corner of the angle hθ. Where h is 0, the smooth join of before                                                                                                                        |
| The widest line      | Exactly upright, with the curvature it has without the edge at every station. Between stations as in 3.2                                                                                      |
| Nose, tail, stringer | h follows the place along the board, which is level where the outline crosses the stringer. So a hard tail edge crosses it with no kink, on a square tail, round a notch's crotch or on a pin |
| A tail's corners     | The edge goes round with the rail. Where the corner narrows the strip (rule 6), the angle changes a little, smoothly                                                                          |
| The strip            | Never hollow: its controls turn one way only, for every fullness of 0.05 to 0.95, tucks of 0.005 to 50 times the height, any curvature of the other quarter and any h (845,559 strips, M)     |

**How sharp fully hard is (M),** in degrees between the bottom and the strip, on the rail each gallery board has. Their tucks are 0.06 to 0.7 wide over that stretch:

| Board      | 1 cm from the tail | 5 cm | 15 cm | 30 cm |
| ---------- | ------------------ | ---- | ----- | ----- |
| Shortboard | 76                 | 78   | 76    | 67    |
| Funboard   | 66                 | 65   | 71    | 68    |
| Longboard  | 58                 | 53   | 52    | 50    |
| Swallow    | 32                 | 43   | 56    | 65    |
| Fish       | 31                 | 42   | 56    | 65    |

**Proved,** by `core/edges.test.ts`, `section.test.ts` and `build.test.ts` on a squash, a swallow, a round tail and a winger with five layouts of edges, by the gallery (3.4) and by the hundred boards, each with a hard tail:

- An edge of no hardness, or none, is the smooth board to the last bit.
- Past its fade, and on the other side of the widest line, the rail is the smooth rail to rounding.
- The angle is the one asked for, all along: round a square tail, a notch, a round tail and a wing's step. On a plank it is the closed form's.
- The board stays one closed skin. A plank with edges hard all round has the volume and the area of its closed form, to one part in a million and one in a hundred thousand.
- The knots of a finished board, given back, make the same surface to the last bit.

**Assumptions.** Those of rule 7. The four places in order; a stretch in which the edge comes in or fades at least 1 long; edges on the same seam apart from each other, or end to end. A board that breaks one is refused with the place.

**Known failure modes.**

- Where the strip is wide and the widest line low, θ is small and "fully hard" is not very sharp: 29 degrees on the soft 60/40 rail (1.2 wide, 1 high), 16 on a full 50/50, 31 at the very tips of the Swallow and the Fish. That is the rail's shape and not a fault. The angle is shown beside the slider, and a narrower tuck sharpens it.
- A strip that is hard but wide has its tightest bend just under the widest line: mostly 3 to 4 per cm, a radius of about 3 mm, and up to 7.5 at the Swallow's tips and 8.7 at the Longboard's tail, just over 1 mm. A strip with 0.1 of a tuck has almost none.
- A short fade costs knots: up to about twenty of its own, where the usual one takes seven to ten.

**Why two thirds and 0.65 (M).** Two thirds gives about the sharpness that was approved. Over the last 30 it is within 3 degrees of it on the Shortboard and the Funboard, up to 7 blunter on the Longboard, and up to 9 at the tips of the Swallow and the Fish. Nearer the widest line the strip must do the rest of its turn in the last millimetres, which is a second edge. 0.65 is the fullness that keeps the tightest bend of the hard strip lowest over the gallery's tails and the app's rail choices together: at worst a third more than the best number for each rail alone. The app's own number would leave a boxy tuck's 0.2 mm bend standing beside the new edge.

**What changed since the approval.**

1. "Sharp" was 0.95 of the angle to the widest line; 1 is now two thirds of the height to it (above).
2. Read as it was written, the rule moved the other side of the rail. Both quarters took the mean of their curvatures at the widest line, and a hard strip's own is far higher: a tuck of 1.2 at h 0.9 made a ridge along the widest line and pushed the deck side out by up to 0.6 mm (M). Now that curvature is the smooth rail's.
3. The strip was to keep its fullness. It now goes over to 0.65 as it hardens (above).

**Defaults (owner's answers).** Fully hard from the tail to the front fins, gone 15 cm further on, tied to the fins. The Longboard starts the same way (owner). There is no standard: posts on Swaylocks put a longboard's hard rail up to 20 inches from the tail (<https://forum.swaylocks.com/t/hard-edge-rails-on-long-board/8930>), shape at least a 60/40 rail into the last 20 inches and sometimes a hard one (<https://forum.swaylocks.com/t/longboards-last-1-3/33708>) or tie it to the fins (<https://forum.swaylocks.com/t/tail-rail-hard-v-soft/34201>), while a traditional log is soft all round. Today's Longboard template already has a hard tail that softens over the first 30 cm. A classic log is one tap away: edge off. At conversion, a stretch whose tuck is about 1 mm wide becomes a hard edge, as the Shortboard's tail is. The tie is stored once fins are (C4).

**On screen.** The edge is drawn on the small outline beside the cut (section 5), heavy where it is hard and lighter through the fade, with two handles: where the fade starts and where it ends. One slider: how sharp, with the angle where the board is cut beside it. Under Fine tune are **more hard lines** (2026-12-25): one or several under the rail or where the rail meets the deck, each with its hardness and its four places, round the tail (on the deck) and round the nose; the chosen one has a handle at each end on the small outline and on the 3D board. **Still to come (P):** under Fine tune the tail edge's start at the tail and the curve itself. A sharp line is what STEP gets; a sanding radius is a later finish (owner).

## 5. Editing

- **Every handle is a point on its curve.** Drag it, nudge it, type its place, add one by tapping the curve, delete it. The old handle arms go.
- **Side view:** the rocker and the deck's centre line, nothing else (owner).
- **Cross-section:** the dome of the deck and the base shape of the bottom (owner). Slide the cut along the board. The dots on the section are the lines of section 2 at that place, so a drag sets a point on each line it moves, and the shape flows along the board from there. There is no stored section.
- **Presets first.** Every step opens on a pick list, with the numbers one step further in, under Fine tune. The lists, their numbers and their sources are in `feature-presets.md`, built on the current boards. For the new core:
  - _Deck:_ Flat, Medium, Domed by how far they fall at the rail, with the shape across the deck measured on real boards (`feature-presets.md` 8), which today's two-point dome cannot hold.
  - _Bottom, before features:_ Flat and Rolled (belly, common on longboards). Concave, vee and channels are features on top.
  - _Outline:_ the usual widths of the nose and the tail (`feature-presets.md` 10), and the eight usual tails (section 4 there).
  - _Thickness flow, staged and continuous rocker:_ the numbers are measured (`feature-presets.md` 9 and 10); the lists are still to come.
- **An edit changes one curve, but for the rocker, which takes the deck along.** The deck is stored as a height, so a rocker moved alone would change the thickness. A shaper who adds rocker bends the board and means the foil to stay. So each deck point stands as far over the new rocker as the old deck stood over the old rocker at that place. Where the two curves have their points at the same places, a rocker point moved up or down leaves the thickness exactly as it was all along the board; moved along the board, it takes the deck point with it, and between points the thickness then changes by under 1 mm for a point moved 5% of the length (`packages/store/src/curves/curves-store.test.ts`). A deck point moves up and down only and changes the thickness alone. Undo stores the curve list, which is small.
- **While dragging**, the 3D board follows, drawn coarsely; on release it sharpens. It is one surface, meshed more or less finely.
- **Reach.** A point moves its own curve most between its neighbours; a spline's effect dies away quickly beyond them but is not exactly zero. If testing shows that annoys, the fix is a local curve type, decided then.
- **A board the engine refuses goes back** to how it was before the edit, with the reason on screen, and leaves no undo step.

**The first editor (2026-12-23),** `apps/web/src/curves/`, at `/app?engine=curves`. The document is the stored board itself, and the 3D view shows its surface alone; no older board stands behind it. It saves nothing and never reads the person's own board. It has the side view with points to drag, undo, and the times of a drag on the computer it runs on. The panel opens on the usual rockers of the nose and the tail (`feature-presets.md` 9) and the thickness. Fine tune holds the exact numbers, one more point or one less, and the curvature comb. The arrow keys move the chosen point by the shortcuts table's steps.

**The rocker of an end** is set by the height of its tip over the board's lowest point. Each point between that place and the end goes up by a share of its own height over it, times the share of the way to the end. So the change starts from nothing, with no slope and no bend, where the board is lowest, and the end keeps its own curve. The curve is then drawn through the moved points as always, so no second kind of curve comes in. It gives a little beside the lowest place, which moves the other half of the board by less than 0.05 mm (M, the usual rockers on the first five starting boards), so the amount is put right until the tip is at the height asked for, to 0.001 mm. The deck is carried as in a drag, and the thickness stays to the last digit where its points are over the rocker's. All seven usual rockers on each of the six boards build, and rise from the lowest place to both ends with no hump. Where an end is flat there is no curve to scale and the choice does nothing. An end brought down by more than two thirds would droop at its tip, which is why Flat is 1¼ % of the length and not 1: the shortboard's high tail can still come down to it.

**The thickness** is the one at the middle, and every other place changes by the same share. **A point added** lies on the rocker, with one over it on the deck, and changes neither curve: a curve through its own points and one more of them is the same curve (section 2.1). Deleting takes both, and the curve then runs smoothly past the gap. **The comb** draws the curvature the engine's own curve has. Its line bends sharply at the points, because the curvature of a cubic is continuous and its slope is not.

**The outline editor (2026-12-24).** The screen opens on it. The board is seen from above and one side is pulled; the other does the same. A point stays between its neighbours: along the board on the rail, and in how far out it is on the cut edge of a tail, which may run either way along the board. The two ends stay on the stringer. A point that alone makes the board as long as it is stays at that end. A corner has a radius to type and is not deleted.

**The width of an end** is measured where shapers measure it, 12 in from the tip, as a share of the greatest width.

- _Formulation._ Each stored point's distance out is multiplied by `exp(p w²)`. w is 0 from the other end to the middle of the board and grows evenly to 1 at the end that is set. All widths are then multiplied by one number, so that the greatest is what it was, and p is searched for until the finished board has the share asked for. No point moves along the board. The line between the points gives a little on the other half too, so the other end is then put back to its own share, and the first to its, twice over.
- _Continuity._ Only stored points change. The outline is the same spline through them, with continuous curvature between corners, and no second kind of curve comes in. The multiplier and its slope start from nothing at the middle, but its second derivative does not: it steps by 2p over the square of half the length. The spline has to follow points moved that way, so an end changed a lot leaves a soft shoulder near the middle.
- _At the ends._ A point on the stringer stays there, being 0 out. The tail's cut edge is scaled with the rail beside it, so a wide tail has a wide block. A cut as deep as a fish's grows as one with it ("The tail", below). A corner keeps its radius.
- _Assumed._ The greatest width stays near the middle, and the end has width to scale.
- _What is offered._ A usual width is greyed out where it would leave a hollow anywhere on the rail, or a rise and fall of the curvature of over 0.002 per cm on the way to its straightest place. Any width can still be typed. The panel works this out when the hand lets go, not in a drag: 30 to 60 ms for both ends, 90 the first time (M, this machine).
- _Measured,_ the four usual noses with the four usual tails on the six boards, 96 in all (`packages/store/src/curves/outline-edits.test.ts`). 66 are offered. All of them build, are nowhere hollow, and have both shares to 0.005; 60 have no bump over 0.0005 per cm, and six a soft shoulder of up to 0.0019: the mini Simmons with a Wide tail, or with a Narrow nose and its own Extra wide tail, and the Longboard with an Extra wide nose. Another choice and back again is the board it was to 0.5 mm.
- _Known failure modes._ The shoulder is about what the step above gives. The square was chosen over the cube and the fourth power, and over one smooth change along the whole board that holds the widest place and both ends (`exp(a s² + b s³)`): on the same 96 those gave more bumps and larger ones (M, 2026-12-24). An outline no board can have, one that crosses the stringer say, may have no such width at all: it is then left as it is.

**The tail** is chosen from the eight of `feature-presets.md` 4. It is what is cut into the end of the rail (`packages/store/src/curves/tail-edits.ts`).

- _Formulation._ The rail up to a foot from the end, and the width there, are the board's own. A stored point is put on the rail at that foot. The stored points less than 12 cm ahead of it give way to it, and where the next is then more than 40 cm off, one more is put halfway, on the rail there was. The heading and the bend at the foot are read off the curve through the foot and the points ahead of it. So once a usual tail has been chosen, the next choice does not depend on it.
  - _A cut tail_ (squash, square, diamond, swallow, fish): the rail carries on with the bend it has at the foot, as a circle. Where it is at the end of the board is the corner of the block, or the tip. The cut and the corner radii are in `tail-numbers.ts`; a fish is cut half as deep as its tips are apart, each cheek through one more point.
  - _A tail that closes_ (round, rounded pin, pin): s cm on from the foot the bend is the foot's, and `a s + b sⁿ` more. A pin has only the first, and `a` and the length of the curve are what bring it to the stringer at the end of the board. A round tail has only the second: n and the length bring it there, and b brings it there squarely. A rounded pin has 0.6 of its pin's `a`, and the second like a round one. The points stored are 3 for a pin and 4 for the others, closer together where it turns.
- _Continuity._ Only points are stored, and the rail is the same spline through them, with continuous curvature from the nose to the corner, or to the point of a pin. A round tail and a rounded pin cross the stringer squarely, so the other half carries on with continuous curvature. A pin comes to a point, with a corner of 6 mm.
- _Assumed._ The rail reaches to a foot from the end with width to spare, and bends inward there. The bend of a closing tail only grows.
- _What is offered._ A tail is greyed out where its rail would leave a hollow or a lump, by the same rule as a width, where no such curve ends on the stringer, or where a pin would be blunter than 65° to a side. That is most wide tails with a pin, and the widest with a round one. It takes 2 to 16 ms (M, this machine), when the hand lets go.
- _Another width or length_ stretches the tail with the board and draws none of it again, but that a fish's cut grows with the distance between its tips. Drawing it again was tried: what a rail does in its last foot depends so much on its bend that a width typed and typed back moved a tip by up to 24 mm (M). Stretching brings it back to 0.1 mm.
- _What it is called._ The name is read off the corners and the cut. "Not at the usual numbers" is said where a cut or a corner is over 3 mm from the usual one, or the rail behind the foot over 15 mm in or out of it.
- _Measured,_ the eight tails on the six boards at the four usual tail widths, 192 in all (`packages/store/src/curves/tail-edits.test.ts`). 156 are offered. All of those build, are nowhere hollow, and keep the width at the foot to 0.005 mm. The largest bump is 0.0009 per cm, a round tail on a narrowed mini Simmons; the rail ahead of the foot moves by at most 0.9 mm. Every tail in turn and back to the first gives the same board to 0.01 mm.
- _Known failure modes._ The first choice on a board whose tail was drawn some other way may move its rail ahead of the foot by that 0.9 mm, because a point there gives way. Such a board may also have no point near the foot, as the Shortboard, the Longboard, the Fish and the Groveler have none when they open. A tail corner pulled there takes the rail at the foot with it, and the rule reads that rail: pulled 5 cm out, a Shortboard's squash still reads as usual, and choosing Squash again leaves it where it was pulled (M). Undo takes it back. After one choice there is a point at the foot, a pulled corner reads as pulled, and the same choice puts it back. A step or a corner cut into the rail behind the foot is dropped by a choice: it was part of the tail. A bend at the foot that is far from the rail's own just ahead of it, as after a hard pull at one point there, is carried on as it is, and the block is then narrower or wider than a shaper would draw it.

**A typed length** keeps the greatest width and both end widths. A foot is another share of another length, so stretching alone would take a board 10 cm longer off its usual nose and tail by up to 0.02 of its width.

**A point added to the outline** lies on the line, but moves it a little between the points beside it, at most 0.3 mm on the six boards: the pieces are spaced by their chords (section 2.1), and one more point changes the chords. Taking it away again gives the first board back exactly.

**A hand that rests** for a quarter of a second in a drag has its board built afresh and checked. A step of a drag is not checked, so before this a shape could look right while held and go back on letting go (3.4: five of sixty). Now it says so while the hand can still pull it back.

**The board cut across (2026-12-24).** The Deck and the Rails are shaped on a cut. A small outline stands beside it, nose up and in true proportion, with the cut's line across it to slide, a dot at every place that has a shape of its own, and the hard edge. An orange tape goes round the board in 3D where it is cut.

- _What is drawn_ is the finished surface where a plane across the board meets it (`cutClean`, `clean/section.ts`), not a section worked out from the stored numbers. The plane is run through the cells a drag draws anyway, and every point of the line is found on the surface. Its chords are within 0.05 mm of the surface (M, the six boards).
- _Assumed:_ the plane meets each side in one piece. Behind the crotch of a notch that is a loop round the tip, wall included. A tail whose walls the plane meets four times has no such line, and the drawing says to slide the cut a little. None of the six boards with a swallow or a fish tail has such a place in its last 25 cm, tried every centimetre (M).
- _Deck._ Three dots, on the lines of section 2: they go up and down. The panel gives each as how far the deck has fallen there, in mm; stored is its share of the thickness.
- _Rails._ Three dots: where the rail begins on the deck, its widest point, and where it ends under the board. The first and last go in and out, the middle one up and down. They are the points where the cut goes over the ring's own rows, so they lie on the line exactly. The two fullnesses are numbers under Fine tune.
- _What an edit reaches._ On a stored place that point alone moves. Between two places they share the change by how much each has to say there, so the board goes exactly through what was asked for and neither moves further than it must. The usual decks have places at the two ends only: a deck pulled anywhere changes from tail to nose. "Give this place its own shape" adds a place there, and what is done at it is gone by the next dot either way.
- _At the ends_ the outline leaves no room for the whole rail (rule 6). The dots stand where the rail is, a drag moves them by as much as the hand, and the panel says how much of a width there is room for. Where the rail reaches in past the outermost deck line, that line's dot marks what is stored, up to 0.4 mm off the board there (M).
- _A tap on the board in 3D_ opens the step that shapes the part under it, cut where it was tapped: the deck, the rails, and the outline for the tail's cut and corners.

**The starting boards** are committed as data (`packages/board2/src/starters/boards.json`), drawn from a few sizes each in `study/test-support/starters.ts`. The sizes lie within what real boards measure (`feature-presets.md` 10 to 13), and no board, file or drawing was copied. **The rail** is a parabola beside its widest place, the same on both sides, and each end adds its own turn as a higher power of the distance, whose size comes from the width a foot from that end; how pointed the end is says how it closes. So its curvature is continuous everywhere, though how fast it changes may jump at the widest place, and nothing in it can wave. A width no such line has is refused with an error and not bent to fit. Along the board a rocker is a parabola at its lowest place, the same on both sides, and each end adds its own bend as a higher power of the distance; the thickness falls away the same way. **Every curve is stored with the fewest points that keep it within 0.5 mm of the drawn one** (owner, 2026-12-23), and of those the ones that stand widest apart: 6 or 7 for the rocker and the deck, 3 or 4 for a deck line, 8 to 12 for an outline with its tail, one of them at the widest place. `study/starters.test.ts` holds them to the sizes, to building cleanly and to having no bump: the curvature falls to its least and rises again, once, along the outline, the rocker and the deck.

- **Tools that stay:** set width, thickness or rocker at a place; fair; resize; copy a rail.

## 6. Build order, cheapest proof first

1. **C1. The document and its surface.** The types, checks, and the build by interpolation. Proof: 3.5; the five gallery boards, converted by a scratch script, are within 3 mm at most and 1 mm typical all over, including the ends; the time of one rebuild. **Done:** 3.4 and 3.5.
2. **C2. Hard edges** on that build. Proof: h = 0 is the smooth board to the last bit; nothing past the fade; the angle asked for on every gallery board, round a square tail and a diamond. **Done:** section 4.
3. **C3. Drag.** One curve re-solved with K held. Proof: time per drag step on a desktop and a phone-speed browser. **Done:** 3.4. Every drag is inside the owner's mark on a server processor; a laptop has not been timed.
4. **C4. The editors** in the preview, one at a time: rocker and deck, outline and tail, lines, rail, edges. Each can be tried online as it lands. **Begun:** the side view, the outline with its tail, and the deck and the rails with the hard edge on the board cut across, section 5; the bottom comes next, with concave and vee.

If C1 misses the limits or C3 is too slow, it comes back to the owner with the numbers before C4.

## 7. The owner's answers (2026-12-23)

1. C1 to C3 approved.
2. The Longboard starts with a hard tail edge.
3. Deck and bottom shape are edited in the cross-section, the rocker and centre curves in the side view. Presets first, detail on demand.
4. The number of lines was not picked. With the section as the place to edit, it is how many dots a section has: three, by the measurement in section 2, unless testing says otherwise (P).

## 8. Concave and vee (formulation, 2026-12-24)

**What a shaper gets.** A contour is a hollow, two hollows side by side, or a vee, cut into the bottom the board already has. It has a depth, a width, and four places along the board: where it begins, where it is fully there, where it starts to go, and where it is gone. With the first two at the tail it runs off the tail at its full depth; otherwise it fades out before the tail. The deck and the outline stay as they are. A hollow takes foam out of the middle, so the board gets thinner there; a vee takes it from under the rails.

**Formulation.** Rule 9. A contour is one more term of the bottom's height, a closed form with its two slopes. Everything that reads the bottom reads that one function: the panel at its crossings, and the rail's section where it leaves the bottom, with the slope the bottom has there. So there is nothing to join. Under a vee the rail's lower edge rises with the bottom, and a hollow that runs off the tail shows in the tail's own edge, without a word about either in the rail's code.

**Continuity.** Continuous curvature everywhere, along the board and across it, a hollow's edges, the ridge between two hollows and a vee's keel included. The third derivative jumps at a few lines (a bell's middle and edge, the keel's edge).

| Place     | What holds                                                                                                                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stringer  | The profiles are even and level there, so the two halves are one smooth surface. A single hollow lifts the finished centre line by its depth; two hollows and a vee leave it on the stored rocker                                                            |
| Rail      | A hollow whose edge lies inside the rail's leaves the rail alone. A vee, or a hollow that is wider than the board is there, lifts the rail's lower edge and carries its slope into the lower quarter; the widest line moves up by the rail's own share of it |
| Tail      | Run off, the term is at its full strength at the tail and past it, so the tail edge, a pin's end or a notch's walls are cut through it. Faded, it is gone before it with its slope and its curvature                                                         |
| Nose      | The same, the other way round                                                                                                                                                                                                                                |
| Hard edge | It stands on the bottom as it is. The angle is measured from the bottom's own slope there                                                                                                                                                                    |

**Why this shape across.** Of 81 cross-sections measured on shapers' drawings, 37 are hollow. At a quarter and at half of the way out, their bottoms have come down by 0.50 and 0.76 of what they have at three quarters (0.40 and 0.72 with the drawing's own line width taken off) (M). The plain bell gives 0.31 and 0.80 at a width of 0.95; an arc from rail to rail gives 0.11 and 0.44. The twelve tails that rise to the rail do so by 0.21 and 0.63 of it; the vee with a keel of 0.3 gives 0.23 and 0.62 (M). So the bell and the 0.3 keel are what is drawn, and the bell has the continuity asked for in `bottom-features-authoring.md` (decision 7) with nothing to set.

**Assumptions.**

- Widths are shares of the line width W, the same one that the lines beside the centre use, and not of the bottom out to where the rail's tuck starts, as decision 2 of `bottom-features-authoring.md` had it. The two differ by the tuck, 1 to 5% of the width. W needs no answer from the rail first, is smooth past a wing and a notch, and leaves a contour alone when the rail is edited.
- Depths are straight up, as every height is, and not square to the rocker.
- The foam is measured straight up too.

**Known failure modes.**

- _Too thin._ The deck may come within a few millimetres of a deep hollow or of the rail over a vee, at the tail first. A finished board reports the least foam its contours leave, with the place: anywhere between the rails, and within 0.8 of the line width and more than 3 from either end, since past that a board is thin because it ends there. The app warns from 12 mm down by the second and takes an edit back that leaves under 3 mm by the first. Both numbers can be changed (owner). The engine itself refuses only a deck that meets the bottom.
- _Too sudden, too narrow._ A contour that comes in over a few centimetres, or is a few wide, asks for many knots. A fade is at least 5 long and a hollow at least a quarter of the line width. A fifth, 10 mm deep and run off the tail, already folds a corner of the Shortboard and is refused on the Mid length; a quarter does neither on any of the six (M). A narrower one is a channel, with faces of its own.
- _At a pointed tail_ W stays at 15% of the board's mean while the outline closes in, so a hollow that runs off a pin is cut through its middle by both rails. That is what running it off there means.

**Proof, before any screen (M).** The six starting boards, each with a concave 4 mm deep, a double 3 mm, a vee 5 mm and the three together, once run off the tail and once faded: 48 boards, all built at the first go. Nothing folds, and the join stays within the 0.05 degrees of any smooth one, mostly where it was. At 60,000 random places on each, the bottom is within 0.018 mm of the formula, and leans at most 0.6 degrees from it, in spots of a few millimetres beside a tail's corners. They ask for between none and 3,200 controls more, on boards of 4,500 to 9,300, the most for a double run off a round pin. Drawn with reflection stripes, the tails show no ripple. `core/contours.test.ts` keeps the closed forms (the hollow is one cubic B-spline, the vee a straight rise from its keel, the foam that a hollow takes out of a plank) and the limits on four tails, run off and faded.

**Later (owner's decisions 7 and 5 of `bottom-features-authoring.md`).** A vee's crest as a designed line, and a contour on one side only. Channels are another thing, with faces of their own.
