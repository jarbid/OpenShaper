# Channel exits: grooves that run out through the outline (design note, 2026-12-19)

Status: a formulation written before any code, under "Changing kernel math". Nothing here is built or run. Tags: **M** measured or read from a file (path given), **A** argued here, **P** proposal. Every number not tagged M is proposed. Lengths in cm. Budgets unchanged and none added: `CLEAN_BUDGET`, `CONVERSION_BUDGET`, `FEATURE_GATE`, `CHANNEL_CRITERION` (`packages/board2/src/study/test-support/clean-budget.ts`). It extends `convert-channel-patch.md` (the channel note: lip rows, the inset field E(u, w), the exact degree-4 strip) and answers the owner's requirement recorded in its section 9: channels run out through any part of the outline at full depth, with a clean cut. Read with `clean-ends.md` 3, 8.1, `clean-ends-spec.md`, `convert-decisions-1.md` (B, C), `one-model-plan.md` 11.4 and `bottom-features-authoring.md`.

## 0. The idea in plain words

1. The bottom face stops at the tuck foot. The rail ring carries the board from there to the outline. So an exit has two parts: the channel strip runs at full depth to the bottom's edge, and a short piece of the ring, cut out between the two lips, carries the groove over the tuck and out through the outline (A).
2. A lip is a row of the bottom's grid, and a row can only end on the bottom's end edge. So every exit point must lie on that end edge. Tail edges, corner fillets, notch walls and a round tail behind its 45-degree point already do. A rail exit needs the bottom's corner moved forward of it (A).
3. On the ring the two lips continue as two ring columns, cut exactly. The groove there is the same exact quartic times a law up the rail section. Nothing is fitted and nothing is trimmed (A).
4. The groove meets the ring smoothly only if the ring's columns run along the groove in plan. On a square tail edge they already do. For an oblique exit the lower rail's columns are turned to the groove's direction inside the exit (P).
5. The exit edge is the tuck-foot seam inside the exit, raised into the groove. It keeps that seam's crease-angle law, so a hard tail edge stays hard. A shaper can add a cut angle that is zero at the lips (P).
6. The cheapest kills are E0, an analytic box tail, and E1/E2, the plan map with lips run through the end blend and, for rail exits, a moved corner (section 8).

## 1. Facts that set the design

- **The bottom ends at the tuck foot, not the outline** (M, `clean-fills.ts` header; `clean-ends.md` 3.2). Its rows w = 0 and 1 are the ring's tuck-foot row (v = 3). Its end columns u = sT and sN are the ring's tail and nose stretches' feet, between the corners at the outline's 45-degree points. W is built from those stretches' knots mapped affinely, so the end column is shared control by control. **So no bottom face can have the outline as its edge.** The brief's "end edge is the outline" cannot hold; the end edge is the tuck foot, and the ring reaches the outline (A).
- **The ring** (M, `clean-ends.md` 3.1, `clean-ends.ts`). t runs round the loop on K; v runs over [1, 3]: deck foot 1, apex (the outline) 2 with a triple knot, tuck foot 3. Columns lie in the plane of the outline normal n and e_z. Faces are cut by `splitSurface` at the loop's joints: rail, corner or wing-tip fillet, tail edge or notch wall (kind 1), crotch, nose. Each face spans all of v.
- **Notches** (M, decisions-1 C4): the notch is the fill's own untrimmed u = sT edge (walls and crotch). That route stopped at S2 redo (volume) and S3/S4 were not run. Notch exits inherit that state.
- **Tuck widths where grooves leave** (M): tuck 0.050 at the Shortboard and Funboard tails (`clean-ends.md` 1, 10.1); 0.388 on the fish and swallow notch walls. Channel depth is 0.3 (`asymmetric`). So the groove is six times deeper than a hard tail's tuck band and passes the apex (A).
- **Thickness near the ends** (M, `clean-ends.md` 0): fish wing ridge 4.23 mm at 0.1 cm from the end and 6.36 at 0.5; Shortboard 10.13 at 0.1.
- **No fixture has an exiting channel or a square tail edge** (M). The tails are round, pin (`asymmetric`: its plus outline starts at (0, 0), `smooth: false`) or notched. The R1 board's channels (lips at insets 3.0 to 5.0, depth 0 at x 70, 0.3 from 100 to 130, 0 at 150) never exit as stored. Continued aft at constant inset they cross the stringer and their own mirrors, which is refused. Continued straight in plan (2.2) they leave through the pin tail's converging rail at a shallow angle (A). So that board tests rail exits only.
- **Not built yet** (M): the channel note's P0 and P1 (no `channel-patch.ts`) and the crease tie of `one-model-plan.md` 11.4 (labs 1 and 2).
- **`endThickness` (0.03) is a deviation from today's thickness, not a minimum wall.** No minimum-wall entry exists (M, `clean-budget.ts`), and none is added here.

## 2. Formulation

### 2.1 In plan: where a lip may end (question 1)

- **Rule.** A face's edges are iso-lines. Lips are W rows (channel note 3), and W rows meet only the end columns. The side foot (w = 0) is itself a W row, so a lip cannot cross it. Forcing it pinches the outboard band to zero, and det J = 0 along a line. That is "reaching the foot", and it is refused (decision 7) (A).
- **The exit point** X_k is where the record's lip (its inset law, stored past the outline) meets the tuck foot. It is a 1-D root on the foot, found at plan-edit time in the worker, like the lip laws. It is plan data, not a fit.
- **Compatibility (Gordon).** Row w_k must land on X_k: C_tail(w_k) = X_k. Since W and t are affine on the end stretch, set w_k := A(t_k), with t_k the ring parameter of X_k. In the body the rows are free: E takes e_k at whatever w_k is.
- **The map, reformulated (P).** The channel note sets σ = 0 wherever the end blend α is non-zero. For an exiting channel, σ stays 1 down to sT on its lip rows and on the rows between them, so E stays linear on each strip interval:
  `P = Body_E + α(u)[C_tail(w) - Body_E(sT, w)] + β(u)[C_nose(w) - Body_E(sN, w)]`.
  On row w_k this is `Body_E(u, w_k) + α(u)(X_k - Body_E(sT, w_k))`. Body_E(sT, w_k) lies on the lip, so the blend slides each point along the chord to X_k. A straight lip is held exactly. A curved lip is off by its sagitta over the slide, which is reported for converted boards (A). For new channels the map is the definition (bottom-features decision 2).
- **Width at the exit.** It is |X_b - X_a| along the foot, exactly. Inside the blend the profile is read in the parameter s, and "distance in y at fixed x" is no longer exact. That deviation is reported against `FEATURE_GATE` (A).
- **Regularity at X_k.** det J = |P_u x P_w| is proportional to sin θ_k, where θ_k is the angle at which the lip crosses the foot. Shallow crossings bunch the rows. E1 prints the smallest θ that stays fold-free, and anything below it is refused. No angle is set here.
- **Rail exits: move the corner (P).** When X_k lies on the side foot ahead of the corner, that side's corner moves forward to a point Q on the foot, ahead of the foremost X by at least `cornerZone` plus one blend length (proposed). The end column then runs from Q round the tail to the other corner.
  - Outboard band: rows [0, w_a] end on the foot segment from Q to X_a, so they are spread along it, not pinched. The band has a 180-degree corner at Q, like today's corners, and a corner of angle θ_a at X_a (A).
  - Risk: a plain Coons map with corners on a straight foot folded (M, `clean-ends.md` 3.2: 2,114 samples). The lip rows may hold it; that is unknown, so E2 tests it.
  - Alternative, not recommended: a local 4-sided exit face (lip a, foot segment, lip b, a crosswise cut). It leaves a 3-sided outboard wedge that needs its own layout.
  - Fallback: refuse rail exits.

### 2.2 The strip's exit end

- **The face.** The strip is [u_s, sT] x [w_a, w_b]: bounded at its fade-in end (decision 4 as amended), with its end edge on the end column. That edge is an iso-line, untrimmed.
- **Depth law past the outline (question 4).** a(u) is the record's law on the bottom's u, stored with controls past sT (P: U's last span repeated). The face uses its restriction to u ≤ sT, cut exactly by inserting sT to multiplicity 3: that is the "clip".
  - Dragging a key past the edge edits stored controls. At most 3 of them reach the board (local support), so the edit stays local and exact.
  - Lip laws past the outline are stored the same way. Only X_k reads them.
- **How a lip extends past its support (P; decision 9).** It continues straight in plan along its tangent at the support's end (for an axial lip, at constant y). Its inset O_y - y_k then falls through zero where the outline converges, and the crossing with the foot is X_k. A drag past the tail in tier 1 does this. The alternative, constant inset, follows the outline and can exit only through an end edge wider than d_k; on a pin or narrow tail it crosses the stringer (refused).
- **Full depth, no fade.** a'(sT) = a''(sT) = 0, which holds exactly when the three controls at the clip are equal (A). The term's slope across the end edge is then a p'(s) ∇s alone (section 2.4).
- **A law still sloped at the edge** (a fade dragged half past it) shows as "not at full depth". It is refused at conversion and flagged in the editor, never clamped (decision 5).

### 2.3 The ring's exit window (question 2)

- **Cut.** Insert t_a and t_b to multiplicity 3 and split with `splitSurface`, which is exact. The window is the middle piece.
  - Elevate the window to degree 4 in t, which is exact.
  - The strip's end column is degree 4 on [w_a, w_b], with W and t affine, so the two share controls (A).
- **Term.** `R_win(t, v) = R(t, v) + a(sT) p(s(t)) ψ(v) e_z`, with s = (t - t_a)/(t_b - t_a).
  - p is the channel quartic, controls [0, 0, -8D/3, 0, 0] over one span. If a ring cut (a fillet joint) falls inside the window, its knot is kept: p is a polynomial, so it lies exactly in every spline space of degree 4 (A).
  - ψ(v) is a cubic B-spline on the ring's v knots. It is 1 on [2, 3] (tuck sheet and apex) and falls by a C2 step to 0 at a designed row v_e in (1, 2) on the deck sheet. ψ = 0 near v = 1, so the deck foot and the deck fill are untouched.
  - The product is an exact tensor product (A). A depth edit rewrites one row of window controls together with the strip's middle row.
- **What it looks like.**
  - The groove runs over the tuck band and out through the outline at full depth: the apex row rises by a p. It then dies out up the upper rail by v_e.
  - The outline in plan is unchanged.
- **Against the boolean (the owner's picture).**
  - Where the window's sheet is a vertical wall over [v_e, 3] (x and y constant along each column), a vertical term only moves points along the wall. The faces are then the boolean's surface as a point set (A; E0 checks it).
  - On a soft rail the floor follows the tuck's upturn instead of running flat, and the upper rail is compressed rather than cut. The deviation from a literal boolean is at most a p (A). It is reported, never gated: the boolean is the look and the construction is the definition.
  - A literal boolean needs the intersection curve as an edge, which is a trim and is excluded.
- **Rejected alternative.** Cut each stored column at the root where it meets the floor, and subdivide. The cut becomes an iso-row of a rebuilt face, closer to the boolean on soft rails. But it is exact only at the columns, needs a root per column per edit, and rebuilds the face instead of adding a term.

### 2.4 G1 at the foot, and oblique exits (skew)

- **The condition.** Take the term's slope across the foot along the ring column's plan direction m. On the strip side it is a p'(s)(∇s · m), with a' = 0. On the ring side it is a p ψ'(3) = 0. So the term keeps G1 exactly when ∇s · m = 0: when m is parallel to the strip's rows where they reach the foot (A).
- **Square tail edge with axial channels.** m = n runs along the rows: the condition holds. E1 checks the rows' arrival angle.
- **Everywhere else** (round tails off centre, fillets, notch walls, rails) the mismatch slope is a |p'| |∇s| cos θ. That is up to 1.15 cos θ for D 0.3 and b 0.4 (A: max |f_y| = 8D/(3√3 b)), which is tens of degrees. Collocation cannot remove it: it is systematic, not an interpolation error. It must be removed by construction.
- **Skew (P).** In a window and across its channel group, the ring's tuck-sheet columns (v in [2, 3]) run in the plane of m and e_z, with m the rows' arrival direction. The deck sheet keeps n.
  - The apex tangent is vertical on both sheets, so the apex ties hold (A).
  - The rail section along m is the normal section stretched by 1/(m · n) in plan. That is exact for a constant section (A); for varying laws the error is proportional to the law's gradient times τ tan φ, reported.
  - Outside the window m returns to n by a C2 law over at least 3 K spans (proposed). Column segments must not cross: a plan fold scan of the tuck sheet.
  - The tuck-foot row moves to the skewed foot points, and the fill's end column follows. That is a plan rebuild in the worker, as for every channel layout edit (decision 6).
- **Fallback.** Bend the lip rows to arrive along n, with a tangent-prescribed end blend. The groove then curves toward the outline normal near the exit, which changes the look.

### 2.5 The exit edge and its crease law

- **The edge.** The exit edge is the foot seam inside the window, where the strip's end column equals the window's foot row.
  - The base edge's heights come from where they come today: the ring's foot row, shared.
  - The term a(sT) p is computed once and written into both faces. So G0 is bitwise identity (A).
- **Crease (P).** The seam carries the crease-angle law of `one-model-plan.md` 11.4.
  - Default: the base seam's own law. A hard tail edge stays hard and now follows the groove up; a soft rail exit stays smooth.
  - Option "cut": an added angle θ_c(t) that is zero at the lips, as the boolean's cut edge meets the lips tangentially, with its own fade.
  - It needs the crease tie, which is unbuilt (lab 2).
- **Ring columns t_a and t_b** are C1, with a curvature step a ψ(v) J_t (J in t units), like the lips on the bottom. Above v_e they are C2.

## 3. Continuity class and special places

| Join                                 | Class                                                                                                                                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Strip interior, window interior      | C2 (simple knots); degree (3, 4) and (4, 3)                                                                                                           |
| Strip lips (rows w_a, w_b)           | C1 exact, curvature step a J (channel note)                                                                                                           |
| Strip end column to window foot row  | G0 bitwise; G1 = the base tie (collocated, gated at `g1Degrees` outside `cornerZone`) plus the term, exact under 2.4; G2 not claimed; or a crease law |
| Window sides (ring columns t_a, t_b) | C1 exact, step a ψ J_t; C2 where ψ = 0                                                                                                                |
| Window to deck fill (v = 1)          | as the base (ψ = 0 there)                                                                                                                             |
| ψ fade on the deck sheet; skew law m | C2                                                                                                                                                    |

- **Nose.** Exits there are refused in v1. The construction applies by symmetry but is untested.
- **Tail.** Section 4.
- **Stringer.** A channel centred on the stringer exits through the tail-centre mirror column (round or square tail) or through the crotch fillet (notched tail). The even profile keeps the mirror. m = n is axial there, so there is no skew.
- **Apex.** It rises by a p. The outline in plan is unchanged. The ties hold, since the term is constant through the rows next to the apex.

## 4. Exits by place (questions 2 and 3)

| Exit through                          | Crossing                               | Columns    | The new risk                                                                                       |
| ------------------------------------- | -------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------- |
| Square tail edge (kind-1 piece)       | about 90 degrees                       | n, no skew | none beyond E0; no fixture has one                                                                 |
| Round tail behind the 45-degree point | oblique away from the centre           | skewed     | skew transition between adjacent groups                                                            |
| Corner or wing-tip fillet             | oblique; the window may straddle a cut | skewed     | the window straddling a joint is allowed (2.3); convex arc: columns diverge, no crossing           |
| Rail ahead of the corner              | shallow                                | skewed     | corner move (E2); 1/(m · n) stretches the band, e.g. tuck 0.3 at 15 degrees spans 1.16 along m (A) |
| Notch wall (fish, swallow)            | the wall's angle to the lips           | skewed     | rides on the notch-own route; tuck 0.388, stretched by 1/(m · n)                                   |
| Crotch fillet (concave, radius 0.2)   | -                                      | n          | stringer-centred channels only; others refused in v1                                               |

## 5. Flats, the outboard band, the tuck and the rail zone (question 5)

- **Flats.** Each flat between two channels ends on the end column between X_b of one and X_a of the next. It carries no term, and its end edge ties to the ring piece between the windows exactly as the base does. A group with parallel lips has one m across the group, so the ring between its windows is skewed with no rotation (A).
- **Outboard band at a rail exit.** See 2.1: rows spread along Q to X_a. The channel note's "3 W spans between foot and lip 1" is read at every column except the end column itself.
- **Rail laws** (band, tuck, apex, hardness) are read unchanged. The term is added after them. Today's tail hard edge (a law on the foot seam) carries through the window.
- **The vee's tuck lift** (Psi) is unbuilt. A window overlapping the vee's lifted zone is refused in v1.
- **Depth into the rail.** At a hard tail (tuck 0.05) a 0.3 groove goes up through the apex into the wall, so the deck sheet carries the fade. Each window column must stay monotone in z from the tuck foot to v_e (the sign of z_v + a p ψ' never flips). That is checked, and the exit is refused if it fails.

## 6. Edge cases (question 6)

1. **A lip at a ring cut** (fillet joint): if they coincide exactly, the window's side is the cut, one edge and no new face. If they are less than one K span apart, the sliver is refused by the channel's name (P). Snapping would move the design.
2. **A crossing inside `cornerZone` of a fill corner** (det J = 0) is refused (P). A moved corner Q is placed so that this never happens.
3. **Two adjacent exits.** A flat narrower than one K span at the foot is refused. Different m across a short gap may cross skewed columns: the fold scan reads it, and the exit is refused if it folds.
4. **A notched tail.** Lips land on the walls; a window may straddle the wall and the wing-tip fillet. The crotch is limited to stringer-centred channels.
5. **Thickness at the exit: checked, not clamped.**
   - By construction the remaining thickness in the window is the deck less the raised floor, read exactly.
   - Through-cut check: each window column stays monotone and below the deck foot. The convex hull of its z controls is a sufficient exact test.
   - The thinnest wall is printed per exit. On the fish wing a 0.3 groove leaves about 4.23 - 3.0 = 1.2 mm at 0.1 cm in (A from M).
   - Outside the windows the terms are zero, so today's `endThickness` rows read as before (A).
   - A minimum wall would be a new budget: decision 6.
6. **A lip whose straight continuation (2.2) runs outside the outline**: its inset turns negative after X_k, and the part past the outline is record only. A lip that meets its mirror or another lip before reaching the foot is a crossing, refused by name.

## 7. The B-rep for OpenCascade (question 7, rung P5)

- **Every edge is an iso-line**, so pcurves are exact and nothing is projected. Own corners and T-vertices are legal and build (M, decisions-1 S0 and S2, `notch-own-brep.ts` segment sides).
- **Increments** for a group of n channels exiting through one ring face, with one crosswise cut at the fade-in: faces +4n+1, edges +10n+3, vertices +6n+2, so Euler is unchanged (A).
  - Faces: the bottom aft of the cut splits into 2n+1, and the ring face into 2n+1.
  - Vertices: 2 T-vertices on the side seams, 2n on the cut, 2n on the end column, and 2n on the deck foot (T-vertices on the deck fill's edge).
- **Prediction for a squash with two channels a side, all four through the tail edge face.** The base has 8 faces, 22 edges and 16 vertices (deck, bottom, rail ±, corner ±, tail edge, nose; 6 ring cuts; tail fill corners inside the fillets). With the channels it has 25 faces, 65 edges and 42 vertices (A). For the built board, E6 prints the base counts first.
- **Degree mismatch.** The window is degree 4 in t, while the deck fill's foot edge is degree 3. The curve is identical after exact elevation, so G0 is identity after elevating the deck's segment (A). The STEP edge carries one 3D curve.

## 8. Build list for a Sonnet agent, falsifier first (question 8)

Rules as in the channel note 7:

- predictions and falsifiers go in the test header before the first run;
- study code only, off by default, with the flag-off hash `9da3f921...ce93` unchanged;
- no budget edits; stop at the first trip.

Prerequisite: channel P0 (and P1 before E1).

| Rung                                    | What                                                                                                                                                                                                                                                                                                                                                  | Prediction; stop if                                                                                                                                                                                                                                                                                                                           | Gate, test                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| E0 box-tail oracle (pure, under 1 s)    | Flat bottom z = 0; a vertical wall as the ring sheet (x = 0, then a raked wall at angle φ with skewed columns along x); an axial channel, a(u) flat at the exit; strip to sT, window term                                                                                                                                                             | G0 not `===`; window points off the wall plane by over 1e-12; exit edge not z = a p(s(y)) to 1e-12; lip C1 off by over 1e-9 or step not a J to 1e-9; volume not box less D b (16/15) ∫a to 1e-12 relative; term G1 at the foot with skew over 1e-9 degrees; without skew, the angle not atan(a \|p'\| \|∇s\| cos θ) to 1e-9 (shows the cause) | stricter than every budget; new `channel-exit.ts`, `channel-exit.test.ts` |
| E1 plan map, end exits (likeliest kill) | The Shortboard (mirror, round tail, fill corner at y 5.67, M `clean-ends.md` 3.3) with a synthetic axial pair of the R1 shape (width 0.8, pitch 1.2, depth 0.3) at y 2.0 to 4.0, faded in at x 150 to 130, flat aft, lips continued at constant y: oblique exits through the round tail behind the 45-degree point, with skew; σ to sT; w_k := A(t_k) | det J ≤ 0 outside the corners; E rows not monotone in w; \|P(sT, w_k) - X_k\| over 1e-9; the map not bit-identical where no exit row runs; skewed column segments cross; smallest θ_k and the rows' arrival angles printed                                                                                                                    | fold scan 0; part `channel-exit-plan`                                     |
| E2 rail exits                           | The R1 board (`mirrorPlusOf` asymmetric) with two record edits: depth faded in at the nose end (x 150 to 130) then flat 0.3 aft past the exit; lips continued at constant y. Step 0 prints each X_k. Corner moved to Q, ahead of the foremost X by `cornerZone` plus one blend length; skewed tuck sheet                                              | det J ≤ 0 outside the corners and Q; the outboard band pinches; skewed column segments cross (plan fold scan of the tuck sheet)                                                                                                                                                                                                               | fold scan 0; same part                                                    |
| E3 heights and the window               | E1's board, then E2's if it passed: base on the new plan (as channel P2), strip to sT, window term                                                                                                                                                                                                                                                    | base over `CONVERSION_BUDGET`; window G0 not `===`; foot G1 worse than the base seam's by over 1e-9 degrees outside `cornerZone`; ring side columns not C1 to 1e-9; strip over `FEATURE_GATE`; a through-cut; thinnest wall and deviation from a sampled boolean printed, not gated                                                           | the three budgets; part `channel-exit`                                    |
| E4 refusals                             | Built cases: lip at a ring cut ± ε, inside `cornerZone`, sloped law at the clip, a deep groove on a thin wing                                                                                                                                                                                                                                         | a refusal does not fire or names the wrong feature; a valid case refused; any clamp (code read)                                                                                                                                                                                                                                               | same part                                                                 |
| E5 edits                                | Depth drag at the exit; a key dragged past the end; an inset drag (plan edit, worker)                                                                                                                                                                                                                                                                 | a depth edit over 1 ms or not local (strip middle row plus window row only); any gate trips after an edit; inset rebuild time printed                                                                                                                                                                                                         | as E3                                                                     |
| E6 solid                                | The E3 board into OpenCascade with segment sides                                                                                                                                                                                                                                                                                                      | counts not as section 7 predicts from the printed base; not one valid solid; volume against the mesh oracle outside its bound (S2 redo's method)                                                                                                                                                                                              | a new `.occt.test.ts`                                                     |
| E7 (after lab 2)                        | The crease law on the exit edge                                                                                                                                                                                                                                                                                                                       | angle off the law by over `g1Degrees` between the columns                                                                                                                                                                                                                                                                                     | lab 2's gate                                                              |

E0 proves the exactness claims and shows why skew is needed. E1 and E2 are the cheapest rungs that can kill the design.

## 9. Owner decisions (each with my recommendation) and open risks

1. **The exit's form.** The strip runs to the bottom's edge, and a ring window carries the groove out through the outline, as an exact term. The boolean is the look, not the definition. _Recommend yes._
2. **Rail exits.** Move the bottom's corner forward of the exit, gated by E2; refuse rail exits if E2 folds. _Recommend yes._
3. **Oblique exits.** Skew the lower rail's columns along the groove, which keeps the groove straight in plan, rather than bending the groove square to the outline. _Recommend skew, with bending as the fallback._
4. **The exit edge.** It is the tuck-foot seam inside the window and keeps that seam's crease law, with an optional added cut angle that is zero at the lips (needs lab 2). _Recommend yes._
5. **"Full depth" means the law is flat at the clip.** A law still sloped at the edge is refused by name, not continued over the tuck. _Recommend yes for v1._
6. **Minimum wall at an exit.** No budget exists; one would be new and yours. _Recommend printing only until you set one._
7. **Refusals, by name.** A crossing within one K span of a ring cut; inside `cornerZone`; at the crotch unless stringer-centred; at the nose; below E1's fold-free angle; overlapping the vee's lift. _Recommend yes._
8. **Order.** Channel P0, then E0, E1 (Shortboard, end-column exits) and E2 (R1 board, rail exits) before any editor work. _Recommend yes._
9. **How a lip extends past its support.** Straight in plan along its end tangent (so a groove leaves a converging rail obliquely, as in your fish photo), not at constant inset (which follows the outline and crosses the stringer on a narrow tail). _Recommend straight._

**Open risks (A).**

- Notch exits ride on the notch-own route, which stopped at S2 redo. So the photo's own case, fish notch-wall exits, is reached by no rung until that route resumes.
- The crease tie is unbuilt, so E7 and the "cut" option wait.
- The corner move may fold, as the plain Coons map did.
- On soft rails the exit does not look like a boolean: the floor follows the tuck and the upper rail is compressed. The owner should see E3's picture before approving the look.
- Shallow exits stretch the skewed tuck band by 1/(m · n).
- A curved lip in the end blend deviates by its sagitta on converted boards.
- Skewing changes the base ring near the windows. That is reported against `CONVERSION_BUDGET`.
- Degree-4 windows meet degree-3 faces at T-vertices.
