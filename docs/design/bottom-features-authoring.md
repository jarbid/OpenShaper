# Bottom features: how concave, vee and channels are defined and edited (design note, 2026-12-18)

Status: a design, before any code. Nothing here is built or newly measured. Tags: **M** measured or read from a file (path given), **A** argued here (including scratch arithmetic, which is not a measurement), **P** practice from aerospace, nautical or car-body surfacing (not verifiable in this repository). Lengths in cm. Budgets unchanged: `CONVERSION_BUDGET`, `FEATURE_GATE` (0.1 of peak and 0.03), `CHANNEL_CRITERION`, all in `packages/board2/src/study/test-support/clean-budget.ts`. Sources: `one-time-conversion-plan.md`, `convert-features.md` (1, 2, results R1, R1c, R6-lite), `convert-channel-patch.md`, `convert-decisions-1.md` (A, D), `convert-decisions-2.md`, `one-model-plan.md` (owner decisions).

**The owner's goals, as read here.** (1) Concave and vee live on the bottom surface with few guide points. (2) One parametric definition per feature over the whole board, never built slice by slice. (3) Authoring in a plan view of the outline: draw where the feature is, slide its shape, see it outlined. (4) Use the aerospace and nautical workflow rather than inventing one. (5) **Simple on the surface, depth on demand:** clicking places a channel, concave or vee with light tools; the fine detail is there for whoever opens it.

## 0. The decision this note turns on

**What is stored today (M).** `BottomFeature` (`packages/board2/src/types.ts:150-183`) is already one definition over the whole board. It holds a depth law along x (a `KeyedCurve` of Bézier pieces) times a closed-form shape across, read at u = |y| / w(x) (`features.ts`). Nothing in it is stored per station.

The per-slice feel comes from the editor. The Bottom step's depth handle sits on the section at the chosen station and sets the depth from that station's relief (`apps/web/src/workspace/bottom-slice.ts`, `depthForRelief`). A vee or a hollow drawn into the station bottom curves (the Funboard's station crease, `clean-ends.md` 11.6) is per slice by construction.

**Where a second representation creeps in (M, A).** The conversion route of `convert-features.md` 2 fits each feature's unit net H_k to that closed form (`fitFill`), at 1 to 8 s per term (M, R6-lite). The term is the fitted net, and the `BottomFeature` numbers become names only. Under that route:

- a change of width, centre, count or pitch is a fit at run time (convert-features owner call 3);
- a newly placed feature is a fit;
- tier 1 below could not be live;
- the record and the net would be two definitions of one shape, which principle 2 and the owner's "no lofting and then fitting" exclude.

**Proposal (P).** Each feature is a law along the board times a named profile across. The profile is defined in the bottom's own across parameter, so the feature's term on the net is an exact tensor product built with no fit. This is a translational sweep with a scale law, the construction `convert-channel-patch.md` 2 already argued exact. The authored closed forms (the quartic bump, the C1 vee) become legacy input, fitted once, at conversion only, with a deviation report.

## 1. The established workflow, and what each part maps to

| Practice (P)                                                                                                                                                                                                              | What it is                                                                                                                                                 | Surfboard feature it maps to (A)                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Lines plan.** Plan (half-breadth), profile and body-plan views, with control curves (keel, chine, sheer, deck-at-side) drawn in plan and profile; fairing by battens and curvature on sections, waterlines and buttocks | The shape is held by a few long curves, and sections are read off, not drawn one by one                                                                    | Feature position and extent drawn on the outline in plan view (today's `ContourPlan`). The bottom's sections are read, never authored per station                                                                          |
| **Form-parameter hull design** (Harries, Abt; FRIENDSHIP / CAESES)                                                                                                                                                        | Longitudinal curves of parameters: deadrise angle, flat-of-bottom width, keel radius. Each section is generated from the parameter values at its x         | This is the owner's "parametric across the whole board". It gives the **depth law**, **fade law** and **width/position** of every feature. The vee is the planing hull's deadrise law with a keel radius                   |
| **Sweep with a law**, and wing planform plus spanwise laws (twist, thickness, chord) over an airfoil profile                                                                                                              | One profile is carried along a spine and scaled by laws. A rotating frame is approximated by CAD; a translational one is exact                             | **Profile across × depth law along**, in the bottom's own frame. Exact as a tensor B-spline (section 2)                                                                                                                    |
| **Feature lines on patch boundaries** (Class-A layout: knuckles, chines, spray strakes, tunnel edges, steps)                                                                                                              | Curvature may jump only on a boundary. A smooth patch is not asked to carry a line                                                                         | **Channel lips** become strip faces (`convert-channel-patch.md`). A vee crest as a designed crease is a triple knot on the stringer row (`one-model-plan.md` 11.4). Concave edges are smooth, so they stay inside one face |
| **Continuity per curve** (G0, G1 or G2 set on each boundary, verified by combs, zebra and highlight lines)                                                                                                                | Each line carries its own class                                                                                                                            | Concave edges are G2 (interior knots). Lips are G1 with the authored curvature step, or a crease with an angle law and fade. The vee crest is either a G2 blend or a crease                                                |
| **Network / Gordon surfaces**                                                                                                                                                                                             | A surface through a net of compatible curves                                                                                                               | Used **in plan only**: to make lip or guide curves grid lines of the plan map (channel note 4). Not used in 3D, where the product is already exact                                                                         |
| **Variable-radius blends**                                                                                                                                                                                                | Rolling-ball fillets, approximated by CAD                                                                                                                  | Not a definition here, because they are fits. The vee's keel radius and the profile's own shoulders play the blend's part                                                                                                  |
| **Parametric associativity, with knowledge-based templates** (CATIA power copies and user features, NX templates, form-parameter defaults)                                                                                | A feature is placed from a template whose parameters default from the host geometry and can be overridden. An edit regenerates the feature, never stations | **Tier 1, click and place** (section 3). Defaults come from the board, every default can be overridden, and an override is the same parameter, not a copy                                                                  |

## 2. The authoring model: one stored definition per feature

**Stored (P): the feature record, extended, and nothing fitted.**

- **kind**: concave, double concave, vee or channels.
- **depth law a(u)**: a cubic B-spline law on the bottom's own along-board parameter u, its knots a subset of the fill's U (not a law in x cm: the body's x = x_f(u) is a cubic in u, so a(x_f(u)) is not a B-spline and the term would not be exact). A handful of points, zero with zero slope and curvature at both ends. Its end points are the **extent**, the shape of its ends the **fade**; the editor shows it against x. It replaces the Bézier `KeyedCurve` (owner decision 3).
- **profile p(s)**: a named cubic B-spline across, in the feature's local coordinate s, with a few controls. The presets:
  - **concave**: one raised control over uniform spans, a C2 bell that is zero in value, slope and curvature at its edges;
  - **double concave**: two bells, flat between them at the stringer (the swallow's centre 0.4, width 0.3 put each bell at u 0.1 to 0.7);
  - **vee**: the cubic B-spline whose controls are |s| at the Greville points. It is linear outside its keel radius and C2 rounded inside it. With a triple knot at the stringer it becomes a sharp crest, which is a crease;
  - **channel**: the quartic of the channel note, on its own strip face.
- **position and width**: shares of the bottom's own half width, measured to the rail's tuck foot. They are constant along the board unless a plan guide curve is drawn (below).
- **crease and continuity flags** per line (lip, crest), with the crease-angle law and fade of `one-model-plan.md` 11.4.

**Derived (A), never stored:**

- the summed bottom net, which is the base B plus the terms;
- the plan bands and the section readouts;
- the tessellation and the STEP faces.

**The term is exact (A).** The bottom's body columns map w linearly across (`(1 - w) B+ + w B-`, `clean-ends.md` 3.2). So the share of the foot half width is s = |1 - 2w| on a mirror fill, exactly. Inserting the profile's knots into W, which is exact, makes the term the tensor product of the U controls of a(u) and the W controls of p. That is a(u) p(s) exactly. There is no column-scaling error, because H_u = 0 in this frame, and there is no fit.

- **Continuity.** C2 inside, by simple knots. A concave's edges are C2.
- **Nose and tail.** The supports end 10 cm or more from the tips, so the end blends α and β are untouched (convert-features 1).
- **Stringer.** The concave and the vee profiles are even in s, so the mirror holds.
- **Apex and deck.** Never moved.
- **Rail.** Only the vee reaches the foot. It needs the ring's tuck lift Psi, which R6-lite did not build (failure mode below).

**Assumptions and what the record then means (A; owner decision 10).**

- **Extent and fade ends snap to U knots**, which keeps those edits local. An end placed between knots inserts a U knot: exact, but an O(controls) edit, not a local one.
- **A plan or rocker edit that moves U knots carries each feature along x with the parameter.** Keeping a feature's x position in cm would need a refit, so it is not done.
- **A rail edit that moves the tuck foot changes a concave's width in cm**, because s is a share of the foot half width. The share is what is held.
- **Supports stay 3 W spans or more inboard of the tied foot rows** (vee excepted, through Psi) and 10 cm or more from the tips. The editor's limits enforce it, as `featureLimits` does today.

**What the frame changes (A).** Today's profiles are read in u = |y| / (outline half width). The new s is |y| / (foot half width). The ratio y_f / O_y drifts slowly along the board (convert-features 2, "g drift"). Converted features absorb the drift inside the deviation report. New features are simply defined in s. Plain words: "a concave's width is a share of the bottom, out to where the rail tuck starts."

**Profile against the authored quartic (A, scratch 1-D least squares, not a surface run).** Fitted to (1 - t^2)^2 with the edges set slightly outside the bump's:

| Profile                   | Worst miss, share of the peak | Fish (0.35 deep) | Swallow double (0.3 deep) | FEATURE_GATE |
| ------------------------- | ----------------------------- | ---------------- | ------------------------- | ------------ |
| One bell (one control)    | 5.5 %                         | 0.019            | 0.017                     | 0.03         |
| Three controls, six spans | 2.3 %                         | 0.008            | 0.007                     | 0.03         |

The miss depends on where the profile's knots sit against the feature's edges. Consequence: **width and position are knot positions.** Changing either is a knot edit, which is exact but not local (section 3).

**Plan guide curves (P).** A concave that narrows toward the tail, or channels at a fixed distance from the outline, need guide lines that are not constant shares of the width. Those become grid lines of the plan map: the inset field E(u, w) of `convert-channel-patch.md` 4, a Gordon-type map in plan. A guide-curve edit is a plan edit: the base is rebuilt in a worker (conversion-plan call 2; channel note decision 6). Constant shares need no guide curve, and they are what today's boards hold (M: `centre` and `width` are constants).

**Which surface carries what (A; R6-lite costs M):**

| Feature        | Carried as                                   | Extra controls, measured with the fitted H (R6-lite / R1c) | With the exact profile (A)             |
| -------------- | -------------------------------------------- | ---------------------------------------------------------- | -------------------------------------- |
| Vee            | A term on the bottom, plus the ring lift Psi | +0                                                         | + keel-radius knots, about 3 W rows    |
| Single concave | A term on the bottom                         | +0                                                         | + 4 to 7 W knots, full length          |
| Double concave | A term on the bottom                         | +5200 (W x3)                                               | + 8 to 14 W knots                      |
| Channels       | Strip faces cut on lip rows (channel note)   | +9720 to +19440 (criterion tripped)                        | about 6k to 7k in all (channel note 6) |

Every row is one definition. B is stored once on its own knots. The terms are added after exact knot insertion. Nothing is fitted after conversion.

## 3. The editor: simple on the surface, depth on demand

**Principle (P, owner direction 2026-12-18).** Three tiers over **one stored record**.

- Going deeper never changes what is stored: every tier-3 edit writes the same record's laws and profile controls.
- Coming back to the simple view never loses detail: a slider shows the state, and it only writes when the shaper moves it.
- **When the state has no slider equivalent**, the slider reads "custom", greyed, with a Reset that says what it will discard. It never resamples the law to fit itself. Examples: a depth law with two peaks, an edited profile, a law that is not a constant share.

**Tier 1, click and place.**

- A kind chip (Concave, Double, Vee, Channels), then one tap on the plan.
- The feature lands with its defaults (table below) and shows live on the 3D view and as a band on the outline.
- Two handles: the **extent bar**, with ends and a middle grab (`ContourPlan` today), and **one depth handle** on the band's deepest place in the plan, not on a station.

**Tier 2, a short list of sliders.** Depth, width (share), position (centre share, or inset for channels), fade length at each end, and on or off. Each slider writes one or two numbers of the record. `BottomFeaturesSection` and `contour-panel.ts` already hold this pattern: sliders held to `featureLimits` ranges.

**Tier 3, on demand.** Opened from a "More" disclosure or by tapping the band:

- the depth law as a curve with its own points: `ContourLaw`'s lane, with B-spline points in place of Bézier keys;
- the profile as one section curve for the whole board, with 3 to 7 points and a preset menu;
- plan guide curves drawn on the outline;
- per-end continuity and per-line crease-angle laws with fade;
- overlap order;
- the section at a chosen station shown with its curvature comb, read only.

**Feedback.**

- **In plan:** the band is shaded by the depth law (today). Add the edge and guide lines and, on demand, iso-depth contours.
- **In the section strip:** the profile magnified (`reliefFactor` today) with a curvature comb, read only.
- **In 3D:** the zebra and highlight lines that already exist. Fairing is judged on these, as in hull practice.

**Today's Bottom step (M, A).** The depth handle on the section (`bottom-slice.ts`) becomes a read-only section and comb in tier 3. That is the change the owner's "not per slice" asks for (owner decision 4). `ContourPlan`, `ContourLaw`, `contour-plan.ts`, `BottomFeaturesSection` and `contourAt` / `contourForPick` are reused and extended, not replaced. `help-text.ts` and `/docs` get the tiers (the registry rule).

**Defaults (tier 1), derived from the board (P for the practice: knowledge-based templates with overridable parameters). Extents and depths are today's `CONTOUR_DEFAULTS` (M, `packages/store/src/rails/contours.ts:430`, shares of the station range from the tail); the across values are the fixtures' (M); the fades are proposals (P):**

| Kind     | Extent (share of the station range) | Depth (cm), capped by `contourDepthMax` | Across                                    | Fade (P)                     |
| -------- | ----------------------------------- | --------------------------------------- | ----------------------------------------- | ---------------------------- |
| Concave  | 1/3 to 2/3                          | 0.3                                     | 0.7 of the bottom, centred                | a third of the run, each end |
| Double   | 0 to 0.55                           | 0.3                                     | centres 0.4, widths 0.3                   | same                         |
| Vee      | 0 to 0.5                            | 0.2                                     | whole bottom, keel radius 0.3             | same                         |
| Channels | 0.1 to 0.45                         | 0.3                                     | count 2, inset 3 cm, width 0.8, pitch 1.2 | same                         |

Each default is computed from the board (`CONTOUR_DEFAULTS`, `contourDepthMax`, `WALL_SHARE` in `packages/store/src/rails/contours.ts`, M) and is stored as an ordinary value once placed. No template object is kept beside the record.

**Tap-a-patch.**

- A tap on the bottom opens the Bottom step with the feature under the pick chosen (`contourForPick`, `tap-step.ts:79`, M).
- A tap on a channel strip face selects it by the face's feature id, with no lookup.
- A tap on the vee's lifted tuck opens Rails (today).
- The Patches view colours each feature's support or strip.

**Phones and short screens (M, A).** The owner's 2026-12-02 rule makes short screens view-only (`view-only.ts`: "Editing needs a larger screen"). The coordinator's brief asks for tiers 1 and 2 on a phone. **These conflict** (owner decision 6). Recommendation: tiers 1 and 2 on phones as the first and only editing a phone gets, because placing a feature is a tap and a slider; tier 3 stays on larger screens. If declined, phones show the bands and the tier-2 values read only.

**Cost of an edit (A; targets to be measured in rungs F3 and F4):**

| Edit                                                                       | What happens                                                                 | Cost class                        |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------- |
| Depth point, depth slider, on/off, fade on U knots                         | One law control moves about 4 U columns of the term                          | Local, exact, under 1 ms (target) |
| Profile point or preset                                                    | The term's W rows are rewritten over the support                             | O(term), exact, ms                |
| Tier-1 place, width or position slider (constant shares)                   | B re-refined from its stored knots onto the new profile knots, plus the term | O(controls), exact, ms, no fit    |
| Extent or fade end between U knots; extent past a crosswise cut (channels) | U knot insertion, or a re-cut at a new column                                | Exact, O(controls)                |
| Plan guide curve, channel inset, pitch or count                            | Plan map changes, so B is rebuilt                                            | Worker rebuild, visible latency   |

So tier 1 and tier 2 never rebuild the base in the common case. Only plan guide curves and channel layout do.

## 4. Converting existing boards, and imports

- **Templates and `.board` files (A).** At the one-time conversion, each enabled `BottomFeature` is fitted once into the new record:
  - a(x): a 1-D law fit (`fitLaw`) of the keyed depth;
  - p(s): a 1-D fit of the closed form along the column of greatest depth, in s;
  - position and width: read from the closed form's edges.

  Then the term is built exactly and the summed bottom is gated by `FEATURE_GATE` over each support and `CONVERSION_BUDGET` overall. The report prints each feature's peak found against authored, both-way deviation, and α, δ and ε (decisions-2 3).

- **Station-built vees and hollows (A).** These are not features: they sit in the base B, and they stay there, converted with the base. An optional "extract as feature" fits a vee law and profile to the base's sections and moves that relief from B into a term. It is a conversion-time action the shaper opts into, with its own report.
- **`.brd`, `.s3dx`, `.srf` (A).** The importers produce station bottoms with no features, so their relief lands in B through the same conversion (plan step 7). The import report is the existing deviation report. Extraction is offered, never automatic.

## 5. Risks, open questions, and the build list (falsifier first)

**Risks (A).**

1. **The frame drift.** Defining s by the foot half width may move a converted concave by more than `FEATURE_GATE` where the tuck width changes fast. F1 tests it.
2. **The vee's Psi** (ring lift) has never been built (R6-lite). Without it the vee's foot rows are untied.
3. **Full-length profile knots.** They add rows the whole length (tensor). Several features with knots at different shares multiply W. An overlap rule is needed: shared knots where shares coincide, or a cap.
4. **Fold or through-cut.** A depth edit could push a concave through the base. There is no check today (convert-features failure 4). It needs a per-edit fold scan.
5. **Tier-1 defaults** are taken from a handful of fixtures (`contours.ts` header). The shaper's proportions may differ.

**Build list.** The rules for every rung: study code only, off by default; the prediction and falsifier go in the test header before the first run; the flag-off hash stays `9da3f921...ce93`; no tolerance changes; stop at the first trip.

| Rung                               | What                                                                                                                                                      | Falsifier (stop if)                                                                                                                                                                                                                               | Proves                               |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| **F0** (pure, analytic, under 1 s) | a(x) p(s) as an exact tensor term on a flat fill: knot insertion, then the product                                                                        | Any miss from the closed-form product over 1e-12; edge continuity not C2 to 1e-9; volume not the analytic integral                                                                                                                                | Exactness                            |
| **F1** (cheapest kill)             | On the fish and swallow fills (R6-lite harness): fit ONE depth law plus ONE preset profile, in s, per feature (fish concave, swallow vee, double concave) | `FEATURE_GATE` missed, read over the union of the authored support and the profile's own (wider) support, with at most 7 profile controls and 6 law points; peak found more than 10 % off; zone-height item over 0.05 mm (R6-lite's binding item) | The frame and the handful of handles |
| **F2**                             | Channels' depth with one law plus the strip profile: **reuse channel rungs P0 to P3**; not duplicated                                                     | As the channel note                                                                                                                                                                                                                               | Channels                             |
| **F3** (tier 1 is cheap)           | Place, depth, fade and width edits on the F1 boards, timed                                                                                                | Depth or fade edit over 1 ms; place or width edit over 30 ms; any tie or gate trips after an edit; any fit called                                                                                                                                 | Fast edits                           |
| **F4**                             | The vee's Psi through the ring column chain                                                                                                               | Tuck foot over 0.1 off today's faded tuck; foot G1 worse than the feature-free run                                                                                                                                                                | Vee at the rail                      |
| **F5**                             | Editor: tiers over `ContourPlan` / `ContourLaw`, the "custom" state, read-only section comb                                                               | A round trip tier 3 → tier 2 → tier 3 changes the stored record (snapshot diff)                                                                                                                                                                   | No detail lost                       |

F1 is the cheapest rung that can kill the idea. It answers the coordinator's question directly: can one depth law and one profile, with a handful of handles, reproduce the fish concave, the swallow vee and double concave within `FEATURE_GATE`? F3 is the rung that proves tier 1 needs no base rebuild.

## 6. The owner's decisions (with my recommendation)

1. **The feature record is the definition.** It is stored once, as a depth law times a named profile, and its term on the net is built exactly, never fitted after conversion. _Recommend yes; it reverses convert-features call 3's "re-convert this feature" fit._
2. **Profiles across are measured in the bottom's own width** (out to the tuck foot), not the outline's. _Recommend yes, gated by F1._
3. **Depth laws become cubic B-spline laws** with a handful of points, replacing the Bézier keyed curve. _Recommend yes; conversion fits them once._
4. **The section view stops being an authoring handle for features.** It becomes a read-only section with a curvature comb. _Recommend yes; it is what "not per slice" means._
5. **Three tiers over one record.** Unrepresentable states show "custom", and a slider never rewrites a law until it is moved. _Recommend yes._
6. **Phones get tiers 1 and 2.** This reverses the view-only rule for short screens, for bottom features only. _Recommend yes, but it is yours: it conflicts with your 2026-12-02 rule._
7. **Concave edges stay smooth (G2), while channel lips and an optional vee crest are designed lines** with crease-angle laws. _Recommend yes._
8. **Station-built vees stay in the base unless extracted.** Extraction is opt-in at conversion. _Recommend yes._
9. **Order: run F0 and F1 before any editor work.** Channels follow the channel note's P0 and P1. _Recommend yes._
10. **What a feature holds when the board changes.** It rides with the bottom's own parameters: a plan or rocker edit carries it along x with the grid, and a rail edit keeps its width as a share of the bottom, not in cm. _Recommend yes; holding cm positions would need a refit per edit._

## 7. Owner answers (2026-12-18)

- **Decision 8 (typed answer, confirmed): the vee is always extracted into its own feature when an old board file is imported.** This reverses the recommendation (stations keep their vee in the base unless opted in). Reason given by the owner: every board in the new engine then follows one method, with vees and concaves as features on the base surface. Consequence recorded: the conversion must extract the vee from the station-built bottom for every imported board, and must flag any board whose extracted vee does not match the original within the feature gate (FEATURE_GATE) so the owner can see it.
- **Decisions 1 to 7 confirmed in writing by the owner ("Correct.", 2026-12-18), as listed:** 1 the feature record is the definition, built exactly, no fit after the one-time conversion; 2 profiles measured in the bottom's own width out to the tuck foot; 3 depth laws are cubic B-spline laws with a handful of points; 4 the section view becomes read-only with a curvature comb, and rails and bottom features are changed through controls and parameters; 5 three tiers over one record, unrepresentable states read "custom"; 6 NO phone exception: phones stay view-only for bottom features (a small outline playground for phones is a separate idea for later, not in this note); 7 concave edges stay smooth (G2), channel lips and an optional vee crest are designed lines with a crease-angle law.
- **Decision 9 approved (typed, 2026-12-18): run F0 and F1 before any editor work; channels follow their own P0 and P1 (the channel note's decisions are still open, so those two wait).** Pass mark for F1 as the owner said it: "0.5 a millimeter is a very acceptable tolerance". The words were spoken and could mean 0.5 mm (0.05 cm) or 0.05 mm, so F1 reports its deviation against 0.05 mm, 0.3 mm (the existing FEATURE_GATE cm, 0.03 cm, which stays unchanged and is stricter than 0.5 mm) and 0.5 mm, and the owner confirms which one is the pass mark. FEATURE_GATE and CONVERSION_BUDGET are not changed.
- **Decision 10 approved (typed, 2026-12-18): features are parameterized to the board.** When the board's shape is edited, the feature's proportions are carried across: a plan or rocker edit carries a feature along the board with the bottom's own grid, and a rail edit keeps its width as a share of the bottom (not in cm).
- The eight decisions of `convert-channel-patch.md` are still open.

## 8. Results: F0, F1 (2026-12-18, branch `s-g1`; raw `scratchpad/rounds/g1/RESULT.md`)

M measured. Code: `packages/board2/src/study/test-support/feature-term.ts`, `feature-term.test.ts` (F0, always on), `feature-term.measure.test.ts` (F1, `COMPILE_STUDY=1 CLEAN_SOURCE=native CONVERT_FEATURES=1`). The prediction and falsifier of each rung are in its test header, committed before the first run. No budget, tolerance or flag-off hash changed.

**F0 (exactness): held (M).** On a flat fill, the term a(u) p(w) built by knot insertion into each 1-D spline and then the outer product, for a concave, a double concave and an open vee profile: miss against the closed-form product at most 1.4e-16 (limit 1e-12); the one-sided value, first and second derivatives from both sides of every interior knot (the lobes' flat ends and the triple stringer knot included) differ by at most 2.1e-14 (limit 1e-9); the volume equals 2 L Y (integral of a) (integral of p) to a relative 1.7e-15 (limit 1e-12); every control outside a lobe is exactly zero.

**F1 (the frame and the handful of handles): tripped on the zone-height item for the double concave and for the vee plus double (M).** The rung stopped and nothing was tuned. At the caps (law 6 free controls, concave single 7, double 3 per lobe, vee 7 controls with knots at the stringer and the keel radius), deviation of the exact term from the authored relief over the union of the supports, term alone:

| case                | deviation, cm (mm) | 0.05 mm | 0.3 mm | 0.5 mm | FEATURE_GATE (limit) | peak against relief max | zone height (limit 0.05 mm) | handles | extra W rows |
| ------------------- | ------------------ | ------- | ------ | ------ | -------------------- | ----------------------- | --------------------------- | ------- | ------------ |
| fish concave        | 7.65e-3 (0.077)    | missed  | met    | met    | met (0.03)           | -0.85 %                 | 0.026 mm, met               | 6 + 7   | +10          |
| swallow vee         | 5.07e-3 (0.051)    | missed  | met    | met    | met (0.02)           | -0.99 %                 | 0.026 mm, met               | 6 + 7   | +2           |
| swallow double      | 6.72e-3 (0.067)    | missed  | met    | met    | met (0.03)           | -0.91 %                 | **0.072 mm, tripped**       | 6 + 6   | +14          |
| vee + double (both) | 6.89e-3 (0.069)    | missed  | met    | met    | met (0.02, 0.03)     | -0.99 %, -0.91 %        | **0.081 mm, tripped**       | 12 + 13 | +16          |

- **What the numbers say.** The frame drift is not the problem: y_foot / w(x) varies 0.5 % (fish, x 50 to 140) and 0.2 % (swallow), and the fish and vee deviations sit at the end of the depth law (x 43.7 and 166.3), where the authored law's curvature step (8e-4 to 1.7e-3 per cm^2) meets a C2-flat spline: law fit error 7.7e-3, 5.7e-3 and 6.6e-3 cm (my prediction, 1e-3 to 6e-3, was low). The 0.3 mm level and FEATURE_GATE are met by all four; the 0.05 mm level is missed by all four (the vee by 0.0007 mm).
- **The tripped item.** The double concave's profile fit is 2.26 % of its peak, equal to the 1-D table of section 2 (2.3 % for three controls per lobe). The note's gate table read it against the 0.03 cm gate (met); the zone-height item of `CHANNEL_CRITERION` is 0.05 mm, a wiggle across the zone, and 0.0068 cm of smooth miss at the lobe edges is 0.072 mm of it. Seven full-width controls allow 3 + 3 for two lobes; the cap, not the construction, binds. A per-lobe count above the cap, or reading the pass mark as 0.3 mm or 0.5 mm of deviation, would change the verdict; neither was run (nothing is tuned).
- **Which pass mark.** At 0.5 mm and 0.3 mm every case passes. At 0.05 mm (absolute deviation) every case fails, at the caps and at the light configuration alike. The zone-height item (a different quantity, a wiggle) is the one that failed.
- **Light configuration** (law 4, single 3, vee 5), information only: fish 0.217 mm (profile fit 6.1 % of peak), vee 0.060 mm, double 0.082 mm; zone height 0.061 mm on the fish concave.
- **Cost.** The stored term is 13 handles for the fish and the vee, 12 for the double; the whole build (fits and exact term) is 0.1 to 0.3 s; U is unchanged and W grows by the profile's knots.
- **Not tested here:** the vee's ring lift (F4) and the ties of its foot rows (its term is nonzero at the foot).

## 9. Owner answer on the F1 pass mark (typed, 2026-12-18)

The pass mark is **0.5 mm** (0.05 cm). On that mark F1 passes for all four cases (worst deviation of the term alone 0.077 mm, over the union of supports, within the caps of 6 law points and 7 profile controls). `FEATURE_GATE` (0.03 cm) stays unchanged and is stricter than the pass mark; the 0.05 mm zone-height item of `CHANNEL_CRITERION` belongs to channels and is not the feature pass mark. The profile-cap question (full width or per half) is not needed at this pass mark and stays at the note's 7 controls on the full width unless a later rung needs more.
