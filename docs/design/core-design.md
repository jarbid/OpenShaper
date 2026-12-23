# The stored board, direct editing and hard edges (design, 2026-12-23)

Status: approved by the owner on 2026-12-23 (C1 to C3, the Longboard's edge, and where the deck is edited). No product code yet. It covers step 2 of `engine-requirements.md` 2, and the owner's answers there are its brief. Tags: **M** measured for this note with throwaway scripts (not committed), **A** argued, **P** proposal. Lengths in cm unless stated.

## 1. In plain words

- **A board is a short list of curves.** You drag points that lie on them. Nothing else is stored: no mesh, no grid of surface points, no separate sections.
- **The surface is worked out from the curves**, the same way every time. It passes through them. Nothing is fitted to an older shape while you edit.
- **The deck and the bottom are each shaped by lines running nose to tail**: the centre line, and three more between it and the rail. You shape them in the cross-section: pick a deck shape, or drag the dots.
- **A hard edge is an angle along the line where the rail meets the bottom.** Zero is a smooth rail. You say where it is fully hard and where it has faded out. The bottom does not move when you change it.
- **Old boards are converted once**, with a report of how far they moved.

## 2. What is stored

| Part                        | Stored as                                                                                                                        | Notes                                                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rocker, deck centre line    | A curve through points, side view                                                                                                | The deck line is the height; thickness is shown and can be typed                                                                                    |
| Deck lines, bottom lines    | Three each: a share of the way from the centre to the rail, and a curve of the drop (deck) or rise (bottom) from the centre line | Shared by both sides                                                                                                                                |
| Outline, one or two sides   | Smooth pieces, each a curve through points, with a corner radius between pieces                                                  | The tail shape is pieces and corners: square, pin, diamond, notch, bat, and a **wing** (a step between two pieces), any number, on one side or both |
| Rail, one or two sides      | Seven numbers along the board, each a curve through points                                                                       | The zone editor writes all seven at once; opening one shows its own curve                                                                           |
| Edges, one or two sides     | A record per hard line: which seam, how hard, and four places (section 4)                                                        | Seams: rail to bottom, rail to deck, and later the two sides of a notch and a vee's crest                                                           |
| Features                    | The record of `bottom-features-authoring.md` 2, with a side and, at the tail, "runs off" or "fades"                              | Concave, vee, channels                                                                                                                              |
| Fins, notes, build settings | As today                                                                                                                         |                                                                                                                                                     |

- **Places along the board are shares of its length**, and widths are shares of the width where the shaper thinks of them that way (features, lines). So a resized board keeps its proportions. The app still shows and accepts inches or cm.
- **A place can be tied to something else.** The hard edge starts tied to the front fins; dragging it unties it. The tie is stored, so moving the fins moves the edge.
- **Two sides.** Outline, rail, edges, features and fins may have a second side. Rocker, deck and the lines may not (owner).
- **A new file version.** Files saved by today's app open through the one-time conversion. A board saved by the new engine does not open in an older app; the file says so.

### Is a short list of points enough? (M)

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

So three, against the conversion limits of 3 mm at most and 1 mm typical. Not measured: the last 4 cm at each end, and the misses added together on a whole converted board. The points were placed greedily, so a careful conversion should need no more than these.

## 3. From the curves to the surface

**Formulation.** Every stored curve is a cubic spline through its points, with continuous curvature. The rail ring and the two panels are built as now (`clean-ends.md` 3), but the numbers at each station of the ring are **read from the curves and interpolated**, where today they are fitted to samples.

1. The outline's own knots, and those of the rail numbers and edges, are merged into one knot vector K. Merging is exact.
2. The outline and the rail numbers go onto K exactly where they are splines in the same parameter, and otherwise by interpolation at K's Greville points: a square system, one answer, no weighting.
3. Between those points a height read along the outline is not a polynomial, so it cannot be exact. K is refined until the miss, measured between the points, is within `curveFit` (0.005).
4. The surface that results **is** the board. The curves are how it is made; every reader (3D, specs, STEP) reads the surface.

- **Continuity.** As now: G2 inside each face, G1 within 0.05 degrees at the seams, G2 reported.
- **Nose, tail, stringer.** Unchanged: square and level across the stringer, mirrored. With two sides, the deck and rocker are shared, so both sides have the same height and slope at the stringer.
- **Apex.** Unchanged: the rail is upright there.
- **During a drag**, K is held, so the surface moves smoothly under the finger and only the changed curve is solved again. On release K is worked out again; the surface can then shift by up to `curveFit`, 0.05 mm.
- **Assumptions.** Points on a curve keep their order; an outline piece does not cross itself. An edit that breaks this is refused and the last good board stays.
- **Known failure modes.** A smooth curve through points can swing between two that are close together and uneven: the editor shows the curvature comb and refuses points closer than a set distance. A rail wider than its place is narrowed by the rule of `clean-ends.md` 3.1.1.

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
- **Presets first.** The section opens on a list, with the numbers behind "More":
  - _Deck:_ **Domed** (the default: described as the most common deck, with foam in the middle and thinner rails), **Flat** (level across, thicker rails for the same volume). A **step deck** is a third real type, but it needs a ledge, so it waits for a feature of its own.
  - _Bottom, before features:_ **Flat**, **Rolled** (belly, common on longboards). Concave, vee and channels are features on top.
  - A preset applies to the whole board or to one area.
  - _Evidence, thin so far:_ search excerpts of shop and magazine guides (among them <https://www.theinertia.com/surf/glenn-pang-surfboard-shaper-decks/>, <https://surfscience.com/topics/surfboard-anatomy/deck/all-hands-on-deck> and <https://www.boardcave.com/the-surfers-corner/surfboard-bottom-contours>); the pages themselves refused to load, and no excerpt gave a number. Before these presets are built (C4) the sources must be read properly and the numbers either found or measured off the gallery boards and marked as ours.
- **An edit changes one curve.** Undo stores the curve list, which is small.
- **While dragging**, the 3D board follows, drawn coarsely; on release it sharpens. It is one surface, meshed more or less finely.
- **Reach.** A point moves its own curve most between its neighbours; a spline's effect dies away quickly beyond them but is not exactly zero. If testing shows that annoys, the fix is a local curve type, decided then.
- **Tools that stay:** set width, thickness or rocker at a place; fair; resize; copy a rail.

## 6. Build order, cheapest proof first

1. **C1. The document and its surface.** The types, checks, and the build by interpolation. Proof: a board of known shape comes back exactly; the five gallery boards, converted by a scratch script, are within 3 mm at most and 1 mm typical all over, including the ends; the time of one rebuild.
2. **C2. Hard edges** on that build. Proof: h = 0 is the smooth board to the last bit; exact zero past the fade; the angle table above on every gallery board, round a square tail and a diamond.
3. **C3. Drag.** One curve re-solved with K held. Proof: time per drag step on a desktop and a phone-speed browser.
4. **C4. The editors** in the preview, one at a time: rocker and deck, outline and tail, lines, rail, edges. Each can be tried online as it lands.

If C1 misses the limits or C3 is too slow, it comes back to the owner with the numbers before C4.

## 7. The owner's answers (2026-12-23)

1. C1 to C3 approved.
2. The Longboard starts with a hard tail edge.
3. Deck and bottom shape are edited in the cross-section, the rocker and centre curves in the side view. Presets first, detail on demand.
4. The number of lines was not picked. With the section as the place to edit, it is how many dots a section has: three, by the measurement in section 2, unless testing says otherwise (P).
