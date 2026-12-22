# The clean engine: speed, folds and the panels' ends (L4, 2026-12-22)

Step L4 of `live-engine-plan.md`. Code in `packages/board2/src/clean/` and `packages/geom/src/regular.ts`. Tags: M measured, A argued.

Nothing here changes the formulation of the ring or the rows. The study builds' default route is bit-identical (the flag-off hash is unchanged); sections 3 to 5 are options only the live engine asks for.

## 1. Speed

Same numbers, less work (M: outputs compared to the bit before the sections below were added):

- Grids of surface points contract each row of controls once.
- The dense Cholesky works on one triangle; the envelope solve stops past the last non-zero.
- An authored section reads only the curve values it needs, and keeps the rocker, deck and width of the last place asked.
- Report-only numbers are not computed in the live build.
- The fold check proves most of a surface and samples only the rest (section 2).

| Board           | Build before | Build now    |
| --------------- | ------------ | ------------ |
| Shortboard      | 1.1 s        | 0.7 to 0.9 s |
| Funboard        | 0.9 s        | 0.5 s        |
| Longboard       | 1.0 s        | 0.6 s        |
| Fish shortboard | 1.6 s        | 1.0 to 1.4 s |

Release of a slider to the new surface, in a browser on the test machine: 1.05 to 1.14 s on the Shortboard. **The 0.5 s target is not met.** No one stage dominates: the ring's column solves are about 40%, the authored samples and design curves 25%, panels 10%, checks 10%, measures and mesh the rest. L6 removes the samples and the fits.

## 2. No fold, proved

A panel folds where the vertical part of `Su x Sv` changes sign. That product is itself a polynomial on each knot cell. In Bernstein form its values lie between its least and greatest coefficients, so a cell whose coefficients are all positive is regular **everywhere**, not only at samples. A mixed cell is halved, twice at most. Cells still open are sampled as before.

- Panels are proved against the vertical, since they are height fields. The ring is proved against its own mean normal per cell.
- The four corners stay open by nature: the panel's sides make a straight angle there and the product is zero at the point.
- Failure mode: a regular cell the bounds cannot settle. It is sampled, never refused for that.

## 3. The panels' ends: easing

**The defect (M).** The seam angle passed, but just inside the seam the panel turned by 24 degrees in 0.1 mm (Fish nose), 27 and 34 (fish and swallow notches), 8 to 15 (Funboard nose). At an end the ring gives the first two columns of controls (height and slope) and the authored panel all the others. The two disagree by a few degrees, and the first knot span took up the whole difference, however short it was. A check of the angle at the seam cannot see this.

**The formulation.** For each row, let `e` and `m` be the ring's height and slope at the end less the authored panel's. The row's heights get `e h(t) + m r g(t)` added, with `t` the distance from the end over the reach `r`, `h(t) = 1 - t^3 (10 - 15 t + 6 t^2)` and `g(t) = t (1 - t)^3`. `r` is `FILL_EASE` (2 cm), or the distance to the panel's corner where that is less. The sum is interpolated on the panel's own knots.

- **Continuity.** `h` and `g` are C2 at `t = 1`; at `t = 0` the row has the ring's height and slope. The panel stays one C2 surface; the seam stays G0 exact and G1 at the collocation points.
- **Nose and tail.** The same at both. **Stringer:** every row is eased alike and the rows are mirrored, so the stringer keeps its smoothness. **Apex:** not touched; the ring does not move.
- **How far it moves the panel:** at most `|e| + 0.105 r |m|`.

**The row laws.** A row's height law is fitted on the ring's knots, cut at the panel's corner. The cut can leave a sliver of a span (0.4 mm on the Funboard), and a law free to bend inside one invents a slope there. The laws and the plan's end blends therefore have no sliver at an end, and the laws are held to the authored height and slope there.

## 4. The knots beside a corner, and the seam

**Graded spans.** A span that starts `d` from a corner is no longer than `PANELS.endSpan` (0.25 cm) or `d`, whichever is more. An authored deck can turn by 25 degrees in its last half centimetre; with a first span of 1.1 cm the Longboard's deck left the authored one by 3.0 mm. With graded spans it is 0.07 mm (M).

**Halving.** A span of the ring whose seam angle is over 0.05 degrees is halved and the panels are built again, at most twice a span. This was the notch's rule and now holds all round. Knot insertion is exact, so the ring does not move.

## 5. The corners

A panel's boundary is one smooth loop, and where its side ends and its nose edge starts is a choice. It was the outline's 45-degree point. At a pointed nose the panel's own edge has by then turned to about 170 degrees. Just inside a corner the plan map's Jacobian is the sine of the angle the side has turned since the corner, so there was almost nothing left, and where the side turned back the panel folded.

**Now each panel ends its side where its own edge heads 45 degrees**: the first such point from the nose, the last before the tail. The notched tails already did this. The deck and the bottom differ by up to a millimetre, so the mesh joins each panel's nose edge to its grid with a strip of triangles, as it did at the tail.

- **Assumption.** From the corner on, the side does not turn back past 45 degrees. An outline that narrows by more than that beside its nose breaks it; no gallery kind does.
- **Failure mode.** A corner radius so small that the ring's own inner edge doubles back. The fold check refuses it by name.

## 6. Results (M)

- **Gallery.** All five kinds build at their least, drawn and greatest sizes. Five of those fifteen folded before. Every seam is under 0.05 degrees.
- **Tails.** Every tail in the picker on every kind, at three widths each, 90 builds: 81 build, against 68 before, and none that built before is refused now. Seams over 0.05 degrees: 18, against 46.
- **Shape.** The deck and the bottom stay within 0.51 mm of the authored ones on six boards, 95% of samples within 0.05 mm.
- **Creases at the ends** are gone. What turns fast there now is the authored deck itself.
- **Curvature jump** at the pointed noses fell from 135 to 31 per cm (Shortboard) and from 290 to 52 (Fish shortboard).
- **Corner radius.** From 0.65 to 2 times the drawn one builds on the Shortboard and the Swallow. The Fish shortboard folds at a wing tip at 0.65; the two shortboards fold at 0.5.

Known limits:

- **A ripple 0.2 mm wide beside the pointed noses.** Along the side, within a centimetre or two of the tip, the ring's edge stands 0.014 to 0.025 mm off the authored deck, and the panel takes that up in its first 0.2 mm, turning 5 to 11 degrees. Similar turns of 3 to 5 degrees show beside the corners of the Swallow, Fish and Funboard. The step is the design curves' fitting error; L6, where the ring and the panels share their controls, has none to take up.
- **9 tails are still refused**, as they were before: the diamond on the Swallow and Fish shortboards at every width and on the Funboard at its usual one, and the widest pin on those two shortboards.
- **Seams still over the budget:** the deepest notches (0.26 to 0.70 degrees, at the notch's middle), and some pin and diamond tails (0.06 to 0.14). The readout shows them.
- **One point per corner has no normal of its own**, so `cornerFlips` can count rounding there.
