# The stored board, direct editing and hard edges (design, 2026-12-23)

Status: approved by the owner on 2026-12-23 (C1 to C3, the Longboard's edge, and where the deck is edited). C1's method was then tried on whole boards; sections 2 and 3 say what it is now, and 3.6 what changed since the approval. No product code yet. It covers step 2 of `engine-requirements.md` 2, and the owner's answers there are its brief. Tags: **M** measured for this note with throwaway scripts (not committed), **A** argued, **P** proposal. Lengths in cm unless stated.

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

1. **A curve along the board** is the cubic spline with continuous curvature through its points, whose knots are the points ("not a knot" at both ends). Its first point is at the tail and its last at the nose, so no curve is ever read past its ends. A point added on the curve leaves the curve exactly as it was.
2. **An outline piece** is the same spline for x and for y, over the length of the chords between its points. Two points are a straight line. Where a piece crosses the stringer squarely, x is level there and y is odd, so the two halves are one smooth curve.
3. **A corner radius** is a true arc touching both pieces. One that does not fit is refused, never shrunk.
4. **The line width W** is what the lines' shares are taken of. The outline's rail pieces are cut into twelve stretches from their tail end to their nose end (at 0, 5, 10, 20, 30 ... 90, 95 and 100%); the mean half width of each stretch is a point at its middle; W is the smooth curve through them, straight on past the first and the last, and never under about 15% of the board's mean half width: `W = (w^4 + (0.15 mean)^4)^(1/4)`. Means, not readings at places, so a wing or a corner dragged past a place does not make the deck jump. With two sides it is the mean of the two.
5. **The deck** is `z = deck(x) - F(x, |y| / W(x))` and **the bottom** `z = rocker(x) + G(x, |y| / W(x))`. Across the board F and G are the cubic splines with continuous curvature through 0 at the centre, level there, and the three lines. Their last piece carries on past the last line, to a share of 1.4; a board that asks for more is refused.
6. **The rail's widths** are the stored ones, narrowed where the outline has no room for them: `(width^-5 + (0.72 room)^-5)^(-1/5)`. The room at a place is the radius of the largest circle inside the outline that touches it there. It may grow by at most 0.3 per cm along the outline, and is averaged over a bell curve 0.35 cm wide. These are the numbers of `clean-ends.md` 3.1.1.
7. **The rail's section** stands square to the outline: two conics, the upper from the deck's edge to the widest line and the lower from there to the bottom's edge, each leaving its panel along the panel's own slope and upright at the widest line, as now.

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

**The ring.** At any place on the outline the section of 2.1 can be worked out exactly from the stored curves. Across, it is held as one cubic curve through 17 of its points, with continuous curvature over the widest line. Along, each of that curve's 25 control points is a cubic spline in the outline's arc length, on one knot vector K, **through the exact sections** at K's Greville points. So the ring passes through as many exact sections as K has points, and between them it is the smoothest cubic there is.

**The panels.** The plan is as now: the ring's inner edge spread across the board and eased into the ends (`clean-ends.md` 3.2). The height is a cubic spline in both directions **through the exact heights of 2.1 at the crossings** of the two directions' Greville points. The edge row is the ring's own edge, and the row beside it lies in the ring's tangent plane.

**The knots.** K starts at the outline's joints, with spans of at most 16. The surface is compared with the exact shape between its stations, square to itself, and each span that is off by more than the limit is halved: 0.001 for the ring, 0.002 for the panels, whose edge is the ring's. A panel's span is also halved where its seam is over 0.05 degrees. A span is halved at most eight times; a board that needs more is refused, with the place. Limits are never widened to let a board through.

**During a drag** the knots are held and only the numbers are solved again.

### 3.2 Continuity, and the special places

| Place                  | What holds                                                                                                                                                                                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inside each face       | Continuous curvature                                                                                                                                                                                                                               |
| The widest line        | Exactly upright everywhere. Curvature continuous at the stations; between them the two sides differ by at most 1%, or 4.3% at one place on the Shortboard where the curvature is all but zero (M)                                                  |
| Deck or bottom to rail | The edges are the same curve, to rounding (2e-9 micrometres, M). Tangent planes within 0.05 degrees, not judged within 1 of a panel's corners, as now                                                                                              |
| Nose, tail             | The outline crosses the stringer squarely, or on its radius. Along the outline the ring's x and z are even there and y is odd, so the mirrored half carries on with continuous curvature and no triple knots                                       |
| Stringer               | The panels are symmetric and level across it, with continuous curvature                                                                                                                                                                            |
| Outline joints         | Where a straight side meets an arc the outline's own curvature jumps. The ring turns that into a ramp over one or two short spans, with an overshoot of up to about 60% of the arc's curvature; today's preview overshoots by 5 to 13 times it (M) |

### 3.3 Assumptions and known failure modes

- **Assumed:** points on a curve keep their order; an outline piece does not cross itself; the deck's edge is above the bottom's; every rail number stays in its range along the whole curve and not only at its points, because a smooth curve can dip between two uneven points. Each is checked before anything is built, and a board that breaks one is refused with the place. While editing, the last good board stays.
- **A curve can be wavy.** The surface follows its curves faithfully, so it shows their waviness. The editor shows the curvature comb, and points closer than a set distance are refused.
- **Three lines cannot follow a curl in the last 2 or 3 before the rail.** Today's Longboard bottom has one; the new board has a straighter bottom there and a slightly different tuck (3.4).
- **A rail wider than its place** is narrowed by rule 6. Where a radius is too small for the rail, a panel can still fold; the fold check refuses it, as now.
- **A line's last points can lie off the board**, where it narrows at the tips, and the outer line can lie under a wide rail. They still shape the deck inside. How to show that is a matter for the editor (C4).

### 3.4 Tried on whole boards (M)

Each gallery board was converted by a throwaway script, which adds points at the worst miss until every curve is within 0.3 mm. It was then built, and measured against the surface the app shows today, both ways, by area, ends included. The Diamond is a sixth board, not in the gallery.

| Board      | Points: outline | rocker, deck | deck lines | bottom lines | Worst, mm | 95% within | Half within | Rail alone, 95% | Last 5 cm at each end, 95% |
| ---------- | --------------- | ------------ | ---------- | ------------ | --------- | ---------- | ----------- | --------------- | -------------------------- |
| Shortboard | 17              | 9, 9         | 9, 9, 12   | 4, 7, 7      | 1.2       | 0.4        | 0.1         | 0.9             | 0.3                        |
| Funboard   | 17              | 11, 11       | 10, 12, 18 | 8, 9, 9      | 1.3       | 0.5        | 0.1         | 1.0             | 0.5                        |
| Longboard  | 21              | 11, 11       | 11, 14, 15 | 4, 6, 9      | 1.6       | 0.4        | 0.1         | 1.3             | 0.6                        |
| Swallow    | 17              | 9, 9         | 6, 6, 10   | 4, 7, 7      | 1.2       | 0.3        | 0.1         | 0.9             | 0.2                        |
| Fish       | 19              | 9, 9         | 6, 7, 10   | 4, 7, 7      | 1.4       | 0.3        | 0.1         | 1.0             | 0.3                        |
| Diamond    | 15              | 9, 9         | 11, 12, 14 | 4, 8, 9      | 2.2       | 0.4        | 0.1         | 0.9             | 1.1                        |

All are inside the limits (3 at most, 95% within 1). With curves kept to 0.6 mm instead, most lines need 4 to 9 points and every board is still inside them. Two regions are past 1 at 95%, though their boards are not: the Longboard's rail, from the curl described in 3.3, and the last 5 at the Diamond's ends.

**A hundred boards.** The five gallery boards with each of the eight tail choices, and at their least and greatest sizes, each with the soft 60/40 and the soft 50/50 rail. All build: no fold, no refusal, every join within 0.05 degrees and every surface within its limit. On the first eighty that were run both ways, today's preview engine refuses one and has joins over 0.05 degrees on twenty more.

**Waviness.** Swings of curvature were counted along five lines of the ring and six of the panels, away from the corners. At the limits above, the surface has the same number as the stored curves on 63 of 66 lines. The other three are one swing fewer, and two flat bottoms (Swallow, Fish) whose extra swings are under 5e-4 per cm, a radius of 20 m or more. At 0.005, the limit first approved, more lines gained swings; that is why the limits are tighter. Against today's preview 33 lines are calmer, 19 the same and 14 wavier. Those 14 are as wavy as the curves they came from, whose points a throwaway script placed.

**Time**, on this machine:

| Step                                        | ms                                                             |
| ------------------------------------------- | -------------------------------------------------------------- |
| A whole build, knots chosen, hundred boards | 320 to 460 at the median, 1100 at worst (four running at once) |
| The knots held: the ring                    | 37 to 43                                                       |
| The two panels                              | 17 to 26                                                       |
| The room, only when the outline changes     | 60 to 90                                                       |

### 3.5 What C1 has to prove

- A flat deck, a flat bottom and every section at a station come back to rounding. Everything else is proved by convergence: the miss falls as the fourth power of the span.
- Volume and area against closed forms: a board of constant section round a known outline.
- A small change to a stored number makes a small change to the surface, with the knots held.
- The table and the hundred boards above, from committed code.

### 3.6 What changed since the approval

1. The approved text read each rail number at a station and then combined the numbers' curves. Now the whole section is worked out at each station and the sections are interpolated. On the same knots the first is off by up to 0.024 mm, over twice the ring's limit, and halving every span makes it only about three times better (M), where the second gains about sixteen times (A).
2. The panels' heights come from the stored lines directly. Three fits and one smoothing solve that stood between them are gone.
3. The limits are 0.001 and 0.002, not 0.005 (waviness, above).
4. The room is worked out from the exact outline. Today's reads it from a polyline, and finer samples made it noisier, not better: at small corners the band changed by up to 3 mm with the spacing. At the spacing it uses, today's rule is within 0.09 mm of the exact one, so boards look the same.
5. "A board of known shape comes back exactly" was too strong. 3.5 says what is exact.

## 4. Hard edges

**Formulation.** The rail strip between the apex and the bottom is a conic. It leaves the bottom along the bottom's own slope, so the join is smooth. A hard edge turns that end of the conic toward the apex:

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

**Tried on three boards (M).** Shortboard, Funboard and Longboard, h 0.9 to x = 30, then a fade:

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

1. **C1. The document and its surface.** The types, checks, and the build by interpolation. Proof: 3.5; the five gallery boards, converted by a scratch script, are within 3 mm at most and 1 mm typical all over, including the ends; the time of one rebuild.
2. **C2. Hard edges** on that build. Proof: h = 0 is the smooth board to the last bit; exact zero past the fade; the angle table above on every gallery board, round a square tail and a diamond.
3. **C3. Drag.** One curve re-solved with K held. Proof: time per drag step on a desktop and a phone-speed browser.
4. **C4. The editors** in the preview, one at a time: rocker and deck, outline and tail, lines, rail, edges. Each can be tried online as it lands.

If C1 misses the limits or C3 is too slow, it comes back to the owner with the numbers before C4.

## 7. The owner's answers (2026-12-23)

1. C1 to C3 approved.
2. The Longboard starts with a hard tail edge.
3. Deck and bottom shape are edited in the cross-section, the rocker and centre curves in the side view. Presets first, detail on demand.
4. The number of lines was not picked. With the section as the place to edit, it is how many dots a section has: three, by the measurement in section 2, unless testing says otherwise (P).
