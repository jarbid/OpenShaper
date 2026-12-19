# Channels as their own patches: a lip-aligned bottom (design note, 2026-12-18)

Status: a formulation, written before any code, under "Changing kernel math". Nothing here is built. Tags: **M** measured or read from a file (path given), **A** argued here, **P** proposal or practice from other fields (not verifiable in this repository). Lengths in cm. Budgets unchanged: `CONVERSION_BUDGET` (0.3 max, 0.1 p95), `FEATURE_GATE` (0.1 of peak and 0.03), `CHANNEL_CRITERION` (0.5 /cm, 1 degree, 2 spans, 7 degrees, 0.05 mm), all in `packages/board2/src/study/test-support/clean-budget.ts`. Sources: `one-time-conversion-plan.md`, `convert-features.md` (1, 2, results R1 and R1c), `convert-decisions-1.md` (A, D, E), `convert-decisions-2.md`, `one-model-plan.md` (owner decisions, 11.4), `clean-ends.md` 3 and 8.1, `test-support/convert-features.ts`, `channels-criterion.ts`. No runs were made for this note.

## 0. The idea in five lines

1. Put each channel lip on a grid line of the bottom, by changing only the plan map (where the grid lines lie on the plan), not the shape (A).
2. Build the feature-free bottom on that grid as one C2 surface, then cut it exactly along the lip lines into faces: outboard, one strip per channel, the flats between, the centre (A).
3. In its own frame a channel is depth(along) times profile(across). That product is an exact tensor B-spline: a depth law a(u) times the quartic bump. The quartic is exact at degree 4 across, where it is one Bézier span with a single non-zero control (A).
4. The lip's curvature jump then lies on a face boundary, exactly. Nothing is asked to round it, so nothing rings (A). The shift that R1c measured came from the channel crossing grid rows, and it cannot arise, because no row is crossed (A, from M).
5. Cost: about 6k to 7k controls against the 23.6k of the refined-W route (section 6). A depth edit is a local, exact control update: each depth-law control is one strip control (section 5).

## 1. Facts that set the design

- **The channels** (M, fixture `asymmetric`, `features.ts`): count 2, width 0.8, pitch 1.2, `railInset` 3, so the lips are 3.0, 3.8, 4.2 and 5.0 from the outline. The depth is 0 at x 70, 0.3 from 100 to 130, and 0 at 150. The profile is f = -D (1 - t^2)^2. Distance is measured **across in y at fixed x** from the outline. The profile is C1 at each lip, with a curvature step J = 8D/b^2 = 15 /cm (b = 0.4).
- **What failed** (M, decisions-2 1 and 2):
  - W refined to 0.05 (81 x 291 = 23,571 controls, today 81 x 51 = 4,131) holds the gate (2.31e-2) but trips the criterion: 3.6 /cm away from the zones, 16 degrees and 0.12 mm inside them.
  - Two causes: ringing of a C2 fit at a C1 line (lobe about J/3, decaying by 0.535 per span), and a lateral shift of about 0.13 mm. The shift arises because the lip crosses the plan's rows at a slope of about 0.03, and U cannot resolve that crossing.
- **The plan map's body columns are vertical lines** x = q.x, with y = g q.y (M, `clean-ends.md` 3.2, "the body's own (q.x, g q.y) rule"). So a lip at fixed distance in y is a curve that every column crosses once.
- **The outboard band is narrow** (M, convert-features 1 and R1): the tuck is at most 2.34 (minus side, x 80), so the gap between the foot and the first lip can be as little as about 0.66. In R1 the third tied W row lay 0.8 to 1.0 inside the near edge.
- **Owner rules** (M, `one-model-plan.md`): one untrimmed surface per element; G2 except designed creases, with channel lips named among the "real creases (vee crest, chines, channel lips as true edges)"; a hard edge is a seam with a crease-angle law and a controllable fade; exact STEP; fast edits; no lofting then fitting at run time. Decision 3 of decisions-1: the authored C1 bump stays the reference.

## 2. How aerospace and nautical surface modellers lay this out (P), and what fits

- **Patch boundaries go on feature lines.** Class-A and hull practice splits faces where curvature is allowed to jump: chines, knuckles, strake and spray-rail edges, and the edges of a tunnel hull's tunnel (the nearest relative of a surfboard channel). A single smooth patch is not asked to carry a C1 line, because it rings (P). R1 and R1c measured exactly that ringing (M).
- **A C1 lip is a G1 face boundary.** Seams are G2 where the design is smooth. G1 with a curvature step, or G0 with an angle, is used only on a designed line. A lip whose authored curvature jumps is such a line (P).
- **Sweeps.** A profile is swept along a spine with scale and twist laws. A sweep with a rotating frame (Frenet, rotation-minimising) is not a polynomial surface, so CAD tools approximate it (P): that would be a fit, which is excluded. A **translational sweep with a scale law** has no rotating frame. It is profile(across) times law(along), which is an exact tensor product (A). The strip below is that sweep.
- **Gordon and network surfaces** interpolate a net of section and longitudinal curves. They are exact when the curves are compatible, but global, and they need the curves supplied (P). Used in 3D on the strip they add nothing, because the product is already exact (A). Used **in plan** they are the natural way to make the lip curves grid lines of the plan map (section 4).
- **Variable-radius rolling-ball blends** are not polynomial and are approximated (P), so they cannot be the definition here. The channel's own profile plays the blend's part.
- **Fit to the owner's constraints (A).** Feature-line patches, the translational sweep and a Gordon-type plan map all fit: untrimmed faces, exact, editable through laws. Rotating sweeps, rolling-ball blends and a 3D network fitted to the bump do not, because each is a fit or a second representation.

## 3. The layout (question 2)

**Formulation (P).**

1. **Plan map with lip rows** (section 4). Each lip k lies on a W iso-line w = w_k of the bottom's plan map, over the whole length. Inside each strip interval [w_a, w_b] the map is linear in w, and that interval is one W span.
2. **Parent base.** The feature-free bottom B is built on that plan exactly as today's base: the same fill, ties and corner blocks, with simple knots, so it is bicubic C2. The concave, the vee and any other broad feature stay on this parent as terms (the other agent's work). B must be rebuilt on the new plan; the old heights cannot be reused (A).
3. **Exact cut.** Each w_k is inserted to multiplicity 3 and split with `splitSurface`. The surface is unchanged and the faces share boundary rows (A).
4. **The strip.** Each strip face (one parent span across) is degree-elevated across from 3 to 4, which is exact (`elevateDegreeSurface`). Its across parameter is s = (w - w_a)/(w_b - w_a), and the map is linear there, so the distance from the outline is d = d_a + s (d_b - d_a) at every column (A). Then t = 2s - 1, and (1 - t^2)^2 = 16 s^2 (1 - s)^2 = (8/3) B_2^4(s). In Bernstein form the profile's controls are [0, 0, -8D/3, 0, 0] (A).
5. **Total height, one net per face.** strip controls = elevated base slice + (-8D/3) a_i on the middle row (row 2) only. Here a(u) is the depth law on U, normalised to 1 at the peak. That is the exact product a(u) p(s); no column-scaling error exists, because H_u = 0 in this frame (A). Each face stores one net. There is no run-time sum of surfaces: an edit rewrites the affected controls once.

**Ties at the lips (A).**

- **G0** is exact: shared rows.
- **C1, and so G1,** is exact to round-off. The term leaves rows 0, 1, 3 and 4 of the strip unchanged, and those rows come from the C2 parent's exact split. No collocation is needed, and G1 holds between columns too, unlike the foot tie.
- **The curvature step** across the lip is a(u) J. It lies on the face boundary exactly, at the authored size, and fades with the depth law. Where a = 0 the faces are pieces of one C2 surface, so the join is C2 there.
- **G2 at a lip** would need a profile with p''(0) = 0, such as (1 - t^2)^3: exact at degree 6, but it changes the authored shape (owner decision 2).
- **A crease angle** θ(u) at a lip, the owner's hard edge, is the crease law of `one-model-plan.md` 11.4 applied to strip row 1: an edit, not conversion.
- **The fallback with the owner's G1 foot-tie style:** strips with their own plan, tied by collocated D_s = λ D_w. It is G1 at collocation points only, and is kept for the case where the parent plan of section 4 folds.

**Why not one bicubic net with double knots at the lips (A).** It gives the same exact C1 lips, but the quartic profile then needs several cubic spans across. The fit error goes as h^4 f'''' with f'''' = 24 D/b^4 = 281 /cm^3, which is about 1e-3 at 4 spans. The curvature error goes as h^2 f''''/12: 0.94 /cm at 4 spans (h 0.2) and 0.23 /cm at 8. The first trips the 0.5 /cm item; the second costs 8 rows per channel for the full length. Degree 4 gives 5 controls per channel with zero error. A tensor face has one degree, so this needs separate faces, which the owner asked for anyway.

**Channel ends (A).**

- a(u) has at least 3 zero controls beyond each end of its support, so the strip merges with the base C2 along u.
- The authored end keys are C1 (zero slope). Their curvature step along x is of order 6D/L^2, about 2e-3 /cm, which the 1-D fit rounds harmlessly.
- **Extent (owner decision 4):**
  - (a) **Bounded:** the parent is cut crosswise at columns u_s and u_e, 3 U spans past where a reaches 0. The middle piece holds the strips. The tail and nose pieces are single faces whose edges carry T-vertices, which is legal: own corners, edges split by vertices, built by OpenCascade (M, decisions-1 S0 and S2). The joins there are C2, exact.
  - (b) **Full length:** the strips run to the end columns, which gives sliver faces where nine faces meet a nose end column about 0.7 long (M, clean-ends 3.3).
  - Recommend (a).

**Overlaps.**

- **A concave or the vee under a channel** is a parent term. It passes through the exact cut unchanged, and the lips stay C1 because the term is C2 across them (A). The parent's W now carries the lip knots and the denser outboard rows, so broad-feature terms (H_k) must be fitted on that W, not on today's 51 (A).
- **Two channels whose lips cross** cannot both be grid lines. The conversion tool refuses (P). A later option: one strip carrying a1 p1 + a2 p2, a sum of exact products with interior C1 knot lines.
- **Channels of one group with constant width and pitch:** the flat between them is one face, one cubic span (A, section 4).

## 4. The plan-map piece (question 3): new kernel math

**Today** (M, `clean-ends.md` 3.2, 8.1): P(u, w) = Body(u, w) + α(u)[C_tail(w) - Body(u_0, w)] + β(u)[C_nose(w) - Body(u_1, w)]. Body = (1 - w) B+(u) + w B-(u), which on a mirror board is (x_f(u), y_f(u) - E(u, w)) with E = 2 w y_f(u), the foot point being (x_f, y_f). α and β are C2 steps that are 0 beyond about 6 cm from each end.

**Built (P): an inset field E(u, w), a tensor spline on U x W replacing 2 w y_f.** Its control rows are fixed linear combinations of 1-D laws on U, so the whole map stays an exact tensor B-spline. The transfinite form above is kept with the new Body. It is a Gordon-type map in plan: the feet, the end columns and the lip rows are its curves.

- **Lip laws.** The lip at distance d_k from the outline has y = O_y(x_f) - d_k, so E = d_k - gap(u), with gap(u) = O_y(x_f(u)) - y_f(u), the tuck seen in y.
  - The law is e_k(u) = σ(u)(d_k - gap(u)) + (1 - σ(u)) 2 w_k y_f(u). It is fitted once onto U at conversion: a 1-D fit, like every ring law.
  - σ is a C2 step: 1 on the support plus margin, 0 wherever α or β is non-zero (the supports end 10 cm or more from the tips, M).
  - The laws of one group differ inside the support by the constants d_k - d_1, exactly, so the widths and the pitch are exact (A).
- **Conditions per column:**
  - E(u, 0) = 0 (foot);
  - E(u, w_k) = e_k(u);
  - E(u, 1/2) = y_f(u) (stringer, mirror);
  - E linear in w on each strip interval; with constant width and pitch, linear across the whole group, so each flat is one span;
  - C2 in w, with simple knots at the lips.
  - The outboard interval [0, w_1] needs at least 3 W spans: the tie rows 1 and 2, plus E's C2 entry into the linear band. That means a local W spacing of 0.22 or less where the gap is 0.66, on rows that run the full length (A).
- **Composition with the Coons map (A).** Where σ = 0, E = 2 w y_f and the map is today's exactly, so the end zones, the corners and their measured fold-free plan (M, E1: det J > 0 except at the four corners) carry over unchanged. The lip rows there are ordinary rows.
- **Continuity (A).** The map is C2 in u and w: simple knots, with C2 laws and σ. In the body x_w = 0, so det J = -x_f'(u) E_w. The map is fold-free exactly where E_w > 0 and x_f' is non-zero. A sufficient exact check is that E's control rows increase in w in every column (the convex hull property). The singular points are the four fill corners, unchanged; no new ones arise.
- **Asymmetric boards** (B+ and B- at different x for the same u): Body_x = x+(u) + χ(w)(x-(u) - x+(u)), with χ a C2 step that is 0 on the plus band and 1 on the minus band, so the columns stay vertical in both bands. Not needed for the study board, which is the plus half mirrored (M, `mirrorPlusOf`).

## 5. Continuity, special places, assumptions, failure modes; edits; tap-a-patch

**Continuity class (A).**

- Every face is C2 inside. The strip is degree (3, 4), polynomial across.
- Lip boundaries: C1 exact, with the curvature step a(u) J on the boundary (C2 where a = 0).
- Crosswise cuts: C2 exact.
- Fill to ring: unchanged (G0 exact, G1 collocated, G2 optional), carried by the outboard face.

**Special places (A).**

- **Nose and tail:** untouched, because σ = 0 there and no support comes within 10 cm (M).
- **Stringer:** the lips lie 3 or more from the outline. The mirror rows and the stringer row are unchanged. A channel centred on the stringer would be one strip with an even profile, which keeps the mirror.
- **Apex and deck:** untouched.
- **Channel ends:** C2 merge, as above.
- **Outline and rail zone:** the outboard face keeps the foot ties. A channel whose lip reaches the foot, or that exits through the tail edge (common on real boards), would need the ring's foot to carry the profile. It is refused, and is a later note (P).

**Assumptions (A).**

- The authored relief is measured in y at fixed x, and the body columns are vertical.
- Lips of different channels do not cross.
- Each support ends 10 cm or more from the tips, and its lip lies at least 3 W spans inboard of the foot.
- The base across one 0.8 span is well carried by one cubic span.

**Failure modes.**

1. E cannot be both monotone and C2 within 3 outboard spans where the gap is 0.66, which would fold the map or cost W rows.
2. The tie rows do not fit inside the outboard band.
3. B on the new plan misses `CONVERSION_BUDGET`, or grows a curvature feature of its own (the known spike near d 3.15 sits in that band, M decisions-2 1a).
4. The 1-D depth law on U misses 0.1 of the peak after edits near the support ends (M, R1c: 3e-2 and 9.5e-2). This is the only U-bound error left; refine U in the strip faces alone, which is exact, because neighbours refine their shared row.
5. A lip move changes the plan, and so B over the band (below).

**Native edits and their cost (P, A).**

- **Depth:** each control a_i of a(u) on U is exactly one strip control, the middle-row control of column i, so the strip's depth is linear and local in a. The shaper's handle is a coarse law of a few keys refined exactly onto U (knot insertion). One coarse key then moves the 4 or so U controls under it, with no fit. That is O(1) per drag, and the ties are untouched by construction. Re-fitting the keyed x-law per edit, as `depthColumns` does at conversion, would be a run-time fit, and is not used.
- **Peak depth D:** scales one row.
- **Support end:** an a edit. If it reaches a crosswise cut, the parent is re-cut at a new column (exact knot insertion, O(controls)).
- **Spine, inset, width, pitch, count:** these move lip laws, so they change E, the plan, and therefore B over the band. Count also adds or removes faces. They are plan edits, the same class as an outline edit: owner call 2 of the conversion plan. The options are a rebuild of B in a worker, or letting B's heights ride with the grid, which changes the base by its cross-slope times the lip displacement, reported (owner decision 6).

**Tap-a-patch (P).** Each strip face is named with its `BottomFeature` id and channel index in the face record, so a tap on it opens the Bottom step with that feature selected, with no geometric lookup. Taps on the outboard, flat and centre faces open the Bottom step through today's `contourAt` lookup (M, `tap-step.ts:79`).

## 6. Control points against the 23.6k route (question 5)

| Route                                   | Arithmetic                                                                                          | Controls    |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------- |
| Today, no channels (M)                  | 81 x 51                                                                                             | 4,131       |
| W at 0.05, criterion still trips (M)    | 81 x 291                                                                                            | 23,571      |
| Parent, lip rows only (A)               | W 51 + per side (4 lip knots + 2 outboard rows) = 63; 81 x 63                                       | 5,103       |
| Faces, full length (A)                  | across per side: outboard 5 + strip 5 + flat 4 + strip 5 = 19; centre 43; 2 x 19 + 43 = 81; 81 x 81 | 6,561       |
| Faces, bounded at x 64 to 156 (A)       | middle about 40 columns x 81 + ends 41 x 63                                                         | about 5,800 |
| Plus U x2 in the strips only, if needed | 4 strips x 5 x 40 extra                                                                             | about +800  |

So the layout costs about 6k to 7k controls, 3.4x to 4x fewer than 23.6k, and 1.7k to 2.4k more than today (A). The boundary rows are counted once per face. The centre's 43 is today's 51 less the rows now held by the two outboard bands, an estimate that P1 measures.

## 7. Build list for a Sonnet agent, falsifier first (question 6)

The rules for every rung:

- the prediction and the falsifier go in the test header before the first run;
- study code only, off by default; the flag-off hash stays `9da3f921...ce93`;
- no tuning, no budget edits; stop at the first trip.

| Rung                                   | What                                                                                                                                                                                                                             | Falsifier (stop if)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Gate, test                                                                                                                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P0 analytic oracle (cheap)             | Flat parent; a straight lip pair, then a pair that is a y-translate of a curved outline; a(u) a cubic law; cut, elevate, add row 2. Closed form a(x) f(t)                                                                        | miss over 1e-12 (relative to D); angle across a lip over 1e-9 degrees; curvature step not a J to 1e-9; any δ from decisions-2's α δ ε decomposition; volume not D b (16/15) times the integral of a, to 1e-12                                                                                                                                                                                                                                                                                                                                                      | stricter than `FEATURE_GATE` and `CHANNEL_CRITERION`, with the criterion reported at zone 0; new `test-support/channel-patch.ts` and `channel-patch.test.ts` (pure, under 1 s) |
| P1 plan map alone (the likeliest kill) | E with lip laws and σ on the R1 board (asymmetric plus half mirrored); no heights                                                                                                                                                | det J at or below 0 outside the four corners, or E's rows non-monotone; a lip's distance off d_k by more than 1e-3 on the support; the map where σ = 0 not bit-identical to today's; fewer than 3 W spans between the foot and lip 1 at any column; d not linear in s on a strip to 1e-10                                                                                                                                                                                                                                                                          | fold scan 0; part `channel-plan` of `convert-features.measure.test.ts`                                                                                                         |
| P2 base on the new plan                | Feature-free B on P1's map, today's fill and ties                                                                                                                                                                                | any region over `CONVERSION_BUDGET`, or worse than the R0 rows (convert-features results) by more than 10 %; foot G1 over `g1Degrees` outside `cornerZone`; abs(c_B - c_panel) over 0.5 /cm anywhere but the known spike near d 3.15                                                                                                                                                                                                                                                                                                                               | `CONVERSION_BUDGET`; part `channel-base`, reusing `convert-report.ts`                                                                                                          |
| P3 strips and term                     | Cut, elevate, add a; criterion read per face (`judgeColumn` takes one surface) with zone 0, because the step lies on a face boundary and a 2-span zone would now cover the whole channel (one W span is 0.8 cm in `stepLinesOf`) | over `FEATURE_GATE`; term-only miss (S - B against the relief) over 2e-3, which is 2.5x the measured 1-D law error of 8e-4 cm (2.71e-3 of peak, M, `rounds/r1b/RESULT.md`); total predicted at most 5e-3 (base 4e-3 + law); term-only `CHANNEL_CRITERION` items (`awayCTerm`, `awayAngleTerm`, `zoneAngleTerm`) at the unchanged values, with the base reported apart, because the spike at d 3.148 lies inside channel 1; abs(δ(x)) over 1e-3 (the headline prediction, against 0.013 today); lip angle over 1e-8 degrees; flips at 0.02 across; controls over 8k | `FEATURE_GATE`, `CHANNEL_CRITERION`, `CONVERSION_BUDGET`; part `channel-patch`. The base spike probe (decisions-2 decision 6) should run before P3                             |
| P4 edits                               | Depth-handle drags; a support end moved past a cut (re-cut)                                                                                                                                                                      | a tie or a gate trips after an edit; a depth edit over 1 ms; an end move that met the gate in R1c now trips                                                                                                                                                                                                                                                                                                                                                                                                                                                        | as P3; same part                                                                                                                                                               |
| P5 solid                               | All faces with T-vertices into OpenCascade                                                                                                                                                                                       | not one valid solid; volume over decision E's 5e-3 at 0.5 mm                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | extends the `notch-own-brep.ts` assembly; a new `.occt.test.ts`                                                                                                                |

P0 is the cheapest rung and proves the exactness claims. P1 is the cheapest rung that can kill the idea: it tests the plan map and the outboard band, where the real risk lies. While P0 to P3 run, the refined-W route of decisions-2 (S0 to S4) is paused, not deleted.

## 8. The owner's decisions (with my recommendation)

1. **Channel faces.** Cut the bottom along the lip lines into untrimmed faces, each channel a strip face carrying the board's full height there. _Recommend yes._
2. **The lip is a designed curvature line.** The authored C1 lip keeps its curvature step exactly on the face boundary, G1 exact and no G2 claimed there. This reverses decisions-1's argument against C1 lines, which rested on "G2 except designed creases"; you named channel lips as real edges. _Recommend yes._
3. **The channel in its own frame.** The profile is defined across the strip (exact quartic, degree 4), and its position by inset laws measured in y. _Recommend yes._
4. **Extent.** Strips bounded at the support plus margin, with the bottom cut crosswise there (C2, T-vertices), rather than strips to the tips. _Recommend bounded._
5. **Faces per channel.** One face per channel, with a face for each flat between, rather than one face per group. Tapering channels and count edits then stay simple. _Recommend one per channel._
6. **Plan edits of channels** (inset, width, pitch, count). Rebuild the base in a worker, like an outline edit, rather than letting its heights ride with the grid. _Recommend the rebuild, labelled as a plan edit (your call 2 of the conversion plan)._
7. **Scope.** Channels that cross each other, reach the foot, or exit through the tail edge are refused at conversion and left for a later note. _Recommend yes._
8. **Order.** Pause the 23.6k refined-W route and run P0 and P1 first. _Recommend yes._

## 9. Owner answers (typed, 2026-12-18)

- **Decision 1 approved: each channel becomes its own face** (the bottom is cut along the lip lines into untrimmed faces). The owner's follow-up intent: the edge curvature must stay controllable along the lips (answered in the session: the continuity class and crease angle law with fade per lip, and the lip profile choice; see decision 2).
- **Decision 2 approved ("Yeah."): the authored C1 lip is a designed curvature line.** Its curvature step sits exactly on the face boundary (G1 exact, no G2 claimed there); its crease angle and fade can be edited along the board; the smoother (1 - t^2)^3 profile is not adopted (the authored shape stays the reference).
- **Decision 3 approved ("Yes."): the channel is defined in its own frame:** an exact degree-4 profile across the strip (the authored (1 - t^2)^2), its position by inset laws measured in y.
- **Decision 4 approved ("Yeah."): strips are bounded** at the channel's support plus a margin, with the bottom cut crosswise there (C2, T-vertices), not run to the tips.
- **Decision 5 approved ("Yes."): one face per channel,** plus a face for each flat between channels (not one face per group).
- **Decision 6 approved ("Yes."): plan edits of channels (inset, width, pitch, count) rebuild the base in a worker,** labelled as plan edits. Depth and fade edits stay local and exact. This is also the answer to call 2 of the conversion plan for channels.
- **New requirement from the owner (typed, 2026-12-18, while decision 7 was being asked):** channels must be able to be dragged beyond the ends of the board, so the channel leaves the board with a clean cut as if boolean-subtracted. This matches how shapers cut channels: they often start near the front, fade in slowly, and run deep with sharp cuts out of the tail. Consequences recorded for the design (not yet decided, owner to confirm): (a) decision 4 (bounded strips) is amended at the exit end: a strip is bounded at its fade-in end but runs to the board's edge at its exit end, at full depth, with no fade; (b) decision 7's recommendation to refuse channels that exit through the tail edge is withdrawn: tail-edge exits are in scope; crossing channels and channels reaching the foot stay refused; (c) the stored depth law may extend beyond the board end (the part past the end is clipped by the board), so dragging a handle past the tail is a plain edit of the record; (d) the exit cut at the tail edge (how the bottom's end edge, the tail edge face and the rail ring meet the groove) needs a written design before any code.
- **Amendments to decisions 4 and 7 confirmed ("Yes to 4 and 7.", typed, 2026-12-19):** a strip is bounded at its fade-in end and runs to the board's edge at its exit end, at full depth, with no fade; decision 7 is approved in the amended form: channels that cross each other or reach the foot are refused (reported by name at conversion), channels exiting through the tail edge are in scope. The exit-cut design (bottom end edge, tail edge face and rail ring meeting the groove) is still unwritten.
- **Decision 8 approved ("Yes, pause it and run P0 and P1", typed, 2026-12-19): the refined-W route of decisions-2 is paused (kept, not deleted); P0 and P1 run first.** The tail exit-cut note was not part of this answer and has not been started.
- All eight decisions are now answered.
- **Requirement restated by the owner (typed, 2026-12-19, with a photo of a shaped fish bottom):** channels must continue all the way to the outline of the board. In the photo the channels run out through the tail edge, and the shorter concave grooves near the rail run out through the rail outline. Consequence for the design: the exit is not only a tail-edge case. A strip must be able to leave through any part of the outline (tail edge, rail, notch walls) at full depth with a clean cut, and the stored depth law and lip insets extend past the outline and are clipped by the board. P1 (plan map) must therefore be tested with lip lines that cross the outline obliquely, not only at the tail end. The exit-cut design note covers all outline exits.

## 10. Results: P0, P1 (2026-12-19)

Tags: **M** measured (file and command given), **A** argued. Code: `test-support/channel-patch.ts` (cut, elevate, add row 2, the column rule `columnE`), `channel-patch.test.ts` (P0, ungated, 8 s), `channel-plan.ts` (the map E with lip rows), `channel-plan-scan.ts`, and part `channel-plan` of `convert-features.measure.test.ts` (`COMPILE_STUDY=1 CLEAN_SOURCE=native CONVERT_FEATURES=1 CONVERT_PART=channel-plan`). Predictions and falsifiers are in the two test headers, written before the first run. Budgets unchanged; flag-off hash `9da3f921...ce93` reproduced (M).

**P0: passed, every clause (M).** Five plans (straight and curved outline, one and two channels, flat and tilted parent). Miss against a(x) f(t) at most 4.6e-14 of D (limit 1e-12; I predicted 1e-14, 4x low); cut leaves the parent unchanged to 4.3e-14 cm and neighbouring faces share boundary controls bit for bit; lips are exact translates of the outline (2.6e-14 cm); angle across a lip at most 4.4e-13 degrees (limit 1e-9); curvature step is a(x) J to 7.3e-14 J, and 0 where a = 0; shift delta at most 8.2e-14 cm; volume of a strip's term equals -D b (16/15) integral(a) to 1.7e-15 relative; criterion at zone 0: |c - c_ref| at most 1.7e-10 /cm and 2.2e-11 degrees; the oracle sees a control moved by 1e-6 (6.7e-7) and a law shifted one column (0.44). The exactness claims of sections 3 and 5 hold in floating point.

**P1: tripped, clause 2 (M).** The lip's distance off d_k reaches **2.204e-3 cm against 1e-3** (the same for all four lips, which are parallel). Median 3.7e-5, p95 7.7e-4; signed error at x 90 +3.8e-4, x 100 -2.0e-4, x 140 +1.8e-4, x 150 -1.4e-3, max at x 148.8. Cause (A, from M): the 1-D fit of the law e_1 = d_1 - gap(u) onto U (fit miss 3.5e-3 over the whole domain), that is failure mode 4 of section 5 now for the lip law; U spans are 2.9 cm there against 5 to 6 cm in the middle. It does not depend on w_1, the slope or the outboard band, because the band is built after the law. The narrow-band rule is not a cause: the plus half's gap is 1.1 to 1.9 cm (smallest first band control 0.764 cm), and the note's 0.66 band is on the minus side, so **a pass of the other clauses does not clear failure mode 1 at its tightest.** Not tried: refining U in the strip zone (exact), or fitting the law with more samples near x 145 to 150.

The other clauses held (M): E's rows monotone in all 38 sigma > 0 columns (smallest step 0.066 cm); det J > 0 at 1,292,328 samples outside the corner zones, 0 at or below 0, today's map the same; where sigma = 0 (43 of 81 columns) 0 control components differ from today's refined net, and evaluations match today's unrefined plan to 1.4e-13 cm; 5 W spans between the foot and lip 1; d linear in s on strips, flats and the whole group to 1.4e-14 cm; fold scan 0 outside the corner zones. Findings: (1) today's W has knots at 0.0389 and 0.05 from the ring's end stretches, so the note's "lips at natural w" would give multi-span strips; the band was put in the knot-free interval (0.05, 0.10) with a constant slope of 50 cm per unit w (today's 2 y_f is 43), the plan is 81 x 59 controls; (2) the cost is the outboard rows: with the first band control as small as 0.76 cm the rows at w 0.0125 and 0.025 sit 0.200 and 0.399 cm from the foot at the narrowest column, half of today's (0.395, 0.791), so the tie rows' room shrinks (reported, not a clause); (3) sigma has 8 transition columns between 40 and 55 and between 160 and 168.

**Extra named condition, oblique exit through the rail (owner requirement, 2026-12-19): the plan map does not stay fold-free (M).** Lips on a line meeting the outline at 15 degrees (d_1 = 3 - tan 15 rho(x - 100)). Predicted trip: yes (A), but I put it at x 105 to 107. Measured: the first band control turns non-positive where e_1 < 0.351 cm (x 102.80); E's rows are non-monotone in 105 steps (first at x 103.6, steps to -3.9 cm); det J <= 0 at 35,251 samples outside the corners, first at x 102.92; fold scan 2,978 plan-wrong samples in the body; the lip reaches the foot (e_1 = 0) at x 104.25 and the outline at x 111.15. So the map folds 1.45 cm of x (0.35 cm of foot distance) before the lip reaches the foot, and it cannot continue the lip into the ring at all. This conflicts with decision 7 and section 5 (channels that reach the foot are refused) and with the owner's requirement; no fix was tried. Exactness before the fold: lip distance error 4.4e-3 cm at x 97 (the law's bend near x 100 is also U-bound).

**What the tail exit and the oblique rail exit will need from the plan map (A, not built).** (a) The lip rows and E must continue past the foot into the ring, so the ring's rail ring, not the fill, has to carry the channel there: E is defined on the fill only. (b) sigma must stay 1 where the tail blend alpha is not 0, which breaks section 4's "sigma = 0 wherever alpha or beta is non-zero", so the end column C_tail(w) must itself cross every lip at its w_k: the end stretch's knots and the lip rows laid out together, and "today's map where sigma = 0" no longer covers the tail. (c) A lip that reaches the foot at an angle needs the outboard band to close to zero width, which a row of constant w cannot do (E_w would be 0 or negative at the foot); the rows would have to end on the foot or the outboard face be trimmed, which is a new note for the owner.
