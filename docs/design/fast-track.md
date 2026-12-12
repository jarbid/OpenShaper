# Fast track to the clean engine (plan of 2026-12-11)

Status: a plan; Wave 1 is done; Wave 2 is running (F done; G, H and P0 started 2026-12-12 after the owner's "Go"). The owner lifted the cost and process limits on 2026-12-11 ("no restrictions, no worries about cost, but no waste"), which replaces the economy rules of the 2026-12-10 audit (fresh agent per round, 60 tool calls, one stream at a time, approval per round). Tags: M measured, A argued, P proposal.

## 1. How we work now

- Parallel streams, each agent in its own worktree on its own local branch, started from one frozen commit; the coordinator merges them one at a time, runs the checks and CI, and records every result in the design docs, negative ones included. 4 CPUs: at most one heavy test process per agent.
- No tool-call caps and no per-round approval. Waste is cut at the source instead: every run has a falsifier written before it; nothing recorded is re-measured; a result that kills an idea ends that idea's polishing; hand-backs are reviewed before anything is built on them.
- Opus for formulation, diagnosis and adversarial review (as CLAUDE.md asks); Sonnet for implementation, measurement and mechanical slices; the advisor at each fork and before declaring a stage done.
- Unchanged: the quality rules (budgets never loosened; no clamps or smoothing to hide a defect; one surface definition; kernel math written up before code; proof by diff or sha256), the owner-only decisions (section 7) and the git rules (branch `experiment/nurbs-overhaul` only, no force, no PR unless asked).

## 2. Where we stand (M; after Wave 1, 2026-12-11)

- **Faces.** The study route builds the clean model's faces on mirror boards without bottom features: ring (nose fillet, rails, corner and wing-tip fillets, notch walls, crotch) and deck and bottom fills, a solid of 6 faces, 12 edges, 8 vertices; OpenCascade reads the Shortboard and pebble solids as valid. Judged rows met: Shortboard 22 of 24, Funboard 13 of 23, Longboard 18 of 23 (`clean-ends.md` 13.4 has R1's variant).
- **The zoo (C, 13.6).** Six of nine fixtures run (mirror = shortboard, shortboard, funboard, longboard, fish-shortboard, swallow-shortboard); `fish`, `swallow` (bottom features) and `asymmetric` (non-mirror) refuse at the ring (`clean-native.ts:105-106`). The notched shortboards' default fills fold.
- **Ends, cause found (A, 13.5).** The `sigD`/`sigB` steps that defeated R1's knot loop are real creases of the authored panel: station knots with non-collinear handles, a line of slope break along x at constant u, crossed by our foot (one-sided jumps 1.9e-2 to 5.5e-2 that do not shrink with the step). R1's "no corner" probe aliased. A slope read from the data at a point cannot converge there; a fit of values can.
- **Ends, formulation (B, E; 13.7).** B proposes fill-first: the fill owns the heights (values only), the ring reads its foot height and slope from the fill. E's first test (ties dropped): the tie was the cause of R1's worse fill rows (Funboard x 1 8.5e-2 to 2.97e-2), the creases are not inherited mid-board; at the free end edges the fill's slope is as rough as the panel's and the Funboard's end slope lands 0.45 off with a 0.47 cm first strip. All rule trips lie in the strips beyond the first or last authored station, where only the held end station defines the reference. F ran it (13.8): formulation gap with a measured resolution component. The existing refine option adds no height data (wrong ladder); refitting the laws on the refined U brings the Funboard tail slope from 0.449 to 0.018 at F 16, and beyond F 16 the end edge worsens because the end column is an independent datum. Next is a short Opus spec for the end treatment (the fill's end columns and foot row from the fill, the ring built from them), then rung 2.
- **Fill-first, rung 2a (I, 13.9).** The Funboard deck as one values-only 2-D fit with free end edges, heights met on every row (residual 2.0e-3 outside refused spans, E6 against the gate at most 9.3e-3, stringer and corner rows exact, no fold, 3 knots added in 4 passes). The pointwise edge slope fails its 0.04 row (0.107, 0.076, 0.042): a thin layer inside the end span, not F's floor at the stop, invisible to a height-only stop rule; the spec's author is asked what the ring reads from it. Row 0: rays less panel is 9.6e-3 in the tail strip and 5.8e-2 in thickness at the nose (over endThickness). The 2-D fit costs 0.5 to 0.8 s per pass to prepare (the sample assembly), not tens of ms.
- **Notches (C).** The notch as the fill's own edge without a trim fails its gates (wall G1 0.096 to 0.77 degrees against 0.05; bottom body -2.4e-2 to -5.2e-2 against 0.005); the owner's "trim the notch only" stands and its formulation (walls reading a trimmed fill) is unwritten.
- **Speed (D2, quiet re-run).** The clean compile takes 1.4 to 2.5 s warm in plain Node (Shortboard 1.82 s, Funboard 1.61 s, Longboard 2.48 s; 1.36 to 1.77 s construction-only), 140 to 250 times the 10 ms target. Much is avoidable (three loop builds 0.8 s, report-only fits 0.28 s; the ring is 94 % `prepareFairSolver`). The test runner inflates timings about five times, so measure in plain Node. Mesh, `brepOf` and STEP times are unmeasured.
- **Drag floor (H, 2026-12-12; `compile-perf.md` section 10, `solver-redata.md`).** geom now keeps a factor and re-solves with new data values (`solveFairRedataInto`, bit-identical to a fresh prepare, 22 to 26 times faster at ring-column size). Kept solves of every ring and fill column for a station edit take 10 ms (Funboard) and 60 ms (Shortboard, 50 of it per-column fills, the architecture being replaced); support only 4.3 and 10.9 ms. But the floor is the rest of the compile, 0.77 to 1.1 s (half loop 0.45 to 0.65 s, authored samples 0.30 to 0.42 s), which produces the values: against the approved 30 ms drag it is "not reachable as built"; it needs the work split into what depends on the plan (outline, band, tuck: cached across a height drag) and what depends on heights (sampled locally). The ring cannot be frozen exactly (its tie coefficients and scaled-metric reference are derived from points: kept against rebuild 0.439 cm on one Funboard column, 6.7e-4 cm Shortboard; fills bit-equal). An outline edit moves K and the call sequence: no frozen path. The one 2-D fill solve costs 0.77 s to prepare at 61,440 samples (0.66 s of it the sample assembly) and 15 ms to re-solve with new values, not the tens of ms the end spec assumed.
- **Production (D1, `swap-inventory.md`).** The classic projection splits in two: 19 of 23 spec fields and the station, outline and fin readers need no engine (slice 1b-1); the sections, mesh and STEP do. Nothing pins the rails workspace by hash, so the proof harness (1b-0a digests, 1b-0b workspace hashes) comes first. The clean model has no section, apex, measure, mesh or patch-id function yet (plane section is new kernel math).

## 3. The critical path

1. **Ends proven on every end family**: round tails, notched tails (fish, swallow), asymmetric halves. Today only the Shortboard's end type passes.
2. **A compile that edits can live with**: floor and architecture unknown (frozen-K preview while dragging, full rebuild on release in the worker, cached factors).
3. **The production port**: the clean engine as a package behind one surface interface (the reader boundary, Phase 1b), then the swap (viewer mesh by `geom/mesh`, specs by `geom/integrate`, exact STEP with one named face per element, the Patches view's face-to-editor map, 2D views), then deletion of the old engine and the classic projection.
4. **Acceptance**: the nine-board zoo, e2e, canvas hashes, performance, docs registry.

Items 1 and 2 decide whether 3 is possible; the reader boundary and the inventory behind it do not depend on them, so they start now.

## 4. Wave 1 (done, merged, pushed as `ec53e9d`) and the first Wave 2 runs

| Agent | Model  | Result                                                                                                              | Where                                   |
| ----- | ------ | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| A     | Opus   | The steps are authored creases; no fix is ours to build; the carry arm still misses at x 0.5 and x 2                | `clean-ends.md` 13.5, `rounds/a`        |
| B     | Opus   | Fill-first formulation note; one recommendation per outcome of A                                                    | `clean-ends-formulation.md`, `rounds/b` |
| C     | Sonnet | Zoo: six of nine run; the no-trim notch fails its gates, so the trim stands                                         | `clean-ends.md` 13.6, `rounds/c`        |
| D1    | Sonnet | Swap inventory, interface proposal, slices 1b-0a to 1b-6 and S0 to S4                                               | `swap-inventory.md`, `rounds/d1`        |
| D2    | Sonnet | Compile profile; quiet re-run confirms 1.4 to 2.5 s                                                                 | `compile-perf.md`, `rounds/d2`          |
| E     | Sonnet | Fill-first premise test (`ties: 'g0'`): the tie was the cause; the free ends remain; rules 2 and 3 trip at the ends | `clean-ends.md` 13.7, `rounds/e`        |
| F     | Sonnet | Done (13.8): the existing refine is the wrong ladder; refit on refined U 0.449 to 0.018; finer than F 16 worsens    | `clean-ends.md` 13.8, `rounds/f`        |
| G     | Opus   | Done: the end-treatment spec, reviewed and revised; rung 2 split in 2a and 2b                                       | `clean-ends-spec.md`, `rounds/g`        |
| H     | Sonnet | Done: `solveFairRedataInto` (geom); the drag floor is the value production, 0.77 to 1.1 s, not the solves           | `solver-redata.md`, `rounds/h`          |
| P0    | Sonnet | Done: slice 1b-0a, digests of today's production engine on the nine fixtures (test files only), pushed, CI green    | `swap-inventory.md`, `rounds/p0`        |
| I     | Sonnet | Done: rung 2a, the Funboard deck as a values-only 2-D fit; heights met, the pointwise edge row fails (0.107)        | `clean-ends.md` 13.9, `rounds/i`        |
| G2    | Opus   | Done: spec section 10 (the layer is the Markov price; end spans marked on the shoulder; the nose gap is the rail)   | `clean-ends-spec.md` 10, `rounds/g2`    |
| J     | Sonnet | Running: rung 2b-1, the bottom fill, the end-span rule E2, row 0' (the nose gap against the rail)                   | `rounds/j`, branch `s-j`                |

Spend: Wave 1 cost about $31 of list price in 28 minutes (five agents in parallel) and hit the 5-hour limit; one window holds roughly $22 to $30 shared by every agent, so work is now sequenced by what decides the most (section 5).

## 5. Wave 2, in the order that decides the most (each item has its falsifier written first)

1. **Ends (F done: a gap, 13.8; the spec is written, `clean-ends-spec.md`).** Running: rung 2a (the Funboard deck fill alone as one values-only 2-D fit with free ends; row 0, the pointwise edge row as the stop rule). Then 2b (the bottom fill, the ring rebuilt from both fills, rule 3 against the rays on authored strip data).
2. **Geom: re-solve with new data against a kept factor** (done by H: `solveFairRedataInto`, about 300 lines of solver change, not 40 to 60; bit-identical, 21 tests; production digests, geom suite and the study hash unchanged). It showed the drag floor is the value production, not the solves (section 2): the next step is the split of the compile into plan-dependent work (cached across a height drag) and height-dependent work (sampled locally), measured on the 2-D fill once 2a exists.
3. **Cleanups of the compile** (loop builder called once, report-only work off the product path, the data normal-matrix assembly of the 2-D fill, 0.66 s at 61,440 samples): proven bit-identical by the control-array fingerprints.
4. **Production proof harness** (1b-0a digests, 1b-0b workspace hashes), then the D readers off the engine (1b-1); these do not wait for the ends.
5. **Notched ends** (an Opus note for the trimmed route: walls reading a trimmed fill), the bottom-feature and asymmetric reference, the plane section (new kernel math, a note first).

## 6. Gates (what "done" means for each stage)

- Surface: every judged row on the nine-board zoo met, or the unmet row named as an owner decision with its numbers; no fold; G0 to 1e-9; G1 within 0.05 degrees outside cornerZone; E6, body and thickness within their budgets against the authored panels; in the strips beyond the first and last authored station the target is today's mesh rays, creases are rounded and slope laws are judged by their height effect (the owner's calls of 2026-12-12, section 7); one valid solid by OpenCascade.
- Speed: drag to pixels at most 30 ms (p99) by frozen-K local re-solve, with the exact rebuild on release in a worker (the owner's call of 2026-12-12; it replaces the warm-compile 10 ms target), or the measured floor and the owner's decision.
- Production: lint, typecheck, test, build and both e2e suites green; characterization snapshots unchanged for refactors; canvas hashes unchanged where nothing should look different; docs registry entries for every user-visible piece.

## 7. The owner's calls

The four calls that change what gets built. Sent to the owner on 2026-12-11 with recommendations; answered on 2026-12-12 with the one word "Go" to the question that asked for approval of all four, read as approving each recommendation (if the owner meant otherwise: items 1 and 2 change what the end spec's gates read, item 3 the speed gate, item 4 the zoo gate):

1. The target in the strips beyond the first and last authored station (the panel is the held end station there). Recommend today's mesh rays, the plain reading of "today's tail edge and corner thickness".
2. The authored creases (the fixtures' non-collinear station knots, `smooth: false`). Recommend that the clean model rounds them (about 4e-3 cm of height) and that slope laws are judged by their height effect, not by a pointwise gradient.
3. The speed target. Recommend replacing "compile at most 10 ms warm" by "drag at most 30 ms p99 by frozen-K local re-solve, exact rebuild on release in a worker"; the drag figure is unbuilt.
4. The zoo the swap must carry (fish, swallow, asymmetric are refused today). Recommend all nine.

Not yet asked, to batch with the next sheet: (5) what a drag means for a plan edit (outline, band, tuck): K and the call sequence move, so there is no frozen path; options are an exact rebuild with a visible latency, a coarser approximate preview, or a cheaper second path (the last conflicts with one surface definition). (6) The end strips' data after the swap: authored data only (rays stay a gate), and the gap row 0 will print decides whether this costs anything.

Later: the notch route (the owner chose "trim the notch only"; C's no-trim probe failed its gates, so it stands); G2 or G1 across seams; the bottom's tuck strip (about 0.15 cm); the stringer crease; constant versus per-column lambda; what to accept inside `cornerZone`; the STEP pcurve policy; the panel gates against the mesh-ray gates for the ring-only thickness rows; handles (decision 7); the hard-edge floor (decision 5); `.brd` export (decision 2); licence and wording (decision 3); the plan-map speed row (a second use of `apexRatio`); the archive tag push; cleaning the scratch worktrees.
