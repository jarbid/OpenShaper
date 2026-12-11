# Clean ends: who owns the heights at the foot (formulation consult, before code)

The "Changing kernel math" note of CLAUDE.md for the ring-fill boundary. Frozen `cc14690`. M measured (file, number), A argued, P proposed. Nothing here is built; no budget is added, loosened or widened. Read with `clean-ends.md` 13.3-13.4 and `clean-ends-resolution.md`.

**Status after Wave 1 (2026-12-11).** Agent A's data confirm the note's reading of the cause (the steps are creases of the authored panel; `clean-ends.md` 13.5, section 12 below is settled). Agent E ran the section 9 premise test (`clean-ends.md` 13.7): with the ties dropped the grown Funboard deck meets E6 and thickness at x 1 and 2, and the creases are not inherited mid-board, but at the end edges the fill's slope is as rough as the panel's, the Funboard's end slope lands 0.45 off with a 0.47 cm first strip, and rules 2 and 3 of section 9 trip (all tripping stations lie below the first authored station, x 0.9525). The recommendation stays a proposal; the ring-from-fill rung is not built.

## In plain words

1. Today the rail ring decides the height and the slope of the deck and bottom at their edge, from numbers it reads off the designed board one point at a time. The fills then copy that edge and that slope.
2. Reading a slope at one point is a derivative of the data. Where the designed board has a small fold near the rail (it has: each station curve has a corner where its deck meets its rail), the slope read jumps. The ring then either rounds the jump (and is off) or chases it with knots (and doubles its size).
3. Whatever slope error the ring has, the fill copies it into its first strip, a centimetre or more wide. That is why fixing the ring's edge height made the Funboard's tail fill worse.
4. Proposal: turn it round. The fill is fitted to the designed heights alone (no slopes are read anywhere). The ring takes its edge height and edge slope from the fill. The ring keeps what is truly the rail's: the plan, the band and tuck widths, the hardness, the tuck shape and the apex.
5. Nothing gets a new budget, a new solver or a new kind of joint: G0 exact and G1 by collocation as today, only the owner of the slope changes.
6. One cheap test checks the premise (section 9); it does not prove the whole build (section 9, last item).

## 1. The evidence, read for the boundary

- **E1 coupling (M, `clean-ends.md` 13.4).** R1's knots took the Funboard ring foot at x 0.32 from +5.15e-2 to -2.0e-4 cm, while the deck E6 at x 1 went 3.07e-2 to 8.50e-2 and thickness inside both fills 3.14e-2 to 8.80e-2 (x 2: 3.04e-2 to 5.08e-2); the ring foot is within 1.4e-3 of the panel at x 1-3. The grown `sigD` still misses by 3.64e-2 at x 0.73 (36.4 x lawFit; `rounds/r1/RESULT.md`).
- **Mechanism (A, from `clean-heights.ts` 13-17, 339).** Row 1 is set to `Z(u,0) + (h_w/3) g(u)`, `g` the slope that puts `D_w` in the ring's tangent plane. What the tie carries is `δσ` = the ring's slope minus the slope the fill's own heights imply over its first strip (not the law's miss against the pointwise data: the default Funboard `sigD` misses that by 0.42 at 1.57 cm from the tail tip, 419.6 x lawFit, while the default deck E6 at x 0.5 is 4.27e-2; M, `rounds/r1/RESULT.md`, `rounds/a/t4/tail-off.txt`). It tilts the fill's first w-span: height error about `δσ · d` at plan distance `d` from the foot, decaying through the column's fair solve. Reading (A): the default law averages across the crease, close to the deck strip's own slope; the grown law tracks the pointwise slope on the rail side of the crease and pulls the strip by about the crease jump (3-5e-2, below) times `d`: an order of magnitude consistent with 8.5e-2 for `d` of 1-2 cm. Neither `δσ` nor `d` is measured (the experiment prints both).
- **E2 the steps (M).** `sigD`/`sigB` change by 7-9e-2 within 0.01-0.02 cm of outline and recur mid-board; all 130 R1 knots and 97 refusals were asked by them (13.4). Agent A's first output (`rounds/a/t1/steps-*-0.01.txt`, not yet its RESULT) puts each step where `q`'s fraction `u = |y|/w` crosses a station knot: Shortboard x 9.5 at u 0.9613 (station x 0.95's knot; predicted 3.60e-2, measured 3.09e-2), Funboard x 226.4 at u 0.9556 (6.69e-2 / 6.52e-2), Longboard x 272.2 at u 0.9663 (5.17e-2 / 4.25e-2); some others differ in sign or size. A's `rounds/a/t2/heights.txt` (M) differentiates the panel one-sidedly at those knots: the jump in `z_y` converges as the step shrinks to `T dv_u / w` (Shortboard deck x 0.77: 4.57e-2; x 9.52: 3.36e-2; bottom x 33.5: -3.85e-2; x 158.7: -5.50e-2): slope breaks, not height jumps. Cause attribution is A's; this note read A's t1, t2, t4 outputs, not its RESULT.
- **E2' the data (M, my read of the fixtures; `chain.ts` 23-39 copies the stored handles verbatim, so the compiled `v(u)` has the handles' one-sided slopes).** End stations carry deck corners: Shortboard x 0.95 u 0.9613, dv/du -1.455 to -1.244; Funboard x 226.06 u 0.9556, -2.365 to -2.048; Longboard x 271.78 u 0.9663, -3.157 to -2.860; bottom knots turn 4-18 degrees in (u, v). `sectionOf` blends stations at fixed `u` (`alongAt`, linear in the station values), so each station's knot is a crease line at constant `u`, weighted, along the board. At body stations the rail key's band edge `1 - band/w` sits within 0.001-0.005 of a station knot (Shortboard 0.9142 vs 0.9129 at x 92.7, Funboard 0.9085 vs 0.9074 at x 109.2; `w` from a Bezier read of the outline); at the end stations it does not (Shortboard x 0.95: 0.981 vs 0.9613). So the designed deck-rail line exists twice: in the rail keys (our foot) and in the station knots (creases at fixed u). The foot path crosses the creases.
- **E3 (M, 13.3).** The end-seam curvature jump grows about 4x per halving of the end spans (Funboard nose 1.5e1, 1.3e2, 4.7e2, 1.7e3 /cm at x1-x8).
- **E4 (M, STATE).** About 100 ms per fill on the Shortboard, 123 x 35 controls; geom refactors on every `prepareFairSolver`; targets 30 ms drag p99, 10 ms warm compile.

## 2. The candidates

- **(a) Today plus adaptive K** (R1). Falsified 3 of 4 (M). Differentiates the data; a step never converges (refusal after 4-5 bisections, M), so K is bounded only by the cap.
- **(a') Today, `sigD`/`sigB` reported but not asking for knots** (R2 proposal). The laws round each step and miss by 3-5e-2 (M, 13.4); the G1 tie carries that into the fill (E1 mechanism). Fixes the K growth, not the coupling.
- **(c) One collar of shared control rows** (the fill's row 1 placed from the ring's v-tangent). Built in round 3 as `fillOf`'s ties: constant lam folds the body near the nose (324 flips bottom, 194 deck), per-column lam folds the nose blend (18, 20) and misses G1 on the deck at 0.059 degrees (M, `clean-ends.md` 7.4). Rejected on that evidence.
- **(d) Read the slope elsewhere** (one-sided, deck side, at each station's own knot, blended along x). Smooth in x, no steps (A), but it is not the slope of the panel the fill is fitted to near `q`; the tie still hands the fill a slope that disagrees with its own data by up to the crease jump. Moves the error, keeps the coupling.
- **(e) u-coupled fill, ring-first** (stage 2 alone). Cures E3 if the cause is the column independence (A) but not E1/E2: the slope still comes from the ring.
- **(b) Fill-first** (section 3). The only candidate that reads no derivative of the data anywhere, and in which the ring and fill take the slope from one object.

## 3. The formulation (P)

**Order.** (1) Plan, unchanged: outline `O`, laws `band`, `tuck` (with the width rule) give the deck and tuck foot loops `B`; the plan map `P(u,w)` (Coons, end blends) is fixed. (2) Heights: each fill solved alone from authored heights. (3) Ring: built on the fill's edge. No cycle: heights never feed the plan (A).

**The fill.** Unknowns are the heights `Z_ij` on `U x W` (U = K plus the fill's insertions, W as today). Minimise

`E(Z) = sum_k w_k (Z(u_k, w_k) - h(P(u_k, w_k)))^2 + beta * int int (Z_uu^2 + 2 Z_uw^2 + Z_ww^2) du dw`

over fixed data parameters `(u_k, w_k)` covering the whole net including `w = 0, 1` and `u = sN, sT` (heights `h` of the authored panel: values only, never gradients), subject to hard rows: the mirror (`Z_i,j = Z_i,nw-1-j`), the smooth stringer as today (`Z_i,c+-1 - Z_i,c = -(h/3) sigma_i`, sigma collocated on U), and at each of the four corners two rows that make the boundary loop C2 in the ring's s (the plan's boundary already is: B is the ring's foot). The boundary is NOT held to the ring. `beta` = `LAW_BEND`, the row laws' existing weight (assumption A3). geom as is: `prepareFairSolver` on the surface target, `makeDofMap` with `fixAxes` x and y on every control (the plan stays exactly fixed), `data` for the heights, `raw` rows for the rest, parametric `fairness`. No new solver or basis.

**The ring.** On the sides the ring's u basis takes U's insertions (geom `refineKnotsSurface`, exact). Per column `i`: foot height `z_i := Z_i,0` (deck; the bottom fill likewise), so the foot rows are shared controls and G0 is exact; on the end stretches `z := Z_0,j`, `Z_nu-1,j` on W mapped affinely to s (W is built from the end stretches' knots today, so this is exact). The device's tangent row holds `(-n_i, sigma_i)`; `sigma_i` are found by a square collocation at the Greville points so that the ring's `S_v` lies in the fill's tangent plane there (`collocate` of `clean-heights.ts`, moved to one helper and reused, reversed). The conic is built as today with `zqd -> z_i`, `sigD -> sigma_i`: `tauD = z_i + band_i sigma_i`, `za = tauB + apex (tauD - tauB)`.

**Laws.** Gone from the fit: `zqd`, `zqb`, `sigD`, `sigB` (the fill's edge); `zd`, `zr` only set the skirt's far heights, which the discarded skirt can read from the panel directly (A). Stay: `band`, `tuck`, `rhoD`, `rhoT`, `apex` (rail keys and the width rule; none asked R1 for a knot, M).

## 4. Continuity class at every join

| Join                            | Fill-first (b)                                                                                                      | Today (a)                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| fill interior                   | C2 in u and w (bicubic, simple knots)                                                                               | same                              |
| fill stringer (w = 1/2)         | G1 by the stringer rows, C0 in parameter                                                                            | same                              |
| fill to ring, sides and ends    | G0 exact (shared rows); G1 exact at Greville points (ring collocates), between gated at `g1Degrees`; G2 not claimed | same, fill collocates             |
| four fill corners (180 degrees) | G0 exact; fill normal singular; ring normal one; mismatch inside `cornerZone`, reported                             | same (4.6 deg Shortboard nose, M) |
| ring along u                    | C2 on K with U's insertions                                                                                         | C2 on K                           |
| ring apex                       | per-column lam tie, G1; curvature jump reported (0.06 /cm, M 8.4)                                                   | same                              |
| ring at the tips (stringer)     | mirror join, G1, G2 by symmetry                                                                                     | same                              |

G2 is given up at the foot (owner's decision: G1), at the apex and at the corners, exactly as today. Fill-first changes who owns the slope, not the class.

## 5. Nose, tail, stringer, apex; thickness; STEP

- **Nose.** The Shortboard's fill corner is 0.19 cm from the tip and its nose stretch 0.67 cm (M); the fill's nose edge is short, data there are few and the panel as `w -> 0` is doubtful (A, 8.3). The fill's edge slope there is set more by `beta` than by data; the ring follows it. Inside `cornerZone`: reported, as today.
- **Round tail.** The tail stretch foot is the fill's end column. Its height is a fit of the panel at the tail foot (data, not a law on K), so the Funboard's K gap (zqd 4.8e-2 at 1.77 cm, M) becomes a height residual of the fill, refined in U (section 6).
- **Notched tail (trimmed; not reopened).** The wall, crotch and wing-tip feet lie inside the trimmed fill, so rows cannot be shared there. Either the ring keeps fitted laws on the notch stretches (one ring law with two sources, joined at the wing-tip fillet) or it reads the fill along the trim (a fit to the model's own surface: a principle-2 question). Owner's call; fill-first makes the "notch as the fill's own edge" probe (round 7, fold-free at l = 3d, M) worth running, without reopening the decision.
- **Stringer.** Smooth stringer rows as today, inside the one solve.
- **Apex.** Inside the ring, unchanged. Its height moves with `sigma`: `dza = (1-apex) tuck dsigB + apex band dsigD`.
- **Thickness.** Tail edge and corner thickness = fill heights at the feet (data fits) plus the conics. Fish and swallow tips keep their band and tuck, so no taper to a point (A). Risk F3: the shoulder moves by `band * (sigma - sigD)`.
- **STEP.** One untrimmed fill per element (notched: the trim, as decided), ring faces split as today, shared boundary rows: exact iso-line edges and pcurves, G0 exact. Unchanged (A).

## 6. What happens to Q1, Q2, Q3

- **Q1** (ring law knots). Only the rail laws remain on K; R1 shows none of them asks for knots (M). Height resolution moves into the fill: bisect a U or W span whose held-out height residual exceeds `curveFit`, read at all samples both ways. A crease in heights converges (cubic error on a kink about `dsigma * h / 8`, A: about 0.4 cm spans for 9e-2 at 5e-3), unlike a slope step, which never does (M). A crease running along the foot needs W spans, a whole row each (cost, A).
- **Q2** (seam angle). Same rule, now the ring's collocation error between Greville points; insertions go into U and the ring takes them. With the u-coupled solve the end-seam 1/h^2 growth should stop (A; falsifiable, section 9).
- **Q3** (blend length). Unchanged: the plan map is upstream of every height (A).

## 7. Edits: frozen during a drag, rebuilt on release

- **Frozen** (A): K, U's insertions, W, the data parameters `(u_k, w_k)`, the fill's normal-matrix factor (it depends on bases, parameters, weights and `beta` only, not on the plan or the heights), the ring's per-column factors.
- **Per move**: plan controls (the Coons map is linear in the foot loop: exact), panel heights at the fixed parameters, one back-substitution, the 1-D banded collocation of `sigma`, the ring columns.
- **Release, in the worker**: the Q1/Q2 refinement loop, a new factor.
- **Blocker**: geom's `FairProblem.data` is baked into `prepareFairSolver`; `solveFairInto` takes only constraint values (`solver.ts` 121-128, 1022). With geom as is, every edit refactors (unmeasured; the whole-board fit took 570 ms per edit, M `one-model-plan.md`). A geom addition (new data values against a kept factor, about 40 lines plus tests) makes a drag a back-substitution: owner/geom item. The panel evaluation count per move is the other unknown; d2's profile decides it.

## 8. Agent A's three outcomes

- **(i) Our artifact** (width rule, extrapolation below x 0.9525, sampling). The cause-level change is in the reading: `q` placed by the width rule where the stations do not put the joint, and `alongAt` holding the end station flat. Fill-first still helps: it reads no gradient, so no artifact of a gradient can enter; the K gaps become height residuals.
- **(ii) Real C1 breaks in the authored panel** (the leading reading, E2'). A G1 fill rounds a crease that lies inside it, missing heights by at most about `dsigma * d` (d = crease to foot) or `dsigma * h / 8`, reported with its place. That is honest: the clean model's deck ends at the foot, and outboard of a station's joint the panel is that station's rail, which the clean model replaces by the conic from the rail keys. A designed crease with a law is the other option. It does not fit here: the owner chose G1 at the foot and listed chines, vee and channel lips as creases, not the deck-rail line. A cause-level change to the reference (blend each station's deck part normalised to its own joint, so the panel has no crease inside the deck) changes the ruler: owner's call.
- **(iii) No cause found.** Fill-first, unchanged: it never differentiates the data, so a step of unknown origin cannot reach the ring or the fill except as a height residual.

## 9. The minimal falsifying experiment (for a Sonnet implementer)

- **Option** `HeightsOptions.ties?: 'g1' | 'g0'`, default `'g1'` (bit-identical). `'g0'`: rows 0 and nw-1 and columns 0 and nu-1 stay held to the ring (G0). Row 1, row nw-2, column 1 and column nu-2 are not collocated: columns 1 to nu-2 all go through the per-column fair solve with no derivative row at the feet. One more row law (heights only, `approximateCurve` with `LAW_BEND` as `fillOf`'s rows) at `w = gw(1)`, W's first interior Greville point, and its mirror, held in the column solve. About 60-90 lines in `clean-heights.ts`, and a part `fillfirst` (about 80 lines) in a new `clean-fillfirst.measure.test.ts` that reuses `clean-run.ts`/`clean-rows.ts`/`clean-gates*.ts`.
- **Proof flag off.** The sha256 of `clean-hash.measure.test.ts`'s dump equals `9da3f921...`, 9 of 9 lines.
- **Runs.** Funboard, Shortboard, Longboard x {default ring, `CLEAN_GROW=1` ring} with `'g0'`: 6 runs, one process at a time, pinned as R1 (native, step 0.1, spacing 0.05, `k 'rail'`, minData 2, FILL_BLEND 6, refine nose 4 / tail 2, reach 3).
- **Print (Funboard tail x 0.32, 0.5, 1, 2, 3; deck and bottom).** Foot less panel; E6; thickness inside both fills; the row-1 plan distance `d`. Along the whole foot at 0.01 cm: `sigma_fill` (the fill's slope across, along -n), its largest change per 0.02 cm, and `sigma_fill - sigD` with `band dsigma`, `tuck dsigB`, `d(tauD - tauB)`, `dza`. `sigma_fill` fitted on today's K (`fitLaw`, measured, not adopted) against `lawFit` at all samples, with its places. Side- and end-seam G1 (failing by design: the angle the ring must turn). The fill's own u-curvature at u = sN, sT outside `cornerZone` at refine x1, x2, x4. Shortboard: the old 24 rows, folds (flips and plan-wrong separately), ring-only thickness x 0.1 and 1 mm in.
- **Predictions, written before the run (BEFORE from 13.4 / 11.3):**
  1. Foot at x 0.32 unchanged (G0): +5.15e-2 default, -2.0e-4 grown.
  2. Funboard deck E6 and thickness at x 1 and 2 at most 0.03 on both rings (BEFORE default 3.07e-2 / 3.09e-2 and 3.14e-2 / 3.04e-2; grown 8.50e-2 / 5.17e-2 and 8.80e-2 / 5.08e-2).
  3. `sigma_fill` fitted on today's K misses `lawFit` at none of A's crossings (only, if anywhere, at the K gaps at the tips, where `zqd` misses). Its largest change per 0.02 cm is reported beside the 7-9e-2 steps, not gated.
  4. Near the tail, `|sigma_fill - sigD|` is larger on the grown ring than on the default one (the mechanism of section 1, read directly; not gating).
  5. Grown Shortboard: flips go to 0 (BEFORE deck 132, bottom 126), plan-wrong unchanged (390, 344).
  6. Fill u-curvature at the ends stays bounded from x2 to x4 (it does not grow 4x): then the 1/h^2 came from the end tie, and the sides and ends separate. If it grows 4x, the ends need the u-coupled solve, and fill-first and stage 2 are one decision at the ends.
- **Falsified** (stop: fill-first does not help) if 2 fails on either ring (then the miss is the fill's own data or resolution, not the tie); or if 3 fails (the fill inherits the creases and the ring would chase them again); or if `|d(tauD - tauB)|` exceeds `endThickness` (0.03) at any tail station x 0.1-3 outside `cornerZone` (the rail's edge thickness would move off today's by more than the budget: owner question, not a pass). 4, 5 and 6 are read, not gating. The default ring's BEFORE (3.07e-2) sits at the 0.03 line, so the grown ring is the arm that discriminates; a pass on the default ring alone is weak evidence.
- **What a pass does not prove.** `'g0'` tests the coupling premise only: the fill meets the data once untied from the ring's slope. Not tested by it: the free-boundary u-coupled solve, the ring collocating `sigma` (A4), the rail shift beyond the linear estimate, drag cost. Next rung if it passes: the ring rebuilt from `sigma_fill` (and the fill's foot heights), the fill tied again with today's ties, then the family rows and the ring-only thickness rows.

## 10. Comparison

|                             | (a) today + grow K                    | (a') today, slopes not chasing | (c) shared collar                               | (e) u-coupled, ring-first            | (b) fill-first                                                       |
| --------------------------- | ------------------------------------- | ------------------------------ | ----------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------- |
| Continuity                  | G0, G1 collocated                     | same                           | G1 exact at control level; G2 with constant lam | as (a)                               | as (a) (section 4)                                                   |
| Nose / tail                 | K spans 0.175 cm fold the nose (M)    | tail misses 3-4e-2 stay (M)    | folds nose blend and tail corner (M)            | as (a')                              | tail = height fit; nose set by `beta` (A)                            |
| Stringer / apex             | unchanged                             | unchanged                      | unchanged                                       | unchanged                            | unchanged                                                            |
| Thickness target            | E6/thickness x 1: 8.5e-2 / 8.8e-2 (M) | 3.07e-2 / 3.14e-2 (M)          | not read                                        | not measured                         | predicted at most 0.03 (P, section 9)                                |
| K, Q1-Q3                    | K doubles (M)                         | K fixed; Q2, Q3 open           | n/a                                             | Q2 without 1/h^2 (A)                 | Q1 becomes height refinement in the fill; Q2 same rule; Q3 unchanged |
| Edit cost, frozen-K preview | growth per edit: no                   | yes                            | yes                                             | factor per edit unless geom addition | factor per edit unless geom addition (section 7)                     |
| STEP                        | unchanged                             | unchanged                      | unchanged                                       | unchanged                            | unchanged                                                            |
| Change cost                 | built (R1)                            | a filter in `growK`            | built (round 3)                                 | about 150 lines                      | about 250-300 lines plus optional geom addition                      |
| Failure modes               | steps never converge (M)              | coupling stays (A)             | folds (M)                                       | coupling stays (A)                   | F1-F6 below                                                          |

## 11. Cost, assumptions, failure modes, what would show me wrong

- **Cost (P, estimates).** `clean-heights.ts`: a `fillFirst` path, about 150 lines (surface solve, data parameters, mirror, stringer and corner rows). `clean-ends.ts`/`clean-assemble.ts`: foot heights and `sigma` from the fill, about 80 lines; `collocate` moved to one shared helper. `clean-native.ts`: none (laws still read, for reports). Gates: no new rows. geom: optional data-per-solve addition, about 40 lines plus tests.
- **Assumptions.** A1 the panel heights are a fair C0 reference inside the foot loop (creases allowed, no jumps). A2 the plan map is fixed and fold-free (M today). A3 results move under 10 % when `beta` changes 10x either way. A4 the ring's collocated `sigma` settles in one pass (the column's derivative length depends weakly on its direction). A5 the fill's tangent plane at the foot is not vertical. A6 mirror boards only (as today).
- **Failure modes.** F1 a crease inside the fill near the foot misses heights by `dsigma * d`, possibly over `curveFit` (place reported). F2 at the nose the edge slope is a fairness choice. F3 the rail shoulder moves by `band dsigma`: mid-board bands of 2-3 cm with `dsigma` 1.5e-2 move it 3-4.5e-2 (A). Today's fitted `sigD` already rounds the same steps, so the reference for the move is today's ring, not the pointwise data. F4 short end spans without u-coupling: an end slope as a difference over `h_u / 3` amplifies fit noise by 1/h. F5 the trimmed notch (section 5). F6 drag cost with geom as is.
- **What would show me wrong.** Prediction 2 failing; `sigma_fill` stepping at the crossings; `sigma_fill` missing `lawFit` on K mid-board; `d(tauD - tauB)` over 0.03 at the tail; A finding the steps are jumps in heights (C0 breaks), not slope breaks (then no smooth fill meets them, and the reference is the defect).

## 12. Contradicts STATE

- `clean-ends.md` 13.4 says no deck station curve has a corner. The fixtures have `smooth: false` deck knots with handle turns of 1.7-4.3 degrees in (u, v) at the end stations, and `compileChain` uses the handles verbatim (M, E2'). A's t1 output lists them as "authored corners". The crease probe must have read something else: A to reconcile.

## 13. Owner's calls (recommendations, not decisions)

1. Fill-first (the fill owns every height; the ring owns the plan and the rail's shape). Recommend it, conditional on section 9.
2. The reference near the rail: keep `sectionOf`'s fixed-u blend (every station's deck-rail joint is a crease along the board) or blend deck parts normalised to each joint (changes the ruler). Recommend: keep the ruler, report the crease places, decide after A.
3. Trimmed notch under fill-first: hybrid laws on the notch stretches, or the wall foot read from the fill along the trim (principle 2). Recommend running the notch-as-edge probe before choosing.
4. G1 at the foot stays (decided); G2 across seams not claimed. Constant versus per-column lambda becomes moot at the fill-ring seams (collocation, no lam) and stays at the apex.
5. Inside `cornerZone`: the fill-corner normal mismatch (4.6 degrees at the Shortboard nose, M) moves to the ring's side. Accept as reported, or not.
6. geom: data values per solve against a kept factor (the frozen drag).
7. If the rail's edge thickness moves by more than 0.03 when the ring adopts the fill's slope: which is the target, today's ring or the pointwise authored conic?
