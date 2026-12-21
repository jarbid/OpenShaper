# Fish, swallow and crescent tails in the new engine

Slice L5 of `live-engine-plan.md`. Code: `packages/board2/src/clean/notch.ts`, with the mesh and the sections changed to suit. The route is the one measured in `clean-ends.md` (12.2, 13.6) and `convert-decisions-1.md` (B4, S0 to S4). Only section 3 is new. Tags: M measured, A argued.

## 1. The shapes (light research, 2026-12-21)

- A swallow is a V cut into a square tail. A fish is the same cut on a wider, blunter tail ([Surfer Today](https://www.surfertoday.com/surfing/the-different-types-of-surfboard-tails/amp), [Boardcave](https://www.boardcave.com.au/information/surfboard-tail-shapes)). A crescent or half moon has a rounded cut.
- Shapers measure these tails tip to tip, and the depth of the cut ([Surf Research](https://surfresearch.com.au/00000000s.html)). Those are the numbers our Tail step already takes.
- So they are one family: **two tips and one concave edge between them**. The depth, the width and the roundness of the middle differ. One method builds all of them.
- A bat tail has a third point in the middle. It is not in this slice.
- We found no published figure for the thickness of the tips. The rule is the owner's: a tip is a real edge with the shaper's thickness, never a point.

## 2. The method

In one sentence: the tail edge simply turns inward, and the deck and the bottom follow it.

1. **The ring runs round the notch.** Rail, tip fillet, wall, middle fillet, wall, tip fillet, rail: one strip, the shaper's rail section all the way. That is what keeps the tips thick.
2. **The deck and the bottom end on the notch.** Each is one surface whose tail edge _is_ the ring's foot round the notch. Nothing is cut or trimmed.
3. **Their lines ease into the notch** over three notch depths, and never less than a plain tail's 6 cm. Shorter than about 2.4 depths folds on the stringer (12.2, A and M).
4. **The tail edge gets finer where it has to.** A span of the ring whose seam angle is over the budget (`CLEAN_BUDGET.g1Degrees`, 0.05) is split in two and the panels are built again, at most twice per span. Splitting is exact: the ring does not move.

| Where         | Continuity                                                                                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Along ring    | C2 in its parameter, G2 over the apex, as on a plain tail                                                                                                              |
| Panel to ring | G0 exact, G1 at the collocation points, the angle between them read against 0.05 degrees                                                                               |
| Stringer      | G1 on both panels right up to the notch                                                                                                                                |
| Tip corners   | The panel's side and tail edge meet in a straight line there, so its own normal is undefined at that one point. The ring's is used. The seam is not judged within 1 cm |

## 3. What is new

**The corner rule.** A panel has a corner on each tip, where its side ends and its tail edge starts. The rule stays "where the panel's own foot heads 135 degrees off the nose". The study looked for that point only inside the tip's fillet. A rail that flares in at the tail has turned past it before the fillet starts, so the study refused the old Swallow and Fish.

Now it is **the last such point on the foot between the nose and the notch**, wherever it falls.

- It always exists: the foot heads at the tail along the rail and straight across at the notch's middle, and it turns continuously between them.
- Past it the whole tail edge heads to the notch's side of that direction. That is the no-fold condition at the corner (A: the plan Jacobian there is the sine of the angle from the corner's heading to the edge's).

**Panels no longer share corners.** The deck and the bottom find their own corner, about a millimetre apart. The mesh gives each panel its own columns and joins its tail edge to the ring's points with one strip of triangles. The sections read the same.

**A section through the notch** is a closed loop round one tip. It starts and ends on the wall.

## 4. Assumptions and known failure modes

- The board is symmetric and has no bottom features (refused by name, as before).
- The rail's band must fit inside the tip. A wide band on a narrow tip folds; the fold check refuses it and says where.
- A wall that heads back outward by more than 45 degrees breaks the corner rule's argument. No shape in the Tail step does.
- Splitting stops at a quarter of a span. A seam still over budget is reported, not hidden.

## 5. How it is judged

No folds, a closed mesh, volumes agreeing by two routes (surface integral and summed sections), the seam against 0.05 degrees, and the tips' thickness against the shaper's own panel.

## 6. Results (M, 2026-12-21)

136 builds: the Tail step's swallow and fish on the Shortboard, Longboard and Funboard, a swallow on the Fish and a fish on the Swallow. Three widths and up to five depths each (0.5% to 30% of the length), and middle radii of 1, 3 and 6 cm (crescents). Some shapes repeat between the sets.

- **All but two build.** Every mesh is closed. Where the sections were summed they agree with the volume to 0.012%.
- **The two refusals:** the shallowest notch the picker allows (0.5% of the length) on the Fish and on the Swallow starter. The deck folds 2 cm from the tail, and the refusal says so.
- **The app's Fish and Swallow starters** build in about 2 s: 28.0 L and 27.7 L. Along the notch their seams are inside 0.05 degrees.
- **Tips are real edges.** Half a centimetre in from the tip they are 0.6 to 1.3 cm thick over all the builds, and the panels keep the shaper's thickness there to `CLEAN_BUDGET.endThickness`.

Known limits:

- **Deep notches.** From about 12% of the length the seam at the middle of the notch goes over the budget, up to 0.3 degrees at 30%. A few shallower ones on a narrow tail do too, up to 0.14. It is shown in the readout.
- **The nose of the Shortboard family.** Its 0.8 cm corner reads about 0.067 degrees with most tails, and a notch of 12% takes it to 0.18. A few sliver triangles there (0.02 cm2 in all) face the wrong way; the plain Shortboard has two. This is L4's nose work, not the notch.
- **One point per corner has no normal of its own**, so `cornerFlips` can count rounding there. Sampled round eight boards' corners, no other point was turned over.
