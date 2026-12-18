# Decisions after the failed rungs R1 (channels) and R2/R3 (notch trim), 2026-12-17

A formulation review, written before any more code. It answers three questions: why R1's ripple falsifier tripped and which route to take; what R2/R3 built and what to build next; and what the owner must decide. Tags: M measured (number or file given), A argued, P proposal. Lengths in cm, angles in degrees. Budgets are unchanged: `CLEAN_BUDGET`, `CONVERSION_BUDGET` (0.3 max, 0.1 p95), and the proposed `FEATURE_GATE` (0.03) and `NOTCH_TRIM_BUDGET` (trimDegrees 0.05), all in `test-support/clean-budget.ts`. Sources: `convert-features.md` (sections 2, 4, 6, 8, "Results: R0, R1"), `rounds/r1b/RESULT.md`, `rounds/r2/RESULT.md`, `clean-ends.md` 12.2 and 13.6, and the code in `test-support/convert-features.ts`, `notch-trim.ts` and `clean-rows.ts`. One new run (H1 below); raw output in `scratchpad/rounds/o1/h1/channels.md` and `h1.log`.

## A. R1 channels: the cause of the ripple, and the route

**What the closed form is (M, from `features.ts` and convert-features 1).** A channel is the bump `(1 - t^2)^2` across, 0.8 wide, 0.3 deep. At each edge its slope is continuous, but its curvature across jumps from 0 to +15 /cm. At the trough the curvature is -7.5 /cm. The flats between the channels are 0.4 wide, and the band margins are 0.3. So the authored surface is C1 along four lines per side. It is not G2, and no conversion that is G2 (the owner's rule, with no designed crease here) can follow it there.

**The four candidate causes, each judged.**

1. **Fit tolerance: ruled out (M).** In the refine-loop row of r1b, the term's residual fell from 3.8e-2 to 6.6e-3. Over the same change the sign changes rose from 3675 to 6604 (dead band 0.05). Across the W ladder, a residual falling from 7.4e-2 to 2.1e-2 never lowered the count at the 2 /cm dead band (2123, 2206, 2246, 2193). So a tighter fit does not reduce the ripple.
2. **Basis and knot spacing: this is the mechanism (A, with M support from H1).** A cubic least-squares fit is C2. Fitted to a curvature step of size J, it rings: its curvature overshoots next to the step by a share of J that does not depend on the span h, and the lobes then alternate, decaying by about 0.27 per span (the cubic-spline decay ratio). There are two consequences:
   - Lobes above a large threshold stay the same in number whatever h is. Lobes above a small threshold grow in number as h shrinks, because more spans fit into the same 0.3 to 0.4 flat before the lobes fall under the threshold. That is the r1b pattern exactly.
   - The agent's "e/h^2 ~ 1 /cm" is this same effect, seen from the height side. Near the step e is about J h^2/24, so e/h^2 stays near J/24 whatever h is. Refining narrows the ripple; it never removes it.
3. **The product error of scaling column i by a_i: real, but along x, and not the ripple (A).**
   - a_i is constant down each column, so the product error cannot create curvature sign changes across a column.
   - It is of order h_u^2 (a' H_u + a'' H). At x 133 on the ramp (U span about 2.3, a' about 0.05 /cm at unit peak, H_u about 0.17) that gives 1e-2 to 2e-2.
   - That matches the gate floor. The floor's worst point sits at x 133.2 to 133.6 at every W from 0.2 to 0.1 (M, `r1d/channels.md`). With U refined from 81 to 116, the h_u^2 scaling predicts 1.0e-2, and 9.3e-3 was measured.
4. **The criterion: it is wrong (A).**
   - "No more sign changes than the closed form, in any column" asks a C2 surface to match the sign pattern of a C1 one. Near each step the best C2 fit rings, so the count trips at every h.
   - A count with a dead band does not measure smoothness either. It is blind to amplitude above the band, and it counts lobes of 0.06 /cm, which nobody can see.

**H1, run with the existing test (M).** Hypothesis: the excess is ringing of fixed amplitude, so it should vanish at the same dead band whatever the spacing. Command: `CONVERT_PART=channels CONVERT_SPACINGS='[0.2,0.1]' CONVERT_DEAD='[2,4,8,15]'`, 61 s. Columns are 500, and each cell reads converted / closed form (columns with more than the closed form).

| dead band (/cm) | spacing 0.2 (111 W) | spacing 0.1 (171 W) |
| --------------- | ------------------- | ------------------- |
| 2               | 2206 / 1572 (255)   | 2075 / 1572 (184)   |
| 4               | 1345 / 1336 (37)    | 1397 / 1336 (43)    |
| 8               | 460 / 0 (222)       | 111 / 0 (63)        |
| 15              | 0 / 0 (0)           | 0 / 0 (0)           |

How to read it:

- **Most of the excess is gone at 4 /cm at both spacings, and none is left at 15 (M).** Lobes of at least 4 /cm remain in about 40 columns at both spacings (37 and 43). So the lobes are mostly 2 to 4 /cm, a few are larger, and the size does not change with h. The hypothesis holds (A).
- **The 8 /cm row is a different effect (A).** The closed form's trough sits at -7.5, just inside the band. The fit's trough overshoots past -8, and that overshoot converges: 460 falls to 111, about 4x, as h halves, which supports this reading.
- **H1 bounds the lobe amplitude only.** It says nothing about where the lobes sit; the test prints no location.

**What the ripple means physically (A).** Take a lobe of curvature amplitude k over one span h:

- its height wiggle is about k h^2 / pi^2;
- its slope wiggle is about k h / pi;
- each span farther from the edge multiplies both by about 0.27.

With k fixed, a finer h makes both smaller. For k = 2 to 4, beside an edge where the authored slope turns 49 degrees in 4 mm:

- at h = 0.1 the wiggle is 0.02 to 0.04 mm high and 4 to 7 degrees of slope, within 1 mm of the edge;
- at h = 0.15 it is 0.05 to 0.09 mm and 5 to 11 degrees, within 1.5 mm;
- at h = 0.2 it is 0.08 to 0.16 mm and 7 to 15 degrees.

What that means for the shaper and the screen:

- **Height:** at h = 0.1 it is far below a sanding pass, the glass laminate and a CNC scallop; a shaper cannot see or feel it.
- **Slope:** the 3D view at board scale shows nothing. A zoomed reflection-line view shows a wiggle beside a line where the authored surface already has a curvature step. Two spans out (0.2 at h = 0.1) it is under 0.3 /cm and about 1 degree.
- **Verdict (A, judgement):** acceptable at h = 0.1. At 0.15 the 11 degrees is the owner's to judge.

**Route: a better criterion (P). It is the only one of the four that fixes the cause.**

- _Not a tighter fit._ Ruled out by M above.
- _Not a fairness weight._ A bending-energy weight in geom's fit damps the lobes by rounding the channel itself. It spends gate margin that is already thin (2.5e-2 against 0.03 at spacing 0.2). It also needs a tuned beta for each feature width, which is a magic number.
- _Not plan rows on an offset of the outline._ They do not remove the ringing unless the edges also get double knots. Those make C1 lines, which the owner's "G2 except designed creases" forbids. They would remove the slant, but W-only refinement already meets the gate (below).

The criterion, read per column across the feature band, with c_ref the closed form's curvature across:

1. **The height gate, as now:** the converted bottom less the original is at most min(0.1 x peak, 0.03).
2. **Away from the steps:** more than 2 W spans from every line where c_ref jumps, |c - c_ref| is at most 0.5 /cm.
3. **Within 2 W spans of a step:** the slope wiggle (|slope - slope_ref|) and the height wiggle are each under a bound in physical units, degrees and mm, that the owner sets (C1). Outside the zone, |slope - slope_ref| is at most 1 degree.
4. **Report:** the lobe amplitude in /cm, the zone width in cm, and both wiggles.

The values 0.5 /cm, 2 spans and 1 degree are proposals (P). The bound inside the zone is deliberately not a share of J: choosing a share after seeing H1 would be picking a threshold to pass.

**R1 stays recorded as tripped (M).** This criterion is a proposal for a new rung. Its prediction and falsifier must be written into the test header before its first run. It does not re-judge R1.

- **Its continuity class (A).** It judges a C2 surface against a C1 reference, and it admits exactly the deviation that C2 forces.
- **Where it applies (A).** It is defined only inside a feature's support, so the nose, tail and apex are untouched (no feature reaches them, M convert-features 1). The stringer is unaffected because channels sit 3 or more from the outline.
- **Assumptions (A).** The closed form's step lines are known analytically (bump edges, the vee blend at `stringerRadius`), and the samples across are at most 0.03 apart.
- **Failure mode (A).** A fit could meet it with a broad, low ripple, more than 2 spans out. Item 2 catches that.

**Gaps the run cannot close without code (A):**

- the location of the lobes;
- B's own curvature against the panel;
- whether the asymmetric board's other side behaves the same.

**The cost and the U claim (A).**

- **The gate is met with W alone (M, r1d).** At spacing 0.2 (111 W) the worst is 2.52e-2. At spacing 0.1 (171 W, +9.7k controls on this bottom) it is 2.31e-2, and H1's 8 /cm excess is 4x smaller there. Spacing 0.1 is 3.35x today's W, over R1's 3x stop rule, so it is a cost call for the owner (C2).
- **"U must refine too" holds only for edits (A).** It rests on H's residual of 3.7e-2 at x 150.7 to 151.2. That is past the support's end at x 150, where the authored a is about 0, and the gate reads only x up to 150. S's gate worst is at x 133 (M).
- **So the 17k-control loop route is not needed for the gate at conversion.** But the engine edits a by moving its controls, and an end control of a spreads over columns that reach past x 150, where H misses by 3.7e-2. Either the depth handles must stay away from the support ends, or U must be refined over the last few cm where H's residual exceeds the gate.

## B. R2/R3 notch

**(1) Is W x4 enough for the swallow? Probably yes (A; not runnable, because `notchFill` takes `wFactor: 1 | 2` and no code may be added).**

- The least-squares ratios from x1 to x2 were 4.1, 6.5, 3.7 and 5.3 (M, r2 table). At the worst of them the swallow at x4 lands at 0.011 to 0.016 (deck) and 0.020 to 0.028 (bottom), against 0.05.
- Cost: the tail stretch adds about 120 W, so 145 becomes about 265. The fill is a tensor surface, so every added W row runs the full length of the board.
- The order seen, h^1.9 to h^2.7 rather than the h^4 of a smooth target, says the tangent-plane target has a curvature-class kink near the knots (A; most likely the blend's shifted notch chains or the stretch joins).
- The maximum sits on the wall next to the crotch, at w 0.47 to 0.52 (M). So refine only there: bisect a K span whose seam angle exceeds trimDegrees, repeat, cap at 4x the tail stretch, and refuse if the cap is reached.
  - This is the data-chosen refinement of principle 3, not a fixed resolution.
  - The ring is unchanged, because the insertion is exact.
- These numbers hold only for an edge on a knot line. A trim curve crosses spans obliquely and would not inherit them (A).

**(2) Is the no-trim fill the owner's "trim the notch only"? No. It is a different design, so the owner must be asked (A).**

What r2 built:

- It is the no-trim route of `clean-ends.md` 12.2 and 13.6: the fill's own tail edge is the ring's foot chain, so nothing is trimmed. Its collocation column reproduced 13.6 (P1 held, M).
- Calling that edge "the trim curve" is relabelling. 12.2 says in so many words that if this route works, "the no-trim route ... goes back to the owner"; 13.6 kept "trim the notch only".

What has changed since the owner decided:

- **`CONVERSION_BUDGET` now covers 13.6's rejection reasons.**
  - Those reasons were a bottom body of -2.4e-2 to -5.2e-2 against 0.005, and thickness 4.3e-2 to 5.7e-2 against 0.03 (M, 13.6). Under 0.3 / 0.1 they are inside the budget.
  - What remains of them is the seam G1, which is B(1).
- **No-trim gives one deck and one bottom, each an untrimmed tensor face.**
  - The edge is an exact iso-line, and STEP carries it without a fitted pcurve.
  - Owner call 9 disappears: there is no projection at run time and no second representation of the edge.
  - So it meets principle 2 more strictly than the trim does.
- **Its costs:**
  - a tail blend of 3 notch depths (19 to 35 of outline) whose rows follow shifted notch chains, with a stringer aspect of up to 3.8 (M, 12.2);
  - a notch edit rebuilds that blend's plan, which is plan step 5's "plan edits move knots" (owner call 2 of the plan).
- **The trim route is unbuilt.** It needs a notch-filled plan map whose sides are the real ring's foot, plus a closure, and that would need its own Opus note. Its G1 across a curve that is not a knot line can only be met within tolerance.

**(3) The fish deck's shared-corner fold: drop the shared corner (A; falsified by OpenCascade).**

- **The cause (M and A).** The shared corner is the mean of the two feet's own -135-degree points, 0.12 apart along the foot (M, 13.6). On the fish deck the foot's heading moves 21.8 degrees over that 0.06 shift (M, -156.8 against -135). That means the deck foot turns at a radius of about 0.16 at the wing tip (A). Any single s for both feet is therefore hypersensitive on that board.
- **The requirement is the harness's, not proven of the B-rep (M, code).** The "solid closure" row (`clean-rows.ts:233-250`) passes only if `deck.sN === bottom.sN && deck.sT === bottom.sT`, and it reads deck minus bottom at the same (u, w). 13.6's throw came from that harness.
- **Own corners are legal topology (A).** A ring face whose deck foot edge (v = 1) carries a vertex at s_d and whose bottom foot edge (v = 3) carries one at s_b is valid: edges are split by vertices, and faces are not split.
- **The formulation (P).** Each fill's corner is the point of its own foot heading -135 degrees, exactly as `footCorner` computes it today. Knots are inserted at both s_d and s_b in K, which is exact, so each fill edge runs on a knot-delimited stretch.
- **Its continuity class (A).** It is unchanged. The fill is C2 inside. The corner is a degenerate 180-degree patch corner on a smooth boundary (det J = 0 at the point only), with its 3 x 3 tangent-plane block. G1 to the ring comes from the tie outside the corner zone.
- **Its behaviour by place (A).**
  - Tail: corner zones as today.
  - Crotch: the stringer at w = 1/2, unchanged.
  - Nose and apex: untouched.
  - Thickness: must be read by plan point, not at the same (u, w).
- **The evidence (M, 12.2 and 13.6).** Own corners at -135 were fold-free on all four feet: det J > 0 on 2.0 to 3.3 million samples, no flips, no plan-wrong samples.
- **Failure modes (A).**
  - The B-rep might demand that the ring's faces be split at the fill corners. That happens if the named-face split (`splitSurface` for wing-tip fillet, wall and crotch) is placed there. Place those splits at the stretch boundaries instead.
  - If OpenCascade still refuses, write a minimax shared-s rule (the s that minimises the larger heading error of the two feet) in an Opus note, with its fold scan. That rule is new kernel math and is not written here.
- **An alternative, recorded only (A):** exact G1 by the owner's tie, as on the side rows. That means the column next to the edge equals the edge less lambda times the ring's v-difference, giving G1 to round-off. It fixes the plan's x and y there to an inward offset of the notch chain. That offset can fold at the fish deck's 0.16 wing-tip radius, and it is new plan-map math. Keep it for the case where the bisection reaches its cap.

**(4) Route and build list for a Sonnet agent.**

- **The route.** No-trim, if the owner accepts it (C2); own corners; a least-squares column; W bisection by seam angle.
- **The rules for every stage.** Each stage writes its prediction and falsifier into the test header before its first run. It is study code, off by default, and the flag-off hash stays `9da3f921...ce93`. It tunes nothing. It stops at the first trip.

| Stage                         | What                                                                                                                 | Falsifier (stop if)                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| S0 (read-only, now)           | Find every reader that demands a shared corner (`clean-rows.ts` closure, ring face splits, STEP assembly); list them | a reader that OpenCascade topology truly needs (then an Opus note on a shared-s rule)     |
| S0b (now)                     | The nose side-seam G1 of 0.15 / 0.10 on both notched boards (13.6, cause unknown)                                    | trips on either route; give it its own probe before S4                                    |
| S1 (after the owner says yes) | Own corners on all four fills; thickness and closure read by plan point                                              | any fold (plan-wrong or det J <= 0) in the kept region; G1 at W x2 more than 1.5x r2's    |
| S2                            | OpenCascade route T solid, fish-shortboard first, own corners                                                        | not one valid solid; volume more than 0.002 % off ours                                    |
| S3                            | Bisection of K spans with angle > 0.05, cap 4x the tail stretch                                                      | swallow bottom over 0.05 at the cap; W added more than 2x the uniform x4 prediction (120) |
| S4                            | Stage 2: wing interior and walls against `CONVERSION_BUDGET` (reference of owner call 2)                             | any region over 0.3 / 0.1                                                                 |

If the owner keeps the trim, S1 to S3 are replaced by an Opus note on the notch-filled plan map (sides on the real foot, the closure, the pcurve's G1 tie across spans) before any code.

## C. What the owner must decide (with my recommendation)

1. **Channel smoothness.** Judge the converted channels by curvature error outside a 2-span zone round each authored curvature step, with a bounded overshoot inside it, instead of counting sign changes, because no G2 surface can match a C1 bump's sign pattern. _Recommend yes, with 0.5 /cm, 2 spans and 1 degree; set the bound inside the zone yourself, in degrees and mm (at W spacing 0.1 the wiggle measured there is 4 to 7 degrees and 0.02 to 0.04 mm high, A)._
2. **Channel cost.** Refine W only, to a 0.1 spacing: about 9.7k more controls on that bottom, which is over R1's 3x stop rule. Refine U only over the last few cm of each support, or keep the depth handles away from the support ends. _Recommend yes._
3. **Channel shape.** Keep the authored C1 bump as the reference rather than changing the profile to a C2 one such as (1 - t^2)^3, which would alter the authored shape. _Recommend keep._
4. **Notch design.** The swallow-tail and fish-tail notches become the fills' own untrimmed edge, one deck and one bottom with an exact edge, no pcurve and no projection at run time, in place of a trimmed fill. _Recommend yes; it reverses "trim the notch only", so it is yours._
5. **Notch corners.** Each fill takes its own corner on its own foot rather than one corner shared by deck and bottom, provided OpenCascade builds the solid. _Recommend yes._
6. **Notch seam.** Keep trimDegrees at 0.05 degrees, the same as the board's G1 budget, and meet it by refining W only where the seam angle exceeds it, capped at 4x. _Recommend yes (this is call 8)._

## D. Owner answers (2026-12-17: "Go with your recommendation")

The owner accepted every recommendation in section C. Recorded as decisions: (1) channels are judged by curvature error outside a 2-span zone round each authored curvature step, with a bounded overshoot inside it; (2) refine W only, to a 0.1 cm spacing (the 3x stop rule of R1 is lifted for this rung), and keep depth handles away from the support ends or refine U over the last few cm of each support; (3) the authored C1 bump stays the reference; (4) the notches become the fills' own untrimmed edge (one deck, one bottom, exact edge, no pcurve), reversing "trim the notch only"; (5) each fill takes its own corner on its own foot, provided OpenCascade builds the solid; (6) trimDegrees stays 0.05, met by refining W only where the seam angle exceeds it, capped at 4x (this is call 8 of convert-features.md).

The wiggle bound inside the zone was left to the owner "in degrees and mm". Coordinator proposal, to be confirmed or changed in review: slope wiggle at most 7 degrees and height wiggle at most 0.05 mm (0.005 cm) within 2 W spans of a step, set from what a shaper can feel and plane out, not from the measured 4 to 7 degrees and 0.02 to 0.04 mm. Outside the zone: 0.5 /cm and 1 degree, as proposed.

## Results: S0 to S4 (2026-12-17, branch `s-n1`, `test-support/notch-own*.ts`; raw `rounds/n1/RESULT.md`)

Tags M measured, A argued. Predictions and falsifiers were committed in each test's header before its first run (`notch-own-s0b.measure.test.ts`, `notch-own-s1.measure.test.ts`, `notch-own-s2.occt.test.ts`, `notch-own-s2-diag.occt.test.ts`). The rule was to stop at the first trip and tune nothing: **S2 tripped on its volume count, so S3 and S4 were not run.**

**S0 (read-only; held).** Readers that demand a shared corner, all in the study (the product has no notch code):

- `clean-rows.ts:243` (`pairRows`, "solid closure"): passes only if `deck.sN === bottom.sN && deck.sT === bottom.sT`, and reads deck less bottom at the same (u, v). A copy sits at `clean-heights.measure.test.ts:1746` (frozen, untouched). Replaced for these stages by `closureByPlan` (`notch-own.ts`: `heightOver` on the other fill, so plan-point reads).
- `clean-fills-step.occt.test.ts:875-876` (`heightsSix`) expects the two corners equal to 1e-12 and builds one `mid`, `nose` and `tail` ring piece for both fills.
- `clean-patches.ts` `brepOf` (line 1239): one edge per whole face side, so one corner pair. This is the one that matters for OpenCascade; `notch-own-brep.ts` gives faces sides as segment lists (a vertex where a ring cut meets a fill side) and builds the eight faces rail +/-, strip +/-, nose, tail, deck, bottom.
- `clean-heights.test.ts:164-165` is a unit test of the ordinary pair (not a notch reader).
- No reader that OpenCascade needs itself: the falsifier did not trip (see S2: one valid solid). No ring face is split for the fills.

**S0b (nose side-seam G1; P1 held, P2 held within range, P3 held).** M, `rounds/n1/s0b`: the default-tail fill on fish and swallow has the same nose value as the notched one to three digits, so it is not the notch (and no coupling to the tail). Plus side, outside cornerZone:

| board      | deck / bottom, default tail | deck / bottom, notched own-3 | maximum at                  | refine 8 / 16 (nose)                      |
| ---------- | --------------------------- | ---------------------------- | --------------------------- | ----------------------------------------- |
| shortboard | 3.36e-2 / 2.43e-2           | -                            | 1.2 cm from the nose corner | 1.32e-2 / 1.39e-2                         |
| fish       | 1.52e-1 / 1.01e-1           | 1.52e-1 / 1.01e-1            | 1.00 cm (cornerZone's edge) | 3.62e-2 / 3.55e-2; then 3.61e-2 / 3.53e-2 |
| swallow    | 1.51e-1 / 1.01e-1           | 1.51e-1 / 1.01e-1            | 1.00 cm                     | 2.70e-2 / 2.62e-2; then 2.68e-2 / 2.61e-2 |

Cause (M, with A for the mechanism): U resolution of the fill at the nose. Doubling the nose refinement 4 to 8 lowers the maximum 4.2 / 2.9 times (fish) and 5.6 / 3.9 times (swallow); the maximum then moves to 5.5 cm, past the 3 cm refinement reach, at 2.6e-2 to 3.6e-2 (the 3 to 12 cm bins, 2.4e-2 on both boards, 1.3e-2 on the Shortboard). Fish and swallow share one nose (the maximum is at x 186.43 on both), and its first K span is 0.45 cm against the Shortboard's 0.35. The nose is the cause, not the tail; it is gated separately from the notch and needs a nose refinement of 8 (or a reach past 3 cm) to meet 0.05 with margin (A: not tuned here).

**S1 (own corners on all four fills; held).** M, `rounds/n1/s1`. Own corners: fish deck s 0.93436, bottom 0.93379 (0.118 cm of foot apart); swallow 0.92825 / 0.92759 (0.138 cm); heading -135.00 deg on all four.

| face           | gap (cm) | folds gated (corner-zone flips) | G1 outside cornerZone, least squares W x2 (R2 with the shared corner) | limit 1.5x R2 | trimDegrees 0.05 |
| -------------- | -------- | ------------------------------- | --------------------------------------------------------------------- | ------------- | ---------------- |
| fish deck      | 6.2e-14  | 0 (0)                           | 1.76e-2 (1.85e-2)                                                     | 2.78e-2       | holds            |
| fish bottom    | 3.7e-14  | 0 (0)                           | 2.79e-2 (2.72e-2)                                                     | 4.08e-2       | holds            |
| swallow deck   | 6.8e-14  | 0 (0)                           | 5.76e-2 (5.88e-2)                                                     | 8.82e-2       | over             |
| swallow bottom | 3.9e-14  | 0 (0)                           | 1.07e-1 (1.05e-1)                                                     | 1.58e-1       | over             |

The fish deck's shared-corner fold (12 plan-wrong, 16 flips in R2) is gone with its own corner, as predicted. The corner moves a few mm of foot and leaves the wall and crotch, where the maximum is (w 0.47 to 0.52), unchanged. Collocation W x1 is 9.6e-2, 2.5e-1, 3.0e-1, 7.7e-1, which is 13.6's. Closure by plan point: least deck less bottom 0.599 cm (at the nose, x 187.47), 22,623 and 21,685 samples over both fills, 5,457 and 6,395 over one only (the sliver between the corners, read as the ring's height). The thickness rows (plan point, inside both fills) are within 3.6e-3 of the authored panels at 0.5 to 3 cm from the tail; ring only, ours less today's rays is within 2.8e-2 on fish and 2.3e-2 on swallow, and less the authored panels -0.28 to -0.47 (the call-2 reference outside the stations is the rays, so this is S4's to judge). The thickness prediction P4 as worded (13.6's wall rows, `notchPairRows`) was not read: those rows were not rerun.

**S2 (OpenCascade solid, fish first; one valid solid, volume count TRIPPED, 3.3e-4 against 2e-5).** M, `rounds/n1/s2`. `checkBrep` ok, largest edge gap 1.7e-13 cm, segment ends within 7e-15 cm of their edges. OpenCascade reads type solid, `isValid` true, 1 solid, 8 faces, 18 edges, 12 vertices (as predicted), inside point inside, far point outside, grown tolerance 1e-7 mm. GProp 28,022,721 mm3 against ours 28,032,012: -3.31e-4. So the owner's "provided OpenCascade builds the solid" is met by the first count; the second count (0.002 %) tripped, and the swallow was not run (rule). Diagnostic (M, `notch-own-s2-diag.occt.test.ts`, predicted before its run): OpenCascade's own mesh volume of the same read-back solid is -8.61e-5 of ours at 0.01 mm deflection (2.0 million triangles) and -4.71e-5 at 0.005 mm (3.3 million), inside the repo's bound (curved area times deflection, 5.2e-4 and 2.6e-4). So the solid agrees with our integral to the mesh's convergence, and the trip is GProp's quadrature: geom-core.md calls it "a 1 % sanity check only" and the board's GProp runs 0.2 to 2.2 % off elsewhere. The 0.002 % gate cannot be met by GProp; the note must name the mesh oracle or a looser GProp bound (owner's call; not changed here).

**S3 and S4: not run** (stop rule). What S1 already says for them (A): the swallow's wall next to the crotch needs about 1.2x to 2.2x the lowering that W x2 gives to reach 0.05 deck and 0.105 bottom, and the uniform x4 prediction of the note is untested.

**Contradicts or adds to the note.** (1) Own corners are legal topology and OpenCascade builds them with edges split by vertices and no face cut for the fills (note B3: held), but `brepOf` cannot represent them (new assembly needed). (2) The nose seam 0.15 / 0.10 is the nose, not the notch (the note said "cause unknown"). (3) The volume falsifier of S2 names an accuracy GProp does not have.

## Results: S2 redo, S3, S4 (2026-12-18, branch `s-n2`; raw `rounds/n2/RESULT.md`)

Tags M measured, A argued. The owner approved OpenCascade's own mesh volume in place of GProp for the notch solids, with the repo's mesh-oracle bound; the 2e-5 target was kept. The prediction and falsifier are in the header of `notch-own-s2-redo.occt.test.ts`, committed before its first run. **S2 redo tripped the 2e-5 target at the repo's deflection, so the rule stopped the round: S3 and S4 were not run, and the swallow solid was not built.**

**S2 redo (fish-shortboard; M).** The solid is the one n1 read back (one valid solid, 8 faces, 18 edges, 12 vertices). Mesh volume of that solid, OpenCascade tessellation, against our integral 28,032,011.671 mm3:

| deflection (mm)   | triangles | mesh less ours, relative | repo bound (area x deflection) | within bound | meets 2e-5      |
| ----------------- | --------- | ------------------------ | ------------------------------ | ------------ | --------------- |
| 0.02              | 1.40 M    | -1.96e-4                 | 1.05e-3                        | yes          | no              |
| 0.01 (the repo's) | 2.01 M    | -8.61e-5                 | 5.23e-4                        | yes          | no              |
| 0.005             | 3.33 M    | -4.71e-5                 | 2.61e-4                        | yes          | no              |
| 0.0025            | 6.11 M    | -2.33e-5                 | 1.31e-4                        | yes          | no (1.17x over) |

GProp is -3.31e-4 throughout. The prediction held (inside the bound at every deflection; about linear in deflection; -2.5e-5 predicted at 0.0025, -2.33e-5 measured). The falsifier tripped: the mesh oracle misses 2e-5 at 0.01 mm by 4.3x and at 0.005 by 2.4x. The error halves with each halving of deflection (ratios 2.3, 1.8, 2.0), so it does not plateau (the solid agrees with our integral, A), and 2e-5 is reached near 0.002 mm (A, extrapolated; 0.00125 mm, about 12 M triangles, was not run: one combined run of 0.0025 and 0.00125 did not finish in 30 minutes, 0.0025 alone took 5.5 minutes). Nothing was loosened. The owner decides the volume bound: (a) 2e-5 at a deflection of about 0.002 mm (costly, 7 M or more triangles per solid), (b) the repo's bound at 0.01 (5.2e-4), or (c) a number between, for example 1e-4 at 0.01 mm, which is what the 0.01 mm mesh measures (8.6e-5).

**S3 and S4: not run** (stop rule).

## E. Owner answer on the solid's volume bound (2026-12-18: "the error deflection ... 0.5mm")

The owner set the mesh deflection for the notch solids' volume check at 0.5 mm. Measured at that setting (fish-shortboard, own corners, M): mesh volume less ours is -2.59e-3 relative at 0.5 mm, -1.26e-3 at 0.25 mm, -3.71e-4 at 0.1 mm (earlier: -8.61e-5 at 0.01 mm, -2.33e-5 at 0.0025 mm); GProp stays -3.31e-4. The error is linear in the deflection with no plateau, so the solid agrees with our integral. Gate for the routine volume check, derived from that measurement and proposed (P): relative volume error at most 5e-3 at 0.5 mm deflection (about 2x the measured value; it catches a missing or wrong face, which is a percent-level error, not a 1e-5 one). The 2e-5 figure stays as a one-off check at conversion time (deflection 0.0025 mm, 5.5 min) and is not part of the routine gate. Neither CLEAN_BUDGET nor CONVERSION_BUDGET changes.

## Results: S2b, S3, S4 (2026-12-18, branch `s-n3`; raw `rounds/n3/RESULT.md`)

Tags M measured, A argued. Each test's prediction and falsifier were committed in its header before its first run (`notch-own-s2b.occt.test.ts`, `notch-own-s3.measure.test.ts`, `notch-own-s4.measure.test.ts`; new study code in `test-support/notch-own-bisect.ts`). The volume gate is section E's: OpenCascade's mesh volume at 0.5 mm, relative error at most 5e-3. No budget changed (`CLEAN_BUDGET`, `CONVERSION_BUDGET`, `NOTCH_TRIM_BUDGET`: trimDegrees 0.05). **No falsifier tripped; S2b, S3 and S4 all held.**

**S2b (swallow-shortboard solid; held).** M. `checkBrep` ok (edge gap 1.7e-13 cm, segment ends within 7.2e-15 cm). OpenCascade: type solid, valid, 1 solid, 8 faces, 18 edges, 12 vertices (the fish's topology), grown tolerance 1e-7 mm, inside point inside, far point outside. Mesh volume at 0.5 mm (672 k triangles) 27,623,758 mm3 against ours 27,688,992: relative -2.36e-3, inside 5e-3 (predicted -1.5e-3 to -4e-3; the fish is -2.59e-3). The solid is the W x2 one of n1; S3's refined band was not rebuilt as a solid.

**S3 (bisection of the K spans by the seam angle; held).** M. Both fills on one ring band; spans with a tail-edge sample over 0.05 deg at least 1 cm from a corner are bisected (exact), cap 4x the tail spans (a span never goes below a quarter of its width), both fills rebuilt each round. Worst angle outside cornerZone (deg) and W controls:

| board   | band                                                   | W controls       | deck                     | bottom                  |
| ------- | ------------------------------------------------------ | ---------------- | ------------------------ | ----------------------- |
| swallow | uniform x1 / x2 / x4                                   | 85 / 145 / 265   | 0.216 / 0.0576 / 0.0146  | 0.562 / 0.107 / 0.0252  |
| swallow | bisected, 3 reads (30 -> 38 -> 42 tail spans, cap 120) | 85 -> 101 -> 109 | 0.0145                   | 0.0245                  |
| fish    | uniform x1 / x2 / x4                                   | 73 / 121 / 217   | 0.0714 / 0.0176 / 0.0037 | 0.183 / 0.0279 / 0.0066 |
| fish    | bisected, 2 reads (24 -> 30 tail spans, cap 96)        | 73 -> 85         | 0.0262                   | 0.0279                  |

The swallow needs two bisection rounds (8, then 4 spans flagged, none at the cap) and adds 24 W controls (uniform x4 adds 180 from x1, 120 from x2; the note's 120 is the x2 to x4 step); the fish adds 12. Final: both boards inside 0.05 on deck and bottom, gap 7.6e-14 cm at most, folds gated 0 and corner-zone normal flips 0. The maxima sit on the wall next to the crotch (w 0.48, or 0.94 and 0.52 on the fish), as B1 said. Prediction P2 asked for 30 to 120 W on the swallow and got 24 (less than predicted, under the falsifier 240). The ring is unchanged by every insertion, so the seams are unchanged; the nose side seam is not part of S3.

**S4 (wing interior and walls against `CONVERSION_BUDGET`; held).** M. Fills of S3's final band, 24 k points each; reference of owner call 2 (authored panel inside the stations' x range 30.48 to 185.35 cm, today's 1/8 mesh rays outside it; no enabled feature, so no relief). Every sample of the wing zone (x under 30.5) lies outside the range, so the gated reference there is the rays; no sample was off the mesh. Walls = within 3 cm of the tail edge (fillet, wall, crotch), wing = 3 to 20 cm. Max / p95 (cm) against call 2 (the rays):

| fill           | walls           | wing interior   |
| -------------- | --------------- | --------------- |
| swallow deck   | 0.0123 / 0.0101 | 0.0104 / 0.0066 |
| swallow bottom | 0.0580 / 0.0512 | 0.0552 / 0.0377 |
| fish deck      | 0.0133 / 0.0061 | 0.0060 / 0.0031 |
| fish bottom    | 0.0357 / 0.0304 | 0.0334 / 0.0172 |

All against 0.3 max and 0.1 p95: met, the largest at 0.058 and 0.051 (swallow bottom, the wall at x 10.7, y 1.07, near the crotch). Gated folds 0 on all four fills; corner-zone normal flips 0 (so nothing to report). Against the authored panel the same samples read within 0.012 (deck) and 0.058 (bottom): that is small by construction, because the fills are built from that panel (`heightsOf` takes it as the height); R5b's 0.19 overshoot was the extrapolated panel against the ring, not these fills, so the rays are the comparison that bites. The vertical difference bounds the normal distance from above (slopes are small). Not covered: the ring's own wall faces (the conversion report's both-ways deviation reads them). Prediction P1 was tight in three places and the budget is still met with 2x to 6x margin: the swallow bottom's wall p95 is 0.051 (predicted under 0.05) and its wing max is 0.055 (predicted under 0.05); the deck walls' max (0.012, 0.013) is below the predicted 0.02 to 0.15. P2 (the authored panel misses 0.3) did not appear, for the reason above.

**One-off 0.0025 mm check on the swallow: not completed.** It was started (`notch-own-s2b.occt.test.ts` with `NOTCH_OWN_DEFL=[0.5,0.0025]`) and stopped after more than 30 minutes without output; the fish took 5.5 minutes. It is not a gate and nothing depends on it.
