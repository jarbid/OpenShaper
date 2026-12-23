# The stored board, direct editing and hard edges (design, 2026-12-23)

Status: approved by the owner on 2026-12-23 (C1 to C3, the Longboard's edge, and where the deck is edited). **C1 is built**, in `packages/board2/src/core/`: a stored board to its surface. No editor uses it yet. Sections 2 and 3 say what it does, and 3.6 what changed since the approval. It covers step 2 of `engine-requirements.md` 2, and the owner's answers there are its brief. Tags: **M** measured (3.4 says which numbers committed code gives; the rest came from throwaway scripts), **A** argued, **P** proposal. Lengths in cm unless stated.

## 1. In plain words

- **A board is a short list of curves.** You drag points that lie on them. Nothing else is stored: no mesh, no grid of surface points, no separate sections.
- **The surface is worked out from the curves**, the same way every time. It passes through them. Nothing is fitted to an older shape while you edit.
- **The deck and the bottom are each shaped by lines running nose to tail**: the centre line, and three more between it and the rail. You shape them in the cross-section: pick a deck shape, or drag the dots.
- **A hard edge is an angle along the line where the rail meets the bottom.** Zero is a smooth rail. You say where it is fully hard and where it has faded out. The bottom does not move when you change it.
- **Old boards are converted once**, with a report of how far they moved.

## 2. What is stored

| Part                        | Stored as                                                                                                                                                                  | Notes                                                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rocker, deck centre line    | A curve through points, side view                                                                                                                                          | The deck line is the height; thickness is shown and can be typed                                                                                    |
| Deck lines, bottom lines    | Three each: a share of the way from the centre to the rail, and a curve of the drop (deck) or rise (bottom) from the centre line                                           | Shared by both sides. The share is of the line width (2.1)                                                                                          |
| Outline, one or two sides   | Smooth pieces, each a curve through points and marked rail, tail edge or nose edge, with a corner radius between pieces                                                    | The tail shape is pieces and corners: square, pin, diamond, notch, bat, and a **wing** (a step between two pieces), any number, on one side or both |
| Rail, one or two sides      | Five numbers along the board, each a curve through points: its width and hardness on the deck side, its width and shape under the board, and the height of its widest line | The zone editor writes all five at once; opening one shows its own curve. Today's two edge angles belong to the edges' record                       |
| Edges, one or two sides     | A record per hard line: which seam, how hard, and four places (section 4)                                                                                                  | Seams: rail to bottom, rail to deck, and later the two sides of a notch and a vee's crest                                                           |
| Features                    | The record of `bottom-features-authoring.md` 2, with a side and, at the tail, "runs off" or "fades"                                                                        | Concave, vee, channels                                                                                                                              |
| Fins, notes, build settings | As today                                                                                                                                                                   |                                                                                                                                                     |

- **Places along the board are shares of its length**, and widths are shares of the width where the shaper thinks of them that way (features, lines). So a resized board keeps its proportions. The app still shows and accepts inches or cm.
- **A place can be tied to something else.** The hard edge starts tied to the front fins; dragging it unties it. The tie is stored, so moving the fins moves the edge.
- **Two sides.** Outline, rail, edges, features and fins may have a second side. Rocker, deck and the lines may not (owner).
- **A new file version.** Files saved by today's app open through the one-time conversion. A board saved by the new engine does not open in an older app; the file says so.

### 2.1 What the numbers in a file mean

These rules turn a file into a shape. Changing one would change every saved board, so it needs a new file version.

**The stored length runs to the point where the outline's curves meet at the nose, before the nose is rounded**, as in today's app. The finished board is shorter by what the rounding takes off: a stored 188 with a nose radius of 0.8 is built 187.36 long (M). Which of the two is shown is for C4.

1. **A curve along the board** is the cubic spline with continuous curvature through its points, whose knots are the points ("not a knot" at both ends). Its first point is at the tail and its last at the nose. An outline may bulge up to 1 past either; there a curve's last piece carries on. A point added on the curve leaves the curve exactly as it was.
2. **An outline piece** is the same spline for x and for y, over the length of the chords between its points. Two points are a straight line. Where a piece crosses the stringer squarely, x is level there and y is odd, so the two halves are one smooth curve.
3. **A corner radius** is a true arc touching both pieces. One that does not fit is refused, never shrunk.
4. **The line width W** is what the lines' shares are taken of. The outline's rail pieces are cut into twelve stretches from their tail end to their nose end (at 0, 5, 10, 20, 30 ... 90, 95 and 100%); the mean half width of each stretch is a point at its middle; W is the smooth curve through them, straight on past the first and the last, and never under about 15% of the board's mean half width: `W = (w^4 + (0.15 mean)^4)^(1/4)`. Means, not readings at places, so a wing or a corner dragged past a place does not make the deck jump. With two sides it is the mean of the two.
5. **The deck** is `z = deck(x) - F(x, |y| / W(x))` and **the bottom** `z = rocker(x) + G(x, |y| / W(x))`. Across the board F and G are the cubic splines with continuous curvature through 0 at the centre, level there, and the three lines. Their last piece carries on past the last line, to a share of 1.4; a board that asks for more is refused.
6. **The rail's widths** are the stored ones, narrowed where the outline has no room for them: `(width^-5 + (0.72 room)^-5)^(-1/5)`. The room at a place is the radius of the largest circle inside the outline that touches it there. It may grow by at most 0.3 per cm along the outline, and is averaged over a bell curve 0.35 cm wide. These are the numbers of `clean-ends.md` 3.1.1.
7. **The rail's section** stands square to the outline. It is two quarters that meet at the widest line, the upper from the deck's edge and the lower from the bottom's. A quarter lies in the corner of its two tangents: its panel's own slope at the edge, and upright at the widest line. Its fullness ρ is the stored hardness or tuck shape: how far it passes from the middle of its chord toward that corner, 0.5 a parabola and near 1 a box. It is one smooth cubic curve of three even spans, with six controls, each given by its shares of the way from the corner to the panel's edge and to the widest line:

   ```
   (1, 0)   (1 - h, 0)   (n - p, q)   (p, n - q)   (0, 1 - k)   (0, 1)

   h = 4ρ/9      q = 8(1 - ρ)²/27      n = 1 - 28ρ/27
   g = ((1 - ρ)/ρ)²/2      p = 3 g r k²      1/k² = (1 - r)/0.5² + r/h²
   ```

   **Both quarters have the same curvature at the widest line:** the mean of what each would have by itself, `g · width / height²` in the quarter's own width and height. r is that mean over the quarter's own, so it is never under a half.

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

**The knots.** K starts at the outline's joints, with spans of at most 16. The surface is compared with the exact shape between its stations, square to itself, and each span that is off by more than the limit is halved: 0.001 for the ring, 0.002 for the panels, whose edge is the ring's. A panel's span is also halved where its seam is over 0.05 degrees. A span is halved at most eight times; a board that needs more is refused, with the place. Limits are never widened to let a board through.

**During a drag** the knots are held and only the numbers are solved again.

### 3.2 Continuity, and the special places

| Place                  | What holds                                                                                                                                                                                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inside each face       | Continuous curvature                                                                                                                                                                                                                                     |
| The widest line        | Exactly upright everywhere. Curvature continuous at the stations. Between them the two sides differ by at most 0.07% on the Shortboard, Funboard and Longboard, 0.35% on the arcs round the Fish's tips, and 0.6% on the worst of the hundred boards (M) |
| Deck or bottom to rail | The edges are the same curve, to rounding. Tangent planes within 0.05 degrees, not judged within 1 of a panel's corners, as now                                                                                                                          |
| Nose, tail             | The outline crosses the stringer squarely, or on its radius. Along the outline the ring's x and z are even there and y is odd, so the mirrored half carries on with continuous curvature and no triple knots                                             |
| Stringer               | The panels are symmetric and level across it, with continuous curvature                                                                                                                                                                                  |
| Outline joints         | Where a straight side meets an arc the outline's own curvature jumps. The ring turns that into a ramp over one or two short spans, with an overshoot of up to about 60% of the arc's curvature; today's preview overshoots by 5 to 13 times it (M)       |

### 3.3 Assumptions and known failure modes

- **Assumed:** points on a curve keep their order; an outline piece does not cross itself; the deck's edge is above the bottom's; every rail number stays in its range along the whole curve and not only at its points, because a smooth curve can dip between two uneven points. Also: points of a curve at least 0.1 apart, lines at least 2% of the line width apart, an outline that reaches from the tail to the nose and no further than 1 past them, and the deck over the bottom everywhere. Each is checked, and a board that breaks one is refused with the place. While editing, the last good board stays.
- **A curve can be wavy.** The surface follows its curves faithfully, so it shows their waviness. The editor shows the curvature comb, and points closer than a set distance are refused.
- **Three lines cannot follow a curl in the last 2 or 3 before the rail.** Today's Longboard bottom has one; the new board has a straighter bottom there and a slightly different tuck (3.4).
- **A rail wider than its place** is narrowed by rule 6. Where a radius is too small for the rail, a panel can still fold; the fold check refuses it, as now. On the 6'2 squash and swallow of the tests the least radius that builds is 0.25 at the corners of a square tail, 0.2 at a swallow's tips and at the nose, and 0.15 in its notch (M).
- **A line's last points can lie off the board**, where it narrows at the tips, and the outer line can lie under a wide rail. They still shape the deck inside. How to show that is a matter for the editor (C4).

### 3.4 Whole boards (M)

**The five gallery boards.** Concaves and hard edges are taken off first, because this engine did not have them yet. The plain board is then stored as curves by a script, which adds points at the worst miss until every curve is within 0.3 mm; it is built, and measured against the surface today's engine makes of the same plain board, both ways, by area, ends included. `packages/board2/src/study/curves.test.ts` checks this on every push; `CURVES_STUDY=1` prints the numbers.

| Board      | Points: outline | rocker, deck | deck lines | bottom lines | Worst, mm | 95% within | Half within | Rail alone, 95% | Last 5 cm at each end, 95% |
| ---------- | --------------- | ------------ | ---------- | ------------ | --------- | ---------- | ----------- | --------------- | -------------------------- |
| Shortboard | 16              | 9, 9         | 9, 9, 12   | 4, 7, 7      | 1.2       | 0.4        | 0.1         | 0.9             | 0.3                        |
| Funboard   | 17              | 11, 11       | 10, 12, 18 | 8, 9, 9      | 1.4       | 0.5        | 0.1         | 1.0             | 0.5                        |
| Longboard  | 21              | 11, 11       | 12, 14, 15 | 4, 6, 9      | 1.6       | 0.4        | 0.1         | 1.3             | 0.6                        |
| Swallow    | 15              | 9, 9         | 6, 6, 10   | 4, 7, 7      | 1.2       | 0.3        | 0.1         | 0.9             | 0.2                        |
| Fish       | 17              | 9, 9         | 6, 7, 10   | 4, 7, 7      | 1.4       | 0.3        | 0.1         | 1.0             | 0.3                        |

All are inside the limits (3 at most, 95% within 1). With curves kept to 0.6 mm instead, most lines need 4 to 9 points and every board is still inside them. Two places are past 1 at 95%, though their boards are not: the Longboard's rail, from the curl described in 3.3, and the last 5 at each end of a sixth board, the Shortboard with a diamond tail.

**A hundred boards.** The five gallery boards with each of the eight tail choices, and at their least and greatest sizes, each with the soft 60/40 and the soft 50/50 rail. All build: no fold, no refusal, every join within 0.05 degrees and every surface within its limit. `apps/web/src/curves.measure.test.ts` repeats it on demand. On the first eighty that were run both ways, today's preview engine refuses one and has joins over 0.05 degrees on twenty more.

**Along the stringer**, end to end, the deck and the bottom are the stored centre lines to within 0.006 mm, 0.03 degrees and 6.5e-4 per cm of curvature on the five boards, and 0.009 mm, 0.05 degrees and 1.3e-3 on the hundred. What is left is near the nose, where the curve bends 0.02 per cm and a script's points make its own curvature turn corners. On boards typed by hand it is 0.003 mm, 0.006 degrees and 7e-5.

**Waviness.** Swings of curvature were counted along five lines of the ring and six of the panels, on six boards, away from the corners. At the limits above, the surface has the same number as the stored curves on 64 of 66 lines, one more on one and one fewer on the other. At 0.005, the limit first approved, more lines gained swings; that is why the limits are tighter. Against today's preview 32 lines are calmer, 22 the same and 12 wavier. Those 12 are as wavy as the curves they came from, whose points a script placed. (Counted, like the times below, by a script that is not committed, on the committed engine.)

**Time**, on this machine, five boards:

| Step                                               | ms          |
| -------------------------------------------------- | ----------- |
| A whole build, knots chosen                        | 113 to 171  |
| The same board in today's preview engine           | 490 to 1170 |
| A rebuild with the knots held, as in a drag        | 55 to 90    |
| of it: the ring                                    | 2 to 3      |
| the two panels                                     | 9 to 17     |
| the room, only needed when the outline changes     | 14 to 23    |
| the checks before and after (folds, joins, ranges) | 28 to 47    |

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

## 4. Hard edges

**Formulation.** The rail's lower quarter (rule 7) leaves the bottom along the bottom's own slope, so the join is smooth. A hard edge turns that end of it toward the apex; its corner moves with it, and the quarter is worked out from there as before:

    phi(s)   = the angle between the bottom's slope and the straight line from the edge to the apex
    theta(s) = h(s) phi(s),   h from 0 (smooth) to 0.95 (sharp)

- The edge line and the apex stay where they are; only the strip's slope at the edge changes.
- **The bottom panel takes nothing from the angle**, so hardening an edge does not move the bottom at all.
- The section's turn is shared out exactly: the angle at the edge, plus what is left in the strip, is the turn from the bottom to upright.
- At h = 1 the strip would be straight and the apex itself would become an edge, so the range stops at 0.95.
- The same rule at the other end of the rail gives a hard deck edge. The rail numbers `bottomEdge` and `deckEdge`, which the new engine refuses today, become this law.

**The fade.** h is a spline with four places: where it starts to rise, where it is fully hard, where it starts to fade, where it has gone. On a default board the first two are the tail, so it is hard all the way round the tail end. Between the last two it falls smoothly, with no kink at either end. Knots go in at the fade's ends, and the last control that is not zero has its reach end at the fade's end, so past it the rail is the smooth rail **exactly**.

- **Continuity.** Along the edge as smooth as h. Across it, a true corner of angle theta; where h is 0, exactly today's smooth join.
- **Nose, tail and stringer.** h is level where the ring crosses the stringer, so a hard tail edge has no kink there.
- **Corners.** The edge line goes round a tail corner with the rail; the strip's width there obeys 3.1.1.
- **Assumptions.** The apex is above the edge line. The edge is convex: a hollow edge is not offered.
- **Known failure modes.** Where the strip is wide and the apex low, phi is small and "fully hard" is not very sharp: the readout shows the angle in degrees, and narrowing the tuck sharpens it. A fade shorter than about 5 cm needs more knots. A tight hollow in a notch is not tested.

**Tried on three boards (M)**, with the lower quarter still a conic; C2 repeats it. Shortboard, Funboard and Longboard, h 0.9 to x = 30, then a fade:

| Read                                         | Result                                                                                                                                           |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| The line shared with the bottom moves by     | nothing (at most 2e-13)                                                                                                                          |
| Sharpest edge at h 0.9                       | 75, 69 and 63 degrees                                                                                                                            |
| Folds in the rail                            | none, for h from 0.6 to 0.95 and fades of 5 and 15                                                                                               |
| Built angle against the asked angle, 15 fade | within 0.9 degrees with the knots as they are, 0.5 with nine more                                                                                |
| 1 past the end of a 15 fade                  | up to 3.4 degrees left with the knots as they are, 0.35 with nine more. The rule above makes it zero by construction (A); it was not in this run |

**Defaults (owner's answers).** Fully hard from the tail to the front fins, gone 15 cm further on, tied to the fins. The Longboard starts the same way (owner). There is no standard: posts on Swaylocks put a longboard's hard rail up to 20 inches from the tail (<https://forum.swaylocks.com/t/hard-edge-rails-on-long-board/8930>), shape at least a 60/40 rail into the last 20 inches and sometimes a hard one (<https://forum.swaylocks.com/t/longboards-last-1-3/33708>) or tie it to the fins (<https://forum.swaylocks.com/t/tail-rail-hard-v-soft/34201>), while a traditional log is soft all round. Today's Longboard template already has a hard tail that softens over the first 30 cm. A classic log is one tap away: edge off. At conversion, a stretch whose tuck is about 1 mm wide becomes a hard edge, as the Shortboard's tail is.

**On screen (P).** The edge is drawn as a line on the 3D board and in the outline view, heavy where hard and thinning through the fade. Two handles on it: where the fade starts and where it ends. One slider: how sharp, with the angle beside it. Under More: the start at the tail, the deck edge, and the curve itself. A sharp line is what STEP gets; a sanding radius is a later finish (owner).

## 5. Editing

- **Every handle is a point on its curve.** Drag it, nudge it, type its place, add one by tapping the curve, delete it. The old handle arms go.
- **Side view:** the rocker and the deck's centre line, nothing else (owner).
- **Cross-section:** the dome of the deck and the base shape of the bottom (owner). Slide the cut along the board. The dots on the section are the lines of section 2 at that place, so a drag sets a point on each line it moves, and the shape flows along the board from there. There is no stored section.
- **Presets first.** Every step opens on a pick list, with the numbers one step further in, under Fine tune. The lists, their numbers and their sources are in `feature-presets.md`, built on the current boards. For the new core:
  - _Deck:_ Flat, Medium, Domed by how far they fall at the rail, with the shape across the deck measured on real boards (`feature-presets.md` 8), which today's two-point dome cannot hold.
  - _Bottom, before features:_ Flat and Rolled (belly, common on longboards). Concave, vee and channels are features on top.
  - _Outline, thickness flow, staged and continuous rocker:_ the numbers are measured (`feature-presets.md` 9 and 10); the lists wait for the stored curves.
- **An edit changes one curve.** Undo stores the curve list, which is small.
- **While dragging**, the 3D board follows, drawn coarsely; on release it sharpens. It is one surface, meshed more or less finely.
- **Reach.** A point moves its own curve most between its neighbours; a spline's effect dies away quickly beyond them but is not exactly zero. If testing shows that annoys, the fix is a local curve type, decided then.
- **Tools that stay:** set width, thickness or rocker at a place; fair; resize; copy a rail.

## 6. Build order, cheapest proof first

1. **C1. The document and its surface.** The types, checks, and the build by interpolation. Proof: 3.5; the five gallery boards, converted by a scratch script, are within 3 mm at most and 1 mm typical all over, including the ends; the time of one rebuild. **Done:** 3.4 and 3.5.
2. **C2. Hard edges** on that build. Proof: h = 0 is the smooth board to the last bit; exact zero past the fade; the angle table above on every gallery board, round a square tail and a diamond.
3. **C3. Drag.** One curve re-solved with K held. Proof: time per drag step on a desktop and a phone-speed browser.
4. **C4. The editors** in the preview, one at a time: rocker and deck, outline and tail, lines, rail, edges. Each can be tried online as it lands.

If C1 misses the limits or C3 is too slow, it comes back to the owner with the numbers before C4.

## 7. The owner's answers (2026-12-23)

1. C1 to C3 approved.
2. The Longboard starts with a hard tail edge.
3. Deck and bottom shape are edited in the cross-section, the rocker and centre curves in the side view. Presets first, detail on demand.
4. The number of lines was not picked. With the section as the place to edit, it is how many dots a section has: three, by the measurement in section 2, unless testing says otherwise (P).
