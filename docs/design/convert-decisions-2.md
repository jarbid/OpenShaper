# Decisions after the tripped channel criterion R1c, 2026-12-18

A formulation review, written before more code. Tags: M measured (number and file given), A argued, P proposal. Lengths in cm, angles in degrees. Budgets unchanged: `FEATURE_GATE` (0.03), `CHANNEL_CRITERION` (0.5 /cm, 1 degree, 2 spans, 7 degrees, 0.05 mm; proposed). Sources: `convert-decisions-1.md` (A, D), `convert-features.md` ("Results: R0, R1", "Results: R1c"), `rounds/c1/RESULT.md` and `out/channels-criterion.md`, `rounds/r1b/RESULT.md`, `rounds/o1/h1`. One new run, H2 below: raw output in `scratchpad/rounds/o2/h2/channels-criterion.md`. The prediction was written beforehand in `rounds/o2/PREDICTION.md`.

## 1. The cause: three errors in one number

The channel profile (M, `features.ts`): depth D 0.3, half-width b 0.4, f = -D (1 - t^2)^2. Its constants:

- max |f'| = 1.155 (49 degrees);
- f'' = 7.5 at the middle and 15 at the edge (J, the step);
- |f'''| = 112.5 |t| /cm^2.

**(a) Base-fill contamination: ruled out (M).**

- The criterion's own decomposition gives a term-only miss against the relief of 3.068 /cm at spacing 0.1, equal to the total 3.068 (3.596 against 3.597 at 0.05).
- B is unchanged by exact knot insertion. Its "worst" grows 0.55, then 1.79, then 1.92 as the spacing goes 0.2, 0.1, 0.05 only because the zones narrow and stop masking it.
- In the printed column, c_B - c_panel is 0.01 at every sample but one: -0.93 at d 3.148 (spacing 0.1) and -0.30 at d 3.171 (spacing 0.2).
- So B has a single-sample curvature feature near d 3.1 to 3.2 (A: a curvature step in the authored panel or in B, under the 3 /cm stray-jump threshold). It belongs to the base conversion and does not explain the term's miss.

**(b) The term carries a lateral shift of the channel, about 0.13 mm (A from M).**

- In the worst columns, the deviation z - original across each channel is odd about the channel's middle. Its peaks sit at t of about -0.55 and +0.6, where f' peaks (t = 0.577).
  - At spacing 0.1: +11.8e-3 and -18.2e-3 (channel 1), +8.6e-3 and -22.4e-3 (channel 2).
  - At 0.05: +11.5e-3 and -17.3e-3, +8.1e-3 and -21.9e-3.
  - (The profile column labelled "um" is 1e3 x cm. It agrees with the gate of 2.3e-2.)
- The odd part is δ f' (a shift), δ about 0.013. The even part (channel 2 at 0.05: -2.9e-3 at the middle, -7.1e-3 at |t| 0.61) peaks on the flanks, so it is mostly a width scale ε (y f' mode, 4 ε D t^2 (1 - t^2), ε about 1.5 per cent) on an offset, not a depth scale α f (which would peak at the middle).
- **Mechanism (A).**
  - The plan's w-rows are not parallel to the outline: dy/dw at x 134 is 39 against 2 halfwidth = 41.6. The channel sits at a fixed distance from the outline, so it crosses the w-rows at about |dd/dx| = |hw'| d / hw = 0.158 x 4 / 20.8 = 0.03 (M for hw 20.8 and hw' -0.158, from the step-line y of two columns).
  - So H_u = -0.03 f' is not zero. U's errors, the fit of H along u and the column scaling a' H_u (decisions-1 A3) at U spans of about 2.3, therefore come out as δ f': a shift, not a ripple.
- **Scaling (M).** It does not fall with W:
  - gate 2.52e-2, 2.31e-2 and 2.31e-2 at spacings 0.2, 0.1 and 0.05 (H2);
  - it falls as h_u^2 with U (R1 loop: U 116 gives 9.3e-3 against the 1.0e-2 predicted).
- **What the shift predicts (A), with δ = 0.013:**
  - slope error 7.5 δ = 5.6 degrees at a channel's middle: measured, the away slope of 5.53 degrees at d 4.56, channel 2's middle 4.6;
  - 15 δ = 11 degrees at the edges, which goes into the zone slope of 15 to 16 degrees;
  - curvature error 112.5 |t| δ, up to 1.1 /cm at |t| 0.78;
  - a zone height wiggle of about 0.5 x 1.155 δ = 0.08 mm or more. The measured 0.12 to 0.16 mm is this plus the width part.
- **H's taper: ruled out (A, M).** It acts only past the support's ends (H miss 4.06e-2 at x 150.7, against 2.50e-2 on the support).
- **The column frame: ruled out (A).** At x 134 the edge runs within 9 degrees of normal to the columns (cos 0.988), and c and c_ref are read on the same path. The frame error that does matter is different: comparing derivatives at the same plan point counts a displaced channel as a wiggle.

**(c) Ringing of the least-squares fit: a fixed curvature at a fixed number of spans (A, M). The decisions-1 constant was wrong.**

- **The fit is an L2 projection.** `fitFill` uses 4 x 4 Gauss points per span pair and bending 1e-12 (`clean-fillfirst2.ts`, `LAW_BEND`).
- **Its ringing decays by the dominant pole of the cubic B-spline Gram matrix, |z1| = 0.5353 per span, alternating.** The Gram matrix is B7 at the integers; its poles are -0.5353, -0.1226 and -0.0091.
- **Decisions-1 used 0.268, the pole of cubic interpolation.** At 2 spans that leaves 0.29 of the lobe, not 0.07: 4x more. This is why R1c's prediction of 0.5 to 1 /cm was 3x low.
- **Measured, the plateau bins (a' about 0, little shift):**
  - the away miss is 2.47 to 2.62, 1.86 to 2.11 and 1.99 to 2.20 /cm at spacings 0.2, 0.1 and 0.05: independent of h;
  - the zone slope at x 100 to 110 goes 18.4, 8.5, 3.9 degrees, proportional to h, as k h / pi with k about 5;
  - the zone height goes 0.15, 0.037, 0.014 mm.
- **The lobe A0 is about 5 /cm, about J/3.** For |c - c_ref| <= 0.5 the ringing needs k\* = 1/2 + ln(A0 / 0.5) / ln(1/0.5353), about 4.2 spans.
- **Consequence (A): item 2 with a 2-span zone is unreachable by refinement in either direction.** The miss at 2 spans is 0.39 A0, about 2 /cm, at every h.

**Is 3 /cm compatible with a 2.3e-2 height error? Yes (A).** For a deviation that just fills the gate (e = 0.023):

| error mode  | its curvature                     | at e = 0.023         | its slope                                         |
| ----------- | --------------------------------- | -------------------- | ------------------------------------------------- |
| scale, α f  | e f''/D = 25 e                    | 0.58 /cm, the middle | ε of the flank: 2.7 degrees                       |
| shift, δ f' | 97 abs(t) e (abs(t) 0.55 to 0.78) | 1.2 to 1.75 /cm      | 7.5 δ = 8.5 degrees at the middle, 17 at the edge |

The ringing adds about 2 /cm at 2 spans. 1.75 + 2 is about 3.6, against 3.07 to 3.60 measured. The rule of thumb e / b^2 = 0.14 /cm is low because the errors live at scales of b/2 and of 2h, not at b.

## 2. Hypothesis H2, run once (M)

- **Hypotheses.** (a) The away miss is per-span ringing; (b) the zone trips and the ramps are the U-bound shift.
- **Command.** `COMPILE_STUDY=1 CLEAN_SOURCE=native CONVERT_FEATURES=1 CONVERT_PART=channels-criterion CONVERT_SPACINGS='[0.05]'`, 52 s. The size was 81 x 291 = 23571 controls, and the fit took 16.3 s.

| item                     | 0.2 (c1)    | 0.1 (c1)    | 0.05 (H2)   | predicted for 0.05 | verdict                                                    |
| ------------------------ | ----------- | ----------- | ----------- | ------------------ | ---------------------------------------------------------- |
| gate                     | 2.52e-2     | 2.31e-2     | 2.31e-2     | 2.2e-2 to 2.35e-2  | held: a W-independent floor                                |
| away c, worst            | 3.27        | 3.07        | 3.60        | 2.0 to 3.5         | prediction missed (outside range; not a falsifier)         |
| away c, x 100 to 120     | 2.62        | 2.11        | 2.20        | 1.3 to 2.7         | held: h-independent                                        |
| zone slope, ramp 130-140 | 20.4        | 15.3        | 16.1        | at least 11        | held: (b)                                                  |
| zone height, ramp        | 0.22 mm     | 0.16 mm     | 0.12 mm     | at least 0.10 mm   | held at 130-140; **(b) tripped at 120-130 (0.079 < 0.08)** |
| zone slope, 100-110      | 18.4        | 8.5         | 3.9         | 3.5 to 6           | held: proportional to h                                    |
| reach, 100-110 / 110-120 | 0.40 / 0.40 | 0.40 / 0.40 | 0.30 / 0.40 | 0.15 to 0.25       | **(a)'s reach clause tripped at 110-120**                  |
| away slope, worst        | 6.4         | 5.5         | 8.9         | not predicted      | grows: the narrower zone exposes 15 δ                      |

**How to read it (A).**

- (b) holds at 130 to 140 and tripped narrowly at 120 to 130 (height 0.079 mm; its slope, 14.3 degrees, held): the shift is W-independent and dominates the zone slope on the ramps.
- (a) holds for amplitude only. The reach falsifier tripped at x 110 to 120, and 100 to 110 (0.30) lies outside my range. Ringing 8 spans out is about 5 x 0.535^8 = 0.03 /cm and a shift gives no curvature at t = 0, so a miss over 0.5 at a channel's middle needs a mode with curvature there: depth scale (7.5 α) or width scale (15 ε, over 0.5 for ε > 3.3 per cent). The column printed shows ε about 1.5 per cent (0.23 /cm); the reach column was not printed. Open, not explained away.

## 3. The consistent pair (gate, criterion), from the profile alone (A)

For each error mode, the ratios set by f fix what a height gate admits:

- **Shift mode.** Gate g admits δ = g / 1.155. That gives a slope of 6.5 g (middle) to 13 g (edge), and a curvature of 54 g at |t| 0.55.
- **Depth-scale mode.** Gate g admits a curvature of 25 g in the middle.
- **Width-scale mode** (height 4 ε D t^2 (1 - t^2), at most ε D). Gate g admits ε = g / D and a curvature of 15 ε = 50 g in the middle: 1.5 /cm at 0.03.

So the gate of 0.03 admits 11 degrees at a channel's middle and 1.5 to 1.6 /cm. The criterion's 1 degree and 0.5 /cm admit a gate of 0.0027 (shift) and 0.009. **The two are inconsistent by 11x.**

**From first principles (P):** split the deviation e of the term into two parts, each judged by its own budget.

- **The feature's own small affine deformation, e_s = α f + δ f' + ε (y - y_c) f' plus a linear trend** (depth scale, lateral shift, width scale; least squares per column, per channel).
  - The height gate bounds it: max over the band of |e_s| <= 0.03.
  - α(x), δ(x), ε(x) are reported along x.
- **The residual r = e - e_s.** The criterion's physical bounds apply to it, unchanged in value: 0.5 /cm, 1 degree, 7 degrees and 0.05 mm.
  - The zone half-width is k* spans. k* comes from the pole and the analytic step lobe of the projection, computed before any run (S0). It is not chosen from data.

Consistency: every small affine map of the cross-section that the gate admits is outside r, and ringing (span scale) is orthogonal to f, f' and y f' to leading order, so it stays in r. My first draft held only α and δ; the width mode, which the gate also admits (1.5 /cm), made that draft inconsistent. The family is fixed by the principle (the affine maps of a 1-D profile), not by H2.

**Writing it out as "Changing kernel math" requires.** It is a measurement, not geometry.

- **Continuity class:** a C2 surface judged against a C1 reference.
- **Behaviour by place:** the nose, tail and apex are untouched (no support reaches them). The stringer is untouched (the channels lie 3 or more from the outline).
- **Assumptions:** δ << b, so the linearisation holds (δ/b is about 0.03); f and f' are known in closed form for each column.
- **Failure modes:**
  - α, δ, ε could absorb a real error of feature scale. The gate on |e_s| and the printed α(x), δ(x), ε(x) catch that.
  - A δ(x) that alternates by U span is a plan-view wiggle of the edge line. At ±0.13 mm over 4.6 cm it is under 0.04 /cm of plan curvature, but it is reported.

## 4. Route (P): the feature-frame criterion, W at 0.05, U unchanged

- **Why not refine both.**
  - Item 2 at 2 spans is unreachable at any h, so the zone must change in every route.
  - Meeting 1 degree in the current frame needs δ <= 2.3e-3, which is h_u / 2.9. Predicted: U 150 to 190 x W 291, that is 44k to 55k controls (10.6x to 13.4x today's 4131), to remove a 0.13 mm channel displacement that the gate already accepts.
- **Why not a tighter fit of the term.** It is ruled out (decisions-1 A1). The fit residual is the shift floor, set by U.
- **Predicted cost of the route.** 81 x 291 = 23571 controls (M, H2; 5.7x today's, +19440), with a fit of 16 s.
- **Predicted outcome.**
  - residual zone slope 4 to 6 degrees, height at most 0.02 mm;
  - the residual away from zones within 0.5 /cm and 1 degree beyond k\*, which I put at 4 to 5 spans (0.18 to 0.23 cm);
  - |δ| 0.010 to 0.016, |ε| at most 0.05 and |α| at most 0.07 on the ramps; |δ| at most 0.006 at x 100 to 110.
  - Not predicted: whether r passes 0.5 /cm at the channel middles where H2's reach tripped (S1 reports it first).

Build list for a Sonnet agent. The rules for every stage:

- each stage writes its prediction and falsifier into the test header before its first run;
- study code only, off by default; the flag-off hash stays `9da3f921...ce93`;
- nothing is tuned; stop at the first trip.

| Stage                                     | What                                                                                                                                                                                                                             | Falsifier (stop if)                                                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| S0 (pure, analytic oracle)                | 1-D L2 cubic projection of the closed-form bump on uniform knots. Sweep the step's offset within a span. Measure the decay per span and A0/J. Compute k\* for 0.5 /cm and write it into `CHANNEL_CRITERION` as the proposed zone | decay outside 0.50 to 0.57, or A0/J outside 0.15 to 0.5 (then the pole claim is wrong: stop)                                             |
| S1                                        | Per column and channel: least-squares α, δ, ε (plus a linear trend) of e. Print α(x), δ(x), ε(x) and r's curvature at abs(t) < 0.2. At W 0.05                                                                                    | on ramp columns x 120 to 140, \|r\| over 0.5 \|e\|; \|δ\| outside 0.008 to 0.02 there; r over 0.5 /cm at abs(t) < 0.2 on plateau columns |
| S2                                        | The R1c criterion on r with zone k\* at W 0.05; the gate on e_s                                                                                                                                                                  | any item trips; or max \|e_s\| > 0.03                                                                                                    |
| S3 (only if the owner refuses decision 1) | The `fitFill` loop on U, marked where the current-frame criterion trips, cap 2.5x U                                                                                                                                              | cap reached; or away slope over 1 degree at the cap                                                                                      |
| S4                                        | The depth edits at the support ends (decisions-1 D2) re-read with S2                                                                                                                                                             | an end move that met the gate now trips S2                                                                                               |

The base's own spike at d of about 3.15 (1.9 /cm, one sample) gets its own probe under the base conversion (`CONVERSION_BUDGET`). It is not part of this rung.

## 5. What the owner must decide (with my recommendation)

1. **Frame.** Judge the channels' smoothness after removing the channel's own small shift, depth scale and width scale, which the 0.03 gate already bounds. _Recommend yes._
2. **Zone width.** Set the zone round each edge from the least-squares fit's known decay (about 4 to 5 W spans, computed in S0) instead of the 2 spans that came from the wrong decay. _Recommend yes._
3. **Cost.** Refine W to a 0.05 cm spacing: 23.6k controls on that bottom, 5.7x today's. _Recommend yes._
4. **Bounds.** Keep 0.5 /cm, 1 degree, 7 degrees and 0.05 mm unchanged in value, now applied to the residual. _Recommend keep._
5. **Fallback.** If you refuse decision 1, refine U as well, to about 44k to 55k controls, to remove the shift itself. _Recommend only then._
6. **Base spike.** Probe the single-sample curvature feature in the base fill near 3.15 cm from the outline separately, under the base conversion budget. _Recommend yes._
