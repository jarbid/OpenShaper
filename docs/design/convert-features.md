# Conversion of the feature, asymmetric and notched boards (step 3 of one-time-conversion-plan.md, 2026-12-17)

Design note, before code. It answers, for the one-time conversion only (not for a run-time fit), how the boards that `clean-native.ts:105-106` refuses become clean surfaces: bottom features, the asymmetric board and notched tails; then a staged build list and the owner's calls. Tags: M measured or read from a file or code (path given), A argued, P proposal. Lengths in cm. Budgets: `CONVERSION_BUDGET` (0.3 max, 0.1 p95, deviation from the original) and `CLEAN_BUDGET` (engine checks: G1 0.05 deg, `cornerZone` 1, `curveFit` 0.005), both in `packages/board2/src/study/test-support/clean-budget.ts` (M). Sources: `one-time-conversion-plan.md`, `convert-regate.md`, `convert-k2.md` (commit `6825b82`, not on this branch), `clean-native.md`, `clean-ends.md` 3 and 13, `one-model-plan.md` (owner decisions).

**Words.** In the app a bottom feature is called a "contour" (the Bottom step, `apps/web/src/workspace/bottom-slice.ts`, M). In the clean model "contour rows" are the rail's section lines. This note says "feature" for the first and "rail lines" for the second.

## 1. Facts

**The fixtures** (`packages/store/src/rails/test-support/fixtures/*.board`, M):

| Board                                                                        | Tail                                               | Symmetry   | Features (enabled)                                                                                                                       |
| ---------------------------------------------------------------------------- | -------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| mirror, shortboard, funboard, longboard, fish-shortboard, swallow-shortboard | round / notched (FS, SS)                           | mirror     | none                                                                                                                                     |
| fish                                                                         | notch, crotch x 6, stations x 6 to 170             | mirror     | concave `single`: depth 0 at x 40, 0.35 at 90, 0 at 140; width 0.7 of the half width, centred on the stringer                            |
| swallow                                                                      | notch, crotch x 11, stations x 11 to 185           | mirror     | vee: depth 0 at x 60, 0.2 at 120, 0 at 170, `stringerRadius` 0.3; concave `double`: 0 at 80, 0.3 at 110, 0 at 140, centre 0.4, width 0.3 |
| asymmetric                                                                   | pointed, tail radius 0.6; nose radius 0.8 at x 180 | asymmetric | channels: count 2, width 0.8, pitch 1.2, `railInset` 3; depth 0 at x 70, 0.3 at 100 to 130, 0 at 150                                     |

**What a feature is in the board model** (`packages/board2/src/types.ts`, `features.ts`, M). A depth law along x (a keyed curve of cubic Bézier pieces, zero outside its first and last key) times a shape across, read at u = |y| / w(x), the fraction of that side's half width. Concave: `(1 - t^2)^2` with t = (u - centre) / width (a positive depth raises the bottom into the board). Vee: linear in u with a parabolic blend of half-width `stringerRadius` at the stringer, value 1 at the outline (the rails rise by the depth). Channels: one `(1 - t^2)^2` bump per channel, centred `railInset + width/2 + k pitch` cm in from the outline, measured across in y.

**How today's engine shapes them** (board2 `trim/`, M). `trim/relief.ts` sums the enabled features into a relief r(x, y) with an analytic gradient, each side with its own half width. `trim/solid.ts` adds r at full value to the bottom panel up to the bottom's band edge (the tuck foot), and fades it along the tuck to 0 at the apex by `reliefFade(t) = 1 - t^3(10 - 15t + 6t^2)` (C2, zero slope at both ends). The deck never moves. The rail probe reads the panel at the band edge "before relief" (`trim/probe.ts:39`). The STEP faces are fitted to the mesh points, relief included (`trim/step.ts`).

**Smoothness of the closed forms** (M, from the formulas). None has a slope jump, so none is a crease. The bump is C1 at its edges (its second derivative jumps by 8 / width^2). The vee is C1 at u = r. The depth curves are C1 at their keys with zero slope at the first and last key. Curvature across (A, computed from the parameters with half widths 23 to 25): fish concave about 5e-3 /cm, swallow double concave about 2e-2, vee blend about 1.4e-3, channels 7.5 /cm at the trough (radius 0.13), with a step of 15 /cm at each edge. **Only the channels are sharp.**

**Where the features reach** (M, from the parameters). The concaves end at u = 0.7, at least 30 % of the half width in from the outline, and the channels 3.0 cm in from it. On the asymmetric board the tuck is at most 2.34 cm (minus side, x 80), so the channels do not touch the rail either. The vee is 1 at the outline, so it lifts the tuck foot by its depth. No feature reaches a notch: the supports are x 40 to 140, 60 to 170 and 80 to 140, against crotches at x 6 and 11. None is within 10 cm of a nose.

**Size against the budget** (A). The depths, 0.2 to 0.35, are about as large as the 0.3 maximum. A conversion that dropped the swallow's vee would pass `CONVERSION_BUDGET`, and the features cover too little of the bottom to move the whole-board p95. **The budget alone cannot tell whether a feature survived.** Hence the feature gate in section 2 and owner call 1.

## 2. Bottom features (question 1)

**Formulation (P).** The bottom stays one untrimmed tensor surface (trimmed only by a notch, section 4). Its control net is a sum:

```
bottom net  = B  +  sum over features k of  diag(a_k) H_k        (one net, on the fill's knots U x W)
ring tuck   = R  +  sum over features k of  diag(a_k) Psi_k      (non-zero for the vee only)
```

- B and R are the feature-free fill and ring, built exactly as today's native route builds them, from the panel without relief (A: the same rule as `probe.ts:39`).
- a_k is the feature's depth law: a 1-D cubic law on K, the ring's knot vector, refined exactly onto U. It is fitted once from the keyed depth curve, like any other ring law.
- H_k is the feature's unit-depth net on U x W: the shape across, at depth 1, fitted once.
- Psi_k is the vee's unit-depth part of the ring's tuck columns: unit relief times `reliefFade` on the tuck lines, solved by the ring's own column chain. It reuses today's fade rule unchanged; no new law (A).
- The terms are heights only: they add to z of the controls; x and y stay the plan map's. Column i of a term is a_k,i times column i of H_k. That is a definition, not a product of functions (a B-spline product raises the degree): it differs from depth(x) h(u) by a small variation-diminishing error, which the feature gate measures on the summed bottom. The stored surface is the sum, so there is one net and one surface definition (A: the same standing as laws giving a net).

**Why a sum, and why it keeps every join (A).** The fill's ties to the ring are linear and act column by column: G0 by shared rows, G1 by `D_w = -lambda R_v` (the owner's G1 foot tie). So a term that meets the ties at depth 1 still meets them when column i is scaled by a_k,i, provided ring and fill are scaled on the same columns: scaling and knot refinement do not commute, so over each support the ring is refined to U (exact) and a_k, Psi_k and H_k all live on U. Each H_k is fitted with the base's constraints made homogeneous:

- For the concaves and the channels, H_k's three rows at each foot are zero (the features do not reach the foot).
- For the vee, those rows come from Psi_k through the same ties.
- The corner blocks and the end columns are zero, because every support ends at least 10 cm from a tip (section 1).

**What the conversion fits (P).** The fitting code stays in geom; the conversion only calls it.

- a_k: a 1-D law fit (`fitLaw`, `clean-curves.ts`) to the keyed depth.
- H_k: a values-only 2-D fit (`fitFill` in `clean-fillfirst2*.ts`, geom's `prepareFairSolver` / `solveFairInto`) of the unit relief, read at Gauss points of the plan map.
- Psi_k: a linear column solve.

The original that the deviation is measured against is the authored panel plus the full relief, faded along the tuck (today's rule), measured both ways.

**Gates (P).**

- The whole board: `CONVERSION_BUDGET`.
- **The feature gate**, read over each feature's support only: the summed bottom less the original (panel plus depth(x) h(u)) must be at most 0.1 times that feature's peak depth and at most 0.03 cm. Report the peak depth found against the authored peak.

**Cost of the channels (A, the main risk).** The fill's plan rule across is the straight column `(q.x, g q.y)`. A channel sits at a fixed distance in cm from the outline, so its fraction g drifts along the board. On the asymmetric plus side, between x 70 and 150, it drifts from about 0.93 to 0.86. W must therefore resolve a 0.8 cm bump, at spans of about 0.1 cm, across the whole swept band: about 30 extra W spans per side. The fill is a tensor surface, so those rows run the full length: roughly 4k to 7k more controls.

Rounding the edge curvature step costs of order J h^2 / 24 = 6e-3 cm at h = 0.1 (A). There is a second problem. The rows tied to the ring reach about 2 to 3 W spans inboard of the foot, about 3 cm at today's roughly 1.4 cm spans (about 35 W controls over the width: clean-ends 13.1, M). The channels start 0.7 to 2.7 cm inboard of the foot. So W must also be refined at the foot, until the tied rows lie inside 0.7 cm.

The alternative is plan rows that follow an offset of the outline, so that a channel becomes a W iso-line. That changes the plan map, which is kernel math for an Opus note (owner call 4). The values fit's W refinement has never fired: "0 W" in clean-ends 13.9 and 13.10 (M). That is part of the risk.

**Continuity class (A).** The fill stays C2 inside (bicubic, simple knots). The features' C1 edges become C2 within the feature gate, so the converted board is smoother than today's. No crease is created, because none is authored. Joins: as the base (G1 tie at the foot by owner decision, G2 reported).

**Behaviour.**

- Nose and tail: no feature reaches either end (M), so the ends are the base's.
- Stringer: the concaves and the vee are even in y. On a mirror board they keep the fill's mirror rows (A).
- Apex: the deck and the apex never move. The vee is 0 at the apex by the fade.
- Rail: only the vee enters it, through Psi. Its zero fade slope at the tuck foot carries the vee's own lateral slope across the foot, so G1 there holds as for the base (A).

**What the engine then edits natively (P).** The depth law a_k, by moving its points. This is exact and local: one control of a cubic law moves four columns. The engine can also switch a feature off (drop the term) or scale it. The other parameters (width, centre, count, pitch, `stringerRadius`, `railInset`) are not linear in the net, so changing one means re-converting that one H_k, which is a fit (owner call 3). The `BottomFeature` records stay in the document as the handles' names, supports and authored values.

**Tap-a-patch (P).** A tap on the bottom face opens the Bottom step, as today. The plan point of the pick selects the feature whose support contains it, by the same document lookup (`contourForPick` / `contourAt`, `tap-step.ts:79`, M), and the Bottom step's depth handle edits a_k. A tap on the tuck where the vee lifts it is a rail tap and opens Rails, as today.

**Crease option (P, not for conversion).**

- A vee crest as a designed crease is cheap on a mirror fill: a triple W knot at the stringer row with the owner's angle law and fade (`one-model-plan.md` 11.4).
- A channel lip as a crease needs a W iso-line along the lip, which needs the offset plan rows above. A trim is not allowed there.
- Both change the authored shape, so they are edits the owner opts into, not conversion (owner call 5).

**Assumptions (A).**

- The supports stay at least 3 W spans from the tied rows and 10 cm from the tips. The conversion tool checks this and refuses otherwise.
- The concave and vee shapes drift slowly in g, because q.y / w is nearly constant in the body.
- The 2-D fit's area weighting does not starve a 0.8 cm bump. This is untested.

**Known failure modes.**

1. The channels' W cost, or ripple in the fill between them (bicubic overshoot near a 15 /cm curvature step).
2. The vee's Psi against today's faded tuck may miss by a share of 0.2 cm (A; the falsifier is in rung R5).
3. The fair energy may keep H_k from reaching the full depth in narrow bumps. The feature gate catches this.
4. A depth edit that pushes a concave through the base bottom: nothing checks it. It needs a fold scan per edit.

## 3. The asymmetric board (question 2)

**Facts (M).**

- The halves differ in outline: half width 18.5 against 20 at x 30, 23.5 against 24.6 at x 92, 17 against 17.6 at x 150.
- They differ in tail tangent: (3, 5) against (3.5, 6). Both sides are vertical at the nose, at (180, 0).
- Every station has its own minus curves.
- The rail keys differ per side and are held flat beyond x 20 and x 165:

| Key at the tip             | band          | apex          |
| -------------------------- | ------------- | ------------- |
| tail (x 20), plus / minus  | 0.594 / 0.325 | 0.535 / 0.603 |
| nose (x 165), plus / minus | 0.71 / 0.371  | 0.539 / 0.65  |

- Hardness and tuck shape differ too.
- Today's engine meets the two sides' laws at each stringer crossing across one quad of mesh (`trim/step.ts`, comment on `splitPositions`). So the original is C0 there.

**Where the mirror is assumed today** (M; each must change):

- `sectionOf` throws on the symmetry and reads `s.plus` and the plus `halfWidthOf` only (`clean-native.ts:105-116`).
- The native source reads `board.rails.plus` (`clean-native.ts:332`).
- The yield mirrors its data at both ends (`clean-native.ts:195, 229`).
- The ring's mirror tip columns and `mirrored(P)` faces (`clean-ends.ts`).
- The 2-D fit's coordinate-plane mirror and the stringer triple knot at w = 1/2 (`clean-fillfirst2.ts`, header).
- The heights fill's stringer row.

**Formulation (P).**

1. **The section reads each side's own curves**, with y < 0 on the minus stations, outline and rail keys. Relief is per side, as in `relief.ts`.
2. **The ring is one closed loop with no mirror.** t runs over the whole loop on K_full, the union of both sides' own knots. Every law is fitted periodic over the loop with geom's periodic approximation (`fit/approximate.ts`, knots by `periodicLsq`; M: code read, A: never run on a law), so no new basis code is needed. C2 at both crossings then holds by construction, not by symmetry. The tip normal no longer needs to be (+-1, 0).
3. **A crossing blend (new rule).** In a window round each crossing, inside the nose fillet stretch and the tail stretch, each law's data runs from the plus values to the minus values along `reliefFade` before the fit. Why it is new: the data jump there (0.34 in band at the nose), and a C2 fit straight through a jump overshoots and fails `lawFit` (A). The window is the owner's (call 6).
4. **The fills.**
   - The plus foot row and the minus foot row are each the ring's foot over its own side's stretch. Each is mapped affinely to u in [0, 1], which is exact, and both are refined to the union U.
   - The plan map stays the Coons map `(1-w) B+ + w B- + end blends`. With unequal halves the stringer is not at w = 1/2, so there is no stringer row and no mirror.
   - The base heights come from the values fit over the whole width, with simple knots across and no mirror. This is reused code (A).
   - Each fill has four corners, each at its own 45-degree point with its own 3 x 3 tangent-plane block.
   - The alternative is a monotone w map that puts the stringer on an iso-line, so the heights fill's rows survive (owner call 7).

**Continuity class (A).** As on a mirror board. The crossings are C2 by the periodic basis. The stringer is an interior line of the fill: C2, and smooth by the owner's decision. If the two sides' station curves differ in curvature at u = 0, the original has a curvature step there, which the fill rounds. The deviation is reported.

**Behaviour.**

- Nose: the crossing blend lies inside the nose fillet (radius 0.8).
- Tail: pointed with radius 0.6, unequal tangents, and a crossing that is not square. That is harmless without a mirror (A).
- Stringer: interior.
- Apex: each side's outline exactly.

**Cost (A).** The ring's columns grow to about the sum of both sides' K, and the fill's unknowns about double, because no mirror halves them. One prepare of the values fit is 0.5 to 0.8 s at 1.85e3 unknowns (M, clean-ends 13.9), so a few seconds per pass. That is acceptable offline.

**Risks (A).**

- The blend at a 0.8 cm nose radius with a 0.34 band step may cross the feet. The gate is 0 self-crossings.
- The affine u maps skew the columns where the two halves' arc lengths spread differently. The gate is the fold scan.
- The reference is C0 at the crossings, so that zone is reported apart from the rest.

## 4. Notched tails (question 3)

**Formulation** (owner decision and clean-ends 3.2, D).

- The deck and the bottom are the fills of the notch-filled board (`filledOutline`): untrimmed tensor surfaces.
- The ring runs on the real outline and is cut by `splitSurface` into wing-tip fillets, notch walls and the crotch fillet. Those cuts are exact, and ring-to-ring joins are G2.
- **The trim curve is the ring's foot iso-curve**: v = 1 for the deck, v = 3 for the bottom. It runs from where it leaves the fill's side row on one wing tip, round the walls and the crotch, to the other side.
- Its pcurve on the fill comes from geom's `projectCurveToSurface`, the loop from `makeTrimLoop`, and the face from `makeTrimmedSurface` (all in geom, M).
- The fill's tail zone is a conversion-time constrained solve: G0 to the foot at samples, the G1 tie `D_n = lambda R_v` across the pcurve, and the authored rows hard (not a free fair).

**One definition (A).** A deck is (fill net, trim loop). Every reader applies the same loop: mesh, specs, volume, 2D, STEP. There is no second surface. The 3D curve of the edge is the ring's iso-curve. The pcurve, however, is sampled from that curve and fitted (`projectCurveToSurface`): a second representation of the edge, within `trimGap`, and re-projecting it after a notch edit is a fit at run time. That conflicts with the letter of principle 2 and of "no fit at run time" (owner call 9). The proof is that the volume by quadrature on the trimmed faces equals OpenCascade's for one closed solid.

**What is exact, and what is within tolerance:**

- **Exact:**
  - the fill net, which is the untrimmed fill's outside the tail zone;
  - the ring's faces and their G2 joins;
  - the edge's 3D curve on the ring side.
- **Within tolerance** (as clean-ends' summary says, "the notch edge is exact only to a tolerance"):
  - the gap between the fill and the ring along the trim (`trimGap` 1e-4);
  - the angle across it (`trimDegrees` = 0.05 deg);
  - G2 across it, reported only.
  - `trimGap` and `trimDegrees` are proposed in clean-ends 4 and are not yet in `clean-budget.ts` (M), so adding them is a budget edit.
- **Within `CONVERSION_BUDGET`:** the wing interiors and the walls against the original. The rings already pass against rays: FS and SS between -0.020 and -0.007 (M, convert-regate). The trimmed fills are unmeasured.

**Failure modes.**

- On the no-trim proxy the notch-wall G1 was 0.096 to 0.77 deg (M, clean-ends 13.6). The cause was W resolution between collocation points (A), and the same applies along a trim tie.
- The B-rep needs one shared vertex where the trim leaves each side row: the no-trim closure threw at 0.12 to 0.14 cm of corner disagreement (M).
- After a later notch edit the pcurve must be projected again. That is a run-time projection, part of plan step 5 (owner call 9).

## 5. The conversion tool and its output (P)

**Code.** The code is `packages/board2/src/study/convert/convert.ts`. It is pure: it imports geom and the study's ring and fill code, and every fit goes through geom. It runs as `convert.measure.test.ts` under `COMPILE_STUDY=1 CONVERT_BOARDS='[...]'`.

**Output, per board.** Both files go to `packages/board2/src/study/convert/out/` (location and format: owner call 10).

- `<board>.clean.json` holds:
  - every face: degree, knots, controls, name, trim loops;
  - the handles: K, the laws, a_k, H_k and Psi_k, the `BottomFeature` ids;
  - provenance: the fixture's sha256, the commit, and the budgets used.
- `<board>.report.json`, plus one shared `report.md`, holds:
  - deviation both ways, area-weighted, max and p95, by region: nose, rails, corners, tail, notch walls, crotch, deck body, bottom body, stringer, each feature's support, and the asymmetric crossings;
  - G0, G1 and G2 per seam and trim;
  - curvature sign changes per section;
  - flips and plan-wrong, outside and inside `cornerZone`;
  - the feature gate;
  - the OpenCascade solid and volume.

**Re-gate.** An always-on `convert-files.test.ts` re-reads each file, rebuilds nothing, and re-gates the stored report against both budgets.

## 6. Build list, risk first (question 4)

Each rung follows the same rules:

- Its falsifier is written in the test header before the first run.
- It is study code, off by default.
- The flag-off hash stays `9da3f92116c4e75b6eef76493d9a1b707cf70ee30c3db28d88b7f21c8272ce93`.
- No tolerance is loosened.

Lifting the guard at `clean-native.ts:106` must count only enabled features, as `compileRelief` does. The relief is read through `features.ts`, not `trim/`, so the import guard stays meaningful. The "reserved stringer vee" label in `clean-fillfirst2-rail.ts` must not exclude the swallow's vee feature from any gate.

| Rung                                                   | What                                                                                                                                                                                      | Falsifier (fails if)                                                                                                                                                                                                                                           | Gate                                                                                                                      | Test                                                                                                              |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| R0 harness                                             | Report of section 5 on shortboard, funboard, longboard, FS and SS rings, no new geometry                                                                                                  | convert-k2's ring rows (Fn all 0.0532 / 0.0041, Lb 0.0698 / 0.0038; `ENDS_CONVERT=1`) or the default `clean-family` deck and bottom body rows for Short, Fn, Lb (-2.71e-3 / -6.37e-3, -7.80e-3 / -2.50e-2, -1.12e-2 / -8.33e-3) are not reproduced to 3 digits | none new; first fill p95                                                                                                  | extends `clean-ends.measure.test.ts` (`ENDS_CONVERT`) and `clean-family.measure.test.ts`; new `convert-report.ts` |
| R1 channels alone                                      | The asymmetric board's plus half as a study-only mirror board with its channels; H_k through `fitFill` with homogeneous tie rows; W refined at the feet and over the swept band           | feature gate unmet at any W up to 3x today's; or the tied rows reach the channel; or the fill ripples (curvature sign changes in the feature band beyond the closed form's)                                                                                    | feature gate; `CONVERSION_BUDGET`; flips 0; W count reported. If it fails: stop, owner call 4                             | new `convert-features.measure.test.ts` (part `channels`)                                                          |
| R2 trim, fish-shortboard; R3 swallow-shortboard        | Deck then bottom trimmed by the ring's foot; tail-zone solve; shared vertices                                                                                                             | `trimDegrees` over 0.05 outside `cornerZone` after W refinement to 2x; any fold in the kept region; the closed solid does not build                                                                                                                            | `trimGap`, `trimDegrees`; wing interior and walls within `CONVERSION_BUDGET`; OCCT one valid solid, volume within 0.002 % | extends `clean-notch.measure.test.ts`; `clean-notch-rows.ts` for the rows                                         |
| R4 asymmetric ring                                     | Full loop, periodic laws, crossing blend; features disabled                                                                                                                               | feet self-cross; any law misses `lawFit` outside the blend windows; ring against today's mesh over 0.3 outside the crossing zones                                                                                                                              | `CONVERSION_BUDGET` by region; C2 at the crossings to 1e-10; 0 self-crossings                                             | extends `clean-ends.measure.test.ts` (`ENDS_BOARDS='["asymmetric"]'`)                                             |
| R5 asymmetric fills, then its channels from R1         | Values fit over the full width, four corners; then H_k                                                                                                                                    | plan-wrong over 0; flips outside `cornerZone`; G1 over 0.05 deg outside it                                                                                                                                                                                     | `CONVERSION_BUDGET`; feature gate                                                                                         | extends `clean-zoo.measure.test.ts`                                                                               |
| R5b fish, swallow, features disabled                   | Their own outlines (lengths 170, 185) and stations, ring plus trim as R2 and R3; never run before. Their first station is at the crotch, so the whole wing and notch zone is extrapolated | any region over `CONVERSION_BUDGET` against the reference of owner call 2 (against the extrapolated panel FS and SS already fail 0.3 by up to 0.19, M)                                                                                                         | as R2                                                                                                                     | extends `clean-notch.measure.test.ts`                                                                             |
| R6 fish (concave), then swallow (vee + double concave) | On the trimmed fills of R5b; the vee's Psi in the ring                                                                                                                                    | vee rail against today's faded tuck over 0.1 at the tuck foot; concave peak off by over 10 %                                                                                                                                                                   | feature gate; `CONVERSION_BUDGET`; G1 at the foot unchanged from the feature-free run                                     | `convert-features.measure.test.ts` (parts `fish`, `swallow`)                                                      |
| R7 tool output                                         | Nine `clean.json` and reports; `convert-files.test.ts`                                                                                                                                    | a re-read file differs from what was built, or a report row fails                                                                                                                                                                                              | both budgets on all nine                                                                                                  | new                                                                                                               |
| R8 review                                              | 3D page republished from the files (plan step 4)                                                                                                                                          | the owner sees a defect                                                                                                                                                                                                                                        | the owner                                                                                                                 | none                                                                                                              |

Why this order (A): R1 is cheap and could change the plan map; the trim is unbuilt, four boards need it, and its proxy failed G1; the asymmetric ring touches every mirror site; the concave and the vee are smooth and wide.

## 7. The owner's to decide (with my recommendation)

1. **Feature gate.** Over each support, the summed bottom within 0.1 of that feature's peak depth and within 0.03 cm, peak reported. _Recommend: yes. Without it `CONVERSION_BUDGET` passes a dropped vee._
2. **The original.** Authored panel plus relief inside the stations' range, today's mesh rays outside it (convert-regate's open reference question). On fish and swallow this decides pass or fail for the whole wing and notch zone, which lies before their first station. _Recommend: as stated._
3. **Feature parameters after conversion.** Depth natively. Width, centre, count, pitch, radius and inset by an explicit "re-convert this feature" action, which is a fit of one term (about 0.5 s), or frozen. _Recommend: the explicit action, labelled. It is a fit, so it is your rule to bend or not._
4. **Channels.** Dense W (cost about 4k to 7k controls, A) or plan rows that follow an offset of the outline (new kernel math). _Recommend: dense W, decided by R1's numbers._
5. **Creases.** None at conversion. A vee crest or channel lip as a designed crease later, as an edit. _Recommend: as stated._
6. **Asymmetric crossing blend.** Where and how long. _Recommend: inside the nose fillet and tail stretches, along `reliefFade`, reported._
7. **Asymmetric base fill.** The values fit with no stringer row, or a w map with the heights fill. _Recommend: the values fit._
8. **Notch trim seam.** G1 with G2 reported, or extra rows for G2. _Recommend: G1, matching your G1 foot tie._
9. **Pcurve after a notch edit.** A projection in a worker. It is a fit at run time, and the pcurve is a second representation of the edge within `trimGap` (section 4). _Recommend: allow it as the standard B-rep trim, but it bends your rule, so it is yours._
10. **Tool location and file format** (section 5). _Recommend: study directory now, promoted at plan step 6._
11. **The vee on the rail.** Reuse today's `reliefFade` on the ring's tuck lines. _Recommend: reuse; no new law._
12. **The swallow's vee is kept.** Your decision "the stringer is smooth; the authored vee crease is not copied" (clean-ends 11.6) was about the Funboard's station crease. The swallow's vee feature is a C1 blend of half-width 0.3, not a crease. _Recommend: keep it._

## 8. Results: R2, R3 (stage 1, 2026-12-17, branch `s-r2`, `test-support/notch-trim*.ts`; raw `rounds/r2/RESULT.md`)

M. Built on the no-trim notch plan map (the notch chain is the fill's edge; pcurve exact) rather than the notch-filled domain of section 4, which needs a plan map with the real ring's foot as its sides and a closure (not built). Tail-zone solve: least squares on the column that sets z_u at the edge. Predictions and falsifier were committed before the first run (3b5a979).

- trimGap 3.6e-14 to 8.6e-14 cm (shared controls). trimDegrees (outside cornerZone, W x2, least squares): fish deck 0.0185, fish bottom 0.0272 (hold); swallow deck 0.0588, swallow bottom 0.105 (trip 0.05). Collocation x1 reproduces 13.6 (0.10, 0.24, 0.31, 0.76); one doubling of W lowers it 3.7 to 6.1x. The maximum is on the wall next to the crotch.
- A fold the note did not predict: the shared corner (needed by the closed solid) heads at -156.8 deg on the fish deck foot (not -135), and its end blend has 12 plan-wrong and 16 normal-flip samples; the other three fills 0.
- Falsifier tripped on two counts; development stopped. Stage 2 (CONVERSION_BUDGET against the call-2 reference, volume, OpenCascade solid) not run. `NOTCH_TRIM_BUDGET` (trimGap 1e-4, trimDegrees 0.05) is a proposed export, owner call 8 pending.

## Results: R0, R1 (2026-12-17, branch `s-r1`)

M measured; A argued. Raw numbers and the full tables: `scratchpad/rounds/r1b/RESULT.md`. Code: `packages/board2/src/study/test-support/convert-report.ts`, `convert-features.ts`, `convert-features.measure.test.ts` (parts `report`, `channels`).

**R0 (report harness): reproduced (M).** The ring's rows against today's mesh for the Funboard and Longboard equal convert-k2's to 4 decimals in every region and both directions (Funboard all 0.0532 / 0.0041, Longboard all 0.0698 / 0.0038). The default family's deck and bottom body rows match to 3 digits for the Shortboard, Funboard and Longboard (-2.71e-3 / -6.37e-3, -7.80e-3 / -2.50e-2, -1.12e-2 / -8.33e-3). Convert-k2 read the ring with a g2 foot and no foot tangent; the fills use the device ring (g1 foot with tangent). The two differ in the fourth digit (Funboard 0.0533 against 0.0532). The OpenCascade solid and the fish-shortboard and swallow-shortboard rings are not in the harness yet.

**R1 (channels alone): the falsifier on curvature ripple tripped, so the rung stopped (M).** The gate (proposed, 0.03 cm) and the zero tie rows held:

- W alone: gate met at 111 W (2.18x today's 51), worst 2.5e-2; not met at 91 W (3.9e-2). 171 W (3.35x) gives 2.3e-2. The floor of about 2e-2 does not fall with W. It is the column-scaling product error (A).
- W alone does not resolve the slanted channel near x 150: the term's fit residual stays at 3.7e-2 there for every W. U must refine too. The `fitFill` loop (U 116, W 149 = 2.92x) gives gate 9.3e-3 at 17284 controls (+13153).
- Zero rows: the third W control lies 0.8 to 1.0 cm inside the channel's near edge at every x.
- Curvature sign changes in the feature band: more than the closed form's in 467 to 500 of 500 columns at every spacing and dead band tried (0.05, 0.5, 2 /cm), and growing as W refines (6331 against 2133 at 0.1 cm). The ripple is the fit's, about 1 /cm in the flat stretches between channels where the closed form has exactly 0 (A). This is the case owner call 4 decides.

Two corrections to this note: (1) `foldScan`'s flip count cannot gate a channel: at its spacing the closed form itself gives 110 of 30000 pairs and the converted surface 90 to 125; at 0.02 cm across there are 0 flips and 0 wrong-sense normals. (2) The harness reads the feature gate on the summed net, with the term alone accounting for all of it (the base is 4e-3 off the panel).

## Results: R1c (channel criterion, 2026-12-17, branch `s-c1`)

M measured; A argued. Raw: `scratchpad/rounds/c1/RESULT.md` and `out/channels-criterion.md`. Code: part `channels-criterion` of `convert-features.measure.test.ts`, `test-support/channels-criterion.ts`, `CHANNEL_CRITERION` in `test-support/clean-budget.ts` (proposed values). Prediction and falsifier are in the test header, written before the first run.

**Verdict: the criterion trips (M), the rung stops, nothing was tuned.** Term B + diag(a) H, W refined only, U 81 unrefined, at the owner's 0.1 cm spacing (81 x 171 = 13851 controls, +9720, W 3.35x; fit 8.8 s, criterion 17 s):

- **Held:** the height gate (2.31e-2 against 0.03), no normal flip and no wrong-sense normal (0 against the closed form's 0, 800000 pairs), the zero rows stay 1.0 cm inside the near edge.
- **Tripped, outside the zones (item 2):** |c - c_ref| up to 3.07 /cm (limit 0.5) in 357 of 500 columns, x 85 to 148, and a slope miss up to 5.5 degrees (limit 1) in 282 columns. It is the term, not B: B alone against the panel is 1.79 /cm worst at x 130.7, so B is a second, smaller failure of the same item.
- **Tripped, inside the zones (item 3):** slope wiggle up to 15.3 degrees (limit 7), 216 columns; height wiggle up to 0.162 mm (limit 0.05), 88 columns, x 126 to 142. At 0.2 cm spacing: 20.4 degrees and 0.221 mm.
- **Reported (item 4):** lobe amplitude 5.1 /cm (8.7 with the transition at the line), zone half-width 0.146 to 0.200 cm, the farthest distance from a line at which the miss exceeds 0.5 /cm is 0.40 cm (the channel's middle), so the zone would have to cover the whole channel.

Against my prediction (A): the gate and zero rows and flips were right; the item-3 prediction (met, narrowly) was wrong by 2x on slope and 4x on height; item 2 tripped as predicted but at 3 /cm, not 0.5 to 1, and over x 85 to 148, not 125 to 140. The miss grows with the depth (0.2 /cm at x 70 to 80, 3 /cm on the plateau): the ring decays more slowly than 0.27 per span here, and the curvature of a C2 cubic with 0.1 spans lags the bump's steep 0 to 15 /cm rise by about a span.

**Depth edits near the support ends (M, a refitted on the same U, H kept):** the end key moved 150 to 153 or 156 keeps the gate (1.8e-2, 1.7e-2); a plateau that reaches an end fails it (the 130 key dragged to 150: 6.9e-2 at x 154; the 100 key dragged to 70 with the start at 64: 5.3e-2 at x 64.8). Two causes, both U-bound: H is the shape times a taper that is 1 only on the authored support (so past it the term is not the shape), and the depth law's fit error on U's 81 columns (3e-2 and 9.5e-2 of the peak). H's own miss past the end is 4.1e-2 (x 150.7), 4.0e-2 (151 to 153), 3.7e-2 (153 to 158). So an edit that puts depth at a support end needs U refinement there (or H refitted to the edited support); a simple end move does not.

**Measurement notes (A):** the zone uses the largest of the line's W interval and its two neighbours (a base knot beside an inserted one made one interval 0.014 cm: the first run, with the bare interval, gave 3.75 /cm, 5.55 and 15.3 degrees and 0.162 mm, trips unchanged). Slope and curvature are 3-point differences on both surfaces along the column (0.0135 cm apart at most, limit 0.03); c_ref's jumps all sit at the analytic lines (0 strays). The height wiggle is the deviation less its straight trend across a run of zone samples.

## Results: broad features (R6-lite, 2026-12-18, branch `s-f1`; raw `rounds/f1/RESULT.md`)

M measured; A argued. Code: `packages/board2/src/study/broad-features.measure.test.ts` (prediction and falsifier in its header, committed before the first run), `test-support/broad-features.ts`. Question: do the broad bottom features stay cheap when carried by the bottom's own grid (B + diag(a) H on the fill's knots, H through `fitFill` with homogeneous tie rows, as R1)? The fish and swallow rings and fills build on the current study route (`CONVERT_FEATURES=1`, the feature-free section), so no mirror board was needed. Base bottoms: fish 90 x 75 (6750 controls), swallow 130 x 25 (3250). The verdict is read on the term alone (S - B put back on the panel); the total is reported beside it. The vee's ring lift Psi is not built: its term has no zero rows and its foot rows are the fit's free rows, so its tie to the ring is not tested (A).

| feature                    | first pass            | controls (extra) | term gate (limit) | away c   | zone slope / height | flips |
| -------------------------- | --------------------- | ---------------: | ----------------- | -------- | ------------------- | ----- |
| fish concave 0.35          | plain base grid       |        6750 (+0) | 2.9e-3 (0.03)     | 4e-4 /cm | 0.04 deg / 0.001 mm | 0 / 0 |
| swallow vee 0.2            | plain base grid       |        3250 (+0) | 1.9e-3 (0.02)     | 4e-4 /cm | 0.03 deg / 0.003 mm | 0 / 0 |
| swallow double concave 0.3 | spans x3 (W 65, 2.6x) |     8450 (+5200) | 2.8e-3 (0.03)     | 7e-3 /cm | 0.30 deg / 0.008 mm | 0 / 0 |
| vee + double               | spans x3              |     8450 (+5200) | 3.0e-3            | 7e-3 /cm | 0.30 deg / 0.009 mm | 0 / 0 |

- **Only one item ever binds: the zone height wiggle (0.05 mm).** The curvature and slope limits (0.5 /cm, 1 and 7 degrees) sit 40 to 1000 times above the misses, because the closed forms are gentle (peak curvature 9e-3, 1.5e-3 and 4.9e-2 /cm). The double concave misses it on the base grid (0.176 mm, 327 columns) and at spans x2 (W 45, 1.80x: 0.0585 mm, 116 columns, 17 per cent over); the gate itself passes at every grid (1.3e-2 at base, 43 per cent of the limit). The 0.05 mm limit was set for 15 /cm channel steps; for this feature it is 6 times stricter than the gate's 0.3 mm (A), so whether it should bind here is the owner's.
- **`fitFill`'s own loop does not decide it.** It stops at its 5e-3 residual (W 33, U 137) and leaves 0.0585 mm. Plain W refinement did.
- Flips against the closed form 0 / 0, wrong-sense normals 0 (foldScan's count not used). The zero rows lie 3.4 to 6.1 cm inside the near edge. The found peak equals the authored one (the vee's 0.1806 is the fill's foot lying inboard of the outline). Time: fit 1 to 8 s, criterion 14 to 16 s per read.
- **Count against width (both sides, extra controls per cm of feature width):** fish 0, vee 0, double concave 186 (93 at 1.80x, which misses), vee + double 113 (186 on the double's width); the channels of R1c 2430 (+9720 over a 2.0 cm band per side). About one W control per cm across a bump with curvature steps was enough (0.36 fails, 1.07 passes); with none, the base's 0.6 to 1.3 was (A).
- **The total misses by the base's own doing.** B against its own panel gives 2.31 /cm (fish, x 130.5), 1.42 and 1.40 (swallow, x 141.6 and 139.1) away from the features, so every total fails item 2 whatever the term does. It is the base conversion's, not the feature's; the same sort of single-sample curvature feature as in decisions-2.
- Prediction against result: the header said all four pass on the base grid; the double concave and the pair did not (zone height, the item it flagged, at 1.7x my estimate). The fish gate 2.9e-3 against my 2e-3. The rung's own stop (any feature failing at spans x3) did not trip. "2x and 3x" are span multiples; the counts are 1.80x and 2.60x.
