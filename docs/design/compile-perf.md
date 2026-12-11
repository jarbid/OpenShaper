# Compile performance of the clean model

Agent D2, branch `s-d2`. Where does the clean model's compile (device ring, then the deck and bottom heights fills: the
build of `clean-hash.measure.test.ts`) spend its time, how does it scale, what does an edit invalidate, and can the swap
keep "fast edits" (`one-model-plan.md` section 7: drag to pixels at most 30 ms at p99, compile at most 10 ms warm)?
Tags: **(M)** measured, **(A)** argued from code or from measured numbers, **(P)** proposal.

**Quiet re-run (2026-12-11 21:01 UTC, load 0.4 to 0.9, all agents idle, merged tree `ec53e9d`; `rounds/d2/quiet-20261211-210110`).** Warm compile in plain Node, best of 3, default / construction-only route: Shortboard 1.82 s / 1.36 s, Funboard 1.61 s / 1.39 s, Longboard 2.48 s / 1.77 s: 140 to 250 times the 10 ms target; the figures of section 0 stand. The bundle's control arrays still equal round 1's frozen fingerprint on all three boards, which also proves that the merged tree (rounds A, C and E, including the hand-resolved overlap in `clean-heights.ts`) leaves the default output bit-identical. The loop builder's lfs loop alone: 1517 ms in the test runner against 237 ms with the constants read once (spacing 0.05). The 30 ms drag target is still unmeasured.

**Every absolute time here is PROVISIONAL.** Other agents ran heavy jobs on the same 4 CPUs; each timing carries the
1-minute load average it was taken at. What contention does not distort comes first (section 1): call counts, shares by
count, scaling, what an edit invalidates. The feasibility verdict is **to be confirmed by a quiet re-run** (section 6).

## 0. Findings

1. **The test runner inflated the compile five-fold.** The same code, bundled (rolldown, the bundler under Vite 8) and run
   in plain Node, gives control arrays with round 1's sha256 on all three boards and takes 1.6 s on the Shortboard where
   vitest took 8.4 s (M; loads 1.5 and 2.7-3.2). Cause: vitest turns each read of an imported constant into a getter call.
   The loop builder's inner loop reads `TRIM` three times per iteration and ran 10.5 times slower than the same arithmetic
   with the constants read once (M, same process, so one load). Study timings taken in vitest are suspect (section 2).
2. **Warm compile in plain Node, best of 3 (PROVISIONAL, load 0.6-1.7):** Shortboard 1.61 s, Funboard 1.54 s, Longboard
   2.38 s: 130-240 times the 10 ms target, against 3-7 ms for the engine it replaces (the plan's figure).
3. **The loop builder is the largest item and mostly waste.** `buildLoop` is O(n^2) in the loop's vertex count (4x per
   doubling, M). A compile calls it 3 times and 2 of the calls discard the quadratic result (local feature size, A from code).
   Three calls are about 0.8 s of the Shortboard's 1.6 s, 1.2 s of the Funboard's, 1.7 s of the Longboard's (A from M).
4. **The clean model's own work** (needed fits, ring, two fills) is 0.45-0.5 s on the Shortboard, 0.2-0.25 s on the others (M).
   The ring is 94% `prepareFairSolver` (one fresh solver per K column, 3.0 ms in the runner) and 8% `solveFairInto`
   (0.25 ms): preparing a column costs twelve solves (M, counts). The fills spend about 40% in geom calls, the rest evaluating
   authored heights (69,020 `funcEval` each, M).
5. **Report-only work is a fifth of the default route** (0.28 s of 1.61 s): second adaptive fits, held-out reads, the native
   net's columns. The construction-only route skips it and gives the same bits (M, three boards).
6. **K is not stable under a knob:** 64 to 100 columns for one board over sample steps 0.8 to 0.05 (M). Adaptive K is global.
   A drag that changes it rebuilds every ring column and fill: about 0.5 s on the Shortboard (A).

## 1. What contention does not distort

### 1.1 Call counts (M, Shortboard, `rounds/d2/count/`; the other boards are in the same file)

Sizes: closed loop n = 8017 vertices (half 4010), samples m = 2029, K = 100, ring 100 x 25, fills 123 x 35.
Funboard: half 4895, m 2448, K 43, fills 45 x 35. Longboard: half 5846, m 2923, K 57, fills 53 x 43.

| stage                       | calls                                                                                                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| half loop                   | `buildLoop` 2, `smoothAlong` 1, `compileChain` 4                                                                                                                                                                         |
| authored samples            | `buildLoop` 1, `funcEval` 369,278, `compileChain` 15                                                                                                                                                                     |
| fits and native net         | `solveLsq` 283 (4-180 unknowns, up to 2006 rows), `approximateCurve` 52, `closestPointOnCurve` 2004, `prepareFairSolver` 3, `solveFairInto` 100, `curvePoint` 27,354                                                     |
| construction route (needed) | `approximateCurve` 29 (own outline, band, tuck; 11 laws; 14 contour laws; outline on K), `solveLsq` 54, `prepareFairSolver` 3                                                                                            |
| ring                        | `prepareFairSolver` 100 (= K), `solveFairInto` 100, `envCholFactor` 200 (size 147, profile up to 1646)                                                                                                                   |
| each fill (deck, bottom)    | `solveFairInto` 429, `prepareFairSolver` 5, `approximateCurve` 8 (`solveLsq` 8: 94 unknowns, up to 365 rows), `refineKnots` 15, `funcEval` 69,020, `curvePoint` 14,215, `curveDerivatives` 157, `surfaceDerivatives` 501 |

Shares inside a stage (runner times, so shares only): ring: prepare 300 ms of 319 (94%), solve 24.5 ms (8%), the
envelope factors 2.9 ms. Prepare is not the Cholesky: it is building `Y = H^-1 C'^T` and `S`, and the pivoted Cholesky of `S`
(profile: `prepareFairSolver` 195 ms self, `pivotedCholesky` 134, `makeScratch` 87 over the whole compile). Each fill:
`solveFairInto` 28-33 ms, `prepareFairSolver` 4-5 ms, the 8 row-law fits 8 ms, so geom is about 50 ms of 110-130 ms; the
rest is the authored section (`Section.shape`: a `funcEval` root find per chain, 7-8 per height with 5 stations, A).
The default route's fits stage: `approximateCurve` 52 calls, 300 ms; the construction stage (29 fits, the across solver) 67 ms (runner).

### 1.2 The loop builder is O(n^2) (M)

`buildLoop` at dense spacing 0.4/0.2/0.1/0.05 (n = 1017/2012/4009/8017): 30/114/524/1956 ms, again 32/146/501/2301 ms
(runner; 3.8x, 4.6x, 3.7x per doubling). Its local feature size is a loop over all pairs: 98% of the call in the runner.
The same loop with its three constants read once: 5.7/15.0/46.9/235.9 ms (still quadratic); the rest of the call is about
30 ms. n^2 = 6.4e7 iterations per call (A from code), 3.7 ns each with the constants hoisted (M). Only the direct call's `lfs`
is read (`smoothAlong(loop, loop.lfs, ...)` in `halfLoopOf`); the two `denseOutline` calls drop it (A, code).

### 1.3 Scaling with step, K and spacing (M, Shortboard, `rounds/d2/scale/`, loop memoized, self-CPU ms, runner)

| knob                |    m |            K |            ring |  fill deck / bottom | fits + native net |        samples |
| ------------------- | ---: | -----------: | --------------: | ------------------: | ----------------: | -------------: |
| step 0.8            |  320 |           64 |             199 |             61 / 69 |               163 |             23 |
| step 0.4            |  602 |           83 |             219 |             68 / 83 |               204 |             47 |
| step 0.2            | 1075 |           91 |             230 |             83 / 84 |               275 |             74 |
| default             | 2029 |          100 |             319 |           132 / 114 |               354 |            203 |
| step 0.05 (m = n)   | 4010 |           72 |             194 |             66 / 54 |               524 |            213 |
| minData 16 / 8 / 4  | 2029 | 46 / 64 / 92 | 104 / 209 / 231 | 29 / 56 / 85 (deck) |   308 / 393 / 376 | 95 / 120 / 123 |
| K from outline only | 2029 |           72 |             212 |             83 / 90 |               325 |            120 |
| K from all laws     | 2029 |          212 |             579 |           297 / 417 |               411 |            136 |

- **Ring: linear in K, 2.3-3.3 ms per column** at every point (K 46 to 212). Plain Node: 2.3-2.8 ms (K 100, 43, 57).
- **Fills: 0.55-1.3 ms per u column per fill** (u columns 53 to 235); nv matters too (57 rows at K from all laws).
- **Fits: about 130 ms base plus 0.1 ms per sample; sampling 0.05-0.1 ms per sample** (m 320 to 4010).
- **Dense spacing 0.2/0.1/0.05** (n 1008/2006/4010): whole compile with the loop memoized 507/702/925 ms, K 68/73/100.
- K does not follow m or step monotonically (72 at step 0.05, 100 at the default, 64 at 0.8): it is the union of the
  knots of adaptive fits, which depend on the sample set (M). Whether an edit moves K was not measured (section 8).

### 1.4 What each edit invalidates (A; read from `clean-native`, `-curves`, `-ends`, `-heights`; the edit-diff test that would measure it was designed, not run)

| edit                       | loop, lfs                     | sample sites                      | authored data        | K          | laws on K            | ring columns      | fills                        |
| -------------------------- | ----------------------------- | --------------------------------- | -------------------- | ---------- | -------------------- | ----------------- | ---------------------------- |
| outline point              | all (s rescales; lfs near it) | greedy walk shifts after it       | every site moves     | may change | all                  | all               | all (plan, ties, u basis)    |
| rail key (band, tuck, ...) | unchanged: cache              | may change (band/tuck slope term) | key's spline support | may change | support              | support; all if K | support                      |
| station chain point        | unchanged                     | unchanged                         | stations i-2 to i+3  | unchanged  | height laws, support | support (z)       | deck or bottom fill, support |
| rocker or deck chain point | unchanged                     | unchanged                         | the chain's segments | unchanged  | height laws, support | support (z)       | bottom (rocker) or deck      |

Couplings behind it. (1) `s` is a normalised arc fraction: an outline edit that changes the length shifts every `s`. (2) The
greedy `sampleVertices` walk makes sample sites depend on demand (outline curvature, band and tuck slopes), so sites move.
(3) K is the union of own-fit knots of outline, band and tuck only, so a height edit cannot move it with grow off. (4) `fillCorners`
derives sN, sT from the outline. A 5-station board's quintic along-blend makes a station edit cover most of the board.
Ring factors are reusable only while `lam`, the scaled reference and the foot-tangent directions are unchanged; which edit
changes which is the one thing the edit-diff test must read (not known, A).

## 2. The harness (M): vitest against a bundle

Same process, Shortboard, loads 1.6-1.8 (`rounds/d2/loop2/loop.txt`; all outputs bit-identical to the original loop):

| n    | `buildLoop` | its feature-size loop, imports read per iteration | same, constants read once | disc search |
| ---- | ----------: | ------------------------------------------------: | ------------------------: | ----------: |
| 1017 |       32 ms |                                             31 ms |                    5.7 ms |      9.1 ms |
| 4009 |      501 ms |                                            490 ms |                     47 ms |      154 ms |
| 8017 |     2301 ms |                                           2473 ms |                    236 ms |      586 ms |

The profile agrees: the frame `(anonymous) params.ts:115` is 8.5% of the Shortboard's self time and 666 of its 670 samples
are called from `buildLoop`. `params.ts` has no function, so the frame is the runner's export getter (A). The loop builder is
63.7% of self time in the profile; in a bundle the three calls are about half.
Consequences. (a) Study timings taken under vitest of loops that read `TRIM` or `CLEAN_BUDGET` per iteration can be several
times too slow; check against a bundle before quoting one. (b) **Negative result:** the exact disc search for the feature size
(bit-identical on 3 boards x 4 spacings) is 4.2x faster than the runner's brute force and 2.5x _slower_ than the brute force in
a bundle; it also grows about 4x per doubling, not linearly. My earlier "4x faster, about O(n)" is withdrawn. The fix is
structural (build once, cache, compute lazily), not a cleverer loop (section 4).

## 3. Provisional absolute times (best of 3 warm, after a cold first run; ms)

Run 1 (cold) was 0-65% slower than the best warm run; the three warm runs spread 3-20%. Wall/CPU is 0.98-1.01 in the runner
(not descheduled; cache or hyperthread contention would not show in it).

| board      | route        | runner (load)   | plain Node (load) |
| ---------- | ------------ | --------------- | ----------------- |
| Shortboard | default      | 8380 (2.7-3.2)  | 1605 (1.48-1.63)  |
| Shortboard | construction | 7481 (3.2-2.9)  | 1310 (1.63-1.74)  |
| Funboard   | default      | 11134 (2.9-3.3) | 1540 (0.59-0.65)  |
| Funboard   | construction | 10433 (3.3-3.6) | 1461 (0.65-1.00)  |
| Longboard  | default      | 15744 (3.6-2.9) | 2383 (1.00-1.23)  |
| Longboard  | construction | 14551 (2.9-2.2) | 1974 (1.23-1.35)  |

Plain Node, stage by stage (ms): the half loop and the authored samples contain the three `buildLoop` calls.

| board, route            | half loop | samples | fits (default) / construction | ring | deck fill | bottom fill |
| ----------------------- | --------: | ------: | ----------------------------: | ---: | --------: | ----------: |
| Shortboard default      |       524 |     376 |                           317 |  235 |        74 |          78 |
| Shortboard construction |       437 |     371 |                            42 |  278 |        91 |          89 |
| Funboard construction   |       814 |     448 |                            40 |  100 |        29 |          30 |
| Longboard default       |      1180 |     615 |                           360 |  162 |        33 |          32 |
| Longboard construction  |      1031 |     699 |                            52 |  131 |        31 |          31 |

Funboard default: fits 253, ring 101, fills 27 and 30; half loop plus samples 1129 by difference. Two `buildLoop` calls
are 524 ms, so one is about 0.26 s at n = 8017 (A), against 0.27 s from the microbenchmark (236 + 30 ms). Loop cost
follows n^2: Funboard (n 9787) about 0.4 s per call, Longboard (n 11689) 0.5-0.6 s.

## 4. Floors, stage by stage (A unless marked; no prototype was built, see section 8)

| stage                      | now (plain Node, Shortboard default) | work that is needed                                 | floor                                                              |
| -------------------------- | ------------------------------------ | --------------------------------------------------- | ------------------------------------------------------------------ |
| loop and feature size      | 0.79 s (3 calls)                     | one build, only when outline or corners change      | 0 on any other edit (cache); 0.26 s on an outline edit             |
| authored samples (no loop) | 0.11 s                               | dirty sites only                                    | proportional to the dirty share                                    |
| fits                       | 0.317 s                              | 0.042 s (M, construction route)                     | laws on frozen K: 25 fixed-knot fits, one solve each, 5-10 ms      |
| ring                       | 0.235 s                              | prepare once per drag (0.2 s), then `solveFairInto` | 100 solves = 24.5 ms (M, runner), dirty columns only               |
| two fills                  | 0.152 s                              | 429 solves each today; 123 with K frozen            | 28 + 33 ms in the runner (M, sum of solve times); evaluation extra |

Reuse that needs no new formulation: the loop and lfs (cache by outline and corners: free on every non-outline edit); the
two redundant `buildLoop` calls (build once); report-only work (skip, 0.28 s). Reuse that needs a geom addition: a kept factor
with new right-hand sides (section 7). Whole re-solve at frozen K, all columns, runner: ring 24.5 + fills 60.8 = 85 ms (M, sum
of measured solve times), about 30 ms if only columns inside an edit's support are solved (A), before law refits, sampling and the mesh.
**Linear response (P):** at frozen K, sites and factors every step from authored data to control net is linear in a vertical
chain-point move, except where a direction is normalised (foot tangent, reference). One solve per dragged control point at
drag start gives its response vector; a move is then a scaled add plus an `evalSurfacePlanDirty` mesh update. The error is
second order in the move; the release recompute is exact. Not built, not measured.

## 5. Proposed architecture (P)

- **Drag, frozen K.** At drag start freeze K (ring t basis), the fills' u basis, the sample sites, the plan, and prepare the
  per-column solvers once (0.2-0.3 s, on the first drag only). Per move, for a height edit: re-evaluate heights at dirty sites
  (cache t(x) per chain and site: a vertical move leaves x(t) unchanged), refit the laws with fixed knots, `solveFairInto`
  on dirty ring and fill columns, update the mesh through geom's `planSurfaceSamples` / `evalSurfacePlanDirty`.
  Rail-key edits also change the ring's reference and `lam` (A): they re-prepare the columns in their support unless geom
  can take a new reference against a kept factor (section 7). **Outline edits have no frozen path** (loop, `s`, sites, K
  all move): during the drag show the old surface with the 2-D curve moved, or run a coarse-spacing compile; both are product
  decisions (owner question 3).
- **Release, in a worker** (`useSpecsWorker` pattern): the own-fit knot check (outline 8.1, band 3.8, tuck 3.7 ms in plain
  Node, M) says whether K changed; unchanged means the cached factors stay valid. Else the full rebuild: about 0.8 s
  on the Shortboard after the cleanups of section 4 (1.6 s minus two loop builds 0.52 minus report-only work 0.28; the
  construction route minus two loops is 0.79 s, A from M).
- **Caches:** loop plus lfs keyed on (outline, corners); authored chain compiles; own-fit knots; per-column ring and fill
  solvers keyed on (K, lam, reference, foot directions). Bound them (the undo history keeps boards alive; see the mesh LRU).
- **Cost of adaptive K being global.** A K change forces every ring column (100 prepares, 0.23-0.28 s) and every fill
  (0.15-0.18 s) to rebuild: about 0.5 s on the Shortboard (A from M stage times), against 0.03-0.1 s for a frozen re-solve (A).
- **Formulation changes this asks for (design questions, not decisions):** sample sites that do not depend on band and tuck
  slopes during a drag; `s` that does not rescale with the loop length (affects outline edits only); a K-unchanged fast path;
  per-column `lam` and reference as data, not part of the factor.

## 6. Feasibility against the targets: to be confirmed by a quiet re-run

Neither target is judged here. The measured warm compile is 1.3-2.4 s (PROVISIONAL, load 0.6-1.7, section 3) against
10 ms. The gap is 130-240 times; repeat runs at loads 0.6-1.7 spread 3-20%, so a quiet machine can move the numbers by
tens of percent, not by two orders. The frozen re-solve floor (section 4) is 85 ms for all
columns in the runner and perhaps 30 ms with local support (A), before the mesh. Whether that meets 30 ms at p99 needs
the prototypes and a quiet machine. **The re-run needs:**

1. `rounds/d2/quiet-rerun.sh [worktree]`: plain-Node timings of the three boards, both routes, run 1 then best of 3, a hash check
   against round 1's fingerprint, the loop microbenchmark in the runner (getter against constants), each line with the load
   average and a warning when the 1-minute load is above 1. `WITH_HARNESS=1` adds the runner's timing pass, the call counts
   and the scaling sweep (about 8 minutes; counts and scaling do not depend on load).
2. After this branch lands, prototype timings (not built here): fixed-factor ring solves with dirty columns; fill solves on a
   kept factor; fixed-knot law refits; `tessellateBrep` and the sample-plan mesh on the 123 x 35 face; `brepOf` and `writeStep`
   once each. `sixFacesOf` is local to the occt test and would be re-created in `test-support`.
3. The edit-diff test of section 1.4 (baseline against nudged boards: sites, K, law data, ring columns, fills), which says what
   a frozen drag may reuse, and the maximum control deviation of a frozen re-solve from a full rebuild.

## 7. Answer to Agent B (`clean-ends-formulation.md` section 7)

**Is the fair solver's data baked into `prepareFairSolver`, so every edit refactors? Yes (M, read in `geom/src/solver/solver.ts`).**
`FairProblem.data` (`params`, `points`, `weights`, line 122) goes into `H = A^T W A + F + diag mu` and the right-hand side `g`
at prepare (about lines 609-675); `g` also carries `-F x_ref` for shape fairness. The prepared state stores `z0 = H^-1 g`,
`cz0 = C' z0`, `Y = H^-1 C'^T`, `S`, and the pivoted Cholesky `F` of `S`. `solveFairInto` (from about line 1022; the solve at 1052-1112) starts from
`z.set(s.z0)` and takes only the constraint _values_; the type comment says so (line 127: "the values come with each
solve"). So a new data point, or a new `x_ref`, means a new `prepareFairSolver`, although `H`, `Y`, `S` and `F` do not depend on
them: they depend on data parameters and weights, basis, stiffness, fairness weights and the constraint structure.

**What would "new data values against a kept factor" cost?** About 40-60 lines and tests (A): keep `H`'s envelope factor in the
prepared state (probably freed after `Y`; not checked; memory is the profile: 1.6k floats per ring column, 0.4k per fill
column, about 450k floats (3.6 MB) for one 123 x 35 surface, A); add `setLinearTermInto(solver, {points?, xRef?})` that rebuilds `g`
(`O(count K^2 dim)` with the kept `dataRows`), one back-substitution `z0 = H^-1 g`, `cz0 = C' z0`; `Y`, `S`, `F` untouched; then the
existing solve. The ratio it buys is measured on the columns that exist: prepare 3.0 ms against solve 0.25 ms in the ring, 0.8 against
0.066 ms in a fill (12x each, M, runner). For one big fill surface (about 4300 controls, bandwidth about 105 (A)) a refactor is
about 50-100 ms (A, order of the 570 ms whole-board fit in the plan) and the new path about 1 ms. The same addition serves the ring's
`x_ref` (rail-key edits). It does not help `lam` or the constraint structure: those change `H`.

**How many panel evaluations does one drag need?** One per data site per move (a count B chooses). Today's compile makes
69,020 `funcEval` and 14,215 `curvePoint` per fill (M), about 9,000 authored-height evaluations at 7-8 `funcEval` each (A),
about twice the 4,305 control sites. The unit cost is at most 0.55 us per `funcEval` (the whole authored-samples stage over its
369,278 calls, runner), so about 35 ms per fill in the runner: all of the 30 ms budget. Two things cut it. Only sites inside the
edit's support need re-evaluating (a station edit covers most of a 5-station board, a rail key little). And for vertical
moves t(x) of every chain is unchanged, so one Bernstein evaluation per chain per site remains, about 0.3 us, 3 ms per fill
(P, not measured). Horizontal chain edits need the root finds again. The number of data sites in B's formulation is B's to fix.

## 8. Not done, and owner questions

Not done (cost limit): the edit-diff test (section 1.4 is argued); the prototypes (frozen ring, fill on a kept factor, law refit);
mesh, tessellation, `brepOf` and STEP timings; memory; the maximum deviation of a frozen re-solve. The profile (10.0, 11.6, 18.5 s per compile with the profiler on) shows shares only.

Owner questions (reported, not decided; no owner-only item such as G2, the tuck strip, lambda or the STEP pcurve is touched): (1) Does "compile at most 10 ms warm" mean a full compile or a frozen re-solve? A full
compile of the clean model is 1.3-2.4 s now and about 0.8 s after the cleanups (A). (2) May the drag preview differ from the
released surface by a second-order amount (frozen K, linear response), settled on release? (3) What does an outline drag show:
the old surface, a coarse-spacing compile, or the engine's mesh? (4) May sample sites be frozen during a drag, although the walk
reads band and tuck slopes?

## 9. Files

Repo, `packages/board2/src/study/test-support/`: `clean-compile.ts` (the compile composed from `runRing` pieces for a board object,
two routes, stage hooks), `clean-prof.ts`, `clean-lfs.ts`, `clean-perf-node.ts` (plain-Node entry); tests gated by `COMPILE_STUDY=1`:
`clean-perf.measure.test.ts` (`PERF_PART` hash, time, loop, profile), `clean-perf-count.measure.test.ts`, `clean-perf-scale.measure.test.ts`.
Outside the repo, `rounds/d2/`: data folders `hash time loop loop2 profile count scale node`, `cpuprof-top.mjs`, `bundle-run.mjs`
(`node bundle-run.mjs <worktree>`; env `PERF_BOARDS`, `PERF_RUNS`, `COMPILE_OUT`), `quiet-rerun.sh`, `RESULT.md`.
