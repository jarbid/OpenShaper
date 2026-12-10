# Clean ends: resolution from the data, not from the Shortboard (design note, before code)

The "Changing kernel math" note of CLAUDE.md, for the owner. M measured, A argued, P proposed. Frozen `c5159cc`; no budget added or loosened.

## In plain words

1. Today three numbers tuned on the Shortboard decide how finely the board's ends are drawn; on round ends they fall short.
2. Instead, each piece gets more detail exactly where its own error says it misses its budget, and nowhere else.
3. The ring's height laws: split the knot span where a law misses its data worst, refit, repeat until every law meets.
4. The deck and bottom: split the fill's spans where the seam angle to the ring is over 0.05 degrees, and repeat.
5. The end blend of the plan map: long enough that the stringer never moves less than half as fast as the rail's foot.
6. Where the data itself cannot be met at its own sample spacing, we stop and report the place; we never smooth it.

## What this replaces, and what stays

- Replaces (P): K's knot choice `k: 'rail'` as the final K (it becomes the start of Q1's loop); `FILL_REFINE = {nose 4,
tail 2}` and `FILL_REFINE_REACH = 3` (Q2); `FILL_BLEND = 6` and the notch's "3 x depth" (Q3).
- Untouched: G0 exact (shared foot rows and end columns); the collocation G1 construction; the per-column fair solves in w;
  the corners (fillCorners on round ends, foot -135 deg on notches); every budget; the smooth stringer; the device ring.
  No new solver or basis: every fit is `fitLaw`/`approximateCurve`, every insertion geom's `refineKnots`.

## Q1. The ring's height laws get knots where they miss (P)

**Formulation.** Data are fixed first: `Today` (the laws and contour drops at the outline samples) does not depend on K.
Start K0 = today's K (`k: 'rail'`, unchanged). Loop: fit every law and contour law on K (`fitLaw`, its own `tolOf`);
read each one's error at ALL its samples (the fit's and the held-out ones: both directions of CLAUDE.md); take the worst
ratio error/tol; if every ratio is <= 1, stop; else bisect the K span holding that sample and refit. A bisection is
refused when either half would hold fewer than 2 fit entries (today's `minData = 2`): that (law, span) pair is then
EXHAUSTED (data-limited there). It is reported with law, value and place and set aside, and the loop goes on with the
rest; a span that another law splits makes two new spans, which start unexhausted. The loop stops when every law is
within budget or exhausted, or when K has doubled (the cap; a failure, reported). Stopping at the first exhausted law
would be wrong: sigD and sigB have by far the worst ratios (61 to 420 times, against zqd's 9.6), so a worst-ratio loop
would spend its first bisections on them, hit their data limit, and quit before it reached zqd. Deterministic (ties by
smaller s); monotone (K only grows); terminates.

**Circularity.** None: the data never depend on K, K only grows, the stop is the budget or the data's own spacing. K
decides the fit and the fit decides K, but as an adaptive refinement on fixed data, not a fixed point.

**Options weighed.** (a) Greedy insertion, the pick. (b) Each law's own adaptive knots joined onto K = `k: 'all'`.
(c) A fixed extra knot per end. Measured here (M, throwaway probe on the ring's native source, nothing adopted):

| board      | K interior, today | (a) all laws, to stop                                                  | (a) without sigD/sigB                                             | (b) `k: 'all'` interior |
| ---------- | ----------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------- |
| Shortboard | 96                | +1 (4.9 cm from tail); stops: sigD 4.55e-2 at x 0.66, data limit       | +1 (0.5 cm from nose); stops: zr 1.67e-2 at x 187.72, data limit  | 208                     |
| Funboard   | 39                | +5 (0.9-6.4 cm from tips); stops: sigB 5.42e-2 at x 226.55, data limit | +4 (0.9, 1.9, 5.6, 34.3 cm); MEETS all (worst rhoT 0.92 x lawFit) | 224                     |
| Longboard  | 53                | +4 (1.1-6.3 cm); stops: sigD 3.34e-2 at x 272.25, data limit           | +1 (1.1 cm); MEETS all (worst tuck 0.82 x curveFit)               | 153                     |

The first column was measured under the stop-at-the-first-data-limit rule, so it is a lower bound: R1's exhaust-and-continue
rule keeps going past those stops (the Shortboard's single knot there is an early stop).

(a) costs 1 to 5 columns and puts them within 7 cm of the tips (one at 34 cm); (b) costs 2 to 6 times today's columns
everywhere because sigD/sigB's own fits want 150-190 controls; (c) is today's mistake again (a length from one board).
With samples twice as dense (`step 0.05`) the data-limited errors stay (sigD 3.5e-2 Shortboard, sigB 4.5e-2 Funboard,
sigD 3.9e-2 Longboard) and zr stays 1.67e-2: refining the samples does not cure them (M). Reading (A): these are not
under-resolved laws but data a C2 cubic cannot follow at the data's own spacing, a kink or step in the authored
reference near the tips (the tails' x 0.66-0.68 lie in the strip below the first station, x 0.9525, that `sectionOf`
extrapolates). Not decided here; the rung R2 measurement decides it.

**Is `probeFrom`'s report the right indicator?** The right quantity, but held-out samples only and only reported: use all samples, gate it (Q4).

**What more knots in K do.** K is the ring's u basis and the fill's, cut at the corners. (A) Each knot adds one ring
column; the laws are refit and the ring re-solved (not an exact insertion), so the Shortboard's rows and hashes change
and must be re-measured. Faces are cut at the outline's joints by `splitSurface`, independent of K; a midpoint near a
cut is merged by geom's `mergeNearKnots` as `unionKnots` does, else it leaves a short face span (min span per face
reported). The fill inherits the knots, so Q2 starts finer. STEP: more controls per face.

**Continuity.** Unchanged: the ring is C2 in u on any simple-knot K; the laws stay C2 and flat at both crossings.
**Nose, tail, stringer, apex.** Knots go where errors are, which the probe shows is within 7 cm of the tips. The stringer
rule (laws flat at s = 0, 1; tip columns square) is untouched. The apex law is refit like the others.
**Assumptions.** The data are C2 at the sample scale where a law must meet; `minData = 2` is the data limit; `LAW_BEND` stays.
**Failure modes.** Data-limited laws (sigD/sigB/zr, all three boards): the pair is exhausted, the row fails with its
place, the loop goes on; a moving worst sample could add many knots: cap at doubling K, reported as a failure.

## Q2. The fill's u (and w) resolution from the seam's own G1 (P)

**Formulation.** After the fill is built on the ring's U, measure each seam's angle densely between collocation points
(today's `boundaryContinuity` sampling, outside `cornerZone`). Any U span whose largest side-seam angle exceeds
`g1Degrees` is bisected (geom `refineKnots`, exact for the plan, the foot row and the row laws, as today's insertion),
the heights are re-solved, repeat. The end seams (u = sN, sT) are collocated on W, so the same rule bisects W spans where
the end seam's angle exceeds `g1Degrees`. Stop when every seam meets, or at a cap (two more halvings than today's x4,
i.e. x16 locally), reported as failure. No window, no factor, no reach: there is no window edge for a peak to sit beyond.

**Why it should work (A on M).** The angle between Greville points is an interpolation error; the sweep measured it
falling as h^2.4 to h^2.7 where the window covered the peak, and it is local: the Funboard's 6.7e-2 peak needed its own
3.80 cm span halved, not a wider window. Options weighed: a reach in K spans (still a number tuned on the Shortboard's
7.5 spans; the peak would again sit just outside it); K-derived spacing after Q1 (Q1's knots follow the laws, not the
seam angle: the Funboard peak lies 14 cm out, where Q1 adds nothing). Error-driven is the only one that reads the defect.

**The 1/h^2 end-seam amplification.** The curvature jump at the end seams grows about 4x per halving of the end spans
(M), because the per-column w-solves are independent. Q2 does not gate curvature, so it does not need u-coupling first.
But Q2 must not bisect more than the angle asks: near the nose it should land close to today's x4 (the side seam peaks
at 1.0 cm), so the jump stays near today's; it is reported per end at every round. If Q2 ever goes past x4 at an end,
that end's jump grows and is reported; u-coupling (stage 2) is the cure, not a cap on Q2.
**Continuity.** Fill C2 inside, G0 exact, G1 exact at collocation points and gated between; G2 not claimed.
**Nose, tail, stringer, apex.** Inside `cornerZone` nothing is read or chased; the stringer row is collocated on U too, so
its G1 follows the same refinement; the apex is the ring's.
**Assumptions.** The angle residual is local (spline decay); W bisection changes h_w, an input of row 1. **Failure mode.** An angle that does not fall with h (a ring
defect, e.g. a kink in the ring's normal): the cap stops it and the measured exponent says so.

## Q3. The end blend from the plan map's own determinant (P)

**Formulation.** On the stringer the plan map's u-tangent is P_u = (B_x' + alpha' D, 0) (rounds/notch-edge, A, confirmed
M), D the end chain's sagitta there (|C_end(1/2) - lin(1/2)|: notch depth on a notched tail, the round end's bulge
otherwise), alpha the quintic step, max alpha' = 15/(8 l). Fold-free needs alpha' D < m, m = min |B_x'| over the blend.
Rule: the blend term may take at most half the foot's speed, so the stringer's u-speed stays within the factor
`apexRatio` = 2 of the foot's (an existing budget, the same speed-ratio idea): **l = (15/8) D apexRatio / m**, m read
over [0, l] (iterate: l only grows, m only falls, stops).
**Estimates (A, from the corners in rounds/family; to be measured):** Funboard tail D ~ 3.4, m ~ 0.7: l ~ 18 cm; Longboard
nose D ~ 3.9: l ~ 21 cm; Shortboard tail D ~ 1.2: l ~ 6 cm (today's); Shortboard nose D ~ 0.2: l ~ 1 cm; notches
(m 0.78): l = 4.8 d. These match the sweep's direction (12-24 helped the round ends, M) and keep the Shortboard's tail.
**Check.** fold scan with det J <= 0 count = 0 outside `cornerZone`, min |det J| reported, and the stringer speed ratio
|P_u| / |B'| >= 1/apexRatio along the blend (a gate row reading an existing budget).
**Options weighed.** The fold bound alone (l = (15/8) D / m: marginal, 2 d had min |det J| 8.9e-3, M); a multiple of the
corner's distance from the tip (a new constant); the pick, which reuses `apexRatio` and is exact on the stringer.
**Failure modes.** Off the stringer the bound is only sufficient where B and C bend; a blend below a few U spans (the
Shortboard nose, ~1 cm against a 0.40 cm span) is a near-step at control level, a risk to the Shortboard's 22/24; notched
blends of 4.8 d (31 to 55 cm) are untested beyond 3 d. The corner rule (foot -135 deg on notches) is unchanged.

## Tests of the rules themselves (P)

- Pebble oracle (20 x 8 x 0.8 cm, closed forms in clean-pebble.ts): Q1 must stop at once or after a few insertions with
  every law within budget (smooth analytic data, no data limit); Q3's D, m and l computed from the closed-form outline
  and compared with the code's; Q2's seam angle against the analytic tangent plane.
- Convergence: per law, error against span h over three halvings near the worst sample (cubic on C4 data: ~h^4; a
  slope near 0 flags a data kink, as R2 reads); per bisected fill span, seam angle against h (expected h^2.4-2.7, M). Determinism: same inputs, same knot list (sha256).

## Q4. Gates, reports, and the order

**Gated (new rows, existing budgets):** every ring law and contour law, error at all samples, against `tolOf`
(data-limited laws fail, with place); end-seam G1 outside `cornerZone` against `g1Degrees` (all four ends); and, in R4
only and only with the owner's go, the plan map's stringer speed ratio against `apexRatio` (a second use of that number).
**Gated as today:** side-seam and stringer G1, folds, G0, E6, bodies, thickness. **Reported:** curvature jumps (end and
side), collocation `kappa`, controls, inside `cornerZone`, the loops' insertion lists and caps.

**Reading the new rows.** The law rows will fail on every board from day one, the Shortboard included (sigD, sigB, zr,
all data-limited). That is newly visible, not a regression: they are judged apart, and "the Shortboard keeps 22 of 24" is
judged against the old row set.

**Ladder (each round <= 60 tool calls; stop rule: one run per board per setting, no tuning, a miss is reported).**

**Status (2026-12-10).** R1 ran (`clean-ends.md` 13.4): Q1 as amended is falsified on 3 of 4 criteria. The foot and the K gaps are fixed, but all 130 knots answered `sigD`/`sigB` steps, K doubled, the Funboard's tail fill rows got worse and the Shortboard lost its `folds` row. R2 and later wait for the owner's go.

- R1 (Sonnet, about 60 calls, stop at 50; about $3-4): step 0, the data (the check R2 first held, moved up): read the
  authored data densely (0.005 cm) below x 0.9525 and across the five data-limited places (sigD/sigB/zr at the tails, zqd
  1.77 cm from the Funboard tip) and say what is there, a station's measurement or `sectionOf`'s extrapolation; a kink
  or step goes to the owner as the reference's defect, a smooth curve means our sampling. Then Q1 alone: the loop above
  (exhaust and continue), ring rebuilt, fills at today's constants, family rows on 3 boards + sha256. The sample step is
  pinned in the brief and written beside every hash, and the "before" is rerun at that step (K0 went 100 -> 72 on the
  Shortboard when sampling got denser, so a before/after that changes the step mixes two effects). Falsifies Q1 if the
  Funboard's foot at x 0.32 (5.15e-2) does not fall near B = 3.4e-3, or its deck tail E6 (4.27e-2) and thickness
  (3.97e-2) stay over 0.03, read against BOTH the authored panel and today's mesh rays at the same stations (the owner's
  target is today's tail edge and corner thickness; the rays already put the Funboard 6.59e-2 off at x 0.1, so H1 may
  survive). Below x 0.9525 the pass line needs a reference that is real data: where step 0 finds none, the row is
  reported "not measured below the first station", never "met". Else it loses Q1 if the Shortboard drops a row of its
  22 of 24 old rows.
- R2 (Sonnet, about 30 calls, only for what step 0 and R1's exhausted pairs leave open): the data limits that remain.
  A kink or step in the data, at a station or the x 0.9525 extrapolation edge, goes to the owner as the reference's
  defect; whether to gate such a law on its surface effect (band x error, cm) instead of `lawFit` is the owner's call.
- R3 (Sonnet, about 50 calls): Q2 on R1's ring, 3 boards. Proof: all eight seams <= 0.05 outside `cornerZone`, read on a
  denser, independent sample set than the one that drives the bisection (else the row is true by construction); columns
  against the sweep's reach-30 x4 (79 / 238 / 110); the measured exponent per bisected span; end-seam jump reported.
  Falsified if an offending span's angle does not fall with h, or end-seam G1 does not fall with W bisection. The price
  goes to the owner before R3 runs: past x4 at an end the end-seam curvature jump grows about 4 times per halving
  (Funboard nose 4.7e2 -> 1.7e3 per cm), and G2 across the seam stays the owner's call.
- R4 (Sonnet, about 45 calls; not started without the owner's go): Q3, l per end on 5 boards (3 round, fish, swallow plan
  maps), fold scan, min |det J|, speed ratio; gates on the 3 round boards. Q3 is the weakest part: its lengths are
  estimates, not measurements; on notches it replaces the measured, fold-free 3 d with an untested 4.8 d (31 to 55 cm);
  and it gives `apexRatio` a second meaning (a plan-map speed gate), a new gated quantity under a borrowed number, which
  is listed for the owner, not adopted. Falsified if a fold appears or the Shortboard regresses at its ~1 cm nose blend.
- R5 (Opus, ~30 calls): adversarial review of R1-R4 against this note; then OpenCascade (route T) on the Shortboard and
  Funboard: valid solid, read-back tolerance <= 1e-5 mm, bytes and triangles against section 12.3.

**Not decided from the evidence.** (1) Whether the data limits are the authored data's (R2 decides). (2) Whether the
Longboard's end-seam G1 (7.48e-2) is W resolution or the ring's end stretch (R3: does it fall as h^p with W bisection).
(3) Q3's l values are estimates; the Shortboard nose blend of ~1 cm may need a lower bound in U spans (R4 decides).
(4) Whether K's start should be the outline's knots alone: with denser samples today's K changed 100 -> 72 on the
Shortboard (M), so K0 depends on sampling; R1 keeps `'rail'` to protect the Shortboard.

**Owner's call (not proposed):** G2 across seams; the bottom's tuck strip; the stringer crease; panel versus rays for the
ring-only thickness rows; gating a data-limited law on its surface effect (band x sigD error, cm) instead of `lawFit`;
the plan map's speed-ratio row (a second use of `apexRatio`).
