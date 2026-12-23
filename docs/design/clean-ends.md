# Clean ends: the tail edge, the fillets and the nose as faces of their own

Design note, 2026-12-06, `experiment/nurbs-overhaul`. Written against `37aea02` and adopted at `cef70ca`, which adds the owner's decisions on the tails to `one-model-plan.md`. Formulation only: no code is changed by this note. The numbers come from a throwaway test (not committed) that read `nativeSource`, `sectionOf`, `runNative` and today's loop (`buildLoop`, `lawsFromKeys`). **M** means measured, **A** means argued or assumed, **D** means taken from a document. Lengths are in cm unless stated.

**Corrections made when adopting it (2026-12-06):** (1) the Shortboard is a round tail, not a squash tail (section 0); (2) the wing-tip band comes from today's local-feature limit, not 0.6 of the radius (section 3.1); (3) the notched fill's tail zone holds the authored contour rows, it is not a free fair (section 3.2); (4) stage 1a runs on all three boards (section 5).

## For the shaper (one paragraph)

The deck and the bottom run at their full authored thickness out to a narrow band at the edge, and the rail's own section is swept round the whole outline, so the tail edge, the wing tips and the nose keep the thickness today's board has: no wedge. The rail, the corner fillets, the tail edge or notch walls and the nose fillet are pieces of one strip cut at the outline's own corners, so they join smoothly (G2). The deck and the bottom are one face each (trimmed by the notch on a swallow or a fish) and meet the rail smoothly along the edge of the band; at eight points on the board the topology allows only a G1 meeting, where the deck is nearly flat. What it costs: it is more work than the cap was; a rail built with 1 mm blends at the tail may ripple, and a fallback is named; the notch edge is exact only to a tolerance. What is not as you might expect: a round-tailed board (the Shortboard) has no tail-edge or corner face, because its rail simply goes round the tail, which is how today's Patches look paints it.

## 0. Summary

**Recommendation: ring + fill, with the ring as the master.**

- **The ring.** One closed C2 strip around the whole outline loop, with the rail section in the plane square to the outline. It is cut into the shaper's faces at the loop's own piece and arc joints: rail ±, corner fillets, tail edge or notch walls, crotch fillet, nose fillet. Every ring-to-ring seam is therefore exactly G2.
- **The fills.** The deck and the bottom are one tensor sheet each. Each fill takes its boundary row and its first and second cross-derivative rows from the ring by λ ties. Inside, it passes through the authored contour lines exactly as the body net does today.
- **Notched tails.** The fills are those of the notch-filled board, trimmed by the ring's notch foot, which is the owner's decision.
- **What goes.** The cap, the cap seam across the deck, and the 22 cm apex-ratio cut.
- **Where the eight forced points go.** The topology forces eight special points. Here they sit at the fills' corners, on the foot loop, where the deck is nearly flat.
- **Cost of a first ring.** Reusing the existing net with a new `panelAt` rule (3.1).

**What the measurements say (M).**

| Ridge thickness (mm), x from the tail end              | 0.1                    | 0.5                | 1                  | 2                   | 3                   |
| ------------------------------------------------------ | ---------------------- | ------------------ | ------------------ | ------------------- | ------------------- |
| Shortboard: ring + fill definition / today / six faces | **10.13** / 10.2 / 3.3 | 10.59 / 10.6 / 6.7 | 11.17 / 11.2 / 9.1 | 12.32 / 12.3 / 12.0 | 13.47 / 13.5 / 13.9 |
| Fish wing: definition / today                          | 4.23 / 4.2             | 6.36 / 6.7         | 7.29 / 7.5         | 8.89 / 8.9          | 10.31 / 10.3        |
| Swallow wing: definition / today                       | (no board)             | 6.01 / 6.2         | 7.07 / 7.2         | 8.58 / 8.6          | 9.92 / 9.8          |

"Definition" is the thickness of the formulation itself, before any spline: the authored panels inside the feet, and the authored conic between each foot and the outline.

- **At the ridge, the formulation reproduces today's thick tail.** The Shortboard is within 0.07 mm. The wings are within 0.34 mm; the worst is the fish at 0.5 cm, and it comes from the native yield (wing-tip band 0.349, against at least 0.484 from today's local-feature limit). **Decision when adopting:** the ring's wing-tip band is taken from today's local-feature limit, not from 0.6 of the convex radius, gated on the feet staying regular (0 self-crossings); a design rule changes, no tolerance does (section 3.1). **This is not yet the acceptance bar.** The bar is at 1 mm in from the outline, and today's thickness there has not been read: that comparison is stage 1's gate. The definition's mean 0.25 mm in from the outline over the last 2 cm is 8.3 / 3.5 / 3.6 mm.
- **The deck's plan map is fold-free on all three boards.** It is a Coons map over the foot loop, with the fill corners at the 45° points, either plain or blended only within 3, 6 or 12 cm of each end. 0 folds on 226,651 samples over the whole fill and 160,801 per end. The least sin(angle) is 0.025 (Shortboard) and 0.146 (filled wings), read next to the corners, which are 180° by construction. _Caveat:_ the scan used piecewise-linear, arc-length boundaries, not the K and t parametrization of 3.2. Near a 180° corner the outcome depends on the speed ratio and the twist, so stage 1b must re-scan the real map.
- **Your point 4 is wrong in principle but right in practice.** A quad side may be concave, so one sheet with the V as a side can exist: the plain Coons map over the fish's V is fold-free (least sin 0.067). On the swallow it folds (42 samples; 1,488 in the last 2 %), and end-only blending folds on both. **The trim is the robust choice.**
- **The Shortboard is a round tail (resolved, not a question).** Its plan radius at the tail is at least 3.5 cm and it has no corner knot; today's loop labels the whole tail as rail and today's Patches look paints it as rail. Ring + fill gives it 5 faces (deck, bottom, rail ±, nose fillet) and no tail-edge or corner face: the rail goes round the tail. That follows from the owner's ask (today's Patches parts are the engine). The tail-edge and corner faces belong to boards whose outline has them (squash, pin, fish, swallow). The earlier tables in `clean-reduced.md` that call it a squash tail are corrected.

## 1. Facts (M)

**Today's loops.**

| Board      | Pieces              | What sits at the tail                                                                                                                                                      |
| ---------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shortboard | 4: kinds 1, 0, 0, 1 | One rail piece per side, nose to tail. The tail radius 0.6 is never applied: the two sides meet at the stringer with no turn. The greatest tail curvature is 0.284 per cm. |
| Fish       | 11 segments         | Wing-tip arc 0.60 cm; notch wall 13.1 cm (kind 1); crotch arc, concave, radius 0.2.                                                                                        |
| Swallow    | 11 segments         | Wing-tip arc 0.96 cm; notch wall 14.1 cm (kind 1); crotch arc, concave, radius 0.2.                                                                                        |

On the fish and the swallow there is no straight tail edge: the notch wall carries a full rail (authored band 1.035, tuck 0.388).

**Authored Shortboard keys** (band / tuck):

| x      | Band / tuck   | Notes                                                                               |
| ------ | ------------- | ----------------------------------------------------------------------------------- |
| ≤ 0.95 | 0.100 / 0.050 | Held flat to the tail; hardness and tuck shape 0.42 / 0.93, apex 0.76, wall 1.00 cm |
| 4.6    | 0.220 / 0.086 |                                                                                     |
| 22     | 0.807 / 0.250 |                                                                                     |

The brief's 0.03 / 0.014 are not authored.

**Feet.** The native deck and tuck feet do not cross themselves across either wing (0 self-crossings).

**K columns per half.**

| Board      | All of K | Tail stretch (beyond the 45° point) | Nose stretch |
| ---------- | -------- | ----------------------------------- | ------------ |
| Shortboard | 109      | 9                                   | 6            |
| Fish       | 156      | 38                                  | 6            |
| Swallow    | 160      | 41                                  | 6            |

A whole ring is about 2,000 to 3,000 control points.

**The section rule, standalone.** This is the body's rule on the rail ranges only: a cubic through the conic's lines at 0.25, 0.5 and 0.75, vertical at the apex, feet free.

- It never goes past the outline.
- It is 0.09 mm off the conic at mid-board and 0.15 to 0.18 mm off at the Shortboard's tail.
- It has **1 to 2 interior curvature sign changes at mid-board and 3 to 5 at the Shortboard's 1 mm tail blend.** These are ripples.
- _Indicative, setup unverified (A):_ holding the conic's lines while forcing G2 to the panel at the foot conflict, since the conic's foot curvature is of order 20 per cm at the Shortboard's tail. So G2 at the foot must be carried by the fill's last span, as the body's chain tie does now.

## 2. The options

**Why eight special points (D, clean-patches.md, section 1).** Untrimmed four-sided sheets on a closed board leave 8 quarter turns. In ring + fill they are the fills' corners: each fill's boundary there is the smooth foot, so its corner is a 180° corner.

**Why they should be milder than the cube layout's corners (A).** Those measured 1.2° to 5.7° at 0.01 cm. Here the two ties that conflict at a corner ask for the _same_ tangent plane: the panel's, which the ring leaves tangent to. So G1 at the point itself can be imposed exactly, and only a zone around it is approximate.

| Option                                                  | Deck runs to the tail edge as one face | What is fitted beyond 1-D laws                                                                        | Where the 8 points sit                          | Biggest risk                                                    |
| ------------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------- |
| **(i) Ring + fill**                                     | Yes                                    | The notch trim pcurve only                                                                            | The fill corners, at the 45° points on the foot | G1 in the corner zones; ring ripple or folds at thin sections   |
| (ii) Cap with authored rows                             | **No**: the cap seam crosses the deck  | Nothing, but the cap's interior is faired; making the foot a row collapses edges at the cap's corners | The cap corners                                 | The owner's layout is not met; the thickness depends on fairing |
| (iii-a) One chain net per end (fill, ring, fill)        | No                                     | The deck crescent is faired                                                                           | The crescent's zero-width ends                  | As (ii)                                                         |
| (iii-b) Body net with normal-plane columns past the cut | No                                     | Nothing                                                                                               | Columns converge on the medial axis             | Degenerate columns, folds                                       |
| (iii-c) Fills fitted to the panel over a Coons plan map | Yes                                    | **A 2-D fit of the loft**                                                                             | Fill corners                                    | Ruled out by "no lofting then fitting"                          |

Today's own answer, panels trimmed everywhere by the foot, is ruled out by "trim the notch only".

**Faces per tail type, with (i):**

| Tail               | Faces                       | Which                                                                                        |
| ------------------ | --------------------------- | -------------------------------------------------------------------------------------------- |
| Squash             | 8                           | deck, bottom, rail ±, corner ±, tail edge, nose fillet                                       |
| Round (Shortboard) | 5                           | deck, bottom, rail ± (the rail goes round the tail), nose fillet                             |
| Pin                | 6                           | deck, bottom, rail ±, tip fillet, nose fillet                                                |
| Fish, swallow      | 10                          | trimmed deck and bottom, rail ±, wing-tip fillet ±, notch wall ±, crotch fillet, nose fillet |
| Bat                | 10 plus 2 per extra tooth   | as fish, with more trim loops                                                                |
| Winger             | Corner fillets at each kink |                                                                                              |

## 3. The formulation

### 3.1 The ring R(t, v)

- **t, along the loop.** t runs round the whole loop on K, the existing knot vector. The minus half is the mirror of the plus half. At each stringer crossing a tip column mirrors, normal (−1, 0) at the nose and (+1, 0) at the tail or crotch, so C2 there follows by symmetry.
- **v, across.** v runs over [1, 3]: deck foot (1), apex (2), tuck foot (3).
- **Columns.** Column i is the body's `linePointsOf` rule in the plane of nᵢ and e_z, with nᵢ the control-polygon normal. So the ring is a B-spline on K by construction. Each column holds: the foot `(Oᵢ + bandᵢ nᵢ, zqdᵢ)`, the conic lines, the apex `(Oᵢ, zaᵢ)` (vertical), the tuck lines, and the tuck foot.
- **The skirt, the one new rule.** Each column is solved as a chain `[skirt_d | rail | tuck | skirt_b]`. A skirt is panel lines at `q + (1 − g) S n` on the authored panel, with S about one band. The skirt ranges are thrown away after the solve. The skirt gives the rail the panel-driven end behaviour it has in the body, all the way round, with no x-chord to degenerate at the tail.
- **Code.** This is `nativeSource` / `probeFrom` / `netOf` with a new `PanelAt`: the hook already receives `(qx, qy, nx, ny, g)`.
- **Apex.** The apex keeps its triple knot and per-column λ tie inside the rail face (G1 below 1e-10° in the body, D). The ratio-1 knot removal, which forced the 22 cm cut, is not used.
- **Width rule at corners (decided when adopting).** The ring takes a rail width at a convex corner from today's local-feature limit (the largest width whose foot does not meet the opposite edge), not from `NATIVE_RAIL.yield` (0.6 of the smoothed radius). It lives in its own constant beside `NATIVE_RAIL` (so the body route and its digests are unchanged) and is gated on the feet staying regular: 0 self-crossings of the deck and tuck feet on every board. If a board's feet cross, the share is lowered for that board by a rule, not clamped.
- **Your exact polynomial normal (point 3) is optional.** It is the fallback, at degree 5 with b̃ = a/|G′|, if the control-column foot misses the exact offset by more than `ringFoot` at the 0.6 cm wing tips.
- **Cut rule.** Cuts fall at the loop's segment joints: convex arc → corner fillet; kind-1 piece → tail edge (or notch wall); concave arc → crotch fillet; nose flat with its arcs → nose fillet; the rest → rail ±. The cuts are made by `splitSurface`, which is exact.
- **Ring cuts and fill corners are independent.** A fill edge may meet several ring faces: these are T-junction vertices.
- **Thin tail sections.** They are G2 with a tight but finite blend. Band and tuck are at least the authored 0.100 / 0.050, the wall is at least `wallMin`, and the yield caps b·κ at 0.6. Nothing in the definition stops the ripple measured in section 1. The remedies, in order:
  1. The skirt (to measure).
  2. Plan lab 1's section family: a convex rational control polygon per range (foot, a point on the deck tangent, near the shoulder, a point on the vertical, apex; the hardness as a weight). It has no inflection and stays inside the foot–shoulder–apex triangle by the variation-diminishing property, whatever the band. That fixes the cause, but it also replaces the body's rail, so it is the owner's call.

#### 3.1.1 How fast a rail may narrow (2026-12-23)

**What went wrong.** The limit was the local feature size `f(s)` smoothed over 0.35 cm of arc. A blunt corner's arc is short (0.5 cm of arc at 0.6 cm radius), and beside it `f` grows by up to 2.4 cm per cm of edge, so the average at the arc read 1.0 cm where the radius is 0.6. Two failures followed on boards whose rail is about 1 cm wide at the tail: a band wider than the radius, whose inner edge turns back on itself; and, with that cured alone, a band that opens from 0.4 to 1.0 cm in under 1 cm of edge, whose inner edge turns past straight across. Nine of the 90 tails swept were refused (diamonds, and the widest pin).

**The rule.** The limit is graded before it is smoothed:

    g(s) = min over q of ( f(q) + m |s - q| ),   |s - q| along the loop, m = 0.3
    limit = g smoothed by the same Gaussian, sigma = 0.35 cm
    width = soft minimum of the authored width and 0.72 limit

- **Continuity.** `g` is the greatest function nowhere above `f` that grows by at most `m` per cm, so it is continuous with kinks; the Gaussian then makes it smooth, as it did `f`. The width is as smooth as before.
- **At a corner.** Smoothing a cone adds at most `m sigma sqrt(2 / pi)` = 0.084 cm, so the limit at an arc of radius r is at most r + 0.084, and 0.72 of it is below r for every r above 0.22 cm. Before, no such bound held.
- **Beside a corner.** The width changes by at most 0.72 m = 0.22 cm per cm, so the inner edge turns at most atan(0.22) = 12 degrees from the outline to clear the corner.
- **At the nose, the tail and the stringer.** The loop is closed and `|s - q|` runs round it, so the limit is its own mirror image at both crossings on a mirrored board.
- **Assumptions.** `f` is right at the arc, and the arc is sampled (the loop is graded to its corners). The bound on the slope is for even steps; the loop's own steps cost a few hundredths of it.
- **Not a clamp.** Nothing is cut off after the fact: the rule is the largest width that clears the corner at the given grade.
- **Known limits.** A convex corner sharper than 0.22 cm has no guarantee. A wide rail starts to narrow further from a tight corner (a 1 cm band, 2.6 cm from a 0.6 cm corner).

**Measured.** Grades 0.2, 0.3 and 0.5 build the eight hardest tails; 0.7 folds two of them. At 0.3 all 90 tails build. The five gallery boards change by at most 0.3 cm³ of volume, and the band by at most 0.37 cm, within a few cm of the nose or tail. Diamonds still meet the rail at up to 0.13 degrees at the side corner (the target is 0.05), and deep notches at up to 0.7.

### 3.2 The fills D(u, w) (the bottom follows the same rules)

- **u, along the board.** u runs on K over [s_tail corner, s_nose corner]. w runs from foot+ through the stringer to foot−.
- **Knots in w.** The w-knots are the union of the ring's tail-stretch knots, its nose-stretch knots and the body chain's deck-range knots, all mapped affinely to [0, 1]. The ring's two end stretches are refined to that union, which is exact.
- **Rows.**
  - w = 0 and w = 1 are the ring's foot rows, with shared control points, so G0 is exact.
  - The next two rows come from the ties `D_w = −λ R_v` and `D_ww = λ² R_vv`, with one λ per side. Constant λ makes the cross-derivative rows exact multiples along the whole seam, which is exact G2 (D, clean-patches.md, section 2).
  - **Named fallback: per-column λ.** It gives G2 only at the columns and G1 within 0.05°, which is today's body. The only measured precedent is that constant λ folded the Shortboard's tuck: 124 to 271 flips (D). With the fill as slave, the speed mismatch moves into the bottom fill's first span at the tail.
  - The contour rows w_g and the stringer row take their heights from 1-D laws on K, as today, at plan positions P(u, w_g).
- **Columns.** Columns 0 to 2 at each end come from the ring: its end-stretch foot and the same ties in u. Every other column is a solve through its row points, with end-derivative constraints at both feet (the pattern of acrossOf's `edgeSolver`).
- **Plan map.** `P = (1 − w) B₊(u) + w B₋(u) + α(u)[C_tail(w) − lin] + β(u)[C_nose(w) − lin]`.
  - B± are the ring's foot rows; C are its end-stretch feet.
  - α and β are C2 steps on K, zero beyond about 6 cm from each end.
  - Where α = β = 0, this is the body's own `(q.x, g q.y)` rule, so the body region is unchanged.
- **Notched tails.**
  - The fill is the notch-filled outline's (`filledOutline`).
  - The ring's real foot round the wing tips, the notch walls and the crotch becomes a trim pcurve, via geom's `projectCurveToSurface`, `makeTrimLoop` and `makeTrimmedSurface`.
  - In the tail zone the fill is a constrained solve through the notch-filled panel's authored rows, **not a free fair** (a free fair is the rejected cap again, applied to the wing interiors). It holds the ring's notch foot at sample points (G0), `D_n = λ R_v` across the pcurve (G1, linear), and the authored contour rows (or dense authored panel points across each wing) as hard rows, so the interior keeps the authored thickness. The stage 2 gate reads thickness across the wing interior and at 1 mm in, not only at the ridge.
  - The edge's 3D curve is the ring's foot.
  - The fill corners stay at the filled outline's 45° points, just past the wing tips. Corners moved onto the straight filled edge, in the air, fold the plain Coons map (2,114 samples, M).

### 3.3 Corners, tips and continuity

- **Fill corners.** A corner is the point where the outline's inward normal is at 45° to the axis: Shortboard (1.29, 5.67), filled fish (0.18, 11.94), filled swallow (0.17, 10.05); the nose corners at x 187.79.
  - In the 3×3 block at each corner, the u-ties and w-ties are solved by least squares with bending energy.
  - P00, P10, P01 and P11 are constrained to the ring's tangent plane there. That constraint is linear, and it makes G1 exact at the point.
  - Within `cornerZone` the angle is reported; outside it, it is gated at `g1Degrees`.
  - G2 at the corner point is not possible.
- **Nose.** The nose fillet is a ring stretch (6 K columns per half) with a mirror tip column. The fill's u = 1 column is that stretch's foot, about 0.7 cm long. No pole.
- **Tail centre.** It is a mirror column of the ring (or of the crotch fillet), and an ordinary point of the fill's w = 1/2 row.
- **Apex.** The outline exactly, as the ring's iso-curve at v = 2.
- **Creases.** A crease law would sit at the ring's v = 1 and v = 3 rows, with a hard tail edge along the tail stretch's foot, fading at the corner-fillet cuts. Not designed here.
- **Continuity class.**
  - Inside each face: C2, except the rail's apex row (G2 by ties).
  - Ring to ring: C2.
  - Fill to ring: G2 along the sides (exact with constant λ, at the columns with per-column λ); G1 at the 8 corner points; approximate inside `cornerZone`.
  - Across the trim: G0 to `trimGap`, G1 to `trimDegrees`, G2 reported.
- **Assumptions.**
  - Mirror boards, no bottom features.
  - The yield keeps the feet regular. It does not look across a wing; today's local-feature limit does.
  - Fill corners lie where the foot curves: on a straight stretch the plain Coons map folds.
  - K is fine enough in the end stretches.
- **Failure modes.**
  1. Corner-zone G1 is unmeasured.
  2. Ring ripple or folds at thin sections on one v-basis.
  3. Constant-λ folds in the bottom fill at the tail.
  4. A narrower wing crosses its feet.
  5. The native yield costs 0.34 mm against today at the fish's wing tip (0.5 cm): replaced by the local-feature limit (section 3.1).
  6. A round tail has no tail-edge face (section 0).

## 4. Oracles and budget

**The pebble.** A flat region K_in, thickened to ±h, with fully round rails (band = tuck = h, apex 0.5, ρ = √2 − 1, so the conic is a circle) is K_in ⊕ ball(h). For any smooth simple K_in with a regular offset:

- volume `V = 2hA + (π/2)h²P + (4π/3)h³`;
- area `S = 2A + πhP + 4πh²`;
- the rail's principal curvature is 1/h.

Run it on a rounded rectangle (squash, whose corner fillets are torus quarters), a stadium (round) and a V-notched pebble (concave crotch).

**Convergence and continuity.**

- Refine K and report the order of the error in volume, in the corner-zone angle and in the seam readings.
- At every ring cut, fill side and trim: `boundaryContinuity`.
- On every face: `foldScan` and the plan-containment check.

**New `CLEAN_BUDGET` entries** (proposed; none loosens an existing one):

| Entry          | Value         | Meaning                                                                          |
| -------------- | ------------- | -------------------------------------------------------------------------------- |
| `trimGap`      | 1e-4 cm       | Distance between the ring foot and the fill along the trim                       |
| `trimDegrees`  | = `g1Degrees` | Angle across the trim                                                            |
| `cornerZone`   | 1 cm          | Radius within which a fill corner's angle is reported, not gated                 |
| `ringFoot`     | = `curveFit`  | Distance between the control-column foot and the exact offset                    |
| `endThickness` | 0.03 cm       | Against today, at 1 mm in from the outline and at the ridge points; a study gate |

The skirt length S is a construction constant beside `NATIVE_RAIL`.

## 5. Staged prototype (study route, `COMPILE_STUDY=1`)

| Stage | Deliverable                                                                                                                                                                          | Acceptance                                                                                                                                                                                                                                                                                                         | Size (A)                     |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| 0     | Pebble oracles: ring + fill on three plan shapes                                                                                                                                     | Volume and area within 1e-6 relative; rail curvature 1/h; ring cuts G2 to about 1e-12; corner angles reported                                                                                                                                                                                                      | ~400 lines                   |
| 1a    | **Ring on all three boards** (no fills, no trim): the native net with the skirt `PanelAt`, to s = 1, mirrored; on the fish and swallow it also shows the wing tips' thick wall early | 0 flips; 0 samples outside the outline; 0 self-crossings of the feet; inflections reported per section; within 0.05 mm of today's body rail for s < 0.85; rail wall thickness against today at 1 mm in, on all three boards                                                                                        | ~150 lines                   |
| 1b    | Shortboard fills and ties                                                                                                                                                            | Re-scan the real plan map for folds. Fold scan of both fills, the bottom at the tail included. Thickness against today at 0.1 / 0.5 / 1 / 2 / 3 cm and **at 1 mm in** within 0.3 mm. G0 ≤ 1e-9. G1 ≤ 0.05° outside `cornerZone`. Corner and G2 readings reported. Body-region deck identical to today's deck range | ~600 lines                   |
| 2     | Fish, then swallow: filled fills, the trim, notch-wall, corner and crotch ring faces                                                                                                 | As stage 1b, plus `trimGap` / `trimDegrees`, and thickness across the wing interior and at 1 mm in from the outline within `endThickness` (the wing-tip band follows section 3.1)                                                                                                                                  | ~500 lines                   |
| 3     | B-rep with T-junction vertices, the 3D page, OCCT read-back, STEP with one named face per element                                                                                    | `checkBrep` valid; one closed solid; volume within 0.002 %                                                                                                                                                                                                                                                         | ~300 lines plus the OCCT run |

## 6. Stage 1a, run (2026-12-08): the ring on the three short boards

What was built (study route, new files only; the default route is bit-identical, the study suite gives the same results as before): `test-support/clean-ends.ts` (the ring: the skirt `PanelAt`, `RING_LINES`, the feature width rule `RING_RAIL`, the cuts into faces), `clean-ends.test.ts` (structure, fast, ungated), `clean-ends.measure.test.ts` (parts `ring`, `ringdiag`, `viz`, gated by `COMPILE_STUDY=1`). Two optional hooks, default unchanged: `contourEnds` in `clean-assemble.ts`, `widthRule` and `RING_RAIL` in `clean-native.ts`. All numbers below are (M), with seven lines in each rail piece (`RING_LINES`).

### 6.1 What holds

| Reading                                                       | Shortboard                          | Fish                                                                    | Swallow                                         |
| ------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| Faces                                                         | nose fillet, rail +, rail - (3)     | nose fillet, rail ±, wing-tip fillet ±, notch wall ±, crotch fillet (8) | the same 8                                      |
| Controls a half (net / ring band)                             | 4900 / 2500                         | 6272 / 3200                                                             | 6615 / 3375                                     |
| Build (fits + ring columns)                                   | 6.4 + 0.3 s                         | 6.1 + 0.3 s                                                             | 6.2 + 0.3 s                                     |
| Flips; samples outside the outline; feet self-crossings       | 0; 0; 0                             | 0; 0; 0                                                                 | 0; 0; 0                                         |
| Cuts and mirror joins (gap, angle, curvature jump)            | at most 6e-14 cm, 3e-10°, 2e-10 /cm | at most 6e-14 cm, 3e-10°, 2e-10 /cm                                     | the same, one exception (below)                 |
| Ring against the kept body (NATIVE_RAIL), s 0.03 to 0.85      | 0.014 mm                            | 0.008 mm                                                                | 0.016 mm                                        |
| Ring against today's view mesh, s 0.03 to 0.85, both ways     | 0.045 / 0.038 mm                    | 0.042 / 0.041 mm                                                        | 0.040 / 0.048 mm                                |
| Wall thickness at 1 mm in, along the whole ring, ring - today | mean +0.10 mm, worst -0.25 (nose)   | mean +0.09, worst -0.21 (x 0.45 cm)                                     | mean +0.09, worst **+0.63 (crotch, x 11.2 cm)** |

The swallow's wing-tip cut reads 8e-8° and 1e-3 /cm: the cut lies 1.9e-8 from a knot of K, so the reading is taken over a 2e-8 span (a reading artefact, not a defect of the join).

**The point of the stage: the wing tips keep their wall.** Ring against today's board, wall thickness (mm) at the wing tip, at 0.25 / 0.5 / 1 / 2 mm in from the outline: fish 2.91 / 3.69 / 4.56 / 5.44 against 2.90 / 3.79 / 4.75 / 5.68; swallow 3.29 / 4.15 / 5.08 / 5.96 against 3.17 / 4.13 / 5.15 / 6.07. The rail band there is 4.8 mm (fish) and 4.0 mm (swallow), the tuck 3.5 and 3.2 mm, so every point read is inside the ring's reach. At the tail end (0 to 3 cm) the ring is 0.03 to 0.30 mm thinner than today; at the nose 0.07 to 0.25 mm thinner.

### 6.2 What does not hold, or is not yet tested

- **The gate against today (0.05 mm, s < 0.85) is met from s 0.03 and open at the nose end.** Ring to today's view mesh, both ways: 0.045 / 0.038 mm (Shortboard), 0.042 / 0.041 (fish) and 0.040 / 0.048 (swallow) for s 0.03 to 0.85, the largest of them (0.048, swallow) close to the gate. Over s 0.02 to 0.85 the largest is 0.07 mm, at s 0.020 to 0.023 on all three boards, and in the first 2 % of the outline it is 0.29 to 0.31 mm. The window is not narrowed to make it pass: the gate stays s < 0.85 and is open for s < 0.03. Ring to the kept body: 0.014 to 0.016 mm for s from 0.03 to 0.85 and 0.07 mm at s 0.02; that gap has a reason, the ring takes today's feature-based width rule everywhere and the kept body the curvature yield (the ring's band is 4.1 to 5.0 mm wider over the first 2 % of the outline; on the fish also at x 0.2 to 2.2 cm and on the swallow at x 3.0 to 3.8 cm). **The cause of the gap to today's mesh at the nose is not established**: the ring uses today's rule there (without today's hard cap and floor, which is one untested candidate), yet the gap to today's mesh is as large as the gap to the kept body, so the widths alone do not explain it; and a control built from the ring's own widths agrees with the ring to 0.005 mm, so it is not the skirt or the lines. Not looked into. A figure of 0.0485 mm that the first run printed compared the ring with that control (at three lines): it is not the gate, and the commit message of that run (84537f4) reads more like a pass than it was.
- **The Shortboard's tail thickness is not tested.** Its ring reaches 1.0 mm (band) and 0.5 mm (tuck) in from the outline, less than the 1 mm read, so every point there says "not reached". That reading arrives with the fills (stage 1b).
- **The swallow's crotch is 0.63 mm thicker than today** at 1 mm in (x 11.2 cm), over the 0.3 mm of `endThickness`. Not looked into; the crotch fillet is a concave corner and stage 2 reads it with its fill.
- **Per-column apex ties.** One constant ratio across all columns is exactly G2 but folds the tuck (284 flips at three lines); the column's own ratio is exact in each column and leaves a curvature jump between columns of 0.06 /cm at s 0.005 (where the curvature is 8.5 /cm); at three lines the other places read (s 0.1 to 0.95) were under 0.005 /cm. `clean-budget.ts` holds no curvature tolerance ("curvature jumps are reported, not judged"), so there is no gate on this.

### 6.3 The curvature ripple, and what the skirt did not do

The note expected the skirt to remove the 3 to 5 curvature sign changes of the Shortboard's tail blend (section 1). **It does not**: a skirt of 0.1, 0.3, 1 and 3 cm gives the same four sign changes in all 110 tail sections (x up to 0.95 cm), and dropping the apex's curvature tie (a study variant) leaves 430 of 465 sections rippling (465 with the tie). The cause is the section's resolution, measured so:

| Lines in each rail piece                                       | 3          | 5       | 7       |
| -------------------------------------------------------------- | ---------- | ------- | ------- |
| Shortboard sections (s 0.884 to 1) with 2 or more sign changes | 465 of 465 | 111     | 75      |
| Tuck curvature at s 0.977, lowest (/cm)                        | -23.5      | -0.16   | -0.10   |
| Largest gap to the authored conic pair, between the lines (um) | 15 to 50   | 7 to 18 | 6 to 12 |

The authored section (two conics) has no sign change and is only G1 at the apex: its curvature jumps from 2.4 to 0.0 per cm there at x = 0.5 cm, and the deck-foot end of the rail has 12.9 /cm where the panel meets it (the panel's own curvature there was not read). (A) A G2 chain through samples of G1 data overshoots at the jump, and the overshoot shows once the lines resolve it; this is why more lines help the Shortboard's 0.5 mm tuck and add small concavities elsewhere (fish: tuck curvature -0.19 /cm at three lines, -0.64 at seven; 99 and 639 sections with two changes at a 0.1 /cm dead band; swallow 39 and 532). All of these are under 0.7 /cm in curvature. At the Shortboard's tail it is the thin tuck of decision 5 again (a hard edge carried as a G2 strip 0.5 mm wide); it is not a question about the ring.

**Section family.** Not changed; no new default beyond seven lines. A G2 section family built to be curvature-continuous at the apex and the feet would remove the overshoot by construction and change the rail by an amount this study has not measured; it is the owner's call and is not needed to go on.

## 7. Stage 1b, part 1 (2026-12-09): the pebble oracle and the bottom fill's fold scan

(M) measured, (A) argued, (P) proposed. Lengths in cm unless stated.

### 7.1 What was built

Study route only, new files (the default route and every earlier study result are unchanged; `RING_LINES`, `RING_RAIL`, `RING_SKIRT` and the ring's defaults are not touched): `test-support/clean-fills.ts` (the fill, sections 3.2 and 3.3), `test-support/clean-pebble.ts` (the pebble), `test-support/clean-fills.test.ts` (fast, ungated), `clean-fills.measure.test.ts` (parts `pebble` and `tailfold`, gated by `COMPILE_STUDY=1`). One budget entry: `cornerZone` (1 cm).

**The pebble enters at the design (A).** Its outline is fitted on K to the exact outer stadium (K_in 20 x 8, h 0.8) and its laws are held at their exact constants (band = tuck = h, rho = sqrt 2 - 1, apex 0.5); the ring (`ringOf`) and the fills (`fillOf`) are the ones the boards use. The authored-data reader is bypassed because it would set the error itself: its outline is a polyline fitted to `curveFit` (0.05 mm), and the ring's width rule, a soft minimum, takes the band to (h^-5 + (0.72 lfs)^-5)^(-1/5) = 0.79989, not h (about 1e-4 relative), even where no corner is near.

### 7.2 The fill, as built (A)

As sections 3.2 and 3.3, with these choices, each a construction rule rather than a tolerance:

- **w's knots.** The tail and nose stretches' knots mapped affinely (a knot of each that coincide up to rounding are one knot), the contour rows at w = (1 - g) / 2 and mirrored, a spare knot between each foot and its first row, a triple knot at 1/2.
- **lam.** The w-tie's constant is the median over the columns of each column's natural ratio (the plan chord from the foot to the first row, per unit w, over the ring's plan speed |R_v|). The u-ties' constants are the same kind of median at each end.
- **The corner block.** The 2 x 2 inner block takes the mean of its two ties' targets (geom's fair solver: stiffness 1, bending weight `FILL_CORNER_BEND` = 1e-6 (P), parametric metric), with P11 on the ring's tangent plane.
- **The rows' heights.** Fitted on the fill's u basis to the authored panel at the rows' Coons plan points, 8 samples a span, even ones fitted and odd ones held out.

### 7.3 The pebble (M unless marked)

K uniform in s, seven lines. dV is split into the fills' dip (the integral of each fill's height off its plane against its signed plan Jacobian) and the rest (the ring and the foot loop's plan).

| K spans | dV/V     | fills' dip | rest    | dS/S    | ring max distance (cm) | fill max distance (cm) |
| ------- | -------- | ---------- | ------- | ------- | ---------------------- | ---------------------- |
| 16      | -3.95e-2 | -4.00e-2   | 5.0e-4  | 4.6e-3  | 5.6e-3                 | 0.28                   |
| 32      | -1.17e-3 | -1.30e-3   | 1.2e-4  | 3.0e-4  | 3.0e-3                 | 2.8e-2                 |
| 64      | 1.28e-5  | -1.10e-5   | 2.4e-5  | 1.03e-3 | 7.2e-4                 | 8.4e-4                 |
| 128     | -1.51e-5 | -1.35e-5   | -1.6e-6 | 1.17e-3 | 3.1e-4                 | 7.8e-4                 |

- **The 1e-6 gate is not met.**
  - Volume levels off at about 1.5e-5. Its floor is the fills' dip, -1.1e-5 to -1.4e-5 at 64 and 128 spans, which does not fall with K.
  - The rest converges at about order 2 (5e-4, 1.2e-4, 2.4e-5, -1.6e-6).
  - Area stalls at about 1e-3. The cause is folds, not the ring:
    - Each fill's signed plan area converges to K_in's (146.265): 2.6e-3, 6.8e-4, 1.7e-4, 4.5e-5 at 16, 32, 64, 128 spans. Its absolute plan area does not: 146.519 at 128 spans, so 0.124 cm² of plan is covered with the wrong sense (0.107 at 64 spans, 0.006 at 32).
    - Each fill's 3D area is 1.6e-3 to 1.7e-3 above A at 64 and 128 spans, against 9.6e-4 at 32.
    - The ring's own area against pi h P + 4 pi h^2 converges: -4.3e-3, -1.15e-3, -3.1e-4, -9.9e-5 at 16, 32, 64, 128 spans (order about 1.8). At 64 spans with 3, 7 and 15 lines it reads -4.9e-4, -3.1e-4, -2.9e-4.
- **The dip is the G2 tie at a foot that is only G1 (A, from the reading).** The pebble's panel is flat and its rail a circle, so the curvature across jumps from 0 to 1/h at the foot.
  - The tie `D_ww = lam^2 R_vv` carries the ring's foot curvature (up to 0.92 /cm here) into the fill's first span.
  - The fill's largest distance sits at w = 0.0125, the spare knot: 8.4e-4 cm at 64 spans, 7.8e-4 at 128.
  - The pebble cannot be reached exactly by a G2 construction. How large this error is depends on the w-knots near the foot, not on K.
- **The ring's largest distance is at the stadium's plan joins (x 4.71 and 16.49, against 4.8 and 16.8), on the apex row.** A C2 outline on K cannot follow the stadium's curvature jump there; the error falls from 3.0e-3 to 7.2e-4 to 3.1e-4 cm.
- **Refining the lines at 64 spans** (3, 7, 15 per piece) leaves dV at -5.1e-5, 1.3e-5 and 2.4e-5, and the fill's dip at -1.25e-5, -1.10e-5 and -0.88e-5. The lines do not set the floor.
- **The rail's curvature across, times h** (the principal curvature whose direction is nearest R_v):
  - At seven lines: mean 0.997, range 0.878 to 1.036 at 128 spans.
  - At 15 lines: 0.990 to 1.021.
  - The least value is on the nose tip column next to the deck foot (u 0, v 1.05).
- **Seams at 64 spans.**
  - G0 is at most 7e-15 on all four sides of both fills, and at the ring's two stringer joins.
  - Beyond the corner blocks, G1 is under 1.2e-12 degrees and the curvature jump under 2e-12 /cm: exact G2, as constant lam gives.
  - Within `cornerZone`, the side seams read up to 0.49 degrees and the ends up to 1.28 degrees.
  - The curvature-jump readings of 2e6 to 4e6 and Infinity are at the corner points themselves: their argmax lies 1e-9 to 5e-8 cm from a fill corner on all eight seams, although the reader counts 0 degenerate samples. They are not data.
- **Folds.**
  - 0 in the body (beyond 6 cm from both corners).
  - 388 flips (19,464 plan-wrong samples in the first two w spans) within 1 cm of each corner.
  - 104 more between 1 and 6 cm.
  - The corner blocks reach 0.88 cm, and the folds run from 0.2 to 1.4 cm from each corner, past that reach.
  - Containment: 0 samples outside.
- **The plan map and the w-tie disagree in the blend zones.**
  - The tie leaves the foot along R_v, square to the foot. The Coons map leaves it along the end column's tangent at the corner, which is 180 degrees.
  - The angle between the two directions is 86 degrees at 0.1 cm from the corner, 72 degrees at 1 cm, 45 degrees at 2 cm, 8 degrees at 4 cm and 0 at 6 cm. In the body it is 0.003 degrees.
  - Rows 1 and 2 go one way and the first contour row the other, so the column doubles back. (A) This is the pebble's folding mechanism: the folds reach past the corner blocks.

### 7.4 The Shortboard's fills at the tail (M)

The ring is stage 1a's (seven lines).

**Setup.**

- The fill corners are at s 0.00336 and 0.96987, at (1.37, 5.67) on the tuck foot and (1.41, 5.63) on the deck foot. The nose corner is at x 187.39 on the foot. The nose stretch is only about 0.67 cm of outline.
- The nets are 94 x 35 controls.
- The corner blocks reach 0.88 cm at the nose and 1.53 cm at the tail.

**Natural ratios (min / median / max over the body columns).**

| Fill   | Natural w ratios   | Last 12 columns at the tail | u-tie ratios (nose / tail) |
| ------ | ------------------ | --------------------------- | -------------------------- |
| Bottom | 0.84 / 23.3 / 37.9 | 24 to 30                    | 285 / 375                  |
| Deck   | 0.52 / 12.1 / 62.3 | 31 to 69                    | 194 / 1109                 |

On the deck, the median is up to 5.7 times below the tail's own ratios.

Flips (whole w; in brackets those in the first two w spans at each foot), by distance along the outline from the nearer corner:

| Fill, lam                     | Tail corner zone (0 to 1 cm) | Tail 1 to 6 cm | Body (6 cm from both corners)    | Nose 1 to 6 cm                   | Nose corner zone (0 to 1 cm) |
| ----------------------------- | ---------------------------- | -------------- | -------------------------------- | -------------------------------- | ---------------------------- |
| Bottom, median 23.3 (design)  | 524 (98), within 0.84 cm     | 0              | **324 (52), at N+6.0 to N+15.4** | **344 (94), at N+1.1 to N+5.9**  | 274 (228)                    |
| Bottom, min 0.84              | 1828 (142)                   | 0              | 0                                | 12 (130), at N+1.1 to N+1.2      | 222 (94)                     |
| Bottom, max 37.9              | 2004 (16)                    | 520 (20)       | 870 (98), the whole body         | 396 (0)                          | 272 (200)                    |
| Bottom, per column (fallback) | 544 (30)                     | 0              | 0                                | 18 (36), at N+1.1 to N+1.5       | 222 (84)                     |
| Deck, median 12.1 (design)    | 532 (76)                     | 0              | **194 (84), at N+6.0 to N+11.7** | **334 (142), at N+1.1 to N+5.9** | 278 (56)                     |
| Deck, min 0.52                | 610 (84)                     | 0              | 0                                | 16 (96), at N+1.1 to N+1.4       | 220 (86)                     |
| Deck, max 62.3                | 388 (0)                      | 176 (0)        | 7248 (786)                       | 518 (0)                          | 264 (22)                     |
| Deck, per column (fallback)   | 382 (0)                      | 136 (0)        | 0                                | 20 (60), at N+1.1 to N+1.5       | 222 (86)                     |

**What the flips say.**

- **At the tail, every variant folds within 1 cm of the tail corner, and the folds are inside the corner blocks' reach (1.53 cm).** With the median lam, the bottom fill has 0 flips from 1 to 6 cm from the tail corner. The tail's folds are therefore not the constant-lam mode. The data do not separate their cause between three candidates:
  - the corner block;
  - the u-tie, whose `D_uu = lam_u^2 R_vv` is 375^2 and 1109^2 times the ring's foot curvature;
  - the plan map's 80 to 90 degree disagreement with the tie there.
- **Constant lam does fold the body, near the nose, and folds the nose blend more.** At the median it folds from 1.1 to 15.4 cm from the nose corner on the bottom (344 flips in the nose blend, 324 in the body) and from 1.1 to 11.7 cm on the deck (334 and 194). There the natural ratio is far below the median: on the bottom it is least (0.84) at N+0.5 to N+0.9 and rises through 1.0 at N+1.3, 3.4 at N+4.0, 5.4 at N+6.4 and 7.1 at N+8.5, against 23.3; on the deck, 0.52 at N+0.9 rising to 4.3 at N+8.5, against 12.1.
- **The fallback (each column's own lam) is not clean either.** It gives 0 flips in the body on both fills, but it folds the nose blend just past the corner blocks (18 flips on the bottom, 20 on the deck, all at N+1.1 to N+1.5) and folds at the tail corner like every other variant.
- The containment check finds 0 samples outside the outline in every variant.

**Seams beyond the corner blocks (the long sides).**

- G0 at most 6e-14 everywhere.
- With constant lam: G1 at most 8e-11 degrees and the curvature jump at most 4e-11 /cm, which is exact.
- With per-column lam:
  - bottom: G1 0.047 degrees, curvature jump 0.017 /cm;
  - deck: **G1 0.059 degrees, above `g1Degrees` (0.05)**, curvature jump 0.038 /cm. The fallback's claim of "G1 within 0.05 degrees" fails on the deck.
- Outside `cornerZone` but inside the corner blocks' reach, the deck's side seam reads 0.85 degrees with the median lam. The blocks act beyond 1 cm.

### 7.5 Not tested, and what is open

- **Not run:**
  - the deck fill against today's deck in the body;
  - thickness against today's mesh;
  - the rounded-rectangle and V-notched pebbles;
  - convergence of the corner angle.
- **The pebble cannot show the body's constant-lam fold mode.** Its natural ratio ranges only from 5.4 to 6.86, and the spread comes from the blend zones.
- **Owner's call (P): the plan map and the ties.** The Coons map's way in from the foot must agree with the tie's, or the columns double back. Two candidates:
  - a Hermite (cross-derivative) Coons map whose w-derivative at each side is the tie's plan direction, with a compatible twist at the corners;
  - rows placed along the ring's own normal near the ends.

  Either changes section 3.2's plan map, and neither is built.

- **Owner's call (P): constant or per-column lam.**
  - Constant lam is exact G2 but folds the body near the nose: 324 flips on the bottom, 194 on the deck.
  - Per-column lam does not fold the body, but it folds the nose blend at N+1.1 to N+1.5 (18 and 20 flips), and on the deck its G1 is 0.059 degrees, above the budget.
  - Neither variant clears the tail corner or the nose blend.

### 7.6 Stage 1b, premises (2026-12-09): the plan map alone, G1-only ties, the folds step by step, a tangent-plane row 1

The idea under test (P, the coordinator's, not adopted): fix the plan map first and let the ties act on heights only. G1 needs only `D_w` in the ring's tangent plane; G2 then adds one scalar condition per seam point. Four measurements of its premises, all on the pebble at 64 spans and the Shortboard with seven lines (`PATCH_PART=premises`; switches `FillStudy` in `clean-fills.ts`, defaults unchanged). The design runs reproduce §7.3 and §7.4 to the printed digits.

Flip counts in E3 and E4 come from a denser u grid (geometric runs toward both corners) than §7.4's, so they compare only with each other, not with §7.4's table.

**E1. The plan map alone is fold-free (M).** The net is the plan map's exact controls (w's linear part is reproduced at the Greville points), so its plan is the map itself.

| Plan map, blends 6 cm | Wrong-sign samples | Sign changes | Least det J / median, corner zones | Least, 1 to 1.5 cm | Least, body |
| --------------------- | ------------------ | ------------ | ---------------------------------- | ------------------ | ----------- |
| Pebble (deck foot)    | 0                  | 0            | 7.8e-8, 2e-7 cm from the corner    | 0.43               | 1.78        |
| Shortboard bottom     | 0                  | 0            | 8.3e-8 (nose), 3.0e-7 (tail)       | 0.013 (nose)       | 0.27        |
| Shortboard deck       | 0                  | 0            | 8.6e-8 (nose), 3.1e-7 (tail)       | 0.012 (nose)       | 0.27        |

- det J reaches 0 only at the four corner points. The smallest value in each corner zone sits 2e-7 to 2e-6 cm from the corner. This is the hypothesis of the local model x = a u - b w, y = c u w, and it holds.
- **At the corners.** P_u and P_w are collinear, at 180 degrees. Signed det J one millimetre in on the diagonal, over |P_u||P_w|, is positive at all twelve corners:
  - pebble 0.082;
  - Shortboard nose 0.46, tail 0.051 to 0.053.
- **The twist** c = P_uw . n_in, over |P_u||P_w|:
  - pebble ±0.159;
  - Shortboard nose ±0.46 (bottom) and ±0.43 (deck), tail ±0.084.
  - Its sign alternates with the corner's handedness, in step with u's and w's directions. det J has the body's sign at every corner.
- **With the blends off,** the map is also fold-free; its least det J over median is 0.62 on the pebble and 0.017 on the Shortboard. But its end edges are chords, not the ring's end feet: the corner angle is 45 or 135 degrees on the pebble and 101 or 79 degrees at the Shortboard's nose. It is no fill of the foot loop.
- **Could not show:** anything about heights. det J of a height field's plan says nothing about how steep it is.

**E2. G1-only ties do not remove the volume floor; the diagnosis of §7.3 is wrong as stated (M).** Row 1 comes from the tie and row 2 from the fair solve. Columns 2 and nu - 3 come from the column solve, and each corner block is P11 alone.

| K spans | Ties        | dV/V     | Fills' dip | Rest     | dS/S    | Deck max distance (cm) |
| ------- | ----------- | -------- | ---------- | -------- | ------- | ---------------------- |
| 32      | G2 (design) | -1.17e-3 | -1.30e-3   | 1.23e-4  | 3.03e-4 | 2.8e-2                 |
| 32      | G1          | 1.57e-4  | 3.40e-5    | 1.23e-4  | 2.90e-4 | 1.05e-3                |
| 64      | G2          | 1.28e-5  | -1.10e-5   | 2.38e-5  | 1.03e-3 | 8.4e-4                 |
| 64      | G1          | 3.62e-5  | 1.24e-5    | 2.38e-5  | 2.39e-4 | 4.2e-4                 |
| 128     | G2          | -1.51e-5 | -1.35e-5   | -1.64e-6 | 1.17e-3 | 7.8e-4                 |
| 128     | G1          | 1.05e-5  | 1.22e-5    | -1.64e-6 | 2.93e-4 | 4.2e-4                 |

- **The dip does not fall with K under G1 ties.** It reads +1.24e-5 and +1.22e-5 at 64 and 128 spans: about the G2 floor's size, with the opposite sign.
  - It is spread over the fill: the end blends hold 6.6e-6 and 6.4e-6, the body 5.8e-6 and 5.8e-6.
  - The deck's largest distance, 4.2e-4 cm at the spare knot, does not fall either.
- **The ring's foot is not level (M).** Its deck foot is at z = h to 3e-16 cm. Its slope across, |R_v . z| / |R_v|, is 1.32e-2 (0.76 degrees), the same all along the foot. With 3, 7 and 15 lines it is 1.49e-2, 1.32e-2 and 1.06e-2.
  - Under G1 ties the dip at 64 spans is 1.41e-5, 1.24e-5 and 1.00e-5 for 3, 7 and 15 lines. It follows the slope.
- **(A) The floor is the ring's foot jet, not the tie's order.** The fill copies the ring's slope across at the foot under G1 ties, and its curvature across under G2 ties. The pebble's flat panel has neither.
  - The floor is therefore set by the frozen ring's lines, in v. It does not depend on K.
  - "The price of a G2 tie against a G1 truth" (§7.3) is not confirmed: a G1 tie pays a floor of the same size.
  - Why the ring's foot is tilted (the rail section's fit, or the skirt) is not established.
- **Area.** G1 ties take dS/S from 1.0e-3 down to 2.4e-4 to 2.9e-4, but it still does not converge with K. The corner folds are larger under G1 ties (E3, row e).
- **Could not show:** a pebble whose ring foot is exact. That needs the ring's lines (frozen), or a pebble entered at the ring's own foot.

**E3. Where the folds come from (M).** Flips over the whole of w; in brackets, those in the first two w spans at the feet. N and T are the nose and tail corners, in cm of outline.

| Step                                | N 0–1       | N 1–1.5  | N 1.5–6   | Body      | T 1.5–6 | T 1–1.5 | T 0–1       |
| ----------------------------------- | ----------- | -------- | --------- | --------- | ------- | ------- | ----------- |
| Pebble (a) plan map, no ties        | 0           | 0        | 0         | 0         | 0       | 0       | 0           |
| Pebble (b) + w-ties at every column | 3096 (466)  | 134 (8)  | 0         | 0         | 0       | 134 (8) | 3112 (468)  |
| Pebble (c) + u-ties                 | 622 (414)   | 134 (8)  | 0         | 0         | 0       | 134 (8) | 626 (416)   |
| Pebble (d) + corner blocks (design) | 612 (446)   | 134 (8)  | 0         | 0         | 0       | 134 (8) | 616 (448)   |
| Pebble (e) design, G1 ties          | 1832 (1376) | 0        | 0         | 0         | 0       | 0       | 1838 (1382) |
| Bottom (a)                          | 156 (0)     | 0        | 0         | 0         | 0       | 0       | 0           |
| Bottom (b)                          | 4648 (134)  | 184 (24) | 544 (150) | 436 (70)  | 0       | 0       | 2220 (4)    |
| Bottom (c)                          | 644 (34)    | 184 (24) | 544 (150) | 436 (70)  | 0       | 0       | 142 (52)    |
| Bottom (d)                          | 1098 (38)   | 184 (24) | 544 (150) | 436 (70)  | 0       | 0       | 524 (98)    |
| Bottom (e)                          | 938 (48)    | 186 (46) | 436 (244) | 140 (20)  | 0       | 2 (0)   | 1434 (1086) |
| Deck (a)                            | 0           | 0        | 0         | 0         | 0       | 0       | 522 (0)     |
| Deck (b)                            | 4584 (72)   | 184 (34) | 516 (222) | 268 (106) | 0       | 0       | 1930 (36)   |
| Deck (c)                            | 632 (94)    | 184 (34) | 516 (222) | 268 (106) | 0       | 0       | 142 (0)     |
| Deck (d)                            | 1126 (72)   | 184 (34) | 516 (222) | 268 (106) | 0       | 0       | 532 (76)    |
| Deck (e)                            | 1648 (160)  | 178 (46) | 430 (280) | 70 (170)  | 0       | 0       | 1026 (892)  |

- **(a) has no plan fold.** It reads 0 plan-wrong samples in every zone.
  - Its flips (Shortboard bottom at the nose, deck at the tail) all sit on the one end iso, u = sN or u = sT exactly. That iso carries the authored height at the outline.
  - (A) They are steep normals on that iso, not folds of the map.
- **Step (b), the w-ties, adds all the body and nose-blend folds and nearly all the corner folds.** The w-ties use constant median lam and the ties' own plan positions.
- **Step (c), the u-ties, removes most corner folds** (Shortboard tail 2220 to 142) **and none elsewhere.**
- **Step (d), the corner blocks, adds folds at the Shortboard's corners:** the tail goes from 142 to 524 and 532, the nose from 644 to 1098. On the pebble it changes little.
  - **Answer: the tail-corner folds first appear with the w-ties (b). The u-ties cut them to 142, and the corner blocks bring them back to 524.**
- **G1 ties (e)** cut the body folds (bottom 436 to 140, deck 268 to 70) without removing them, and add folds at every corner.
- **Could not show:** the order of the steps is fixed. The u-ties are never measured without the w-ties.

**E4. Row 1 on the ring's tangent plane (M).** Row 1's plan position comes from the plan map, and its height is on the ring's tangent plane at the foot (the normal at the column's Greville point, applied at control level). Row 2 comes from the fair solve. The ends and the corner blocks are those of the G1 variant, unchanged.

Side-seam G1 angle, in degrees (largest / median), by distance from the nearer corner:

| Fill, row 1              | N 1–6           | N 6–30         | Mid body (30 cm in) | T 6–30         | T 1–6           |
| ------------------------ | --------------- | -------------- | ------------------- | -------------- | --------------- |
| Pebble, tangent plane    | 4.1e-3 / 1.2e-3 | 1.4e-8 / 6e-12 | –                   | 1.4e-8 / 5e-12 | 4.1e-3 / 1.2e-3 |
| Bottom, tangent plane    | 1.35 / 0.021    | 0.235 / 0.0043 | **0.454 / 0.033**   | 0.097 / 0.0076 | 0.028 / 0.0073  |
| Deck, tangent plane      | 1.85 / 0.038    | 0.049 / 0.027  | 0.055 / 0.0035      | 0.100 / 0.049  | 0.220 / 0.085   |
| Bottom and deck, G1 ties | under 1e-10     | under 1e-10    | under 1e-10         | under 1e-10    | under 1e-10     |

- **G1 between the columns is not met on the Shortboard.** The bottom's body reaches 0.45 degrees, above `g1Degrees` (0.05). The deck's body is at about the budget, 0.055. Near the nose both reach 1.35 to 1.85 degrees.
  - (A) A tangent plane fixed at the controls is only exact where the ring's normal is constant over a column's support. A collocated solve (the condition at the Greville points, through the basis) is not built.
- **Its folds are only at the corners, and on the Shortboard the rest vanish.**
  - Bottom and deck: 0 flips at N 1–1.5, N 1.5–6, in the body and at the tail outside 1 cm. With the tie-built row 1 and the same G1 order (E3, row e), the bottom's same zones read 186, 436 and 140.
  - Corner zones: 1050 (nose) and 1058 (tail), all plan-wrong, within 0.33 cm of the corner.
  - Pebble: 1222 and 1228 within 0.17 cm.
  - Those corner columns are still the tie-built ends (u-ties, P11).
- **Could not show:** a G2 row 2 and fold-free ends. Neither was built, as asked.

**What this says about the idea (P, for the owner).**

- **For it.**
  - E1: the plan map is a fold-free parameterisation, with det J = 0 only at the four corners.
  - E3: every fold in the body and the blends enters with the ties' plan positions.
  - E4: with plan positions from the map, they vanish.
- **Against it, or open.**
  - E4's control-level tangent plane misses G1 by up to 0.45 degrees in the Shortboard's body. The idea needs a collocated (or exact) G1 condition, which is a linear system in the heights. Not built.
  - E2: the pebble's volume floor is the ring's foot slope across (1.3e-2), under either tie order. Moving the ties to heights will not lower it. Only a ring whose foot matches the panel will.
  - At the four corners det J = 0 and the fill's normal is degenerate. The corner zone keeps its folds in every variant measured here that uses tie-built ends.

### 7.7 Stage 1b, round 3 (2026-12-09): the ring's foot against the authored panel; what each tie order costs

Run with `PATCH_PART=round3` in `clean-fills.measure.test.ts`. The ring options `footTie` and `footTangent` (in `clean-ends.ts`) are off by default, and the default ring is unchanged: its columns' constraints and values are the same, and the ring part's default run reproduces stage 1a's report.

**Where the foot is (M).** In every column of the chain, the foot is the line at v = 1 (deck) or v = 3 (bottom). It is a point constraint at the knot's own v, and the columns' residual is at most 7.5e-9 cm. Any knot device at v = 1 or 3 therefore sits on the foot in every column.

**The chain is not C2 at the foot.** It already has a triple knot at v = 1, 2 and 3, tied by `c'(v+) = lam c'(v-)` and `c''(v+) = lam^2 c''(v-)` (§3.1). The foot is tied G2, and its tangent is free. Two options were tried:

- `footTie: 'g1'` drops the foot's curvature rows. The tangent tie stays, so the control points either side remain collinear, as at the apex.
- `footTangent` adds a tangent-direction row at v = 1 and at v = 3. It holds the authored conic's end tangent, `(-n, sigD)` on the deck and `(-n, sigB)` on the bottom. These are the stage 1a laws that set the rail's first control point, so each is the panel slope at that edge.

**The device** is the two together: the existing triple knot, a G1 tie, and the authored tangent held. A double knot was not used. It makes the two sides' derivative vectors equal (parametric C1), and that conflicts with the speed ratio between the skirt's wide spacing and the rail's fine one, which the lam tie already carries. The change is 35 lines in `clean-ends.ts`.

**E5a. The ring's foot against the authored panel** (angle between the tangent planes in degrees, median / max; curvature across in 1/cm, medians; 64 spans on the pebble):

| Ring feet                | Pebble angle  | Pebble curvature: rail / skirt / panel | Shortboard deck, body angle | Shortboard bottom, body angle |
| ------------------------ | ------------- | -------------------------------------- | --------------------------- | ----------------------------- |
| G2 tie (design)          | 0.755 / 0.755 | -0.918 / -0.918 / 0                    | 0.120 / 3.02                | 0.790 / 2.80                  |
| G1 tie                   | 0.753 / 0.754 | -0.919 / -0.914 / 0                    | 0.121 / 3.00                | 0.787 / 2.80                  |
| G2 tie, authored tangent | 0 / 0         | -0.904 / -0.904 / 0                    | 0.0043 / 1.03               | 0.0081 / 1.55                 |
| G1 tie, authored tangent | 0 / 0         | -1.22 / 2e-12 / 0                      | 0.0043 / 1.03               | 0.0081 / 1.55                 |

- **The tilt comes from the free foot tangent, not from the G2 tie (M).** Dropping the curvature rows leaves the pebble's tilt at 0.753 degrees. Holding the authored tangent removes it exactly, with either tie.
- **The G2 tie makes the skirt copy the rail's curvature (M).** The skirt side reads -0.92 /cm against a flat panel. With the device the skirt is flat (2e-12) and the rail takes -1.22 /cm. The true value is 1/h = 1.25. (A) The small remaining gap is the rail's fit at seven lines.
- **On the boards, the device brings the body's median angle** from 0.10 to 0.79 degrees down to 0.003 to 0.008 degrees (all three boards).
  - The body's largest angle stays between 0.8 and 3.7 degrees. Where it occurs is not read.
  - In the nose zone the median stays near 3 degrees and the largest at 12 to 17 degrees, whatever the variant. There the ring's foot is also up to 0.02 cm off the authored height.
  - (A) The authored panel's height near the nose tip (x clamped, `|y| / w` as w goes to 0) may not be a fair reference there. Not looked into.
- **With the device, the skirt side's curvature matches the panel's.** On the fish deck body it is -0.030 against -0.031, on the Shortboard bottom body 0.005 against 0.003. The rail side keeps the authored conic's curvature, up to 14.3 /cm (median) at the Shortboard's tail deck.

**E5b. The pebble with the device** (dV/V; "rest" is the ring and the foot loop's plan):

| Spans, lines | Ring   | Fill ties | dV/V     | Fills' dip | Rest     | dS/S    | Deck max distance (cm) |
| ------------ | ------ | --------- | -------- | ---------- | -------- | ------- | ---------------------- |
| 64, 7        | design | G2        | 1.28e-5  | -1.10e-5   | 2.38e-5  | 1.03e-3 | 8.4e-4                 |
| 64, 7        | design | G1        | 3.62e-5  | 1.24e-5    | 2.38e-5  | 2.39e-4 | 4.2e-4                 |
| 64, 7        | device | G2        | -2.93e-5 | -6.12e-5   | 3.19e-5  | 1.06e-3 | 2.2e-3                 |
| 64, 7        | device | G1        | 3.19e-5  | -3e-16     | 3.19e-5  | 2.44e-4 | 1.3e-6                 |
| 128, 7       | design | G2        | -1.51e-5 | -1.35e-5   | -1.64e-6 | 1.17e-3 | 7.8e-4                 |
| 128, 7       | design | G1        | 1.05e-5  | 1.22e-5    | -1.64e-6 | 2.93e-4 | 4.2e-4                 |
| 128, 7       | device | G2        | -4.50e-5 | -5.14e-5   | 6.43e-6  | 1.19e-3 | 2.1e-3                 |
| 128, 7       | device | G1        | 6.43e-6  | 7e-17      | 6.43e-6  | 2.98e-4 | 7.3e-8                 |
| 128, 15      | design | G2        | -3.90e-6 | -1.08e-5   | 6.88e-6  | 1.18e-3 | 6.2e-4                 |
| 128, 15      | design | G1        | 1.66e-5  | 9.76e-6    | 6.88e-6  | 2.99e-4 | 3.3e-4                 |
| 128, 15      | device | G2        | -4.36e-5 | -5.20e-5   | 8.46e-6  | 1.19e-3 | 2.2e-3                 |
| 128, 15      | device | G1        | 8.46e-6  | 6e-17      | 8.46e-6  | 3.00e-4 | 7.3e-8                 |

- **The device ring with G1 fill ties makes the fills exact on the pebble (M).** The dip is about 1e-16 and the fill's largest distance is 7.3e-8 cm at 128 spans. The fills no longer set a volume floor.
- **What remains is the "rest" (M).** It falls with K, from 3.19e-5 to 6.43e-6 between 64 and 128 spans, about order 2.3. It does not fall with the lines: 6.43e-6 at 7 lines and 8.46e-6 at 15 at 128 spans.
  - (A) It is assigned to s (the outline's fit on K and the ring's plan), not to v.
  - **The pebble's G1-tie volume does not reach 1e-6 at 128 spans** (6.4e-6). 256 spans were not run.
- **dS/S stays at about 3e-4 with every ring.** (A) It is the fill corners' folds (§7.3, §7.6). The ring's foot does not set it.
- **G2 fill ties on the device ring cost four times more (M):** a dip of -5.1e-5 and 2.1e-3 cm off the pebble. The fill copies the rail's curvature into a flat panel. This confirms the coordinator's expectation that G2 is a cost.

**E5b on the three boards: the ring part with the device against stage 1a** (`RING_FOOT=g1 RING_FOOT_TANGENT=1`) (M):

- **Unchanged.**
  - Flips 0, samples outside 0 and feet self-crossings 0 on all three boards.
  - The cuts stay G2 to 1e-10 or better.
  - The ripple counts are the same (75 sections on the Shortboard, 639 on the fish).
  - The distances to the kept body and to today's mesh change by at most 0.0005 mm in both windows, s 0.03 to 0.85 and 0.02 to 0.03 (for example the Shortboard's 0.0690 becomes 0.0691 mm, and the nose window's 0.2988 becomes 0.2983).
  - The wing-tip thickness table is unchanged, apart from one row on the swallow (tail + 0.5 cm: -0.23 to -0.24 mm).
- **Better.** The foot is level with the panel in the body (E5a). The constraint residual falls from 4e-9 to 7e-9 cm down to 2e-10 to 9e-10 cm.
- **Worse.**
  - The control ("native chain with the ring's own widths") moves from 0.0054 to 0.0064 to 0.0067 mm. (A) The control has the G2 feet, so this measures the device, not an error.
  - The Shortboard's tail deck rail curvature goes up to 14.17 /cm, from 12.67.

**E6. What each tie order costs on the Shortboard, against the authored height** (largest |delta| in cm, up to 3 cm in from the fill's edge, samples within `cornerZone` of a fill corner left out):

| Station (cm)   | Budget       | Deck G2, design ring | Deck G1, design ring | Deck G1, device ring | Bottom G2, design ring | Bottom G1, design ring | Bottom G2, device ring | Bottom G1, device ring |
| -------------- | ------------ | -------------------- | -------------------- | -------------------- | ---------------------- | ---------------------- | ---------------------- | ---------------------- |
| tail x 0.5     | endThickness | 1.6e-2               | 1.8e-3               | 1.3e-3               | 2.8e-3                 | 7.6e-4                 | 1.9e-2                 | 2.5e-4                 |
| tail x 1       | endThickness | 9.5e-3               | 1.2e-3               | 1.2e-3               | 1.6e-3                 | 7.1e-5                 | 1.5e-2                 | 6.7e-5                 |
| tail x 2       | endThickness | 1.1e-3               | 1.1e-3               | 1.1e-3               | 6.2e-5                 | 2.7e-5                 | 2.6e-4                 | 2.1e-5                 |
| tail x 5       | endThickness | 3.9e-3               | 2.5e-3               | 3.0e-3               | 5.9e-3                 | 1.6e-3                 | 1.9e-2                 | 1.6e-5                 |
| tail x 20      | curveFit     | **5.8e-3**           | 2.7e-3               | 3.2e-3               | **1.5e-2**             | 7.4e-4                 | **2.8e-2**             | 2.2e-3                 |
| tail x 60      | curveFit     | **8.5e-3**           | 2.3e-3               | 2.7e-3               | **4.2e-2**             | 2.8e-3                 | **5.4e-2**             | 4.7e-3                 |
| tail x 100     | curveFit     | 1.7e-3               | 1.4e-3               | 1.3e-3               | **2.3e-2**             | **5.9e-3**             | **4.8e-2**             | 2.0e-3                 |
| nose tip - 2   | endThickness | 1.6e-3               | 4.3e-4               | 4.6e-4               | 6.3e-3                 | 1.1e-3                 | 1.0e-2                 | 4.2e-4                 |
| nose tip - 5   | endThickness | 1.3e-3               | 7.2e-4               | 7.2e-4               | 8.3e-3                 | 8.3e-4                 | 1.3e-2                 | 1.1e-4                 |
| nose tip - 20  | curveFit     | 7.8e-4               | 1.1e-3               | 1.0e-3               | **1.7e-2**             | 1.4e-3                 | **2.6e-2**             | 9.7e-5                 |
| nose tip - 60  | curveFit     | **6.5e-3**           | 1.6e-3               | 1.9e-3               | **3.4e-2**             | 2.3e-3                 | **4.7e-2**             | 4.4e-3                 |
| nose tip - 100 | curveFit     | 1.5e-3               | 1.4e-3               | 1.3e-3               | **3.7e-2**             | 3.6e-3                 | **4.8e-2**             | 2.0e-3                 |

Bold marks a reading over the budget that governs it.

- **The budgets used.**
  - The body is held to `CLEAN_BUDGET.curveFit`, 0.005 cm (stage 1a's body gate, 0.05 mm).
  - The end zones are held to `CLEAN_BUDGET.endThickness`, 0.03 cm, added to the budget file in this round from the §4 list. The budget file does not define the end zones' extent. (P) Here it is taken as within `FILL_BLEND` (6 cm) of either end.
  - The stations at 0.5 and 1 cm from the nose tip fall wholly inside the nose corner zone and were not read.
- **G2 ties fail the body budget on both fills (M).** The bottom is up to 0.042 cm off on the design ring and 0.054 cm on the device ring. Both are over `endThickness` as well, at 60 and 100 cm.
  - The smear lies 0.26 to 0.64 cm in from the foot, in the tie's first spans.
  - Inside the end zones G2 stays under 0.03 cm, except on the device ring at the tail (deck 0.098 cm at x 0.5, not shown above).
- **G1 ties are within `curveFit` everywhere on the device ring (M):** at most 4.7e-3 cm (bottom, x 60) and 3.2e-3 (deck).
  - On the design ring, G1 is within `curveFit` except at one station: the bottom at x 100, 5.9e-3 cm. (A) There the fill copies the design ring's tilted foot.
- **(A) delta is not only the tie's cost.** It also holds the fill's own interpolation between its contour rows. A reading near 0.003 cm is therefore an upper bound on what the tie costs there.

**Against the coordinator's reading (M).**

- The chain was not C2 at the foot: it had a triple knot and a G2 tie.
- The tilt does not come from that tie. It comes from the free foot tangent; dropping the curvature rows changes it by 0.002 degrees.
- The reading's cure, a G1 foot with the authored curvature step kept, is right only once the tangent is also held to the authored one.

**Not tested.**

- 256 spans on the pebble.
- Where the boards' largest body angles sit.
- The nose zone's reference height.
- E6 with the fill's own interpolation separated from the tie's cost.
- The fill's stringer join (w = 1/2, a triple knot in w with no tie): its G1 has never been read.

## 8. The reformulation: the plan first, the ties on heights (design, before code)

Everything in this section is (P), a proposal, unless it is marked (M), measured, or (A), argued. Nothing here is built.

### 8.1 Formulation

- **The plan.** The fill's plan is the plan map P(u, w) of §3.2: the Coons map of the foot loop, with the end blends alpha and beta over `FILL_BLEND`. It is written as exact tensor controls on the ring's u basis U and the fill's w basis W. The linear part in w is reproduced exactly at W's Greville points (A), and the map is used as built in §7.6.
  - (M, E1) It has no folds: det J > 0 everywhere except at the four fill corners, where det J = 0.
  - The plan is fixed before any height is computed.
- **The unknowns** are the net's heights Z_ij alone. The surface is D(u, w) = (P(u, w), Z(u, w)).
- **G0.**
  - Row 0 (w = 0) and row nw - 1 (w = 1) are the ring's foot row: plan and height shared, so G0 is exact.
  - Columns 0 and nu - 1 are the ring's nose and tail stretches' feet, refined to W. They are exact as today.
  - (A) The plan map's boundary controls are those same controls by construction: B, its mirror, Ct and Cn.
- **G1 at the sides: row 1 by collocation.**
  - Let N(u) be the ring's normal at the foot, and g(u) = -(N_x P_w,x + N_y P_w,y) / N_z the height slope that puts D_w in the ring's tangent plane. This needs N_z ≠ 0: the foot's tangent plane must not be vertical. (A) That holds for a deck or bottom panel.
  - Z_w(u, 0) is a spline on U. Its controls are (3 / h_w)(Z_i1 - Z_i0), with h_w W's first span.
  - Row 1's heights are found by making Z_w(u, 0) equal g(u) at U's Greville points u_k. That is a square, banded linear system: a cubic interpolation on U.
  - (A) It has a unique solution, because the Greville points satisfy the Schoenberg–Whitney condition.
  - It is solved with geom's curve interpolation or approximation on U at those parameters. There is no new solver.
- **Between the collocation points,** G1 is not exact. g(u) is a product of splines (degree up to 6 on U), and Z_w lies in the cubic space.
  - (A) The angle error is that interpolation's error, which shrinks as U's spans shrink, over |D_w|.
  - It is measured along the whole seam with `boundaryContinuity`. It is gated at `g1Degrees` outside `cornerZone`.
  - (M, E4) The control-level version, without collocation, missed by up to 0.45 degrees in the Shortboard's body. Collocation is the fix being proposed. It is not yet measured.
- **G2 is an option (row 2).** The condition is Z_ww(u, 0) = grad f_R . P_ww + P_w^T H_R P_w at the seam point. Here f_R is the ring's tangent plane and H_R is the ring's second fundamental form written as a height function's Hessian. It is collocated in the same way.
  - (M, E5b and E6) It is a cost:
    - With the design ring it smears the fill up to 0.042 cm in the Shortboard's body.
    - With the device ring (§8.3) it copies the rail's authored curvature into the panel: up to 0.054 cm on the Shortboard, and 5e-5 of volume on the pebble.
  - It is therefore off by default. It is used only if the owner asks for curvature continuity from the fill to the ring and accepts that smear, read against `curveFit` in the body.
- **The ends.** The u-ties at sN and sT follow the same rule with u and w exchanged. Column 1's heights are collocated at W's Greville points against the end stretch's tangent plane, through P_u.
- **The corner blocks.** At each fill corner, row 1 and column 1 share the heights of the inner controls. The four corners' row-1, row-(nw - 2), column-1 and column-(nu - 2) collocations are solved as one linear system.
  - At the corner point P_u is parallel to P_w, so the two conditions there constrain the same direction.
  - (A) They agree if the ring's tangent plane is continuous across its cut at that point. It is: the cuts are G2 to 1e-10 (M, §6).
  - The system can still be rank-deficient. It is then solved by geom's conditioned least squares, and the redundancy is reported.
- **The interior.** The contour rows' heights come from the contour laws at their plan points, as today. Each column's remaining heights come from geom's fair solve in w, a scalar solve through those rows with rows 0 and 1 held.
  - (M, E3 row a) With the plan map and the authored heights, the fold scan finds no plan fold.

### 8.2 Continuity class

- **Fill to ring, along the sides and ends.**
  - G0 is exact.
  - G1 is exact at the collocation points and bounded between them (measured and gated).
  - G2 is not claimed. With the device ring, the authored curvature steps at the foot.
- **Fill to fill across the stringer (w = 1/2).** W has a triple knot there and no tie.
  - (A) G1 holds only if the column's tangent at w = 1/2 is horizontal across, by the heights' mirror symmetry. That needs the contour laws to be flat at the stringer.
  - **Refuted (M, §9.2).** Flat laws are necessary, not sufficient. The committed fill, with a deck law flat to 1e-9 across, kinks up to 2.0 degrees at the stringer in the Shortboard's body: nothing holds the tangent there. The stringer needs its own row.
- **At the four fill corners.**
  - G0 is exact.
  - The ring's tangent plane is met at the point if both collocations agree there (A).
  - The fill's own normal is undefined at the point (det J = 0). Its limit is the ring's normal if the fill is G1 to the ring along both edges into the corner (A).
  - **Refuted on the Shortboard (M, §9.3).** The heights-only fill has a limit normal at each corner, the same along every ray, but it is not the ring's: 4.6 degrees off at the deck's nose corners, 4.0 on the bottom's, 0.23 and 0.09 at the tail. The collocation is G1 at its points, not along the edges into the corner.

### 8.3 The foot device (an option to the ring's v basis)

- **The formulation.** It keeps the chain's existing triple knot at v = 1 and v = 3.
  - It drops the two curvature tie rows there (`footTie: 'g1'`).
  - It keeps the tangent tie `c'(v+) = lam c'(v-)`, so the control points either side of the foot stay collinear, as at the apex.
  - It adds a tangent-direction row at each foot, holding the authored conic's end tangent (`(-n, sigD)`, `(-n, sigB)`), which is the authored panel's slope across at that edge.
- **Continuity class at the foot.** G1 by construction, with the curvature allowed to step as authored. **It is not G2.** The skirt and the rail each stay C2 inside.
- **(M, E5a) What it does.** The ring's foot tangent plane equals the authored conic's exactly: 0 degrees on the pebble, and a median of 0.003 to 0.008 degrees in the boards' bodies. The rail side's curvature is then the authored conic's (1.22 /cm on the pebble against 1/h = 1.25).
- **The faces.** The skirt is thrown away and the ring is v in [1, 3], so the ring's own faces are unchanged in class. Only the band's boundary rows change.
- **At the nose and the tail.**
  - The rows are the same as everywhere along the foot: the device is per column.
  - (M) Where the foot meets the corner zones:
    - At the Shortboard's tail the rail's foot curvature reaches 14.3 /cm (median of the tail zone).
    - At the nose the angle to the authored panel is still about 3 degrees median and 12 to 17 degrees largest, whatever the variant.
  - (A) The nose reading may be the authored reference's fault (the panel's height function as the width goes to 0), not the ring's.
- **Assumptions.**
  - sigD and sigB are the panel's own slopes across at the edges. (A) Stage 1a sets the rail's first control from them.
  - The column normal n is the across direction at the foot.
- **Failure modes.**
  - Where sigD or sigB disagree with the authored panel's slope, the foot is level with the laws, not with the panel. The nose zone is the candidate.
  - A G2 fill tie on this ring smears the fill (E5b, E6).
  - The ripple and the tail rail's curvature are unchanged or slightly higher (12.67 to 14.17 /cm, M).

### 8.4 Behaviour at the special places

- **Nose.**
  - The nose stretch is about 0.67 cm of outline (M, §7.4).
  - The plan map is thin there: det J over its median is 0.012 at 1 to 1.5 cm from the corner (M, E1).
  - The authored reference is doubtful there (E5a).
  - The end collocation inherits the ring's tangent plane, whatever it is.
- **Tail (the round Shortboard).**
  - The tail stretch carries the rail round. Its authored foot curvature is large (up to 14 /cm), so a G2 tie there is ruled out.
  - The fill's tail-corner folds were added by the tie-built ties (M, E3). The proposal removes those.
  - (P) Whether the corner zone then has no folds is to be measured.
- **Stringer.** The mirror join of §8.2. Measured in §9.2.
- **Apex.** It is inside the ring and the fill does not touch it. The ring's apex tie is unchanged: per-column lam, with a curvature jump between columns of 0.06 /cm at s 0.005 (M, §6).
- **The four 180-degree fill corners.** det J = 0 (M, E1). The fill's normal is degenerate there, and so is the cross product of the partials at that one point.
  - **Rendering.** A tessellator that evaluates the normal from the partials gets a zero vector at the corner vertex. It must take the limit normal, which is the ring's normal there (A), or keep the corner off its sample grid. **Refuted (M, §9.3):** the fill's limit normal is not the ring's (up to 4.6 degrees at the Shortboard's nose), so a renderer that takes the ring's normal there is off by that much.
  - **B-rep.** The face is a four-sided patch whose two boundary edges meet at the corner with collinear tangents: a vertex with a 180-degree interior angle and a singular parameterisation. A STEP face with a singular corner is valid, as at a sphere's pole (A).
    - How OCCT's checks and tessellator treat collinear partials at a face corner is not established.
    - Standard devices exist:
      - a degenerate (collapsed) edge;
      - splitting the corner off into a small three-sided patch;
      - reparameterising the corner block so the partials are not collinear.
    - Which one to use is the B-rep stage's decision. It should be tested with the existing `step.occt.test.ts` route before that stage.

### 8.5 Assumptions and known failure modes

- **Assumptions.**
  - The plan map is fixed and has no folds (M on the pebble and the Shortboard; boards with notches not measured).
  - The ring's foot tangent plane is not vertical.
  - The authored heights are a fair reference at the plan points used.
- **Collocated G1 between the columns.** Bounded by an interpolation error, not exact. If it misses `g1Degrees`, the remedy is refining U, which is the ring's K and so changes the ring too. Not a fill-only fix.
  - **Corrected (§9.3).** It misses near the Shortboard's ends (M). The fill could refine its own u basis by knot insertion and keep G0 exact, so "the ring's K" is not forced (A). But the short-wavelength content it would have to follow is the ring's normal near the nose, not the plan's (M), so a finer fill would copy a ring ripple. In substance the fix is the ring's. **Refuted (§10.1):** refining the fill's own U near the corners meets `g1Degrees` outside `cornerZone` at all four ends, ring unchanged.
- **Steep authored heights at the outline.** (M, E3 row a) The plan map with the authored heights flips on the end iso itself. The end collocation must not read the authored height at the outline. It reads the ring's tangent plane.
- **The ring's foot jet.**
  - The fill copies the ring's tangent plane exactly (G1). With the design ring that plane is tilted (0.75 degrees on the pebble; 0.1 to 0.8 degrees median in the boards' bodies), and the fill follows it.
  - The device (§8.3) removes the tilt in the body and leaves the nose zone open.
- **The tie order.** G2 costs up to 0.054 cm against the authored height in the body (M, E6). G1 is the default.
- **The corners.** det J = 0, and the corner-zone folds of the tie-built ends (M, §7.6). The proposal's corner blocks are not measured.

### 8.6 Acceptance for M3, restated

- **Gated.**
  - The fold scan of both fills: 0 flips outside the corner points themselves. Within `cornerZone` they are reported and, until the corner device is chosen, gated (P, an owner call).
  - Plan containment of every fill sample.
  - G0 ≤ 1e-9 along the whole foot.
  - G1 ≤ `g1Degrees` outside `cornerZone`, read along the whole seam, including between the collocation points.
  - In the body (where the end blends are 0), the fill against today's deck within `curveFit` (0.005 cm); the largest difference is reported.
  - Thickness against today's view mesh at 0.1, 0.5, 1, 2 and 3 cm from the tail, and at 1 mm in from the outline along the tail, within `endThickness` (0.03 cm).
  - The stringer join's G1, at most `g1Degrees`.
- **Reported, not gated.**
  - G2 (the curvature jump across each seam).
  - The corner angles and the corner normal's limit.
  - The collocation system's condition and redundancy.
  - The signed difference profile over the first 3 cm.
  - The pebble's V and S under refinement of K and of the lines. Its 1e-6 gate is not restated here.

## 9. Stage 1b, round 4 (2026-12-09): the heights-only fill, built (M3)

Run with `PATCH_PART=stringer`, `m3a` and `m3b` in `clean-heights.measure.test.ts`. The fast structure test is `clean-heights.test.ts`. Every run uses the device ring (`footTie: 'g1'`, `footTangent: true`) and seven lines. Marked M (measured), A (argued) or P (proposed).

### 9.1 What was built

- **`test-support/clean-heights.ts`, `heightsOf`.** It builds §8.1 with these parts:
  - **The plan** is clean-fills.ts's plan map (`ties: 'plan'`), unchanged. clean-fills.ts gains only an exported `frame` field: the foot row, the end columns and the row laws (11 lines).
  - **Heights alone are solved.**
  - **G0 rows** are shared with the ring.
- **The collocations.**
  - Row 1 is collocated on U, and columns 1 and nu - 2 on W, at the Greville points.
  - Each is a square system, solved by geom's constrained solver with no energy (`prepareFairSolver`'s singular-K route). `approximateCurve` refuses these systems: its count of data per control ignores the held ends.
- **The corners.** The four corner equations over the count are made explicit.
  - The rows are solved first. Each end column then holds the shared control as an end derivative and drops its equation at the first Greville point beside each corner.
  - The dropped equations' misses are the redundancy, reported. `first: 'columns'` reverses the order.
- **The stringer row.** Every interior column holds `Z_w(u, 1/2-)` to the authored panel's tangent plane at (x, 0+), `h_x P_x,w + h_y P_y,w`, and the mirror. The target is collocated on U.
  - Where the law is flat, this is the brief's horizontal row.
  - Where the law has a crease, it holds the authored crease.
  - **This deviates from the brief's letter** for the bottom ("do not impose it"). That variant is kept as `across: 'free'` and reported.
- **The interior.** Each interior column is geom's fair solve in w through the contour rows, with rows 0 and 1 held.

### 9.2 The stringer (M)

- **The committed fill kinks at the stringer.** Read as the angle between the two sides' normals:
  - On the pebble: at most 1.5e-2 degrees.
  - On the Shortboard deck: 2.0 degrees in the body, median 1.3, with either ring.
  - On the Shortboard bottom: 0.65 degrees in the body, median 0.3.
- **The deck law is flat across** (Richardson slope at most 3e-8). The bottom law is not:
  - It has a crease of 2.84 degrees at x 0.01, 0.75 at x 1, 0.57 at x 10 and 0.18 at x 20.
  - The crease is gone by x 30 (3e-5).
  - It reappears toward the nose: 0.13 to 0.56 degrees at x 183 to 188.
  - Its sign: the bottom falls away from the stringer. Whether this is designed is the owner's call.
- **The new fill.**
  - Deck: kink at most 1.5e-7 degrees outside the corner zones (8.7e-9 in the body), 1.5e-2 inside them.
  - Bottom: the kink is the authored crease to 8.9e-3 degrees.
  - With the bottom's row free (the brief's letter), the bottom kinks 0.65 degrees in the body and is 2.7 degrees off the crease.

### 9.3 Numbers

|                                                  | Pebble 64 spans  | Pebble 128 spans | Shortboard deck                  | Shortboard bottom             |
| ------------------------------------------------ | ---------------- | ---------------- | -------------------------------- | ----------------------------- |
| Folds (flips, plan-wrong), corner zones included | 0, 0             | 0, 0             | 0, 0                             | 0, 0                          |
| Containment, samples outside                     | 0                | 0                | 0                                | 0                             |
| G0 along the foot (cm)                           | 8e-15            | 1e-14            | 9e-14                            | 9e-14                         |
| G1 side seam, median (deg)                       | 5e-13            | 6e-13            | 6.0e-4                           | 9.6e-4                        |
| G1 outside cornerZone, max (deg)                 | 3e-12            | 4e-12            | **2.69** (nose), **0.17** (tail) | **2.04** (nose), 0.034 (tail) |
| Over `g1Degrees` out to (cm from the corner)     | -                | -                | 2.41 nose, 2.03 tail             | 2.36 nose, 0.13 tail          |
| Redundancy, dropped equation's G1 (deg)          | 9e-11            | 7e-11            | 2.34 nose, 0.12 tail             | 2.02 nose, 0.044 tail         |
| Collocation kappa (inf-norm), rank               | 4.0 to 4.8, full | 3.9 to 4.5, full | 4.5 to 4.7, full                 | 4.5 to 4.7, full              |
| Body against the authored height (cm)            | -                | -                | 2.7e-3                           | **6.4e-3**                    |
| Time (ms, one fill)                              | 30 to 43         | 55               | 77                               | 75                            |

- **The pebble (M).**
  - dV/V is 3.19e-5 at 64 spans and 6.43e-6 at 128, the same as round 3's G1 fills. The rest is s (§7.7).
  - dS/S is 2.95e-5 and 6.02e-6. Round 3 had 2.4e-4 to 3.0e-4: **it fell tenfold with the folds gone**.
  - The deck's largest distance to the pebble is 1.3e-6 cm at 64 spans and 7.3e-8 at 128.
  - **The pebble tests structure only.** Its fill is flat, g is 0 everywhere, and every height is constant. The collocation is first exercised on the Shortboard.
- **G1 between the collocation points, the Shortboard (M).**
  - At the Greville points the miss is 1e-15. Between them the side seam's angle is `atan(miss / perp|P_w|)` to about 10% at every point read, 0 to 2.5 cm from each corner. The miss is the slope's interpolation error. perp|P_w| is the plan map's across component, normal to the foot.
  - **The miss comes from the ring.** g's wobble (period about 0.8 cm, two U spans, near the nose) stays with P_w frozen and goes with N frozen. **Corrected (§10.1):** the content is the ring's normal, but the fill can follow it. Refining U alone meets the gate.
  - **The plan sets the amplification.** perp|P_w| is not monotone: on the nose side it rises to 0.15 at 0.25 cm, falls to 0.07 at 0.6 cm, and is 1.0 at 2 cm.
    - The end blends move it. With 3 cm the nose seam's out-of-zone G1 is 1.66 degrees, with 12 cm it is 3.02 (6 cm: 2.69). There are no folds and no containment failures in either case.
- **Against the coordinator's 1/u reading (M).**
  - The angle is the miss over the plan's across speed, as argued.
  - But that speed is not c·u near the nose. It dips at 0.6 cm, inside the plan map's thin band.
  - The miss is not small outside the corner: 5e-3 at 2.2 cm.
  - So the failure is not confined to `cornerZone`. It reaches 2.4 cm at the nose and 2.0 cm at the tail on the deck.
  - The approach table's "angle × distance" column is confounded by where each sample falls between the Greville points. The miss/perp split is the reading to use.
- **The corners (M).**
  - Each corner has a limit normal, the same along rays at 5 to 85 degrees, but it is not the ring's (§8.2 refuted). **Corrected (§11.4):** that is resolution. Under U refinement the limit normal approaches the ring's (0.001 degrees at ×8) and the redundancy falls to 2e-4 degrees.
  - Each dropped equation's miss is the corner's redundancy: 2.0 to 3.2 degrees at the nose and 0.04 to 0.16 at the tail, whichever chain is solved first.
  - Reversing the order changes the heights by at most 1.3e-5 cm.
- **The body (M).**
  - The deck is within `curveFit` (2.7e-3 cm).
  - The bottom is not: 6.4e-3 cm at x 35.5, 0.43 cm in from the foot.
  - That point sits 2 cm from the ring foot's 1.1 degree peak against the panel (x 33.4). (A) It is §8.3's failure mode: sigB disagrees with the panel there, and the fill copies the ring's tangent plane. **Refuted (§10.4):** at x 35.5 sigB agrees with the panel to 1.7e-4.
- **E6 again, corner zones included** (largest |fill - authored|, cm, within 3 cm of the fill's edge):

| Station                                                      | Deck                                       | Bottom                                           |
| ------------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------ |
| tail x 0.5 / 1 / 2 / 5                                       | 1.8e-3 / 9.6e-4 / 3.8e-4 / 2.3e-3          | 2.7e-4 / 1.4e-4 / 9.8e-5 / 1.8e-5                |
| tail x 20 / 60 / 100                                         | 1.5e-3 / 2.7e-3 / 8.1e-4                   | 1.7e-3 / 4.7e-3 / 1.8e-3                         |
| nose tip - 0.5 / 1 (inside the nose corner zone, first read) | **2.1e-2** / 1.1e-3                        | **2.0e-2** / 1.6e-3                              |
| nose tip - 2 / 5 / 20 / 60 / 100                             | 1.4e-4 / 5.4e-5 / 2.3e-4 / 1.9e-3 / 7.3e-4 | 2.5e-4 / 5.3e-5 / 9.4e-5 / (no samples) / 1.9e-3 |

- **The signed profile in the end zones** is at most ±2.1e-2 cm in the first 0.05 cm and under 1.6e-3 beyond 0.25 cm. In the body it is at most 6.4e-3 cm, between 0.1 and 1 cm in.
- **G2 across the seams** is the authored step: 1.22 /cm on the pebble. On the Shortboard's side seams outside `cornerZone` it reaches 91 /cm (deck) and 52 /cm (bottom); where along the seam is not read. **Read in §10.2.** At the corner point itself it is unbounded, because the fill's normal is singular there.
- **Thickness against today's view mesh (M).**
  - **The gate fails at x 0.5 to 3 cm by vertical rays**: ours less today's is 0.031 to 0.040 cm, against `endThickness` 0.03. At 1 mm in along the tail it is 0.012.
  - The cause is the reference. At the failing points the mesh's own vertices agree with the authored deck to 2.6e-3 cm or better. The ray, between them, reads 0.034 to 0.044 under it: the linear triangles' chord across the curved deck near the rail. **Corrected (§10.3):** the rays converge to the authored panels under refinement, but not at h^2.
  - Against the mesh's vertices themselves (150 at the tail, at least 1 mm in), our top or bottom is within 8.0e-3 cm.
  - The ray reading stays the gated result. Which reference governs is the coordinator's call.
- **Round 3's largest body foot angles (M).**
  - Shortboard deck: 1.03 degrees at x 9.6, 9.7 cm from the tail fill corner.
  - Bottoms of all three boards: 1.5 to 1.8 degrees at x 158.7 to 158.8, and 0.9 to 1.1 at x 32.6 to 33.4. These are 1.2 to 2.9 cm from the stations at 157.48 and 30.48.
  - Swallow: the deck reaches 3.71 degrees and the bottom 2.65 at x 0.65 to 0.69, 14.6 to 14.9 cm of outline from the tail fill corner.
  - Deck peaks of 0.47 to 0.84 degrees sit at 1.1 to 1.3 cm from the nose fill corner, just outside `cornerZone`.
  - The others are not at the corner zone's edge.

### 9.4 Gates

- **Met.**
  - The pebble, every gate (the 1e-6 volume gate is not restated).
  - The Shortboard:
    - folds;
    - containment;
    - G0;
    - the stringer;
    - the deck's body;
    - E6 outside the nose corner zone.
- **Not met.**
  - The Shortboard's side seams outside `cornerZone`: 2.69 degrees (deck) and 2.04 (bottom), at the nose; 0.17 at the deck's tail.
  - The bottom's body: 6.4e-3 cm against 5e-3.
  - Thickness by rays at x 0.5 to 3 cm: up to 0.040 cm against 0.03. This is the reference (above).

### 9.5 Not tested

- The fish and the swallow fills.
- A ring refined near the nose (the substantive fix for the seam miss, §8.5).
- G2 fill ties (row 2).
- The corner device for rendering and B-rep (§8.4).
- 256 spans on the pebble.
- OCCT's view of the singular corners.

## 10. Stage 1b, round 5 (2026-12-09): four measurements on the ends

Run with `PATCH_PART=r5a` (items 1 and 2), `r5c` (item 3), `r5d` (item 4) and `r5e` (the stringer) in `clean-heights.measure.test.ts`. Device ring, seven lines, ring unchanged. Marked M, A or P.

Owner decision 2026-12-09: the stringer is smooth; the authored vee crease is not copied. `heightsOf` now holds the stringer row level across by default: the target is `h_x P_x,w`. `stringer: 'authored'` keeps round 4's crease reading, which m3b still uses, and `across: 'free'` is kept. Items 1, 2 and 4 read the side seams and the body. They come out the same under either stringer rule, and all were re-run on the smooth default. The only reading that moved is the bottom's tail end-seam G2 (§10.2).

### 10.1 The Shortboard's tail, today (M; smooth stringer, no refinement)

| Gate                                                 | Deck                                  | Bottom                | Budget              | Met                     |
| ---------------------------------------------------- | ------------------------------------- | --------------------- | ------------------- | ----------------------- |
| Folds (flips, plan-wrong), corner zones included     | 0, 0                                  | 0, 0                  | 0                   | yes                     |
| Containment, samples outside                         | 0 of 48000                            | 0 of 48000            | 0                   | yes                     |
| G0 along every seam (cm)                             | 8.6e-14                               | 8.6e-14               | exact               | yes                     |
| Stringer G1, kink outside the corner zones (deg)     | 4.9e-11                               | 2.5e-12               | 0.05                | yes                     |
| Stringer: difference from the authored bottom, max   | -                                     | 0.019 mm (x 10, y 1)  | reported, not gated | -                       |
| Side-seam G1 at the tail, outside `cornerZone` (deg) | **0.168**                             | 0.034                 | 0.05                | **deck no**, bottom yes |
| Thickness less the authored panels, tail x 0.1 (cm)  | -                                     | -                     | 0.03                | not read: only the ring |
| ... at x 0.5 / 1 / 2 / 3 (cm)                        | -1.5e-3 / -1.4e-3 / -1.4e-3 / -1.5e-3 | (one solid)           | 0.03                | yes                     |
| ... 1 mm in along the tail, inside both fills (cm)   | 1.2e-3 (47 points)                    | (one solid)           | 0.03                | yes                     |
| Curvature jump, side seam, tail end (/cm)            | 10.6 (the ring's side)                | 3.5 (the ring's side) | none                | -                       |
| Curvature jump, tail end seam (/cm)                  | 24.1 (the ring's side)                | 6.4                   | none                | -                       |

- **Thickness.** The rows compare against the authored panels (§10.2, item 3). Inside both fills the -1.4e-3 cm is the smoothing's price. At x 0.1 the 61 points lie in the ring, and there ours less today's rays is -1.8e-2 cm.
- **The nose** is outside this table. Its side seams miss the gate: 2.69 degrees on the deck and 2.04 on the bottom.

### 10.2 The numbers

**Item 1: refining the fill's U near the corners (M).**

- **Method.** Every U span that starts within 3 cm of outline of a corner is split ×2, ×4 or ×8 by knot insertion. The insertion goes into the plan net, the foot row B and the row laws.
  - The plan, G0 and the seam's parametrisation stay unchanged. G0 is at most 8.6e-14 cm on every seam at every factor.
  - The plan net is refined to the same shape, not rebuilt: exact insertion is the only way to keep the plan and the seams fixed.
  - In the table, the slope miss is the largest over 1 to 3 cm, outside `cornerZone`. The G1 angle is read by boundaryContinuity, also outside `cornerZone`.

| Refinement (first span, nose / tail cm) | Deck nose: miss, G1 deg | Deck tail         | Bottom nose       | Bottom tail   |
| --------------------------------------- | ----------------------- | ----------------- | ----------------- | ------------- |
| ×1 (0.077 / 0.085)                      | 1.3e-2, **2.69**        | 8.2e-3, **0.168** | 1.2e-2, **2.04**  | 1.6e-3, 0.034 |
| ×2                                      | 9.3e-4, **0.099**       | 1.2e-3, 0.020     | 8.4e-4, **0.070** | 1.8e-4, 0.006 |
| ×4                                      | 2.3e-4, 0.034           | 2.3e-4, 0.014     | 2.0e-4, 0.024     | 3.9e-5, 0.006 |
| ×8                                      | 5.9e-5, 0.013           | 5.8e-5, 0.014     | 5.1e-5, 0.014     | 9.9e-6, 0.006 |

- **G1 is the fill's resolution, not the ring's content.** From ×4 on, every end meets `g1Degrees` outside `cornerZone`, deck and bottom, nose and tail, with the ring frozen. This refutes "the fix is the ring's" (§8.5). The plan does not decide the result, so perp|P_w| was not decomposed.
- **The rate is h^2, not h^4, and the cause is measured.**
  - From ×4 to ×8 the miss falls 3.9 to 4.0 times per halving at every end, in the window 1.5 to 2.5 cm too.
  - The largest miss sits 0.017 to 0.075 cm from one of ×1's knots, which are K's knots.
  - The ring's normal is only C1 across K's knots, so g'' jumps there and a C2 fill follows it at h^2 (A).
  - **Test.** Raise those knots to multiplicity 2 inside the window: exact insertion, a C1 fill there. The window's miss then falls 9 to 33 times per halving (×2 to ×4 doubled: 33 at the deck nose, 16 at the deck tail).
  - The doubled knots alone, at ×1, already meet the gate everywhere: 0.020 and 0.014 degrees on the deck, 0.016 and 0.006 on the bottom, with 11 more controls.
- **Inside `cornerZone`** the miss falls only 3 to 4 times per halving, and `atan(miss / perp)` stays large: up to 41 to 87 degrees at the nose and 3 to 15 at the tail, within 0.7 cm. That is the corner's singular plan, which §8.4 leaves to the corner device.

**Item 2: the curvature jumps (M).** The jump is |κ_fill − κ_ring| across the seam, by boundaryContinuity, and each side's normal curvature across is read separately.

- **No peak sits in the body that would block a clean surface.** The largest body peaks:
  - Deck: 0.18 /cm at x 41.3, which is a 5.5 cm radius difference.
  - Bottom: 2.1 /cm at x 30.40, y 17.6, on the 30.48 station (radius about 4.8 mm). The others are 1.3 /cm at x 157.4, on the 157.48 station, and 1.2 at x 152.3.
  - All three belong to the ring's side: κ_ring is 2.2, 1.3 and 1.3, against κ_fill 0.08 or less. They are ring content at the stations.
- **The 91 /cm (deck) and 52 /cm (bottom) are not peaks.** They sit at 1.01 to 1.03 cm from the nose corner, the edge of `cornerZone`, where the profile still rises toward the corner.
  - Each is the fill's own curvature across: κ_fill is -91 and -51, κ_ring -0.17 and 0.46.
  - This is the tail of the corner singularity, cut at `cornerZone`.
  - Inward, along the seam, it shows as an oscillation with peaks of 31, 6.3 and 2.1 /cm at 1.26, 1.64 and 2.05 cm, the fill's side again.
- **Under refinement, G2 gets worse while G1 gets better.**
  - Side seams: deck 91, then 143, 154 and 152 /cm at ×1, ×2, ×4 and ×8; bottom 52, then 75, 78 and 78.
  - Tail end seam: on the deck 24, 24, 24, then 92 at ×8, where the fill reaches -106 at 1.0 cm.
  - On the bottom, under the smooth stringer: 6.4, 5.5, 9.3, then 30 at ×8, where the fill reaches 34.
  - Under the authored crease the bottom's tail end seam was 6.3, 13, 40, then 154 /cm, peaking 0.04 in w from the stringer. The smooth stringer removes most of that.
  - The fill is only G1-tied, so its curvature across is whatever the next row gives. Narrower spans give larger curvature.
- **The tail end seam's 24 /cm at the stringer (x 0.10, y 0.01) is the ring's.** κ_ring is -24.1 and κ_fill 1e-4, at the ring's tail tip, where it meets its mirror. It does not change with refinement.
- **At the tail's side seam** the jump is 10.6 /cm on the deck and 3.5 on the bottom, at the `cornerZone` edge, and both are the ring's: κ_ring is -10.1 and 3.5.

**Item 3: today's mesh at 1/2, 1/4 and 1/8 of its face size (M).**

- **Method.** The view grid (0.7 cm), the strip rows (14 and 10) and the loop's widest spacing (0.55 cm) are scaled together, and the laws are rebuilt on the finer loop.
  - The direct call at 1/1 reproduces the view mesh exactly.
  - Near the tail the loop spacing is 0.55, 0.275, 0.1375 and 0.069 cm; `spacingMin` did not bind.
  - The 1/4 and 1/8 grids (0.175 and 0.0875 cm) are finer than `meshPlan`'s budget floor, which the direct call bypasses.
- At round 4's failing points, rays less the authored panels, cm, at 1/1, 1/2, 1/4 and 1/8:

| Tail x | Rays less authored                 | Station max                                     | ray - authored | (orders) | Ours less authored |
| ------ | ---------------------------------- | ----------------------------------------------- | -------------- | -------- | ------------------ |
| 0.5    | -3.1e-2, -1.8e-2, -1.2e-4, +2.6e-3 | 3.1e-2, 2.5e-2, 9.5e-3, 3.3e-3 (0.3, 1.4, 1.5)  | -2.5e-4        |
| 1      | -4.0e-2, -2.4e-2, +1.4e-3, +2.5e-3 | 4.0e-2, 2.4e-2, 4.5e-3, 3.9e-3 (0.7, 2.4, 0.2)  | 1.1e-5         |
| 2      | -3.6e-2, -1.6e-2, +6.7e-4, +1.7e-3 | 3.6e-2, 1.6e-2, 2.2e-3, 3.0e-3 (1.2, 2.8, -0.4) | 1.4e-4         |
| 3      | -3.3e-2, +4.3e-4, +6.9e-4, +1.1e-3 | 3.3e-2, 1.1e-2, 3.7e-3, 1.9e-3 (1.6, 1.5, 1.0)  | -7.8e-5        |

- **The rays converge toward the authored panels, and ours sits on them.**
  - The 0.031 to 0.040 cm gap falls below 4e-3 at 1/4 and 1/8, while ours stays within 2.5e-4 of the authored panels at these points.
  - The mesh's own vertices over both fills agree with ours to 3.4e-3 or better at every size.
  - **So the gap is the mesh's, not a fill difference.**
- **But the order is not h^2.** It is 0.3 to 1.6 at the first halving and 1.4 to 2.8 at the second. Then it stalls at a floor of +1.9e-3 to +3.9e-3, where the rays read thicker than the authored panels.
  - (A) The floor is in today's mesh: its vertices sit 2e-3 to 3.4e-3 off our fills, which are on the panels to 1.5e-3, and the rays cannot read better than its vertices.
  - The brief's literal condition, "converges at about h^2", is therefore not met. The ray reading does converge, to within a few 1e-3 cm of the vertex and authored readings.
- **1 mm in along the tail**, ours less the rays is -1.21e-2, -1.19e-2, -1.11e-2 and -1.08e-2 at the four sizes, so it does not converge away. Ours less the authored panels there is 1.2e-3.
  - Today's mesh there is its rail strip, not the panels. Ours and today's differ by 0.011 cm, within the budget.

**Item 4: the bottom's body at x 35.5 (M; the numbers are in r5d.txt).**

- **No station kink.** At x 30.48 the one-sided dz/dx differ by 2.1e-5 at step 1e-2 and by 2.1e-6 at 1e-3, so the jump scales with the step, as in a smooth panel. The across slope's x-derivative behaves the same: 5.9e-8, then 6.0e-9.
- **sigB is not lagging at x 35.5.**
  - The law less the authored sigB is -1.7e-4 there, and the ring foot's angle to the panel is 0.125 degrees.
  - The law does lag at x 32 to 34.5: by up to +1.75e-2 at x 33.0 and -1.1e-2 at x 34. That is 44% of its 4e-2 value tolerance, with the ring angle up to 0.94 degrees.
  - There the authored sigB climbs from 0.038 to 0.071 within 1 cm: at a fixed y of 18.20, d(dz/dy)/dx jumps by 3.6 /cm across x 33.37, independent of the step. The panel's curvature breaks along a line that the foot crosses at about x 33.4.
- **What the fill misses is authored content narrower than its spans.**
  - Along the inward normal at x 35.5, the authored bottom's d2z/dn2 reads:
    - 4e-5 /cm outside the foot;
    - 0.64 at the foot, 0.38 at 0.05 cm in, 0.20 at 0.10 and 0.03 at 0.15;
    - 1e-3 by 0.4 cm in;
    - a spike of 0.14 at 0.8 cm in, which is a small slope break (a slope break shows in the central difference as a spike proportional to 1/h).
  - The same strip appears at x 30.48, 33.37 and 38.
  - The fill's first w knots lie 0.46, 0.93 and 1.85 cm in. A curved strip about 0.15 cm wide with κ about 0.65 /cm is worth κb²/2 ≈ 7e-3 cm of height (A), the size of the miss: -6.3e-3 cm, flat from x 35 to 38, not a peak at 35.5.
- **Verdict.** It is neither of the brief's two cases.
  - Not the station.
  - Not a lagging sigB at 35.5.
  - It is the authored bottom's sub-millimetre curvature strip at the tuck foot, with C1 breaks along both its edges: legacy section content the clean model would have to copy to meet `curveFit`.
  - The ring's lag at x 32 to 34.5 is a separate, smaller ring-side effect, under its tolerance.
  - Nothing was fixed.

**The smooth stringer's price (M).**

- The bottom's smooth fill less the authored height, across 0 to 3 cm from the stringer:
  - x 0.5, 1, 2, 5 and 10: largest 0.015 to 0.019 mm, at y 0.5 to 1 cm.
  - x 20: 0.008 mm.
  - x 30: 0.0008 mm.
  - x 183 to 187: at most 0.0012 mm.
  - At x 0.01 and 188 the stringer is not over the fill (the corner zones), so it was not read.
- It is nowhere over `curveFit` (0.05 mm), so there is no smoothed band to state.
- The body gate reads -6.34e-3 cm at x 35.5, the same with the smooth stringer, without a band, and with the authored crease. The coordinator's estimate, well under 0.1 mm, holds.

### 10.3 Not tested

- The refinement on the fish and the swallow, and over more than 3 cm.
- G2 ties; the curvature jumps are reported, not addressed.
- Today's mesh's vertex offset of about 2e-3 cm from the panels, the floor in item 3, is not traced to its source.
- Whether the bottom's curvature strip at the foot (item 4) is designed or an artefact of the legacy sections: that is the owner's call.
- The corner device and the limit normals, pending the OCCT probe.

## 11. The design as it stands after stage 1b

Round 6 (2026-12-09), updated in round 6b for the per-end default. The table below is `gates.md` from `PATCH_PART=vizfills`, inserted unedited. The ladder is from `PATCH_PART=r6ladder`. Both are in `clean-heights.measure.test.ts`. Marked M, A or P.

### 11.1 The pieces

- **The ring.** The band around the outline, built on K in u. It is frozen since round 4 with the device options: `footTie: 'g1'`, `footTangent: true`. Its normal is only C1 across K's knots (A, §10.2).
- **The plan map.** The Coons map of the foot loop. Its end blends are C2 steps that vanish `FILL_BLEND` (6) cm of outline from each corner. It is fixed before any height is solved. The corners are 180-degree corners, where the partials are collinear and the normal is singular.
- **The fills.** Bicubic, heights only, on U × W.
  - U is the ring's K cut at the corners, refined near them (below). W is mirrored, with a triple knot at the stringer.
  - **To the ring:** G0 exact on all four sides; G1 by collocation, exact at the Greville points and bounded between them.
  - **Inside:** C2 in u, C2 in w away from the stringer.
- **The refinement.** Exact knot insertion into the plan net, the foot row and the row laws. Every U span starting within `FILL_REFINE_REACH` (3) cm of a corner is split per end, by `FILL_REFINE`: 4 at the nose, 2 at the tail (§11.4's rule). The plan, G0 and the seam parametrisation are unchanged. **Corrected (round 6b):** round 6 split both ends into 4.
- **The stringer.** G1, level across: the target is `h_x P_x,w`. It is C0 in parameter at the triple knot and G1 in geometry.
- **The feet.** The fills meet the ring at its deck and tuck feet. The tie is G1, not G2 (owner).

### 11.2 Defaults and options (clean-heights.ts)

- **Defaults:** `refine` at `FILL_REFINE` (`{nose: 4, tail: 2}`) within `FILL_REFINE_REACH`, and `stringer: 'smooth'`.
- **Options that reproduce round 4:** `refine: 'off'` and `stringer: 'authored'`.
  - M: m3b, run with both set, prints a text identical to the run before the defaults changed, once its three timing lines are stripped (`diff` is empty). Re-proved on the per-end default in round 6b.
- **Other options:** `across: 'free'`, `first: 'columns'`, `blend`, and `refine: {factor, reach, double}` for studies. `factor` is a number or `{nose, tail}`.
- **The fast test** (`clean-heights.test.ts`) runs on the defaults. It checks:
  - G0 on four sides;
  - the plan equal to the unrefined plan map's to 1e-9;
  - each end's first span split by its own factor;
  - row 1 exact at every refined Greville point;
  - the stringer under 1e-6 degrees;
  - the solid closing.

### 11.3 The Shortboard's gates on the defaults (M, one run)

| Gate                                                                                                                       | Value                                                                                    | Budget      | Met         |
| -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------- | ----------- |
| folds (flips + plan-wrong), corner zones included, deck / bottom                                                           | 0 / 0                                                                                    | 0           | met         |
| containment, samples outside, deck / bottom                                                                                | 0 / 0                                                                                    | 0           | met         |
| G0 along the foot, all four seams (cm), deck / bottom                                                                      | 8.55e-14 / 8.59e-14                                                                      | 1e-9        | met         |
| solid closure: the fills share the ring corners, every seam G0 as above, deck over bottom (least deck - bottom inside, cm) | corners shared; 5.99e-1                                                                  | shared, > 0 | met         |
| side-seam G1 outside cornerZone, deck nose (deg)                                                                           | 3.36e-2                                                                                  | 0.05        | met         |
| side-seam G1 outside cornerZone, deck tail (deg)                                                                           | 2.01e-2                                                                                  | 0.05        | met         |
| side-seam G1 outside cornerZone, bottom nose (deg)                                                                         | 2.43e-2                                                                                  | 0.05        | met         |
| side-seam G1 outside cornerZone, bottom tail (deg)                                                                         | 5.75e-3                                                                                  | 0.05        | met         |
| stringer G1, kink outside the corner zones (deg), deck / bottom                                                            | 7.25e-11 / 3.26e-12                                                                      | 0.05        | met         |
| body against the authored panel, deck (cm)                                                                                 | -2.71e-3                                                                                 | 0.005       | met         |
| body against the authored panel, bottom (cm)                                                                               | -6.37e-3                                                                                 | 0.005       | **not met** |
| E6 tail stations, deck, largest abs(fill - authored) within 3 cm of the edge, corner zones included (cm)                   | -2.67e-3 (tail x 60)                                                                     | 0.03        | met         |
| E6 nose stations, deck, largest abs(fill - authored) within 3 cm of the edge, corner zones included (cm)                   | -2.10e-2 (nose tip - 0.5)                                                                | 0.03        | met         |
| the nose end, E6 nose tip - 0.5, deck (cm)                                                                                 | -2.10e-2                                                                                 | 0.03        | met         |
| E6 tail stations, bottom, largest abs(fill - authored) within 3 cm of the edge, corner zones included (cm)                 | 4.73e-3 (tail x 60)                                                                      | 0.03        | met         |
| E6 nose stations, bottom, largest abs(fill - authored) within 3 cm of the edge, corner zones included (cm)                 | -1.97e-2 (nose tip - 0.5)                                                                | 0.03        | met         |
| the nose end, E6 nose tip - 0.5, bottom (cm)                                                                               | -1.97e-2                                                                                 | 0.03        | met         |
| thickness less the authored panels, tail x 0.1, inside both fills (cm; the 1/8 mesh's rays beside)                         | no point inside both fills                                                               | 0.03        | reported    |
| thickness less the authored panels, tail x 0.1, ring only (cm; rays beside)                                                | -4.72e-2 (61 points; ours less the rays -2.30e-2)                                        | 0.03        | **not met** |
| thickness less the authored panels, tail x 0.5, inside both fills (cm; the 1/8 mesh's rays beside)                         | -1.46e-3 (58 points; ours less the rays -4.27e-3)                                        | 0.03        | met         |
| thickness less the authored panels, tail x 1, inside both fills (cm; the 1/8 mesh's rays beside)                           | -1.41e-3 (60 points; ours less the rays -3.60e-3)                                        | 0.03        | met         |
| thickness less the authored panels, tail x 2, inside both fills (cm; the 1/8 mesh's rays beside)                           | -1.43e-3 (60 points; ours less the rays -3.14e-3)                                        | 0.03        | met         |
| thickness less the authored panels, tail x 3, inside both fills (cm; the 1/8 mesh's rays beside)                           | -1.47e-3 (60 points; ours less the rays -2.05e-3)                                        | 0.03        | met         |
| thickness less the authored panels, 1 mm in along the tail, inside both fills (cm; rays beside)                            | 1.25e-3 (47 points; ours less the rays -1.11e-2)                                         | 0.03        | met         |
| thickness less the authored panels, 1 mm in along the tail, ring only (cm; rays beside)                                    | -1.94e-2 (117 points; ours less the rays -9.45e-3)                                       | 0.03        | met         |
| curvature jump outside cornerZone, deck w=0 / ring + (/cm)                                                                 | 1.54e+2 at x 186.42 y 0.47; 1.00 cm from the nose corner, 185.07 cm from the tail corner | reported    | reported    |
| curvature jump outside cornerZone, deck u=sN / nose (/cm)                                                                  | wholly inside cornerZone                                                                 | reported    | reported    |
| curvature jump outside cornerZone, deck u=sT / tail (/cm)                                                                  | 2.41e+1 at x 0.10 y -0.01; 187.29 cm from the nose corner, 5.78 cm from the tail corner  | reported    | reported    |
| curvature jump outside cornerZone, bottom w=0 / ring + (/cm)                                                               | 7.78e+1 at x 186.43 y 0.52; 1.00 cm from the nose corner, 185.13 cm from the tail corner | reported    | reported    |
| curvature jump outside cornerZone, bottom u=sN / nose (/cm)                                                                | wholly inside cornerZone                                                                 | reported    | reported    |
| curvature jump outside cornerZone, bottom u=sT / tail (/cm)                                                                | 5.53e+0 at x 0.06 y -0.98; 187.34 cm from the nose corner, 4.88 cm from the tail corner  | reported    | reported    |
| the fill's build, deck: time (ms), controls                                                                                | 100 ms; 123 x 35                                                                         | reported    | reported    |
| the fill's build, bottom: time (ms), controls                                                                              | 89 ms; 123 x 35                                                                          | reported    | reported    |

- **Changed from round 6's table** (×4 at the tail then, ×2 now):
  - deck tail side-seam G1: 1.38e-2 → 2.01e-2 degrees, still met;
  - the bottom's tail end-seam jump: 9.33 → 5.53 /cm;
  - the fills: 133 → 123 controls in u;
  - thickness 1 mm in: 1.22e-3 → 1.25e-3 cm;
  - the x 1 rays: -3.61e-3 → -3.60e-3;
  - build times.
  - Nothing else moved.

- **Not met.**
  - The bottom's body: -6.4e-3 cm against 5e-3, at x 35.5. It is the tuck-foot strip (§10.2, item 4), which the owner has yet to decide.
  - The ring-only thickness at x 0.1 against the authored panels: -4.7e-2 cm against 0.03. There the authored panels are not today's surface either: ours less the 1/8 mesh's rays is -2.3e-2.

### 11.4 The refinement ladder (M)

Each run refines both ends by the same factor, ×1, ×2, ×4 and ×8, within 3 cm; the readings are per end. The jump is |κ_fill − κ_ring| across the side seam.

| End         | G1 outside cornerZone, ×1 / ×2 / ×4 / ×8 (deg) | Jump peak outside cornerZone (/cm), at cm | Inside cornerZone, 0.05-0.1 / 0.1-0.25 / 0.25-0.5 / 0.5-1 cm, ×4 → ×8 (/cm) | Width over 10 /cm, ×4 / ×8 (cm) | Authored panel's κ across there (/cm) | Rule            |
| ----------- | ---------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------- | ------------------------------- | ------------------------------------- | --------------- |
| Deck nose   | 2.69 / 0.099 / 0.034 / 0.013                   | 91, 143, 154, 152 at 1.00-1.03            | 1.22e4 / 6.0e3 / 3.0e3 / 3.6e3 → 1.24e4 / 6.1e3 / 3.0e3 / 3.6e3             | 0.71 / 0.35                     | -0.09                                 | settles (-1.3%) |
| Deck tail   | 0.168 / 0.020 / 0.014 / 0.014                  | 10.6, 10.7, 10.7, 10.7 at 1.01-1.05       | 183 / 30 / 8.0 / 10.7 → 185 / 29 / 8.1 / 10.7                               | 0.66 / 0.66                     | -0.025                                | settles (-0.1%) |
| Bottom nose | 2.04 / 0.070 / 0.024 / 0.014                   | 52, 75, 78, 78 at 1.00-1.01               | 1.05e4 / 5.4e3 / 2.7e3 / 3.0e3 → 1.05e4 / 5.4e3 / 2.7e3 / 3.0e3             | 0.32 / 0.32                     | 0.007                                 | settles (+0.1%) |
| Bottom tail | 0.034 / 0.006 / 0.006 / 0.006                  | 3.5 at every factor, at 1.00-1.02         | 16 / 10 / 6.3 / 4.4 → 16 / 10 / 6.3 / 4.5                                   | 0 / 0                           | -4e-4                                 | settles (0.0%)  |

- **The rule** (round 6b, written once, as corrected below): per end, the default is the smallest factor f in 1, 2, 4, 8 for which G1 is met outside `cornerZone` on every seam of both fills. Deck and bottom share the factor, the larger of the two. Nothing beyond that smallest factor is taken, because the end seams' own curvature grows about 4 times per doubling from ×2 on (below): it is the price of refining, reported and not gated.
  - **Corrected (coordinator, after the round 6b report).** The first wording added a second condition, "no seam's jump peak grows by more than 10% from f to 2f". Read literally it has no admissible factor at the tail: ×1 misses G1, ×2 fails it (the bottom's end-seam jump grows 69% from ×2 to ×4), and ×4 fails it (281% and 220% to ×8). The coordinator had compared ×1 with ×2. The condition is dropped; the end-seam growth is reported instead.
- **Which seams the rule reads.**
  - At the nose: the side seams. The nose's end seam (u = sN) lies wholly inside `cornerZone`, so the rule cannot read it.
  - At the tail: the side seams and the end seam (u = sT).
- **Corrected (round 6b):** round 6 read the side seams alone and set ×4 at every end.
- **The end seam at the tail, max jump outside `cornerZone` with the fill's own |κ| across beside it (/cm):**

| Tail end seam | ×1   | ×2   | ×4   | ×8   |
| ------------- | ---- | ---- | ---- | ---- |
| Deck, jump    | 24.1 | 24.1 | 24.1 | 91.8 |
| Deck, own κ   | 6.1  | 3.9  | 20.7 | 106  |
| Bottom, jump  | 6.41 | 5.53 | 9.33 | 29.8 |
| Bottom, own κ | 2.2  | 1.8  | 8.2  | 33.8 |

- **Defaults:**
  - **Nose ×4.** ×2 misses G1 (0.099 and 0.070 degrees), and the side seam settles from ×4 to ×8. The price: the nose's end seam, wholly inside `cornerZone`, has its own curvature growing about 4 times per doubling from ×2 (0.1-0.25 cm bin, deck: 129 at ×2, 611 at ×4 /cm), where the reading is a few micrometres wide and reported only.
  - **Tail ×2.** G1 is met (0.020 and 0.0058 degrees). The end seam's jump at ×2 is the ring's tip on the deck (24.1) and 5.53 on the bottom, below ×1's 6.41; at ×4 the bottom's reaches 9.33.
- **The side seam's peak sits at the edge of `cornerZone` and is the fill's curvature.** At the nose, κ_fill is -154 and κ_ring -0.14 on the deck. At the tail, the peak is the ring's: κ_ring -10.1 (deck) and 3.5 (bottom).
- **Inside `cornerZone` the jump is far larger at the nose, but it is settled.**
  - It is 3.0e3 to 1.2e4 /cm from 0.05 to 1 cm, constant from ×4 to ×8 to 3%. That is a radius of a few micrometres, reported and not gated.
  - Only within 0.05 cm of the corner point does the reading grow with refinement (5e4 to 4e5 /cm). That is the singular point itself.
- **The growth does not track the corner redundancy (M).**
  - The dropped corner equations' G1 falls 2.34, 0.37, 0.015 and 2.2e-4 degrees at the deck nose, from ×1 to ×8. The bottom nose falls 2.02 to 1.6e-4.
  - The fill's limit normal along the 85-degree ray at t = 1e-6 approaches the ring's: 4.6, 0.74, 0.031 and 0.001 degrees on the deck nose.
  - So the corners' four equations are consistent in the limit. Round 4's disagreement was resolution, and the jumps settle while the redundancy falls ten-thousandfold.
- **The end seams' own curvature grows about 4 times per doubling (M, round 6b).** This is the fill's |κ| across the seam, not the jump.
  - **Tail, outside `cornerZone`:** ×4 → ×8 is 5.1 (deck) and 4.1 (bottom); ×2 → ×4 is 5.4 and 4.5; ×1 → ×2 falls (0.63 and 0.82).
  - **Tail, inside `cornerZone`** (the four bins): on the deck, 3.9 per doubling from ×2 to ×4 and 3.7 from ×4 to ×8, but 13 to 16 from ×1 to ×2. On the bottom, 2 to 5.
  - **The nose's end seam grows inside the zone too** (reported, not gated). Deck bins from 0.05 to 0.5 cm, ×1 → ×8:
    - 0.05-0.1 cm: 252 / 401 / 825 / 4.4e3;
    - 0.1-0.25 cm: 7.8 / 129 / 611 / 2.6e3;
    - 0.25-0.5 cm: 0.09 / 1.1 / 4.0 / 16.
    - That is 3.8 to 5.4 per doubling from ×2 on, and 12 to 16 from ×1 to ×2. The bottom is the same within 10%.
  - **Reading.** From ×2 on, the ratio of about 4 is the 1/h^2 amplification of the interior columns' independent solves in w (A, the coordinator's argument; the ratio is M). The first doubling, 12 to 16 inside the zone, is not explained by it and is not traced.
  - Not fixed; stage 2 owns the u-coupling of the nearest columns.
- **Today's mesh cannot give a curvature reading.** It is linear between its rows, so the authored column reads the board's definition directly.

### 11.5 Measured, argued, not tested

- **Measured.** Everything in §11.3 and §11.4, the empty m3b diff (round 6 and 6b), and the 3D page's file (`viz-fills.json`, regenerated in round 6b).
  - Rings: device ring, three boards.
  - Fills: the Shortboard's two, 400 × 41, u from the nose corner to the tail corner.
  - Gate records: from the same run.
  - Every grid decodes to nu × nv × 3 Int16.
  - At the four 180-degree corners no cell of the fills' grid has zero area. The corner vertex's mean of its grid-triangle normals is 31 degrees (deck nose), 29 (bottom nose), 6.3 (deck tail) and 0.6 (bottom tail) from the ring's normal.
- **Argued.**
  - The ladder's h^2 rate comes from the ring's C1 normal.
  - The end seams' growth of about 4 per doubling is the 1/h^2 amplification of the per-column solves.
  - The strip at the bottom's foot (§10.2) explains the body miss.
- **Not tested.**
  - The fish and the swallow fills, and the round-tail family (round 7).
  - A reach other than 3 cm.
  - G2 ties.
  - The corner device and limit normals (the OCCT probe).
  - The ring's x 0.1 thickness against today's rail.
  - The cause of the end seams' 12 to 16 times first doubling.
  - A per-end factor read with each end refined alone: the ladder refines both ends together.

### 11.6 Decided, and still the owner's

- **Decided by the owner.**
  - The stringer is smooth; the authored vee crease is not copied.
  - The foot tie is G1, not G2.
  - Thickness is read against the authored panels at 0.03 cm, with the mesh reading beside it.
- **Still the owner's call.**
  - Whether the bottom's tuck-foot strip is copied (the bottom body gate depends on it).
  - Constant versus per-column lambda.
  - G2 across the seams.
  - What to accept inside `cornerZone`, where the nose's jump is 3e3 to 1.2e4 /cm and its end seam's own curvature reaches 825 /cm at ×4 (0.05-0.1 cm).
  - Notched tails: the standing answer is "trim the notch only". Section 12.2 finds the no-trim route possible on the plan map; heights are tested after the ends work, and only then is it put to the owner again.

## 12. Round 7: three probes on the frozen commit `d0f8bdf` (2026-12-10)

Three independent probes, nothing tuned, no budget touched. M = measured, A = argued, P = proposal. Code: `clean-family.measure.test.ts`, `test-support/clean-notch.ts` with `clean-notch.measure.test.ts`, and the `heights` and `heights-shortboard` variants of `clean-fills-step.occt.test.ts`.

### 12.1 The round-tail family

The ring and the heights fills at their 6b defaults, unchanged, on the Funboard (228.6 x 54.6 cm) and the Longboard (274.3 x 57.8 cm). The fixture `mirror` is the Shortboard (bit-identical rows), so there are two new boards, not three.

- No refusal, no fold, containment exact, G0 at most 1.7e-13 cm, the solid closes, stringer G1 at most 2.8e-2 degrees (M).
- Rows met in the Shortboard table's own grouping: Shortboard 22 of 24, Funboard 13 of 23, Longboard 18 of 23 (M). The 22 of 24 does not carry over to round ends.
- Funboard: deck side-seam G1 6.69e-2 degrees at the nose (peak 12 to 25 cm from the corner, outside the 6 cm blend and the 3 cm refinement) and 5.78e-2 at the tail, against 0.05. Deck tail E6 4.27e-2 and thickness 3.0 to 4.0e-2 at x 0.5 to 2 against 0.03: the ring's tail foot is already +5.15e-2 cm over the authored deck at x 0.32 (Shortboard +1.25e-3), so these begin in the ring. Bottom body -2.50e-2 against 5e-3 cm, at an authored 4.2 degree stringer crease that the smooth stringer removes (A).
- Longboard: side seams met (3.15e-2 at most), tail thickness within 1.5e-3 cm; deck nose E6 4.15e-2 at 1 cm from the tip, made inside the fill; bodies -1.12e-2 and -8.33e-3.
- The body gate (curveFit 5e-3 cm) is met by 1 of 6 fills, the Shortboard deck. Three patterns: the tuck strip (Shortboard and Longboard bottoms, 0.4 to 0.6 cm in from the side edge), the stringer (Funboard bottom), and deep, about 8 cm from a round nose (Funboard and Longboard decks; cause unknown).
- End-seam G1, not gated today: Longboard deck nose 7.48e-2, Funboard 4.94e-2 (Shortboard tail 7.6e-3).
- Reading (A, untested): `FILL_BLEND` (6 cm) and `FILL_REFINE_REACH` (3 cm) are absolute lengths chosen on the Shortboard, whose fill corner lies 0.19 cm from the tip; on a round end it lies 3 to 4 cm from it. Principle 3 says such lengths come from the geometry.
- P, for the owner (not adopted in code; both readings stay in the table): judge the ring-only thickness rows against the rays of today's mesh rather than `sec.height` outside the panel (Longboard -2.70e-1 against the panel, -2.2e-3 against the rays), which changes what the gate measures; gate all four end seams. Until the end lengths follow the geometry and every board is re-gated, claim the Shortboard's end type only.
- Unread, not met: the E6 stations at x 20, 60 and 100 have no samples on some boards (aliasing with the u grid).
- Not tested: the asymmetric board (structural), boards with bottom features, any option change.

### 12.2 The notch as the fill's own edge (plan map only)

Fish-shortboard and swallow-shortboard, deck and bottom. The alternative to "trim the notch only": the fill's tail edge u = 0 is the ring's foot from the wing-tip fillet round the walls and the crotch (w = 1/2), the plan map is today's Coons form, and nothing is trimmed. No heights, no solve.

- Two conditions for a fold-free map. (1) On the stringer the map folds where alpha' d > |B_x'|, so the tail blend length l must exceed about 2.4 times the notch depth d (fish 6.5 to 7.1 cm, swallow 10.9 to 11.5 cm); l = 6 cm, 1 d and 1.5 d fold, by up to 56 cm2, with grid points up to 5.2 cm outside the foot loop (A, confirmed by M). (2) The corner must be where the fill's own foot heads -135 degrees. The outline's bisector point leaves a hairline fold at the crotch on three of the four feet (the foot there heads -87 degrees, forward of the -90 limit), and the fillet's start folds on the side foot 1 to 2 cm from the corner (M).
- At l = 3 d (19 to 35 cm of outline) with the corner on the foot at -135 degrees: 0 of 2.0 to 2.9 million samples with det J <= 0, 0 flips and 0 plan-wrong in the fold scan, 0 of 40,602 points outside the foot loop, area equal to the loop's to 1.2e-8 (relative), min |det J| 0.236 to 0.263, stringer aspect 1.15 to 3.81, iso-line angle 73 to 155 degrees one centimetre in from a notch wall (M). l = 2 d is fold-free but marginal (fish deck min |det J| 8.9e-3, stringer aspect 2,875).
- Price (P, not measured): a 19 to 35 cm blend whose rows follow shifted notch chains. Stage 2 on this map shares the ring's tail foot row as today, ties the first columns along the whole notch chain, adds 2 x 2 blocks at the wing-tip corners, and must read the wing-interior and 1 mm thickness gates inside the blend.
- Not tested: heights, G1, any solve; the bat and other notched boards; headings other than -135 degrees; l between 2 d and 3 d; whether a 19 to 35 cm blend changes the body gates.
- The standing answer is unchanged: trim the notch only (one trimmed fill per notched face; needs G0/G1 along the trim curve in (u, w) and a new budget). A fold-free map is necessary, not sufficient: if the heights probe on the swallow-shortboard, after the ends work, shows that the wings keep their thickness and the gates hold, the no-trim route (no trimmed surface at all) goes back to the owner.

### 12.3 The heights fill through OpenCascade

Full tables in `clean-corners-step.md` section 8. Routes T (`trimmedOnly`), Ta (T with `pcurves: 'always'`), B and A, on the 20 x 8 x 0.8 cm pebble and on the Shortboard, device ring, defaults.

- One valid solid (1 / 1 / 6 / 12 / 8) on every route and both solids; `importStep` reads each; the fold scan of the read-back finds 0 flips on all six faces of both (M).
- Route T tolerance after read-back: 5.73e-6 mm (pebble), 4.17e-6 (Shortboard), 0.57 and 0.42 times the declared 1e-5, inside geom's 2x bound; exact pcurves 1.0e-7 at +0.5 to +0.7 % bytes (M). The pebble's rise from 1.97e-6 is the corner refinement (one-factor test).
- `surfaceNormal` at a corner point is unusable: unit and inward at 8 of 8 on the pebble, unit but 40 to 73 degrees off our limit normal on the Shortboard. Take the normal one step in from our own derivatives, never from OpenCascade (M, P).
- Mesh vertex normals at the fill corners point inward at the nose corners: pebble T 2 of 8, exact 0; Shortboard T 4 of 8, exact pcurves 3 of 8 (0 of 8 only without refinement). Exact pcurves do not clear them in general, which corrects sections 0 and 6.4 of that note (M). Cause open (A).
- Shortboard mesh at 0.01 mm: 2.53 million triangles, about 57 s, volume -8.2e-5 against ours. The refinement costs bytes (+34 % pebble, +18 % Shortboard) and triangles (+39 % Shortboard) (M).
- Open: why the mesher's nose-corner normals flip; the bottom's nose corners, where a point 0.1 mm off along our normal projects 0.039 mm from the surface; other readers, downstream operations, notched tails.

## 13. Rounds 8 and 9: the ends again (2026-12-10, `03c0e06`, `b606207`)

M = measured, A = argued, P = proposal. Code: `test-support/clean-gates.ts`, `test-support/clean-gates-authored.ts`, `clean-hash.measure.test.ts`, `clean-ringtail.measure.test.ts`.

### 13.1 One definition of "met" (code only)

The 31 declarations that `clean-heights.measure.test.ts` and `clean-family.measure.test.ts` both carried now live once, in `clean-gates.ts` (224 lines) and `clean-gates-authored.ts` (325); the two tests shrink from 2,513 to 2,103 and from 1,120 to 708 lines. Proof (M): the dumps of part m3b, of the family run on the Shortboard, Funboard and Longboard, and a sha256 of the control arrays and knots of the ring band and both fills (`clean-hash.measure.test.ts`) are identical before and after, with timings masked and the hashes byte for byte.

- The thickness-at-station sampler read 15 of 112 stations at zero samples (the u grid aliased with the station). A station with no grid sample is now also read at its own x. The 97 stations read before are unchanged; the 15 are now read and all are met (largest 7.90e-3 cm, Funboard bottom, nose tip - 100). Only the Longboard's two E6 tail rows change (deck -2.50e-3 to -4.18e-3, bottom 2.98e-4 to 5.67e-3 cm, both met). The Shortboard's judged rows are unchanged (M).
- Part m3b is round 4's reading (authored stringer, unrefined 94 x 35 fill) and reports 9 unmet items; the 22 of 24 of the defaults comes from the family test and `vizfills`. The row-to-budget comparison is still written inline three times (P: one `gateRows`).

### 13.2 Where the Funboard's tail miss starts: the ring's height laws

The ring at the family's settings, nothing tuned or changed; `clean-ringtail.measure.test.ts`.

- The Funboard deck's +5.15e-2 cm at x 0.32, y 1.76 (the fill's tail edge is the ring's foot) is d1 = A + B with A = +4.81e-2 (93 %), the height law `zqd` missing its own data, and B = +3.4e-3 (7 %), plan offset times slope (M). The foot's height is exactly the fitted law; the law's held-out error on K is 4.82e-2 cm at 1.77 cm of arc from the tail tip, 9.6 times curveFit (M).
- Why (A): K is the union of the outline's, the band's and the tuck's own knots; the height laws get none. K's last interior knot is 3.72 cm from the tail tip on the Funboard, against 2.12 on the Longboard and 1.37 on the Shortboard, `zqd` is pinned flat at the tip, and the deck falls 0.18 cm over the first 1.8 cm of foot, so the last span cannot follow. A diagnostic refit of the law on K plus one knot at 1.77 cm brings the tail error to 5.02e-3 (M; the law only, the ring and fills not rebuilt).
- Not the measurement (E6 reads one plan point; the foot's height follows the foot, not the outline: a height read at the outline would give -0.200), not the board's data (smooth; the Shortboard at the same slope has A = 1.7e-4), not the tip-normal device (a counterfactual moves the worst d1 from 5.15e-2 to 4.90e-2) (M).
- The ring's held-out law errors on K exceed `lawFit` and `curveFit` on all three boards and `probeFrom` only reports them: `sigD` misses `lawFit` by 61 to 420 times; on the Shortboard `zd` and `zr` miss at the nose (1.4e-2 and 2.0e-2 cm), a candidate (A, untested) for the "first 3 % up to 0.3 mm off" of section 10. Stage 1a was accepted by thickness and E6 rows, not by these reports (M).
- Reading (A, untested): the end resolution has one cause with three faces. K takes its knots from the outline, band and tuck; it is also the fill's u basis. The height laws lack knots at the Funboard's tail; the fill's refinement is a fixed reach and factor added afterwards, while the Funboard's side-seam peak lies 12 to 25 cm from the nose; the notch map needs a blend of 3 times the notch depth. Knots chosen from the data (insertion on the held-out law error and the seam's G1) would replace the fixed reach and factor. Section 13.3 tests the fill's part (the reach is the cause of the Funboard's nose peak); rebuilding the ring with knots for the height laws is not tested.
- P (the owner's call): gate the ring's held-out law errors against their budgets and give the height laws knots of their own near both ends (or `k 'all'`, untested), then re-run the family; until then claim the ring for the Shortboard's end type only.

The design note that answers sections 13.2 and 13.3 is `clean-ends-resolution.md` (a proposal; not built).

### 13.3 The end lengths: a sweep (`clean-sweep.measure.test.ts`, frozen `b606207`)

The default setting plus blend {6, 12, 24} cm x refinement reach {3, 10} cm x a uniform factor {1, 2, 4, 8}, and 12 extra settings at reach 30 (the Funboard's peak lies at 14 to 20 cm), on the Shortboard (control), Funboard and Longboard: 111 settings, no refusal, no fold. The family's per-board core was moved once, not copied, into `test-support/clean-run.ts` and `clean-rows.ts` (proof: the family dumps and the sha256 file are identical before and after). The sweep's default setting reproduces the family's rows exactly, 61 of 61 on each board (M).

- The reach is the cause of the Funboard's deck-nose side-seam G1 peak (M): 6.7e-2 degrees at 14.0 cm of outline from the corner, on a 3.80 cm span of K, stays at reach 3 whatever the factor; reach 10 moves it out to 19.5 cm (5.4 to 5.7e-2); reach 30 removes it (1.1e-1, 2.1e-2 and 3.2e-3 at factors 1, 2 and 4; G1 falls as h^2.4 to h^2.7). The peak sits just outside the refined window, not where K is coarsest (K is coarsest 27 to 56 cm out, where G1 is small).
- The 3 cm reach is 7.5 K spans at the Shortboard's nose, 0.8 at the Funboard's and 0.65 at the Longboard's (M). P: state the reach in K spans (about 8 is the Shortboard's own and the Funboard's reach 30), or better choose it from the measured seam residual, and choose each end's factor by the same rule.
- A longer blend alone does not meet the Funboard (blend 24, reach 3, x4: nose 5.0e-2, tail 7.0e-2; the reach removes the peak, the blend moves it). In the asked grid only blend 24 with reach 10 at a uniform x4 meets all four side seams on all three boards (Funboard 4.7e-2, a 6 % margin; 172 / 58 / 74 columns against 123 / 45 / 53); at reach 30, x4 meets at every blend (at most 3.4e-2) (M).
- Blend 12 to 24 also meets the Funboard deck body (-7.8e-3 to 4.1e-3) and the Longboard deck nose E6 (4.2e-2 to 2.6e-2): rows met Funboard 13 to 18, Longboard 18 to 19, Shortboard 22 of 24 at every setting (M). P: derive `FILL_BLEND` from the end geometry as well.
- Reach costs columns, not curvature jump (M): Funboard 45 to 79 columns at reach 30 x4 (+76 %), Shortboard 123 to 238, Longboard 53 to 110. The end-seam jump follows the end factor only (Funboard nose, bottom: 1.5e1, 1.3e2, 4.7e2 and 1.7e3 per cm at x1, x2, x4, x8); its tail stays 7.7 and could take x8 at no jump cost, so the tail x2 rule is the Shortboard's and the Longboard's, not a law.
- No end length moves the ring-side misses (M): Funboard deck E6 tail 4.3e-2, thickness at x 0.5 4.0e-2, bottom body -2.5e-2; Longboard bodies -1.1e-2 and -8.3e-3; the ring-only rows; the end-seam G1 (Longboard 7.5e-2, Funboard 4.9e-2). Of the Funboard's 10 unmet rows 5 are end-length rows, of the Longboard's 5 one; the rest is the ring or the authored data (section 13.2).
- Not tested: reach above 30 or in K spans; blend under 6; a different factor per end or per zone (only the default is non-uniform); the G1 profile beyond the largest value per end; boards with notches; STEP.

### 13.4 Round 10, rung R1: the ring's height laws given knots where they miss (`clean-knots.ts`, frozen `5d013fc`)

The loop of `clean-ends-resolution.md` Q1 as amended (a law's over-budget span asks for a knot at its midpoint; a refused span is set aside and the loop goes on; cap twice the start), behind `ProbeOptions.grow` (study tests: `CLEAN_GROW=1`). Pinned: native route, `step` 0.1, `spacing` 0.05, `k 'rail'`, `minData` 2, fills at today's constants, one run per board per arm. With the flag off every number is as before: the sha256 of the ring band, deck and bottom control arrays is identical before, flag off, and final code (`9da3f921...`, 9 of 9 lines); the before arm reproduces 22 of 24, 13 of 23 and 18 of 23 (M).

- Step 0, the data (M): the first and last authored stations are at x 0.9525 and 185.35 (Shortboard), 226.06 (Funboard), 271.78 (Longboard); beyond them `alongAt` holds the end station's v(u), so only plan, rocker and deck are data there. All five places of the note lie in those strips. The Funboard `zqd` at 1.77 cm is smooth: its 4.8e-2 miss is a K gap, not data. `sigD` and `sigB` change by 7 to 9e-2 within 0.01 to 0.02 cm of outline, at 4.97 cm (Shortboard `sigD`, x 0.77), 5.955 cm (Funboard `sigB`, x 226.5) and about 6.7 cm (Longboard `sigD`) from the tips, and at other places along the boards (Shortboard x 33-36, 64-68, 158-162). None sits at a station edge, and no deck station curve has a corner (the crease probe refutes that cause). The cause is not located, and R1's own label, "defects of the authored reference", is not established: these laws are the panel's gradient read at a point q that our own rail-width rule places, so that rule, the extrapolation and the sampling are all candidates (A). **Corrected in 13.5: the crease probe aliased; the steps are creases of the authored panel (M).**
- The loop (M): K interior 39 to 78 (Funboard, stopped by the cap), 96 to 134 (Shortboard), 53 to 106 (Longboard, exactly the cap). All 130 knots (39, 38, 53) and all 97 refused spans were first asked by `sigD` or `sigB`; no other law asked for a knot. A refused span takes 4 to 5 bisections to reach (each half keeps 2 entries) and the steps recur along the board, so "set aside and go on" does not bound K. Of the 25 curves, those over budget fall from 11 to 3 (Funboard), 17 to 6 (Shortboard) and 3 to 2 (Longboard); `sigD` and `sigB` stay at 5 to 45 times their budget on the grown K (Shortboard `sigD` 45 times at x 0.66).
- What the knots did (M): the Funboard foot at x 0.32 falls from +5.15e-2 to -2.0e-4 against the authored panel (-1.1e-3 against today's rays), `zqd` from 9.6 to 0.63 times its budget, the Funboard deck side-seam G1 from 6.7e-2 and 5.8e-2 to 1.3e-2 and 1.5e-2 degrees, the Longboard deck nose E6 from 4.15e-2 to 2.95e-3. Old row set met: Shortboard 22 to 21 of 24 (the `folds` row lost: 522 deck and 470 bottom samples, all within 0.6 cm of the nose corner, where a K span of 0.175 cm now lies; none with the flag off), Funboard 13 to 16 of 23, Longboard 18 to 19 of 23.
- Falsifier (M): Q1 as amended fails 3 of 4. The Funboard deck E6 at the tail goes from 3.07e-2 to 8.50e-2 at x 1 and thickness inside both fills from 3.14e-2 to 8.80e-2 at x 1 (3.04e-2 to 5.08e-2 at x 2), over 0.03 and worse, while the ring's foot is within 1.4e-3 of the panel at x 1 to 3: the misses sit inside the fill, near the `sigD` step at x 0.73 (A: a ring law that follows a step hands the fill's G1 tie a steep tilt; not isolated). Rows below x 0.9525 read an extrapolated reference and are "not measured", not met.
- P (not run): the same loop with `sigD` and `sigB` reported but not asking for knots (the note's column "without sigD/sigB": +4 and +1 knots met every other law on the Funboard and Longboard); and a probe of where the steps come from (the rail-width rule at the corner, the extrapolation, the sampling), before anything is called a defect of the reference. Not tested: step 0.05 and 0.005, OpenCascade on the grown ring, the cause of the worse Funboard fill rows, a floor on K spans. **13.5: the probe of where the steps come from has run (they are authored creases); the loop without `sigD`/`sigB` asking for knots is not run, because the carry arm of 13.5 and the formulation note predict that it fails the Funboard tail rows.**
- The import guard `clean-native.test.ts` gained './clean-knots' for `clean-assemble.ts` and an entry for `clean-knots.ts` itself (geom and `clean-curves` only), so the new file is guarded like the rest.

### 13.5 Wave 1, round A: the `sigD`/`sigB` steps are creases of the authored panel (`rounds/a`, frozen `cc14690`, branch `s-a`)

Agent A (Opus). Study files only; `ProbeOptions.carry` (env `CLEAN_CARRY=sigD,sigB` with `CLEAN_GROW=1`) carries those laws over from today's K by exact knot insertion (geom `refineKnots`; it throws unless today's K is contained in the grown K, which it was on all three boards). Flag off is bit-identical (sha256 of `hash.txt` 9da3f921..., 9 of 9 lines, checked before and after).

- **Cause (M, about 95 % sure).** Every step of `sigD`/`sigB` over 0.02 per vertex pair sits where the foot crosses the line y = u_k w(x) of a station knot whose handles are not collinear. Predicted from the station curve alone (T times the blended v_u jump times n.grad u) within 6 to 15 % (two Funboard nose rows 20 to 50 %: two knots 0.0013 apart in u). Shortboard tail: x 0.95 deck u 0.9613, dv/du -1.455 to -1.244, predicted -7.98e-2, measured -8.46e-2 (spacing 0.02) and -8.49e-2 (0.01). The "x about 34 on all three boards" steps are the tuck point crossing the knots of the x 30.5 bottom station (3.5 cm past the shared key because the tuck widens there). Ruled out with one number each: the outline normal, the width rule, width(x), the rail keys, the blend and extrapolation, the sampling.
- **From heights alone (M).** Across y = u_k w(x) at fixed x the one-sided jump of z_y is constant for step 1e-2 to 1e-4 and equals T dv/w (Shortboard deck x 0.767: 4.57e-2; x 9.52: 3.36e-2; bottom x 33.46: -3.85e-2, x 158.74: -5.50e-2; Funboard deck x 0.865: 1.91e-2, bottom x 34.34: -4.45e-2, x 226.4: -4.84e-2; Longboard bottom x 34.18: -1.02e-2, deck x 272.15: 3.23e-2). Controls fall like h^2. The authored panel is C0, not C1, along those lines.
- **Why 13.4 said "no corner" (M, code read).** `cornersOf` in `clean-data-crease.measure.test.ts` tests slope jumps with a +-2e-4 stencil on a 1e-3 grid in u only, so a knot more than 2e-4 from a grid point is never inside a stencil (u 0.9613, 0.9157, 0.9556, 0.9663, 0.9205 missed; the bottom knots it found lie within 2e-4 of the grid). Aliasing, not absence. R1's label "defects of the authored boards" is right for these.
- **Kinds (A).** (1) Station knots with non-collinear handles (9 of the fixtures' knots are `smooth: false`, plus smooth-flagged ones with jumps 0.02 to 0.05, e.g. Funboard x 0.95 u 0.9157): all the large steps (2e-2 to 8.5e-2); `compileChain` keeps the stored handles, `alongAt` blends at fixed u, so each corner is a crease line along x. (2) Smaller kinks (7e-3 to 1.6e-2: Shortboard x 67, Funboard x 80) at u where no station curve kinks: the along-x blend (`trim/along.ts`) switches the station slope between 0 and the harmonic mean where a chord slope changes sign, so v(x,u) is C0 in u there. That rule defines today's panel; whether it counts as authored is the owner's.
- **No fix built.** The cause is the reference, so a cause-level fix changes the authored definition (smooth knots in the fixtures, or a C1 blend): the owner's. Our side should stop differentiating the panel at a point. A crease of 8.5e-2 in slope rounded over 0.4 cm costs about 0.085 x 0.4 / 8 = 4e-3 cm of height, inside `curveFit` (A).
- **T4 discriminator (M; Funboard tail, inside both fills, deck less panel at x 0.5 / 1 / 2 / 3).** default 3.70e-2 / 2.99e-2 / 3.03e-2 / 1.52e-2 (K 39); grown (R1) 4.33e-2 / 8.44e-2 / 5.07e-2 / 1.79e-2 (K 78); grown with `sigD`/`sigB` carried from today's fit -2.82e-2 / -1.38e-2 / 3.92e-2 / 1.68e-2. Thickness: 3.97e-2 / 3.14e-2 / 3.04e-2 / 1.44e-2; 4.83e-2 / 8.80e-2 / 5.08e-2 / 1.69e-2; -3.16e-2 / -1.73e-2 / 3.97e-2 / 1.62e-2. So the x 1 miss follows the slope laws (8.80e-2 to -1.73e-2 with nothing else changed), not per-column amplification; but the carried arm is not clean (x 2 3.97e-2 and x 0.5 -3.16e-2 are over 0.03): the fill's G1 tie follows whatever slope law it is handed, and the carried `sigD` still misses its data 420 times at the Funboard tail. Rays agree with the panel within 4e-4 on the Funboard tail (T5), so R1's panel-only E6 stands.
- **Shortboard folds (M).** Grown: deck 132 flips + 390 plan-wrong, bottom 126 + 344; carried 134 + 390 / 126 + 344: the folds do not come from the slope laws (they sit in the nose corner zone with the 0.175 cm K span; A).
- **Not tested.** Steps below 0.02 per vertex pair not all attributed; the loop without `sigD`/`sigB` (R2; predicted to fail, see the carry arm); whether the fixtures' `smooth: false` knots are intended (they are starter templates); OpenCascade.

### 13.6 Wave 1, round C: the zoo smoke and the notch as the fill's own edge, no trim (`rounds/c`, frozen `cc14690`, branch `s-c`)

Agent C (Sonnet). Two default-off hooks (`FillStudy.tailCorner`/`tailBlend` in `clean-fills.ts`, the same two in `HeightsOptions`); default output unchanged (M): sha256 of `hash.txt` before = after, shortboard + funboard + longboard `9da3f921...ce93`, fish-shortboard + swallow-shortboard with default corners `ae370712...7842`. New: `clean-zoo.measure.test.ts`, `clean-notch-fill.measure.test.ts`, `clean-notch-diag.measure.test.ts`, `test-support/clean-notch-rows.ts`.

- **Zoo (M).** Six of nine fixtures run: mirror (the Shortboard, bit-identical), shortboard, funboard, longboard (0 folds, 0 outside, G0 about 1e-13) and the two notched shortboards, whose DEFAULT fills build but fold (fish-shortboard 2528 deck and 1940 bottom samples, swallow-shortboard 31218 and 31218). `fish` and `swallow` (bottom features) refuse at `clean-native.ts:106`, `asymmetric` (mirror boards only) at `:105`; none fixed.
- **Notch as the fill's own edge, no trim (M).** The fill's own foot heads -135 degrees at the corner; blend l = 2.5, 3, 4 d (d: fish-shortboard 7.06 deck / 6.48 bottom, swallow-shortboard 11.49 / 10.86). Fold-free and contained (det J > 0 on 2.1 to 3.3 million samples), G0 at most 1.2e-13 on every foot edge, stringer G1 at most 5.7e-3, E6 along the notch edge at most 5.6e-3, tail stations at most 9.4e-3, no taper (thinnest sample 0.1 cm in: 0.44 and 0.46 cm; ours less today's rays -2.0e-2 to -8.3e-3 at x 0.1 to 3 cm).
- **Gates not met, so the route fails (M).** Judged rows met: fish-shortboard 46 of 62 (45 at 4 d), swallow-shortboard 42 of 63. Notch-wall G1 (budget 0.05), identical at 2.5, 3 and 4 d: fish-shortboard 9.6e-2 deck / 2.5e-1 bottom, swallow-shortboard 3.0e-1 / 7.7e-1 (its bottom crotch fillet 1.4e-1). Bottom body against the panel (budget 0.005): -2.4e-2 to -3.0e-2 and -4.9e-2 to -5.2e-2 (swallow-shortboard deck -8.9e-3). Thickness 1 to 3 cm in from the walls: fish-shortboard within 2.8e-2, swallow-shortboard 4.3e-2 to 5.7e-2 (budget 0.03). Nose side-seam G1 0.15 / 0.10 on both notched boards against 3.4e-2 / 2.4e-2 on the Shortboard: the same on two tails and three blends, so not the notch; cause not found. **The owner's "trim the notch only" stands.**
- **Causes (A, not shown by a ladder).** The wall G1 is a wave with W's knots (span 0.0147 = 0.4 cm of chain: 1e-4 to 1e-3 from w 0.30 to 0.41, then 2.2e-2, 8.5e-2, 7.8e-2 at w 0.437, 0.472, 0.481, 8e-4 at the crotch): small at the collocation points, peaks between, so interpolation error and not a wrong plan; swallow-shortboard has 85 W controls against 73 and reads 3.1 times higher on a notch 1.6 times deeper, so the count alone does not explain it. The bottom's body miss is a broad dip 0.5 to 2.5 cm off the stringer, 1 to 12 cm behind the crotch (-3.3e-2 at x 8, -2.7e-2 at x 10.55, -1.7e-2 at x 12), independent of l (10 % for 60 %), so the notch's row structure and not the blend: the fair solve in w between the stringer and the first contour row (w = 0.4) spans a plan the notch has morphed.
- **The closed solid needs one shared corner (M).** Each foot's own corner differs (fish-shortboard s 0.93436 / 0.93379, swallow-shortboard 0.92825 / 0.92759: 0.12 and 0.14 cm along the foot) and the closure row throws (parameter 0.93383 outside [0.00312, 0.93379]). OpenCascade route T not run.
- **Not tested.** The trimmed variant (by instruction), W bisection ladder, denser contour rows, a nose-seam control, an always-on notched test. P: W bisection where the seam angle exceeds `g1Degrees` (Q2/R3 of the end-resolution note), then rows near the stringer; the trimmed route keeps the round-tail rows on the contours, so the body should hold as the Shortboard's does (A), but its ties along the trim curve (not a knot line) need the same W resolution.

### 13.7 Wave 1, rounds B and E: the fill-first premise test (`rounds/b`, `rounds/e`, `clean-ends-formulation.md`, branches `s-b`, `s-e`)

Agent B (Opus) wrote the formulation note: the fill owns every height (panel heights only, bending energy, mirror, stringer and corner rows, free boundary); the ring takes its foot height by shared rows and its foot slope by collocation to the fill's tangent plane; `zqd`, `zqb`, `sigD`, `sigB` leave the ring's fit; continuity class unchanged. Agent E (Sonnet) ran its section 9 test: `HeightsOptions.ties: 'g0'` (default `'g1'`, flag off bit-identical: sha256 of `hash.txt` 9da3f921... before and after), six runs (three boards, default and grown ring), `clean-fillfirst.measure.test.ts`.

- **Passes (M).** G0 unchanged (foot x 0.32: +5.15e-2 default, -2.0e-4 grown). Grown Funboard deck E6 / thickness at x 1: 2.97e-2 / 2.80e-2 (was 8.50e-2 / 8.80e-2; margin 1 % and 7 %), at x 2: 7.8e-3 / 6.8e-3 (was 5.17e-2 / 5.08e-2); default ring 2.2e-2 / 2.0e-2 and 1.8e-2 / 1.7e-2. So R1's worse fill rows were the tie coupling the fill to the ring's slope, not the fill's data. Mid-board the creases are not inherited: fill slope steps 4e-5 to 3e-4 per 0.02 cm against the panel's 8e-3 to 5.7e-2, heights within 8.7e-5 (by construction a spline on U times smooth plan factors, so this says little; A).
- **Trips (M).** Rule 3: the rail's edge thickness `|d(tauD - tauB)|` over `endThickness` 0.03 on the Funboard at outline x 0.1 and 0.5 (grown 5.19e-2, 4.81e-2) and x 0.5 (default 3.19e-2); Shortboard and Longboard under 9e-3 outside `cornerZone`. Every tripping station lies below the first authored station x 0.9525, where the panel is extrapolated (those rows have been "not measured"; whether they count is the owner's). Cause (A, untested): with G0 only at the end edge the Funboard deck's end slope lands 0.45 off the panel (x 0.32 and 0.5; 0.19 at x 1) while heights stay within 3e-2; its first strip is 0.47 cm (0.02 cm on the other boards); the slope error is 5 to 8 times the first-strip mean, so a boundary layer at a free end and not the forecast 1/d amplification. Rule 2: the fit of the fill's slope on today's K misses `lawFit` (1e-3) at Longboard deck x 272.15 (9.3e-3, default ring; past the last authored station 271.78, so extrapolated), at the fill corners (0.1 to 1.6e3: the plan Jacobian is rank 1 at a corner, A) and at Funboard bottom x 226.4 (1.5, inside `cornerZone`; past the last station 226.06); the other crossings are bounded by 2.2e-3 to 6.6e-3 but were not scored per crossing (the run prints the 8 largest clusters only). At the end edges the fill's slope steps are 2.5e-2 to 4.8e-2 per 0.02 cm, as large as the panel's. Today's ring law misses its own data by 5.5 to 45 times `lawFit` at the foot places, so a law from the fill is held to a stricter standard than the one in use.
- **Where the trips sit (M, checked by the coordinator).** Every trip of rules 2 and 3 lies in a strip beyond the first or last authored station (the panel is the held end station there): rule 3 at x 0.1 and 0.5 (first station 0.9525), Longboard deck x 272.15 (last station 271.78), Funboard bottom x 226.4 (last station 226.06); the fill corners lie inside the strips' reach. So the two failures are one question: what is the target in those strips? The owner's own words, "today's tail edge and corner thickness", read as today's mesh rays; the ring-only thickness rows against the rays are the gate that matches (`clean-ends.md` 13.6 prints them).
- **Read, not gating.** Grown Shortboard corner-zone flips more than double without the ties (278 / 258 against 132 / 126; plan-wrong unchanged 390 / 344; A: the tie chains also hold the corner patch). End u-curvature grows 1.2 to 4.1 times from refine x2 to x4 (median 1.6; no `'g1'` baseline run).
- **Verdict.** Fill-first with `'g0'` as worded does not survive its falsifier by the letter (rules 2 and 3); what holds is rule 1, the mechanism (the tie) and the ungated mid-board reading. The ends remain the crux: at the end edges the fill needs a regular slope definition and resolution where the K is coarse (Funboard tail). Next rung (P, not built): the ring rebuilt from the fill's slope read regularly at the corners, the fill tied again, about 150 to 200 study lines.
- **Not tested.** The per-crossing fit error on the grown ring; a fit with the corner samples dropped; an end-slope source for `'g0'`; a finer U at the Funboard tail; the free-boundary u-coupled solve; drag cost.

### 13.8 Wave 2, round F: the Funboard tail end at fine resolution (`rounds/f`, branch `s-f`, frozen `ec53e9d`)

Agent F (Sonnet) built the ladder E left open: Funboard, `ties: 'g0'`, tail refinement F = 2, 4, 8, 16, 32, 48 (first strip 0.94 / F cm), grown and default ring, two arms. Arm A is the existing `refine` option; arm B (test side only) inserts the same knots into the ring band first, so every law, the extra row and the plan's end blends are refit or resampled on the refined U. Code: `clean-fillfirst-ladder.measure.test.ts`, `test-support/clean-fillfirst-ladder.ts`; no default path edited (E's sanity row reproduces). Notation: g = grown ring, d = default ring; fill less panel along -n at the foot x.

- **The existing option is the wrong ladder (M).** `refine` inserts knots exactly into laws fitted on the old U, so it adds no height data: the grown deck's end-edge slope error is linear in F (0.463 - 0.0069 F at foot x 0.32; 0.422 - 0.0030 F at 0.5), E6 and thickness stay at 3e-2 out to F 48. The F = 32 value at x 1 crossing zero is a cancellation (-0.116 at 48), not convergence.
- **Refit on the refined U works to a point (M).** Arm B on g, foot x 0.32: 0.449 falls to 0.294 / 0.153 / 0.058 / 0.018 at F 2 / 4 / 8 / 16; x 0.5 to 0.042 at F 8. E6 and thickness at x 0.5 to 3 drop from 3e-2 to at most 2.4e-3 from F 8; the interior (0.25 and 0.5 cm in) is within 7.4e-3 for F 16 and above. So most of E's 0.449 was the old laws' resolution (F separates the law refit from the plan change only in part, A).
- **A floor (M, cause A).** Finer is worse: at F 32 and 48 the edge error at x 0.5 is 0.162 and 0.279 with the interior at most 5.3e-4. This is an end-edge layer: the fill's end column (the ring's foot heights, tied G0) against the rows-only fair-solved first column, noise dC over the first strip, about 3 dC / h. On g it is 4.2e-3 cm at x 0.5, six times the foot miss e; on d it is 1.1 e over d (e 5.15e-2), so the default ring's end edge grows to 3.8 cm at F 48 and no rung passes. In `'g0'` the end slope has no source and a finer fill amplifies the disagreement.
- **Rule 3 against today's rays (M).** The grown ring's ring-only thickness less the 1/8-mesh rays at outline x 0.1 / 0.5 / 1 is -7.3e-3 / -2.8e-3 / -2.1e-3 (default +6.6e-2 / +4.6e-2 / -1.9e-2); against the extrapolated panels it is -3.1e-2 / -3.8e-2 / -3.5e-2, so the verdict depends on the reference. Adding the fill's rail shift: arm B on g passes 0.03 at every F from 4 (F 8: 3.2e-3 / 6e-5), arm A fails to F 16; no default-ring rung passes.
- **Crossings (M).** The five inside the authored range are met when the knots can resolve them (grown K or the fill's own knots): Shortboard deck 9.5 (1.02e-3 on today's K, over lawFit; 9.9e-5 grown), Funboard bottom 34.3 (2.18e-3 on today's K; 4.3e-5 grown), the Shortboard bottom pair and the Longboard bottom 34.2 are met. The three past the range (0.18 to 0.37 cm beyond the first or last station: the panel is extrapolated) miss on every K (3.6e-3 to 4.5); Longboard deck 272.15 is outside cornerZone, the other two inside it.
- **Verdict (A, by the rule as written).** Formulation gap, with a measured resolution component. Resolution accounts for most of the tail miss on g (arm B at F 16: 0.018); what remains and grows beyond F 16 is the end column being an independent datum.
- **Next (P, not built).** The fill's foot row and the whole w-profile of its end columns come from the fill (a foot row alone leaves dC), with the ring built from them; refinement of U driven by height residuals so that K grows where heights are unmet, with the foot slope read regularly at the rank-1 corners. This changes what G0 means for the ring, so a short Opus spec comes first (the end treatment); rung 2 follows it.
- **Owner's calls this raises (not mine).** Whether x below 0.9525 and beyond the last station count for rules 2 and 3 (decision 1 on the sheet) and which reference rule 3 reads.
- **Not tested.** The fix itself; the deck's nose end and the fill corners; the Shortboard and Longboard ladders (their first strip is 0.02 already); sigma_fill smoothness along the foot at F 16 and above; flips, u-curvature, drag cost.

### 13.9 Wave 3, round I: rung 2a, the fill-first deck with free ends (`rounds/i`, branch `s-i`, from `1de26d8`)

Agent I (Sonnet) built spec section 8's 2a on the Funboard deck (grown ring, R1 pins): one values-only 2-D fit with free end edges (geom's `prepareFairSolver` / `solveFairInto`, `fixAxes` x y, the coordinate-plane mirror, `refineKnotsSurface`; 4 x 4 Gauss data per span pair weighted plan area / 16, beta LAW_BEND in the `'scaled'` metric, the stringer identity and four corner C1 / C2 rows), then the refinement loop of spec section 4 (tail window 10 cm). Code: `clean-fillfirst2.ts` (loop), `-net.ts`, `-rows.ts`, `clean-fillfirst2.measure.test.ts` (parts `row0`, `fit`), `-node.ts` (plain-Node cost). Run 1a only: the stop rule ended the sequence at row 1b, so run 1b (rays as data), 1d and the Shortboard and Longboard smokes were not run; 1c was read as the F2 check.

- **Row 0 (M).** Rays less the extrapolated panel inside the foot loop: deck tail strip (x < 0.9525) 9.60e-3 at x 0.423 (1.9 x curveFit), 7.19e-3 in the next cm (the gap crosses the station), 7.3e-4 at x 2 to 4; bottom tail 1.70e-3; nose strip deck +2.90e-2, bottom -2.93e-2 (thickness 5.8e-2, over endThickness), 1.4e-2 three cm inside the last station. A7's 4e-4 holds only where F read it. A fit equal to the panel scores at most 6.3e-3 against the rays at row 1.
- **The fit and rows 1 to 9 (M).** 66 x 55 controls (K 82), 1.85e3 unknowns, 5.0e4 data, 70 hard rows, all independent and met: the stringer plan is square (x_i,c-1 = x_i,c exactly, F7 absent); geom's own derivatives give corner C1 at most 4.7e-12 and C2 at most 1.1e-6 (terms 5.6e2 to 3.5e3), stringer Z_w 0, no fold. The loop: 4 passes, one U knot per pass (3 in all, 66 to 69 controls; the last tail u span is 0.367 cm of outline at the stop), 0 W, no refusal, cap untouched; the tail residual 4.75e-2 (x 0.38, the old Funboard miss) falls to 2.17e-2, 7.5e-3, 2.0e-3 (curveFit 5e-3). Met: row 1 (secant against the gate 2.9e-4 / 2.5e-3 / 1.4e-3 at foot x 0.32 / 0.5 / 1, budget 0.04), 2, 3 (E6 against the gate 7.3e-3, 9.3e-3, 3.9e-4, 6.8e-4, 6.8e-4 at x 0.32 to 3, against the panel at most 1.9e-3), 4 (0.25 / 0.5 cm in at most 3.9e-3 / 2.3e-3), 5, 6, 7 (sha256 9da3f921 before and after), 9. The written predictions held (row 1 at most 0.03, row 3 at most 1.5e-2).
- **Row 1b fails (M).** The pointwise edge slope error (fill less panel, along -n) at the last pass is 0.107 / 0.076 / 0.042 at foot x 0.32 / 0.5 / 1 against 0.04, and at x 1 its magnitude rose 2.4 times in the last pass (passes: 0.547, 0.409, 0.240, 0.107; 0.507, 0.348, 0.180, 0.076; 0.235, 0.104, -0.017, -0.042). The layer sits in the end span (0.367 cm of outline): slope error 5.8e-2 at 0.02 cm in, 1.5e-2 at 0.05, -1.0e-2 at 0.1, 1.1e-3 at 0.25, with the edge height within 1.8e-3. The foot x of the row are 4.4 to 6.4 cm from a corner.
- **What it means (A; the ladder is a diagnostic, never a row).** The failure at the stop is not F's floor: the error falls 1.3 to 2.2 times per bisection, and beta 0.1x / 10x moves nothing at the stop (1.07e-1 / 7.64e-2 / -4.17e-2 to three digits: A3 holds, F2 absent there). The height-only stop rule is blind to it: 5e-3 over a 0.37 cm span admits a slope error of order 0.1. Five more bisections of the last span (0.183 to 0.0115 cm): x 0.32 gives 2.9e-2, 1.2e-2, -7.2e-3, 1.2e-2, -1.5e-2; x 0.5 and x 1 meet 0.04 at some h but then GROW 1.2 to 1.9 times per halving with alternating sign (x 0.5: 1.2e-2 to 3.5e-2; x 1: 2.4e-2, 4.1e-2, 7.9e-2, 9.5e-2; x 2: 0.17 to 0.46) while the foot height error keeps falling (1.8e-3 to 1.8e-5). F's floor returns below h 0.09 cm, 6 to 8 times weaker than F's (0.162 / 0.279 at 0.029 / 0.020 cm), and at 0.0115 cm beta 10x cuts it 2.0 to 3.6 times: the data weight (plan area) in a vanishing end span goes to zero and the energy holds the end slope (A, not tested further). All three foot x are within 0.04 only at the second forced bisection (h 0.092 cm: 1.2e-2 / 1.5e-2 / 2.4e-2; five U knots in all, inside row 9's 20), where x 0.5 has risen 20 % against the 10 % clause; a stop that reads the edge slope would be a design change (it reads the panel's gradient): the author's call.
- **For the spec's author (not mine to decide).** Section 7 says no pointwise gradient is gated while row 1b gates one at 0.04 as the slope that "feeds tauD": one must give. The heights are right (secant met 16 times over); row 1b asks whether the ring should take the fill's edge slope, which in 2b moves tauD by band times the miss (untested). The area weighting that makes the fit independent of the cuts is what lets the energy win in thin end spans.
- **Cost (M, plain Node bundle, load 1.3 to 1.8, provisional).** Per pass data 0.22 to 0.30 s, prepare 0.47 to 0.77 s, back-substitution 1.5 to 6 ms; the 4-pass loop 2.9 to 3.8 s plus 2.0 to 2.5 s of its own readings. The spec's "tens of ms" missed by 10 to 20 times (A: the 12.8 M-entry assembly); a frozen-factor re-solve is 1.7 ms. The vitest runner gave the same order (prepare 0.63 to 0.72 s; no 5x runner inflation seen here): the time is inside geom. This agrees with Agent H's separate measurement of a 123 x 35 fill (61,440 samples: prepare plus solve 0.77 s, 0.66 s of it assembling the samples' normal matrix, a solve on the kept factor 2.0 ms) against my 50,400 samples (prepare 0.47 to 0.77 s, solve 1.7 ms). Every pass re-prepares, because the knots change. q = 4 in every pass (the q = 3 cost cut for the refinement passes was not used), so the final pass is the q = 4 pass.
- **Not tested.** Run 1b (rays as data), 1d (step 0.05), the Shortboard and Longboard decks, the bottom, the nose end (3.6e-2 at x 228.1 on the extrapolated panel, outside the window), a weight that is not the plan area, the default ring, the ring rebuild (2b), any W refinement (none was asked), the mid-board residual apart from the nose.

### 13.10 Wave 3, round J: rung 2b-1, row 0', the bottom fill and the end-span rule E2 (`rounds/j`, branch `s-j`, from `2650f95`)

Agent J (Sonnet) ran spec 10.6's 2b-1 on the Funboard (R1 pins, grown ring, window 10 cm). Code: `clean-fillfirst2b.measure.test.ts` (parts `row0p`, `thick`; predictions and falsifiers are its header, written before the first run), `test-support/clean-fillfirst2-e2.ts` (rule E2: edge reader, per-end state, closure guard, F9 test), `-rail.ts` (distance to the outline, today's and the clean ring's band and tuck, owner-reserved features of the bottom, the authored-side points moved out of 2a's test), and additive options on 2a's files (all off by default): `fitFill` `end` and `reserved`, `gapRead` `visit`, the 2a measure test's `FF2_WHICH` / `FF2_E2`, the node file's `FF2_WHICH`. E2 as built: at the Gauss points of every W span of an end edge outside cornerZone, E2 = |band_end (dz/dn of the fill) - (H(P + band_end n) - H(P))|, band_end the plan distance to the outline; a mark in u when above endThickness / 2; the end column is closed (never split in u again) once E2 and curveFit hold in every pair; F9 = after a split of the end span E2's column maximum rose by over 10 % while the edge height residual fell.

- **B4, row 0' FALSIFIED (M).** Today's and the clean ring's band (deck) and tuck (bottom) agree at the nose to 3 digits (band 0.156 / 0.156 at x 226 to 228, 0.188 / 0.188 at x 225; tuck 0.153 / 0.153), and at the tail (0.130 / 0.130). So the clean foot is NOT outboard of today's band edge, and the width rule (option A and B of 10.4) is not the cause of the nose gap. The maxima lie at the foot (nose strip: d 0.155 against band 0.156; last station d 0.159 against 0.156), and the gap above curveFit extends inboard of the foot (deck: 1032 of 3540 nose-strip points lie more than 0.05 cm inboard; worst 2.35e-2 at d 0.207). At the tail the deck maxima (-9.6e-3, -7.2e-3) lie 0.08 cm inboard of the foot; the bottom tail has no point above curveFit (max 1.7e-3). Not tested (A, a lead): today's trim engine may spread the station curve over the band-edge loop (u = y / (w - band)) while the study's panel and the fill data use u = y / w; it would give a gap that is largest at the foot and grows where w is small. Which engine is "today's board" and the nose gap stay the owner's.
- **B1 bottom fill MET (M).** One pass, no mark: residual at x <= 10 outside reserved features 2.2e-3, no refusal, U 66, W 0. Reserved, printed: stringer vee 1.37e-2 (its peak lies at x 228.4, the nose end: the label is applied along the whole stringer span), tuck-foot strip 2.97e-3 (at x 0.05). Plan-side finding: the bottom's plan map has 108 flips (plan-wrong 0) outside the corner zones in `foldsOf` (row 6 fails for the bottom; the deck has 0); the fit does not touch the plan, so this is the ring/plan side, not tested further.
- **B2 FAILS on the deck (M); STOP.** E2 off reproduces 2a (U 66 to 69, E6, rows identical). E2 on: the loop stops at pass 2 on the F9 signature with U 68, residual 7.5e-3 (curveFit not met, so rows 2 and 4 regress), tail E2 2.40e-2 against 0.015. Per pass the tail E2 profile along the edge (x of the largest point: E2): at the tip (x 0.3) 3.7e-2, 1.9e-2, 3.1e-3 (met by the second split), but the maximum moves to x 2.95, 1.5 to 2 cm from the corner and outside cornerZone: 1.8e-2, 1.3e-2, 2.4e-2, and mid-edge x 1.1 to 1.5 reaches 1.7e-2. So at the foot x of the rows the shoulder is met after two splits, but along the whole edge E2 is not monotone in the end-span length (0.37 to 0.73 cm here, far above the 0.09 cm F9 crossover). The detector's literal signature fired; its cause is not the weight floor (A, untested): the end span's plan depth is not uniform along the edge and the corner rows couple the corner end. Bottom with E2: tail E2 9.3e-4 (met), no extra split; the deck's 2a stop has E2 not read (rule off). Markov indicator 18 delta / h 9.8e-2 deck (as 13.9), 1.4e-2 bottom, printed beside row 1b. No tuning done (spec).
- **B3 MET (M).** Thickness (deck less bottom fill) against the target at tail x 0.5 / 1 / 2 / 3: 8.1e-3 / 1.6e-3 / 1.1e-3 / 1.0e-3 with E2 off, 7.4e-3 / 2.1e-3 / 1.7e-3 / 1.0e-3 with E2 on (budget 0.03, predicted at most 1.2e-2); the target is the rays in the strip (x 0.5, a gate), the panels at x >= 0.9525.
- **B5 MET (M).** sha256 of the clean-hash dump 9da3f92116c4e75b6eef76493d9a1b707cf70ee30c3db28d88b7f21c8272ce93, 9 lines, after (no default path touched).
- **Cost (M, plain Node bundle, load about 1).** Per pass data 0.19 to 0.24 s, prepare 0.50 to 0.60 s, solve 1.5 to 4 ms, readings 0.4 to 0.5 s; deck loop 4.9 to 5.1 s (4 passes), bottom 1.3 to 1.5 s (1 pass).
- **Not tested.** E2 with a split bound or a weight floor (design); the nose end's E2 (outside the window); Shortboard and Longboard; the ring rebuild (2b-2); the u-compression lead for row 0'; the cause of the bottom's 108 plan flips.
