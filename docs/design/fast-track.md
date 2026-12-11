# Fast track to the clean engine (plan of 2026-12-11)

Status: a plan; Wave 1 is running. The owner lifted the cost and process limits on 2026-12-11 ("no restrictions, no worries about cost, but no waste"), which replaces the economy rules of the 2026-12-10 audit (fresh agent per round, 60 tool calls, one stream at a time, approval per round). Tags: M measured, A argued, P proposal.

## 1. How we work now

- Parallel streams, each agent in its own worktree on its own local branch, started from one frozen commit; the coordinator merges them one at a time, runs the checks and CI, and records every result in the design docs, negative ones included. 4 CPUs: at most one heavy test process per agent.
- No tool-call caps and no per-round approval. Waste is cut at the source instead: every run has a falsifier written before it; nothing recorded is re-measured; a result that kills an idea ends that idea's polishing; hand-backs are reviewed before anything is built on them.
- Opus for formulation, diagnosis and adversarial review (as CLAUDE.md asks); Sonnet for implementation, measurement and mechanical slices; the advisor at each fork and before declaring a stage done.
- Unchanged: the quality rules (budgets never loosened; no clamps or smoothing to hide a defect; one surface definition; kernel math written up before code; proof by diff or sha256), the owner-only decisions (section 7) and the git rules (branch `experiment/nurbs-overhaul` only, no force, no PR unless asked).

## 2. Where we stand (M)

- The study route builds the clean model's faces (ring: nose fillet, rails, corner and wing-tip fillets, notch walls, crotch; deck and bottom fills; solid of 6 faces, 12 edges, 8 vertices). Shortboard: 22 of 24 judged rows met (21 of 24 after R1's knots); Funboard 13 of 23 (16 after); Longboard 18 of 23 (19 after). OpenCascade reads the Shortboard and pebble solids as valid. The ring and heights fills have run on those three boards only.
- Notched boards (fish-shortboard, swallow-shortboard): the ring has run; the deck and bottom fills have not. The notch as the fill's own edge is fold-free when the blend length is at least about 2.4 times the notch depth (l = 3d: minimum Jacobian determinant 0.236 to 0.263, M); its heights, G1 and wing thickness are untested.
- Asymmetric board: structural, read from the code and not run (`clean-ends.md` line 1177: the tail and nose faces are joined by mirroring across the stringer). Plain swallow and fish: untried. Agent C's smoke test settles both.
- Ends: the Funboard's tail miss is a gap in K for the ring's height law `zqd` (a diagnostic refit with one added knot at 1.77 cm brings that law's tail error to 5.0e-3 cm; the law only, the ring and fills not rebuilt, `clean-ends.md` line 1216, M). R1's loop that grows K where laws miss took the ring's foot at x 0.32 from +5.15e-2 to -2.0e-4 cm, but it was falsified as a method (`clean-ends.md` 13.4): the derived slope laws `sigD` and `sigB` have fast steps of unknown cause that attract every knot (K doubled on two of three boards), and the fills got worse (Funboard deck E6 at x 1 from 3.1e-2 to 8.5e-2 cm while the foot is within 1.4e-3). A sweep of the fill's end lengths cannot fix the ring-side misses (13.3).
- Compile cost is unmeasured for the clean model. The study pipeline takes seconds per board. Today's classic engine is documented at 3 to 7 ms per build and 20 to 50 ms per mesh (`clean-model.md`, tag D there, not re-measured). Fast edits are one of the owner's four priorities.

## 3. The critical path

1. **Ends proven on every end family**: round tails, notched tails (fish, swallow), asymmetric halves. Today only the Shortboard's end type passes.
2. **A compile that edits can live with**: floor and architecture unknown (frozen-K preview while dragging, full rebuild on release in the worker, cached factors).
3. **The production port**: the clean engine as a package behind one surface interface (the reader boundary, Phase 1b), then the swap (viewer mesh by `geom/mesh`, specs by `geom/integrate`, exact STEP with one named face per element, the Patches view's face-to-editor map, 2D views), then deletion of the old engine and the classic projection.
4. **Acceptance**: the nine-board zoo, e2e, canvas hashes, performance, docs registry.

Items 1 and 2 decide whether 3 is possible; the reader boundary and the inventory behind it do not depend on them, so they start now.

## 4. Wave 1 (A, C, D1, D2 running; B next; frozen commit `cc14690`)

| Agent | Model  | Question                                                                                                                                                                                                                                                                                          | Output                                                |
| ----- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| A     | Opus   | What makes `sigD` and `sigB` step (shared input at the 12-inch key? our width rule? the authored panel)? Fix at the cause if ours; discriminate law-following from fill amplification on the Funboard; rays reading                                                                               | `rounds/a/RESULT.md`, branch `s-a`                    |
| B     | Opus   | Formulation: must the ring fit height and slope laws at all, or should it take its foot rows and slopes from the fills (G1 by shared control rows)? Revised Q1 to Q3; one recommendation per outcome of A; how it meets the fill's u-coupling and a frozen-K preview; the experiment that decides | `docs/design/clean-ends-formulation.md`, branch `s-b` |
| C     | Sonnet | Zoo smoke on all nine fixtures; the notch heights probe on the no-trim map (a measurement for the owner's notch decision, which stays "trim the notch only" until the owner says otherwise)                                                                                                       | `rounds/c/`, branch `s-c`                             |
| D1    | Sonnet | Read-only inventory of production consumers, the Patches view, STEP path, guards; the SurfaceModel interface and the slicing of Phase 1b and the swap                                                                                                                                             | `docs/design/swap-inventory.md`, branch `s-d1`        |
| D2    | Sonnet | Profile of the compile: call counts, per-stage shares and scaling first; absolute times only as provisional while other agents run (the feasibility verdict waits for a quiet re-run)                                                                                                             | `docs/design/compile-perf.md`, branch `s-d2`          |

## 5. Wave 2 (chosen by Wave 1; each item needs its own falsifier)

- Ends: the fix A or B points to, run on all three round boards and then on the notched boards; the fill's u-coupling (the end-seam curvature jump grows about 4 times per refinement doubling; a formulation note first); fill refinement from the seam angle (Q2); blend length from the plan map (Q3, owner's call for its second use of `apexRatio`).
- Notches: build the owner's choice (one deck and one bottom, trimmed by the notch) on the notched boards, then the OpenCascade read of the notched solid. If C's no-trim heights probe passes every row, that goes to the owner as a question (section 7); it does not change the build.
- Zoo: the asymmetric halves (a ring that joins the two ends without mirroring), pin and bat tails, the contour kinds the app offers today.
- Performance: the architecture D2 proposes, as a prototype with its own gate (drag p99, compile warm).
- Production: Phase 1b slices from D1's inventory, in parallel where the readers are disjoint; the clean engine package; the worker; the swap behind a flag and compared with the old engine by hashes; then deletion.

## 6. Gates (what "done" means for each stage)

- Surface: every judged row on the nine-board zoo met, or the unmet row named as an owner decision with its numbers; no fold; G0 to 1e-9; G1 within 0.05 degrees outside cornerZone; E6, body and thickness within their budgets against the authored panels; today's mesh rays are reported beside every such row and gate nothing until the owner decides (section 7); one valid solid by OpenCascade.
- Speed: drag to pixels at most 30 ms (p99), compile warm at most 10 ms, or the measured floor and the owner's decision.
- Production: lint, typecheck, test, build and both e2e suites green; characterization snapshots unchanged for refactors; canvas hashes unchanged where nothing should look different; docs registry entries for every user-visible piece.

## 7. The owner's calls (none blocks Wave 1; asked once, together, when a decision is next on the path)

The notch route (the owner chose "trim the notch only"; reopened only if C's no-trim heights probe passes every row); G2 or G1 across seams; the bottom's tuck strip (about 0.15 cm); the stringer crease; constant versus per-column lambda; what to accept inside `cornerZone`; the STEP pcurve policy; the panel gates against the mesh-ray gates for thickness rows (the ring-only rows against the rays); gating a data-limited law on its surface effect; the zoo and handles (decisions 6 and 7); the hard-edge floor (decision 5); `.brd` export (decision 2); licence and wording (decision 3); the plan-map speed row (a second use of `apexRatio`); the archive tag push; cleaning the scratch worktrees.
