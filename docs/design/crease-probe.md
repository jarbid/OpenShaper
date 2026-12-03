# A seam without its curvature tie at the thin tuck: does the fold go?

Prepared 2026-12-03 on `experiment/nurbs-overhaul` at `8b067cb`, from the per-element probe (`docs/design/clean-patches.md`). It is the cheapest test the owner asked for ("create the lowest cost test to validate the engine"), as set out in `docs/design/one-model-plan.md`, section 11.7. A study: no production code, no file format and no editor step is changed.

Every number is marked **M** (measured here, by the command given in section 5), **D** (from a document) or **A** (argued). Lengths are in cm unless stated.

> **Status: run on 2026-12-03. The cells and the pass and fail rules in sections 3 and 4 were fixed before any cell was built (one threshold, P5's, was corrected before the first cell ran; section 6.1 says how). Result: P1 fails in every masked cell. Removing the ties at the thin tuck's seams does not cure its fold; it makes it worse. Section 7 says what that does and does not show.**

## 1. The question

The crease law of the plan (section 11.4) ties a seam column by column with a ratio, turned by the crease angle, and keeps the curvature tie only where the angle is under 0.05 degrees. With the angle 0 that is the per-column tie of `clean-patches.md` (kind `column`) with the curvature rows removed.

In `clean-patches.md`, Table 3.2, the per-column body with the plain (parametric) bending energy folds the thin tuck: 27 flips at s 0.931 to 0.950. The paper's reading (M, its words): "with every piece's energy integrated in its own `v`, the 25 cm deck and bottom pieces outweigh the 1 mm tuck, whose shape is then decided by its neighbours'". Per-column ratios with each piece's energy weighed by its own size (scaled) cure it, with G1 maxima of 0.103 degrees at the band edge and 0.066 at the tuck edge over the body (section 6.4 says where).

**If the curvature tie is the channel through which the neighbours decide the tuck's shape, a seam without it should keep the fold away at no G1 cost, with the plain energy.** If it is not, the crease as formulated in the plan does not help the tuck, and the plan's claim (A) fails. This test builds the body with those ties removed on the tail stretch and reads the fold test and the seam angles.

## 2. What is built, and what is not

**Built.** `buildChain` takes an optional `crease: { from, keep }`. For the columns whose Greville abscissa is at least `from`, each seam keeps only the tie orders listed in `keep` (order 1: the tangent rows, order 2: the curvature rows). Without it every column keeps every tie and the output is unchanged: that is checked by a diff of the existing body part before and after the change (section 5). The solves are geom's fair solver as before; nothing is added to geom.

**The input.** The board is today's Shortboard starter template, not a board authored for the new model. The template (a sections file) is converted to a rails board, today's engine builds its surface, the outline, the rail laws and the contour drops are read off that surface, and the design curves are fitted to the readings (`runProbe`, `clean-probe.ts`: the import route of decision 4). The sheets are then built from those curves; nothing is fitted to a surface. So the thin tuck, about 1 mm wide over the last 14 cm, is the old board's rail law carried across, and what the probe asks is whether the new layout can carry that old strip. It says nothing about a board whose hard tail edge is authored as a crease.

**Not built, so not tested.** A crease angle other than 0 (there is no rotation here, so the test says nothing about the rotation tie); the strip's end (a pole or an end patch); a cap that holds the lines; the corners; the notch; any board but the Shortboard.

## 3. The cells

All cells: the Shortboard on the probe's default board (`K` from the outline, 72 columns, contour lines at the 7 fractions 0.2 to 0.95, rail and tuck lines at conic parameters 0.25, 0.5, 0.75), body s 0.05 to 0.95, kind `column` (each column's own ratios). The masked stretch is the columns with s at least **0.90**, which is before the fold begins (s 0.9306, M) and is reported with the tuck's plan width there. The band edge keeps both ties in every cell.

| Cell     | Energy | Apex seam keeps    | Tuck edge keeps    | Known (M, `clean-patches.md` Table 3.2) |
| -------- | ------ | ------------------ | ------------------ | --------------------------------------- |
| 0, base  | plain  | tangent, curvature | tangent, curvature | 27 flips in the tuck                    |
| 0s, base | scaled | tangent, curvature | tangent, curvature | 0 flips; G1 0.103 and 0.066 degrees     |
| 1        | plain  | tangent, curvature | tangent            |                                         |
| 2        | plain  | tangent            | tangent            |                                         |
| 3        | plain  | nothing            | nothing            |                                         |

Cells 1 and 2 are the proxy for the plan's crease with the angle 0. Cell 3 is a sanity bound, not evidence: a 1 mm piece decoupled from both neighbours through five ordered points is very likely not to fold. In cell 3 the apex's vertical tangent (today it reaches the rail side through the tie) is imposed on the rail side explicitly, so that the apex rule does not change.

## 4. Pass and fail, fixed before the run

- **P1, the fold.** Cell 1 or cell 2 has 0 normal flips and 0 plan Jacobian faults in every piece over s 0.05 to 0.95, the tuck included. Cell 3 likewise.
- **P2, the stretch before the masked columns is untouched.** The surface before the support of the first masked column (`K`'s knot at that column's index) does not depend on it, so each seam's G1 and G2 readings over s 0.05 to that knot must equal cell 0's **exactly** (the same digits).
- **P3, G1 where the ties are gone.** From that knot to s 0.95, G1 at the apex and the tuck edge in cell 1 or cell 2 is at most the larger of cell 0's value over the same stretch and the budget, 0.05 degrees (`CLEAN_BUDGET.g1Degrees`).
- **P4, reported and not judged.** G2 (the curvature jump) over the same stretch and where its largest value sits, the tuck's plan width at s 0.90, and the number of control points.
- **P5, the solves are sound.** The largest constraint residual of every cell is at most 5e-8 cm (the base cells show 1.5e-8 and 3.0e-8, M, so this allows rounding in the second). This is what shows a misaligned values array. The test asserts it.
- **P6, the default path is unchanged.** `PATCH_PART=body PATCH_TIES='["column"]' PATCH_METRICS='["parametric","scaled"]'` gives the same output before and after the code change, apart from the timing columns.

Reading the outcome, before it is known:

- Cell 1 or 2 passes P1 to P3: the curvature tie is the channel; the crease as formulated (no curvature tie) survives its first test with the angle 0.
- Cells 1 and 2 fail P1 and cell 3 passes: the fold needs the tangent tie gone as well, so the crease has to tie each side to a direction known in advance and leave the speed free. That is a change to the plan's formulation, and the next test.
- Cell 3 fails P1: ties are not the whole cause. The tuck's own lines may turn back at the tail (`PATCH_PART=tuckdiag`); a crease cannot cure that, and the strip has to end before its lines go out of order.
- If cell 1 passes and 2 does not (or the other way round), the seam that matters is named.

If cell 1 or 2 passes, one more run is made with `PATCH_CUTS='[0.05, 0.97]'`, to see how far toward the tail the body stays fold-free. It is reported, not judged.

## 5. Method (rerunnable)

```sh
OUT=<dir>
# P6: the default path, before and after the code change
COMPILE_STUDY=1 PATCH_PART=body PATCH_TIES='["column"]' PATCH_METRICS='["parametric","scaled"]' COMPILE_OUT=$OUT/body \
  pnpm --filter @openshaper/board2 exec vitest run src/study/clean-patches.measure.test.ts
# the cells
COMPILE_STUDY=1 PATCH_PART=crease COMPILE_OUT=$OUT/crease \
  pnpm --filter @openshaper/board2 exec vitest run src/study/clean-patches.measure.test.ts
# the extension (only if cell 1 or 2 passes)
COMPILE_STUDY=1 PATCH_PART=crease PATCH_CUTS='[0.05,0.97]' COMPILE_OUT=$OUT/crease-097 \
  pnpm --filter @openshaper/board2 exec vitest run src/study/clean-patches.measure.test.ts
# the data of the 3D view (6.9): the short boards' faces and the tuck's strip in every cell
COMPILE_STUDY=1 PATCH_PART=viz COMPILE_OUT=$OUT/viz \
  pnpm --filter @openshaper/board2 exec vitest run src/study/clean-patches.measure.test.ts
```

`CREASE_FROM` (default 0.90) moves the onset. `PATCH_PART=viz` writes `viz-data.json`, one record per line: the faces of the three short boards the repo holds (the probe's board first; the others are built with its settings and an error record stands for one that does not build) and, per cell, the tuck's strip. It is a view of the same builds and asserts the flips of table 6.3 again. The construction is `buildChain(..., { from, keep })` in `packages/board2/src/study/test-support/clean-patches.ts`; the rows are `tieRows(V, v, lam, orders)`.

## 6. Results

Run on 2026-12-03 with the commands of section 5. The tables below are the study's output, trimmed to the columns that bear on the rules; the output files themselves are not kept in the repository.

### 6.1 The controls, read first

- **P6, the default path is unchanged (M).** `PATCH_PART=body` with per-column ties and both energies, run before the code change and after it, gives the same output apart from the two timing figures on the cells' heading lines; a `diff` of the two files shows those two lines and nothing else. (This compares the printed output, to the digits it prints, not the control points' bits.)
- **The rows are what they claim (M).** `test-support/clean-patches.test.ts` (always on, 8 tests, passing) builds a chain of four quadratics that satisfy the ties exactly by blossoming and checks that every row of `tieRows` vanishes on it; that with the curvature related by another factor the tangent rows vanish and each curvature row takes the closed-form value the factor predicts; that the rows come three per order, tangent first; and that a solve with each of the four tie sets of the cells is sound, keeps its ties, and has a vertical apex on both sides. Two deliberate faults were each caught and then reverted: the curvature rows using lam instead of lam squared (6 of the 8 tests fail), and the apex's vertical rows on the rail side removed (the test for cell 3's tie set fails).
- **The base cells reproduce `clean-patches.md`, Table 3.2 (M).** Cell 0 has 27 flips in the tuck at s 0.9306 to 0.9311, 0.9436 to 0.9437 and 0.9472 to 0.9496, as in the earlier output. Cell 0s has none, with G1 0.1026 degrees at the band edge and 0.0657 at the tuck edge (both lie in window A).
- **P2, the stretch before the masked columns is untouched (M).** Passes in cells 1, 2 and 3: the six readings of every seam over window A (s 0.05 to 0.8759) are the same doubles as cell 0's.
- **P5, the solves are sound (M).** The largest constraint residual is 1.5e-8 cm in every plain-energy cell and 3.0e-8 in cell 0s; all are at most 5e-8, so P5 passes and the test asserts it. The threshold written before the run was 3e-8; after writing it I found the base cells' own residuals in the earlier output (1.5e-8 and 3.0e-8, so the second sat on the line), and raised it to 5e-8 before any cell ran. Only cell 0s's reading (3.0e-8 to the digits printed) is within reach of the old line; the other cells' 1.5e-8 is under both.
- **A quotation, corrected after the run.** Section 1 first paraphrased the earlier paper's reading with words ("through the ties") that it does not contain; it now gives the paper's own words. No cell, rule or number was touched.

The masked stretch is the columns with s at least 0.90: column 54 of 72, at s 0.9048. Before the knot at s 0.8759 the surface does not depend on them (window A, s 0.05 to 0.8759); window B is s 0.8759 to 0.95. The body net has 72 columns by 57 controls, 4,104 control points, in every cell (the mask changes no count).

### 6.2 The tuck is thin where the fold is

Plan width of the tuck, apex to tuck edge, in the base cell (M):

| s          | 0.80  | 0.85  | 0.90  | 0.92  | 0.93  | 0.95  |
| ---------- | ----- | ----- | ----- | ----- | ----- | ----- |
| width (mm) | 3.851 | 2.592 | 1.662 | 1.331 | 1.169 | 0.848 |

### 6.3 The fold (M)

Normal flips, and the stretches of s they sit in, on the tuck piece. The deck, the deck rail and the bottom have none in any cell, and the plan Jacobian is right everywhere (0 faults).

| Cell                                       | Tuck flips | Stretches of s with a finding                              |
| ------------------------------------------ | ---------: | ---------------------------------------------------------- |
| 0 base, plain energy                       |         27 | 0.9306-0.9311, 0.9436-0.9437, 0.9472-0.9496                |
| 0s base, scaled energy                     |          0 | -                                                          |
| 1 tuck edge keeps the tangent tie only     |         42 | 0.9320-0.9365, 0.9378-0.9392, 0.9472-0.9496                |
| 2 apex and tuck edge keep the tangent only |         47 | 0.9320-0.9365, 0.9378-0.9392, 0.9473-0.9498                |
| 3 apex and tuck edge keep no tie           |        132 | 0.9338-0.9340, 0.9352-0.9410, 0.9419-0.9446, 0.9468-0.9500 |

### 6.4 The seams in window B, s 0.8759 to 0.95 (M)

Maximum normal angle between the two faces (degrees; G1) and maximum curvature jump (per cm; G2), with the s where the jump sits in brackets for the large ones.

| Cell | Band edge G1 | Band edge G2 | Apex G1 |       Apex G2 |  Tuck edge G1 |    Tuck edge G2 |
| ---- | -----------: | -----------: | ------: | ------------: | ------------: | --------------: |
| 0    |       0.0423 |       1.3e-4 | 9.7e-12 |        0.0027 |        1.5e-4 |          8.6e-7 |
| 0s   |       0.0356 |       0.0072 | 6.8e-12 |        0.0058 |        0.0039 |          9.1e-4 |
| 1    |       0.0423 |       1.3e-4 | 6.5e-12 |        0.0027 |        1.5e-4 |   4.61 (0.9124) |
| 2    |       0.0423 |       1.3e-4 | 5.2e-12 | 1.22 (0.9500) |        1.5e-4 |   4.64 (0.9125) |
| 3    |       0.0423 |       1.3e-4 | 3.9e-12 | 1.83 (0.9500) | 6.54 (0.9096) | 0.0151 (0.8933) |

Cells 1 and 2 keep G1 exactly where they keep the tangent tie (apex under 1e-11 and tuck edge 1.5e-4 degrees, the base's values) and give up G2 where they drop the curvature tie: a jump of 4.6 per cm is the curvature of a 2.2 mm radius (A: the strip's own curvature against a nearly flat bottom; the faces' curvatures were not read separately). Cell 3 has no tangent tie at the tuck edge and its G1 there is 6.5 degrees, as the sanity bound should. The apex G1 stays exact in cell 3 (A: both sides are vertical there by rule, so the two normals agree whatever the speeds).

**Where the scaled cure's G1 sits (M, cell 0s).** Window B, which is the tail stretch (s 0.8759 to 0.95, the tuck about 2 mm wide narrowing to 0.85), is inside the 0.05 degree budget on every seam: 0.0356 at the band edge, 6.8e-12 at the apex, 0.0039 at the tuck edge. The two readings over the budget are in window A: 0.1026 degrees at the band edge at s 0.1118, and 0.0657 at the tuck edge at s 0.7611. So the G1 cost of the one cure that is measured is not at the thin tuck; it is elsewhere in the body, where no seam rule was tried. The earlier paper's Table 3.2 gives the body-wide maxima (0.103, 0.066) without saying where they sit.

### 6.5 The rules of section 4, as the code read them

| Cell | Flips | P1, no fold | P2, window A as the base | P3, G1 not worse than the base or the budget | P5, residual at most 5e-8 |
| ---- | ----: | ----------- | ------------------------ | -------------------------------------------- | ------------------------- |
| 0    |    27 | fail        | -                        | -                                            | pass                      |
| 0s   |     0 | pass        | -                        | -                                            | pass                      |
| 1    |    42 | **fail**    | pass                     | pass                                         | pass                      |
| 2    |    47 | **fail**    | pass                     | pass                                         | pass                      |
| 3    |   132 | **fail**    | pass                     | fail (expected: no tangent tie at the edge)  | pass                      |

P4, reported and not judged: the tuck's plan width at s 0.90 is 1.662 mm (6.2), the G2 jumps and where they sit are in 6.4, and the control-point count is 4,104 in every cell (6.1).

### 6.6 Where the fold comes from: the tuck's own lines (M)

The existing tuck diagnostic (`PATCH_PART=tuckdiag`, base cell: per-column ties, plain energy), rerun. At the 31 values of s from 0.92 to 0.955 no pair of consecutive chords between the tuck's five lines turns back (0 pairs at every s), and the worst turn between two consecutive chords is 55 to 61 degrees. The piece's across-derivative against its own apex-to-edge chord (cosine, minimum over v) is:

| s              | 0.9200 | 0.9293 | 0.9305 | 0.9328 | 0.9398 | 0.9503 | 0.9550 |
| -------------- | -----: | -----: | -----: | -----: | -----: | -----: | -----: |
| minimum cosine |  0.110 |  0.099 | -0.303 | -0.797 | -0.974 | -0.993 | -0.995 |
| at v           |  3.000 |  3.000 |  2.465 |  2.465 |  2.460 |  2.460 |  2.460 |

So the lines are in order, and the piece runs backwards between them, near v 2.46 (the middle line is at 2.5), from s 0.9305. The fold test's first flip in the base cell is at s 0.9306.

### 6.7 A harness check: the mask's start (M)

With the mask starting at s 0.3 instead of 0.90 (`CREASE_FROM=0.3`), every count and every stretch in table 6.3 is the same: 27, 0, 42, 47 and 132 flips, in the same stretches. This was expected by construction: in kind `column` every column is solved on its own, so masking a column at s 0.31 cannot change a fold at s 0.93. It checks that the mask is column-local, as P2 does; it is not evidence about the geometry.

### 6.8 Not run

The extension to s 0.97 (`PATCH_CUTS`) is defined for the case where cell 1 or 2 passes P1; neither did.

### 6.9 The 3D view: how deep the fold is, and the speed across the strip (M)

The export of `PATCH_PART=viz` holds, for each cell, the tuck's strip on 160 values of s from 0.89 to 0.95 by 33 of v from 2 to 3, with the cosine of 6.6 and the speed across, \|Sv\| in mm per unit of v. Positions are Int16 inside the strip's box (10.8 by 5.4 by 2.4 cm, steps of 0.0017, 0.0008 and 0.0004 mm), so a difference of two samples along the chord is good to 0.0005 mm at worst. The strip is 8.4 to 11.0 mm tall and 0.71 to 1.71 mm wide in plan, from 4.5 to 15.2 cm from the tail. Read off the export:

| cell | flips | sections with a negative cosine | deepest the samples go back along the chord | slowest sample across, mm per unit v | largest fastest-to-slowest ratio in a section |
| ---- | ----: | ------------------------------: | ------------------------------------------- | ------------------------------------ | --------------------------------------------: |
| 0    |    27 |                              54 | 0.110 mm at s 0.95 (1.3% of the chord)      | 0.155 at s 0.947, v 2.41             |                                           232 |
| 0s   |     0 |                               0 | none                                        | 1.35 at s 0.95, v 2.63               |                                            32 |
| 1    |    42 |                              53 | 0.106 mm at s 0.95 (1.3%)                   | 0.126 at s 0.930, v 2.47             |                                           294 |
| 2    |    47 |                              52 | 0.105 mm at s 0.95 (1.2%)                   | 0.123 at s 0.930, v 2.47             |                                           305 |
| 3    |   132 |                              50 | 0.100 mm at s 0.95 (1.2%)                   | 0.008 at s 0.9375, v 2.50            |                                         4,487 |

- **The fold is small.** In cell 0 the samples of a section first go back along the chord by 0.001 mm at s 0.9315 (twice the export's floor), by 0.0165 mm at s 0.9349 (a chord of 9.6 mm) and by 0.11 mm at s 0.95, where the window ends and the tail cap starts. That is about 1% of the strip's height, and a lower bound: only the 33 samples across v are seen. The deepest the samples show is about the same in cells 0 to 3 (0.100 to 0.110 mm, all at s 0.95, the last row of the window). That does not say the folds are equally deep: cell 3's speed across falls about twenty times lower than cell 0's, and a fold that sharp is the one 33 samples resolve worst.
- **The speed across falls where the fold is.** In cell 0 at s 0.9349 it runs from 36.8 mm per unit of v down to 0.18 at v 2.44 (a ratio of 209), and the cosine's minimum is at v 2.47. In cell 0s no section has a ratio above 32.
- **That does not point to a cause (argued, not measured).** A piece that turns back has to pass through a direction across its chord, and a strip about a millimetre wide has little room for speed in that direction, so a collapse of the speed at the fold is expected of any fold here. The export is consistent with the suggestion at the end of section 7 (the plain energy in a parameter that does not follow the tuck's chords) and does not test it: the chord lengths between the tuck's five lines are still not measured.
- **A clarification of 6.6.** Its minimum cosines at v 3.000 (s 0.92 and 0.9293) used the default derivative of the sheet at v = 3, which is the right-hand one, the bottom's, not the strip's. The export uses the strip's own (left) derivative there. In cells 0, 0s, 1 and 2 the two agree to the export's resolution (0.110 at s 0.92 either way), as the tangent tie at the tuck edge makes them; they differ only in cell 3, where that tie is dropped. The conclusions of 6.6 stand.
- **Seen, not measured.** The fish and swallow shortboards, built with the Shortboard's settings, build without error. In the 3D view their tail caps and the deck's tail edge visibly do not follow the notch in their outlines: pieces of the cap show through the deck and the bottom's edge is ragged. `clean-patches.md` section 5 lists the notch as not done, so this is the expected state of the layout, and it says nothing about the crease.

## 7. What this validates, and what it does not

**The outcome, in the paper's own terms.** P1 fails in cells 1, 2 and 3. Section 4's reading for that case is "ties are not the whole cause": the fold survives with every tie at both seams removed, the speed rows included, and it grows as ties are removed (27, 42, 47, 132). The ties were restraining the strip, not producing the fold. The earlier paper's reading, that the tuck's shape is "decided by its neighbours'" (`clean-patches.md`, after Table 3.2), is not supported by cells 1 to 3: with the neighbours cut off the tuck folds more, not less. Neither is the plan's prediction (A) that a seam without the curvature tie keeps the fold away at no G1 cost. What section 4 allowed as a possibility, that the tuck's own lines turn back at the tail so that the strip "has to end before its lines go out of order", did not happen: the lines are in order (6.6) and it is the piece that runs backwards between them.

**What the probe validates (M).**

- A seam that holds only the tangent tie can be built with `geom`'s fair solver and no new kernel code, and it keeps G1 exactly at the columns at no cost (cells 1 and 2, P3). It gives up G2 where the curvature tie is dropped (jumps of 4.6 and 1.2 per cm). That is the structure of a crease with angle 0 and without the second-derivative tie.
- The study's own machinery: the masked stretch changes nothing before it (P2, and the harness check of 6.7), the default path is unchanged (P6), the rows are exactly the ties they claim (the oracle test, with two deliberate faults caught) and the solves are sound (P5).
- The earlier paper's two per-column rows reproduce on this harness (27 flips with the plain energy, none with the scaled energy).

**What it shows about the fold (M, with the limits of the cells).** With the plain energy the thin tuck folds under every tie set tried (0 to 3), and with the energy weighed by piece size and every tie held it does not (0s). Same ties, different energy, different outcome; same energy, different ties, no cure. On this board and these columns the energy weighting decides the fold and the ties do not. That was not tested under the scaled energy with ties removed (cells 1s to 3s were not run; with the fold already absent there they would test only the G1 and G2 trade of dropping ties).

**What it suggests (A, untested).** The plain energy is the integral of the squared second derivative in the chain's own parameter. The tuck's five lines sit at equal steps of v (D: they are at equal steps of a conic parameter, `chainLayout`). If their chord lengths are uneven (not measured here), an energy in that parameter is known to overshoot between points (P: the uniform-parametrisation failure of interpolating splines), and the scaled energy, which weighs each span by a reference speed so that the energy is near its arc-length form, removes the dependence. If that is the mechanism, the cure is a parametrisation of the tuck that follows its chords, not a seam rule. Not tested here.

**What it does not test.** A crease angle other than 0 (no rotation tie was built, so nothing is said about the tie `c'+ = lam R(theta) c'-` or its between-column error); the strip's end (a pole or an end patch); a cap that holds the lines; the corners; the notch; any board but the Shortboard; the per-column ratios' own G1 error between columns, which knot insertion is meant to close (lab 2). The probe tests one claim about one defect of the per-element layout, so it neither confirms nor fails the layout as a whole. What stands from the earlier paper is unchanged: the per-element body with scaled energy and per-column ties is the one construction measured fold-free to s 0.95. Its G1 is inside the 0.05 degree budget over the tail stretch (s 0.876 to 0.95: 0.036, under 1e-11 and 0.004 degrees) and over it at s 0.11 on the band edge (0.103) and s 0.76 on the tuck edge (0.066), where nothing was tried.

**What changes in the plan.** The plan's prediction that a crease avoids the fold is replaced by this result (`one-model-plan.md`, the update block at the top and section 11.7). The working position that the thin tuck ends stays, but it loses its fold argument, and the one cure that is measured turns out to be inside the G1 budget over the thin stretch, so it rests on the owner's design rule (decision 5) and on the strip's end near the tip, which no test has reached. The labs and decisions 5 to 7 are unchanged, and nothing further is started without the owner's go.
