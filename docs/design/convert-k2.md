# Round k2: the bottom plan-map flips located, and the ring against today's mesh (2026-12-17)

Branch s-k (worktree w-k). M = measured this round, A = argued. Predictions were written first (PREDICTIONS.md, same dir). Raw: fold-bottom/ (+.log), ring/ends-ring.md (+.log).
Code (additive, off by default): test-support/clean-fold-locate.ts (FF2_FOLDS=1 in clean-fillfirst2.measure.test.ts); ENDS_CONVERT=1 block, gridOf/toMesh/meshOnto return samples, in clean-ends.measure.test.ts; `p95` added to `stats()` in test-support/boards.ts.

## Predictions (before running)

- A: scan artefact at the corner singularity: det J > 0 at every sample, flips within ~1e-3 cm of the corner, both corners and sides, none in the Gauss region.
- B: Funboard worst <= 0.1 cm (corners worst), p95 ~0.01; Longboard worst 0.05 to 0.15, p95 < 0.02; both pass.
- C: skip unless the helper change is needed.

## (A) Funboard bottom fill, grown ring, fill-first fit (FF2_PART=fit FF2_WHICH=bottom CLEAN_GROW=1, run 1a, e2 off)

Same row-6 count reproduced: 108 flips in the corner zones (200 isos), 0 in blends and body (M).

| Fact (M)                     | Value                                                                                                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Corner                       | all 108 at the NOSE corner (x 225.3, nose end); tail 0                                                                                                                                |
| Where across                 | only the first w step from each end edge: w = 1/120 vs 0 (54 flips) and w = 1 vs 119/120 (54); 0 along u                                                                              |
| Distance from the corner     | 2.3e-5 to 1.0e-2 cm of outline (first nose u span 0.043 cm; tail span 2.93 cm)                                                                                                        |
| Plan position                | w small side x 225.377..225.385, y +6.476..+6.483; w large side x 225.287..225.294, y -6.571..-6.563                                                                                  |
| det J of P(u,w) at flips     | w small side +59 to +71 (sine 1.6e-2 to 2.0e-2); w large side +1.1e-2 to +5.0 (sine 2.9e-6 to 1.4e-3)                                                                                 |
| Sign of det J                | positive (right sense) at all 108; 0 flips with sine < 0                                                                                                                              |
| Dense plan scan, corner zone | 94,636 samples (236 isos x 401 w): 0 of the wrong sign; smallest sine 2.9e-6 at d 2.3e-5 cm, w = 0                                                                                    |
| Containment                  | 0 plan points outside the board outline (tolerance 1e-6)                                                                                                                              |
| Gauss region of the fit      | hull starts 0.003 cm from the nose corner; 11 of 108 flips lie inside it (w = 1/120, d 8e-3 to 1e-2 cm); the fit's 1,400 Gauss points in the zone: 0 wrong sign, smallest sine 2.1e-3 |

Verdict A: NOT a fold of the plan map (M). det J keeps one sign on the dense grid and at every Gauss point, and the plan stays inside the outline, so there is no overlap and no data point on a flipped sheet. The flips are normals Su x Sv turning more than 90 degrees between two neighbouring samples within 0.01 cm of the nose corner, where the plan Jacobian tends to 0 by design (180 degree corner) and the large height slope makes nx, ny dominate nz. That is the scan reading the designed singular point (A); I did not refine w near the edge to show the turn is continuous (open check). My prediction held on sign, position and the lack of true folds; it missed that only the nose, and only the first w step, is hit, and that 11 flips do sit inside the fit's Gauss hull (but at positive det J with sine >= 1e-3). The 108 is not a defect count against any budget; it is a gate-definition issue.

## (B) Ring against today's mesh, whole outline, cm (ENDS_BOARDS funboard, longboard; 4001 s x 21 v, mesh vertices both ways)

Regions: nose s < 0.02; corners within 1 cm (cornerZone) of the default fill's corners (Fn s 0.0311 / 0.9657, Lb 0.0324 / 0.9740); tail s > 0.85; rails the rest. Each cell max / p95 (M):

| Region  | Fn ring->mesh   | Fn mesh->ring   | Lb ring->mesh   | Lb mesh->ring   |
| ------- | --------------- | --------------- | --------------- | --------------- |
| nose    | 0.0304 / 0.0267 | 0.0307 / 0.0290 | 0.0579 / 0.0478 | 0.0698 / 0.0575 |
| rails   | 0.0268 / 0.0031 | 0.0273 / 0.0025 | 0.0610 / 0.0040 | 0.0684 / 0.0025 |
| corners | 0.0225 / 0.0184 | 0.0211 / 0.0172 | 0.0550 / 0.0436 | 0.0549 / 0.0447 |
| tail    | 0.0532 / 0.0086 | 0.0495 / 0.0084 | 0.0093 / 0.0031 | 0.0069 / 0.0011 |
| all     | 0.0532 / 0.0041 | 0.0495 / 0.0046 | 0.0610 / 0.0047 | 0.0698 / 0.0038 |

Verdict B: PASS both boards vs CONVERSION_BUDGET (max 0.3, p95 0.1): worst 0.070 cm, worst p95 0.058 cm (M). Worst sits at the nose fillet and the rail/nose join (Lb s 0.017 to 0.023) and the Fn tail (s 0.993); every region under a quarter of the max. The Fn and Lb nose p95 sits close to its max (0.027 vs 0.030): a near-uniform offset there, not a spike. The "corners" for these boards are the fill-corner zones, not wing tips (round tails have none).
Limits (A): this is the ring strip only (v 1 to 3, about 5 cm in from the outline), not the two fills; mesh->ring keeps only mesh vertices inside the ring's v range (Fn 9,670, Lb 11,243); the Lb tail edge -0.270 cm against the extrapolated panel (convert-regate.md) is a different reference and is not tested here. Funboard's nose reading agrees with the existing 0.2650 mm acceptance line for s 0.02 to 0.85.

## (C) clean-family re-run: skipped

p95 for these two boards comes from the new block through `stats()`; the family test prints its own p99 columns and needs its own print edit to show p95, so the helper change alone would not change what that run reports. Fish, swallow, asymmetric stay unmeasured (ring refuses them).

## Next smallest step

1. Do not change the plan map. Make the bottom fold gate read what it means: gate plan sine (planWrong, already 0) everywhere, and report normal flips inside cornerZone at the nose corner without gating (cornerZone is already how seams are treated); the deck has 0 either way. A one-line change in foldsOf and the row-6 text, with a regression test that the nose flips stay inside 1e-2 cm of the corner.
2. Optional 10-minute check first: print the angle of the normal over w = 0 .. 3/120 at u = sN + 1e-5, 1e-4, 1e-3 cm to confirm a continuous turn.
3. Then the tool step of the plan (step 3): the ring's Fn/Lb numbers clear the budget with 4x to 5x margin.

Checks run: prettier --check (4 files) pass, eslint (4 files) clean, `pnpm --filter @openshaper/board2 typecheck` pass. Not run: other vitest suites, pnpm lint repo-wide, build.
