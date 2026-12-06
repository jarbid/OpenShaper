# The three short boards, remade natively for the clean model

Prepared 2026-12-03 on `experiment/nurbs-overhaul`, after `docs/design/clean-patches.md` (the per-element layout and the notch, section 5) and under `docs/design/one-model-plan.md` (the owner's decisions). The task, in the owner's words: _"I want to use the form/shape of the short boards, but remade for the new model we are testing. Don't port across any of the bad from the old short boards."_ and _"In the test the tail is all messed up on the fish and swallow tail. The top deck runs over the V cut-out in the tail."_

Every number is marked **M** (measured here on the final code, by the commands in section 9), **D** (from a document or from the authored file) or **A** (assumed or argued). Lengths are in cm unless stated; 0.005 cm is 0.05 mm, the budget's `curveFit`.

> **Status: built and measured on the three short boards; all of it is study code (`packages/board2/src/study`), nothing outside it changed.** The boards' laws are now read from what a shaper typed, not from today's engine. The clean model's fit and net are the earlier probes' own, moved out unchanged and shared by both routes. One design rule is new, and it is the owner's to approve (the yield, section 3). Not done: the contour kind `'stations'`, bottom features, boards that are not mirrors, any crease law (section 8).

> **Later, 2026-12-06:** the same three boards as six faces (one rail surface each, one cap at each end) are in `docs/design/clean-reduced.md`; where this note says ten faces, the surfaces are the same.

## Summary for the shaper (one page)

**Where the earlier boards came from.** The earlier probes did not start from your boards. They asked today's engine for its lofted, limited surface and fitted the clean model to that, so the old boards' shape, and whatever the old engine does at a tip, along a rail or in a notch, was in the data and was carried into the new model. That is what you asked not to do. It is not what put the deck over the V cut-out on the earlier 3D page: that was the tail cap's seam rule, fixed in `5aa2e2d` and `4a04481` on the old route too, which has 0 samples outside on every face of all three boards since (M, `PATCH_PART=notch` on the commit before this one).

**What is done.** The Shortboard, the fish and the swallow are now read from the file a shaper typed: the outline with its corner radii, the rocker and the deck curve, the stations' curves and the rail keys (band, tuck, hardness, tuck shape, apex). From those, and from nothing else, the clean model's laws are read at samples of the outline, fitted by the same code as before and built into the same net. Today's lofted panels, rail limiter and mesh are not read; a test scans for them.

**What came out, on all three boards** (M):

- **The deck and the bottom are your board.** The net's deck and bottom panels are within **0.039 to 0.055 mm** of the heights your stations and rocker give (rms 0.005 to 0.007 mm), and its outline within **0.02 mm** of the authored outline with its corner radii.
- **The V cut-out is clear.** No sample of any of the ten faces lies outside the outline by more than the fit tolerance (0.05 mm); on the fish and the swallow none by more than half of it. The Shortboard's tuck faces and tail cap come as far as 0.027 to 0.031 mm past the outline, inside the tolerance. The check runs on the fish and the swallow on every commit. This is not something the native route adds: the old route is equally clear after the cap fixes (0 outside; its nose caps reach 0.0030 cm past the outline on the fish and the swallow, 0.0041 on the Shortboard).
- **The rails are your numbers**, except where the outline turns tighter than the rail is wide. There the width is cut to 0.6 of the radius, smoothly, over **2 cm of arc at the nose** and **3.3 to 3.7 cm at each wing tip** of the fish and the swallow. The Shortboard's round tail needs none. This is the one rule the new route adds (section 3); it is yours to approve or change.
- **No fold and no flip** in the body of any of the three, **and none in the fish's and the swallow's notched tail caps**. The body's seams touch to 6e-14 cm and are smooth to 0.048 degrees at the most (the budget is 0.05). The cap seams are exact beyond 1 cm of a corner and break by up to 7.1 degrees between 0.1 and 1 cm of one (the layout's three-sheet corners, as before). The caps match the old route's on the Shortboard to within 12 %.

**What it does not fix, said plainly.**

- **Eleven of the 78 fits miss their tolerance** (2, 5 and 4 of each board's 26). Four of the eleven are places where the authored station curves themselves have a small corner that a foot line crosses: the slope across jumps, a smooth law rounds it, and the rail's shoulder height is off by up to **0.29 mm** (at the peak, over about 1 cm of arc; section 6.2). The other seven are within 22 % of the length budget, or sit at the nose tip (3.5e-3 cm of shoulder height).
- **Carried across from the old boards, on purpose, because they are typed numbers:** the Shortboard's tail tuck of 0.05 cm (decision 5, unchanged), and the stations' small corners (`smooth: false` knots at the rail edge). If either is what you meant by "the bad from the old short boards", it is a change to the file's numbers and yours to make.

## 1. What changed

`probeFrom(source, options)` (`test-support/clean-assemble.ts`) is the earlier probe's fit and net, moved out of `clean-probe.ts` and taking a _source_: the outline as a polyline, the laws and contour drops at its samples, and the widths of the net's four ranges across. Today's engine's reader (`clean-old.ts`, `todayAlong`, `stationDrops`) is one source, and `runProbe` still uses it. `clean-native.ts` is the other: it reads the authored board (section 2).

**The move is bit-identical for the old route** (M): with `K` taken from the outline, the knots, the outline, the eleven laws, the contour laws, the lines across, the net's weighted control points, the sample parameters and the fit reports of all three boards, dumped at full precision before and after, are the same byte for byte (`cmp`, and equal sha256). The `K` choices `'rail'` and `'all'` of the old route were not dumped.

**One behaviour change**, for inputs that used to throw: `unionKnots` merges knots closer than geom's `knotRel` (two fits can put a notch's crotch knot 5e-11 apart, and geom refuses such a knot vector), using geom's `mergeNearKnots`.

## 2. The route

```
authored board                     samples (about 2,100 per half)            fit and net (shared)
 outline + corner radii    ──►  dense polyline (0.05 cm)   ──►  at each sample  ──►  one knot vector K
 rocker, deck (z against x)       vertices j, closer where       normal n             (outline, band, tuck)
 stations (u, v curves)           the plan turns or the          band, tuck  ◄ the yield (section 3)
 rail keys: band, tuck,           widths change                  feet q, p = outline + width · n
   hardness, tuck shape, apex                                    panel height and slope at the feet (4)
                                                                 contour drops at the fractions g
```

At sample j of the plus half's outline, nose to tail, the board on the left of the way of travel: the point `(x0, y0)`; the inward unit normal `n = (-dy, dx) / |.|` from the neighbouring vertices' chord, taken as `(-1, 0)` at the nose's crossing of the stringer and `(+1, 0)` at the tail's (the outline crosses it square there); `band` and `tuck` from the yield (section 3); `rhoD` (the file's _hardness_), `rhoT` (its _tuck shape_) and `apex` the authored values at `x0` by `railsAlong`, the shaper's own interpolation (each must lie strictly between 0 and 1); the feet `q = (x0, y0) + band n` on the deck and `p = (x0, y0) + tuck n` on the bottom; the panel's height and slope across there (section 4): `zqd` and `sigD = -grad z . n` on the deck, `zqb` and `sigB` on the bottom; the stringer heights `zd` and `zr` on the panel lines' own plan rule (`PANEL_ALONG_Y`, as the net places them); and the contour drops at the fractions `g` (0.2 to 0.95). The widths of the net's four ranges across are the medians of the lengths of the 3D polylines the net will draw. The fit takes every second sample; the others are held out and measure it, in both directions, off the samples the fit used.

**Which samples.** A vertex follows the last sample by at least `step / (1 + near)` cm of arc, where `step` is 0.1, `near` is `demand` looked at over one `step` either side, and `demand = 3 · max(smoothed convex curvature, |curvature|) + 3 · (|d band / ds| + |d tuck / ds|)`. The curvature term puts samples where a foot sweeps round a corner, concave ones too (a notch's crotch has radius 0.2 and the foot turns a quarter turn in a fraction of a centimetre); the slope term puts them on the yield's ramps. In an earlier setting of the sampler with no slope term the held-out band error at the nose's ramp was 4e-2 cm (s 0.010).

**Which knots.** `K` is the union of the outline's, the band's and the tuck's own adaptive knots (`k: 'rail'`), thinned so that every span holds at least two fit entries (`minData: 2`). The outline's alone leaves 6, 9 and 9 curves over tolerance (Table 6.7); every law's own (`'all'`) takes about twice the controls and removes only the fish's outline miss. Without the thinning (`minData: 0`), clusters of own knots at a crotch left spans with fewer data than coefficients and the fit swung between its data by up to 0.25 cm (the fish's `zqb` at s 0.995, an earlier measurement at `step` 0.4).

## 3. The yield: the one rule the native route adds

**Why it is needed.** The foot of the band is the outline offset inward by the band width `b`. For an outline of curvature `kappa` (positive turning toward the interior) the offset's velocity is `q' = (1 - b kappa) t + b' n`: it is regular only for `b kappa < 1`, and where the outline turns tighter than the band is wide the foot runs backwards and takes the net's columns with it. The nose's smoothed curvature peaks at 1.73 per cm (radius 0.58 cm) and the wing tips' about as high (band minimum 0.349 = 0.6 / 1.72, section 6.6), against authored widths of 1.03 cm. The old engine had a rail limiter for this; the native route must not read it, and says something of its own: a smooth law of the plan alone.

**Formulation.**

1. `kappa_j`: the signed turn from the chord (j-2 to j) to the chord (j to j+2), over the mean chord (`planCurvature`; on an arc of radius r it reads `(1/r) a / sin a` with `a` the angle one chord subtends, 1.001 / r at the nose's spacing). The two vertices at each end take their neighbour's value. `convexCurvature` keeps the part that turns toward the interior (0 elsewhere).
2. **Held:** the greatest `kappa` within `reach = 1` cm of arc either side (about one band), the data mirrored at both ends (the outline is a mirror there).
3. **Rounded:** a Gaussian of `smooth = 0.4` cm cut at 3 sigma and normalised, the ends mirrored again. Without the hold-then-round, a width that followed the curvature point by point dipped and rose inside one corner and the foot doubled back along the board.
4. `width = (auth^-p + (kappa_hat / lambda)^p)^(-1/p)` with `lambda = 0.6`, `p = 5`: the smooth soft minimum of the authored width and `lambda / kappa_hat`, written without the division so that it returns `auth` where `kappa_hat` is 0. The same rule with the same `kappa_hat` serves the band and the tuck.

The four numbers are `NATIVE_RAIL`, a design choice of this study (A): 0.6 leaves a margin of 1/0.6 on the regularity bound; 5 keeps the authored width away from a corner (where `kappa_hat · auth < 0.2 lambda` the soft minimum takes less than `0.2^5 / 5 = 6.4e-5` of it, which a test checks); 1 cm and 0.4 cm are what the fits and the folds needed (above), not derived.

**Continuity class.** `kappa_hat` is a Gaussian convolution of a bounded function, so smooth in the plan's arc; the soft minimum is analytic in it; the law fitted to it is a cubic B-spline, C2, within the tolerance.

**What it does (M, Table 6.6).** The rail is below 97 % of its authored key in exactly these stretches: at the nose (2.05 cm of arc, x 188.0 to 186.7; band and tuck down to 0.346) and, on the fish and the swallow only, at the wing tip (3.3 and 3.65 cm of arc; band down to 0.349 and 0.346, tuck down to 0.318 and 0.313). The Shortboard's round tail has none. Elsewhere the numbers the fit is given are the authored keys.

**What it is not.** It is not the old limiter: beside the old route's laws at the same samples the two agree to 2e-3 cm outside these stretches and differ by 0.37 to 0.46 cm inside them (Table 6.4).

## 4. The panels: the authored heights, read exactly

The deck and the bottom are the surfaces the stations define. A station is a curve `v(u)`: the height over the thickness at the fraction `u` of the half width. At the board's x the loft is

```
z(x, y) = R(x) + T(x) · v(x, |y| / w(x))        T = deck − rocker,  w = half width of the outline (a notch filled)
```

with `v(x, u)` the stations' values at that `u` run along x by `quinticAlong` (the shaper's rule: a C2 quintic Hermite through the stations, slope and second derivative 0 at the end stations, held beyond them), and `w` the authored outline chain's half width (`halfWidthOf`, with a notch filled in: the notch is air and the panel under it is the board's own surface). The station curves are read exactly at `u` (`compileChain`, `funcEval`): not on a grid, not through a spline fitted to a grid, as the old engine's loft read them. The slope `sigD = -(z_x n_x + z_y n_y)` (and `sigB`) uses central differences of the height with a step of 1e-4 cm.

**Continuity class.** C2 along x; across, as smooth as the authored curves. They are not everywhere smooth (D, read from the files): the Shortboard's tail station (x 0.9525) has a corner in its deck curve at `u = 0.9613`; the deck curves of the stations at x 30.48 have one at 0.9143; and the bottom curves of the stations at x 30.48, 92.71 and 157.48 have pairs of corners at `u` 0.9713 / 0.9781 (0.9789 and 0.9786 on the fish and the swallow), 0.9326 / 0.9360 and 0.9269 / 0.9316. Along the lines where the foot crosses such a `u` the slope jumps; nothing here rounds it (section 6.2).

**Behaviour.** _Stringer:_ `u = 0` and the curves leave it flat, so `z_y = 0` there and the net's stringer rows are `D(x)` and `R(x)` (a test checks that the height is even in y and its slope across odd). _Nose and tail:_ x is held to the board's ends (the tail is at x = 0); where `w` is 0 (a pointed tip) `u` is 0; the end stations are held beyond them. _Apex:_ the rail's height at the outline is not authored: it is `za = tauB + apex (tauD − tauB)` from the rail keys, with `tauD = zqd + band sigD` and `tauB = zqb + tuck sigB` (the heights where the panels' tangent lines at the feet meet the vertical through the outline); the wall `tauD − tauB` stays at least 0.514 cm on all three boards (M, at the nose tip, s 0.004). _Crotch:_ a notch's outline arrives at the stringer at an angle through a concave corner of radius 0.2; the last foot is taken along `(+1, 0)` and the feet before it sweep round the corner (the test counts the feet's turns in x: 0 on the Shortboard, 1 on the notched boards, at the wing tip).

## 5. Assumptions and failure modes

**Assumptions the source checks (it throws):** the board is a mirror board; it has no bottom features (a concave or channel needs a height the stations do not give); its rail keys' deck and bottom edge angles are 0 (tangent rails only); at least one station and one rail key; `rhoD`, `rhoT` and `apex` lie strictly between 0 and 1; the contour kind is `'lines'`. **Not checked:** the half outline's x turns back at most once (a notched tail); the stations are in increasing x (the source sorts them); the tail is at x = 0 (the project's rule).

**Known failure modes.**

- **The yield's four numbers are a design choice**, not derived. A rail narrowing that looks wrong on a board with a different tip is a change to `NATIVE_RAIL`, not a net bug.
- **A corner in an authored station curve that a foot line crosses** makes `sigD` or `sigB` jump. A smooth law rounds the jump, and its error is above 1e-2 over about 1 cm of arc around it (ten or more entries of 0.1 cm: M, Shortboard entries 347 to 356 for `sigB`, 1975 to 1986 for `sigD`). The Shortboard's `sigB` jumps by 0.0565; the law's error peaks at 3.0e-2, and at 2.8e-2 even with twice the controls. The rail's shoulder height is then wrong by `width · (slope error)`: at the tuck foot, `0.944 · 3.0e-2 = 0.29 mm` at the peak (fish and swallow 0.26 mm); at the Shortboard's tail, `0.100 · 4.5e-2 = 0.045 mm`.
- **A foot that crosses the stringer or doubles back** would fold the deck. The yield is the guard; a test checks that no foot has `y < 0` and that the feet's x turns where the outline's does and nowhere else.
- **A deeper notch or another crotch radius** may need another cap (clean-patches.md section 5: five stations and two spare knots are a measured choice for these two boards).
- **Thin tail tuck.** The Shortboard's key at x 0.9525 is `tuck 0.05`, `band 0.1002`; the native route reads it as typed. It is why the Shortboard's tuck folds in the exact-tie bodies (Table 6.5) and it is open decision 5, not a flaw of the route and not changed.

## 6. What was measured

### 6.1 The fits (M)

`runNative` with the defaults (`step` 0.1, `refine` 3, `ramp` 3, `k: 'rail'`, `minData: 2`); 7 contour fractions give 26 fits per board (the outline, 11 laws, 14 contour drops); the held-out entries are the odd samples. The always-on test pins each miss below a third above its measured value and fails if a listed miss stops missing.

| Board              | Samples | Controls in K | Held-out misses: error, at s (tolerance 5e-3 for the lengths, 1e-3 for the slopes and the rest)    |
| ------------------ | ------: | ------------: | -------------------------------------------------------------------------------------------------- |
| shortboard         |   2,029 |           109 | sigD 4.5e-2 @ 0.976; sigB 3.0e-2 @ 0.163                                                           |
| fish-shortboard    |   2,142 |           156 | outline 5.7e-3 @ 0.999; band 5.9e-3, tuck 6.1e-3 @ 0.009; sigD 1.0e-2 @ 0.004; sigB 2.8e-2 @ 0.158 |
| swallow-shortboard |   2,161 |           160 | band 5.9e-3, tuck 6.1e-3 @ 0.009; sigD 1.0e-2 @ 0.004; sigB 2.8e-2 @ 0.156                         |

Every other curve of every board, the 14 contour drops included, is within its tolerance. For reference, the old route's own held-out misses with the same fit at its own sampling (375 to 416 entries; M, `'outline'` and `'rail'` K): Shortboard sigD 0.14 and 0.087, sigB 0.085 and 0.053; fish `zqd` 0.62 (outline K) and `zqb`, `zr` 0.035 (rail K); swallow `zqd` 0.62 (outline K) and `zqb`, `zr` 0.29 (rail K, s 0.995, at the crotch). Neither route is uniformly better: the old route misses sigB at the same place (s 0.162 to 0.163: 2.1e-2 fish and 2.3e-2 swallow with the outline's K, 9.9e-3 swallow with the rail K), so that corner is in today's data too, and the crotch's misses are fewer natively.

### 6.2 The eleven misses, and what each costs

Around each corner crossing the law's error is above 1e-2 over about 1 cm of arc (ten or more entries of 0.1 cm), peaking at the figure in the table.

| Miss                                     | Where                           | Cause                                                                                                                                                                                                                                                                                                                                                                             | Cost                                             |
| ---------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| sigD 4.5e-2, Shortboard                  | s 0.976, x 0.63                 | The deck foot's `u` falls through 0.9613, the corner of the tail station's deck curve (entries 1977 to 1979: `u` 0.96348, 0.96131, 0.95892; `sigD` -0.414, -0.483, -0.515).                                                                                                                                                                                                       | 0.100 · 4.5e-2 = 0.045 mm of shoulder height     |
| sigB 3.0e-2, 2.8e-2, 2.8e-2              | s 0.163, 0.158, 0.156 (x ≈ 159) | The tuck foot's `u` rises through 0.9316, the second corner of the bottom curve at x 157.48 (Shortboard entries 350 and 351: `u` 0.93157, 0.93173; `sigB` 0.1257, 0.0692, a jump of 0.056, 3.2 degrees of slope).                                                                                                                                                                 | 0.944 · 3.0e-2 = 0.29 mm (0.26 mm fish, swallow) |
| sigD 1.0e-2, fish and swallow            | s 0.0036, x 187.7               | A knee in the data at the nose tip (`sigD` 0.54 at the tip to 0.16 within 0.85 cm of arc, then slowly rising to 0.20; foot `u` 0.49 to 0.51). **No authored corner there:** the nose station's deck curve has knots at `u` 0, 0.915, 0.925 and 1, and the rocker and deck chains none near x 187.5. Cause not traced further. `K = 'all'` makes it no longer the worst sigD miss. | 0.348 · 1.0e-2 = 3.5e-3 cm                       |
| outline 5.7e-3, fish                     | s 0.999, x 6.50                 | The crotch's concave corner (radius 0.2). `K = 'all'` removes it.                                                                                                                                                                                                                                                                                                                 | 7e-4 cm over the budget                          |
| band 5.9e-3, tuck 6.1e-3 (fish, swallow) | s 0.009, x 186.7                | The yield's ramp where it gives the width back at the nose.                                                                                                                                                                                                                                                                                                                       | 9e-4 and 1.1e-3 cm over the budget               |

With `K = 'all'` (215, 229 and 230 controls) the Shortboard still misses sigD 2.8e-2 and sigB 2.8e-2, the fish and the swallow band 7.9e-3, tuck 8.4e-3, sigB 2.8e-2 and a sigD at their wing tips (7.4e-3 and 5.4e-3): more knots do not remove the corner crossings; a smooth law cannot follow a jump.

### 6.3 The net against the authored board (M)

The net's deck and bottom panels (its two ranges between the stringer and the band edge, and between the tuck edge and the stringer) against `z(x, y)` of section 4, on a grid of 401 parameter values along the board by 21 across each panel (not the fit's samples); and the net's apex line against the authored outline loop (corner radii applied; its own chord sagitta 8e-5 to 2.5e-4 cm).

| Board              | Deck panel, max (rms) | Bottom panel, max (rms) | Apex line, max |
| ------------------ | --------------------- | ----------------------- | -------------- |
| shortboard         | 3.9e-3 (6.3e-4) cm    | 4.8e-3 (5.3e-4) cm      | 1.6e-3 cm      |
| fish-shortboard    | 5.0e-3 (7.2e-4) cm    | 5.5e-3 (5.6e-4) cm      | 1.8e-3 cm      |
| swallow-shortboard | 4.7e-3 (7.0e-4) cm    | 5.3e-3 (5.5e-4) cm      | 1.8e-3 cm      |

All six maxima are at the nose tip (s 0.003, x 187.6); the budget is 5e-3 and the nose tip is up to 10 % over it. By region the deck is within 3.8e-3, 4.6e-3 and 4.4e-3 in the body (s 0.03 to 0.97) and 1.2e-3, 1.4e-3 and 1.6e-3 in the tail; the bottom within 3.0e-3 to 3.3e-3 in the body and 3.0e-3 at the most in the tail. The cause at the nose tip was not traced. The always-on test holds the panels to 6e-3 and the apex line to its containment tolerance.

### 6.4 Beside the old route's laws (M, report only)

Native entries minus the old route's entries at the old route's samples (375, 407 and 416 of them), split by whether the entry lies within six entries of a yield stretch (20, 48 and 53 do). The old route is not the truth here; the table says where the two read the same board differently.

| Law              | Outside the stretches: max difference (p95) | Inside them: max                   |
| ---------------- | ------------------------------------------- | ---------------------------------- |
| band             | 1.5e-3 to 2.0e-3 (2e-4 to 5e-4) cm          | 0.37 to 0.46 cm (the rules differ) |
| tuck             | 0.8e-3 to 1.1e-3 cm                         | 0.35 cm                            |
| rhoD, rhoT, apex | 5.3e-4 at most                              | 3e-11 at most                      |
| zqd, zqb, zd, zr | 2.1e-3 to 8.1e-3 cm                         | 0.06 to 0.12 cm                    |
| sigD, sigB       | 2.4e-3 to 1.6e-2                            | 0.02 to 0.075                      |

The one exception outside the stretches is the Shortboard's tail: sigD differs by 0.20 at s 0.986 and sigB by 0.27 at s 0.995 (the old route's slope there against the authored read; not traced further). The authored read is this study's truth, being the typed data.

### 6.5 Construction and the V (M)

The existing machinery, unchanged, on the native boards (`CLEAN_SOURCE=native`): the body is the per-column, scaled variant (clean-patches.md Table 3.2: the one that is fold-free on the Shortboard, G1 to about 0.05 degrees), caps at s 0.05 and, at the tail, s 0.95 (Shortboard) or the notch's seam by rule (0.8827 fish, 0.8427 swallow).

- **Plan containment, all ten faces** (160 x 60 samples each, clean-patches.md section 5): 0 outside on all three boards (tolerance 0.0051 cm Shortboard, 0.0053 fish and swallow). The faces that reach furthest past the outline are on the Shortboard: tuck + and tuck - 0.0027 and the tail cap's lower face 0.0031 cm; on the fish and the swallow none goes past it by more than half the tolerance. A coarser version (100 x 36 on a 0.05 cm loop) runs on the fish and the swallow on every commit. The old route, on the commit before this note, is also 0 outside on every face of all three boards (its nose caps reach 0.0030 cm past the outline on the fish and the swallow and 0.0041 on the Shortboard; here the nose caps stay below half the tolerance on all three): the V cut-out was cleared by the cap's seam rule of `5aa2e2d` and `4a04481`, which both routes share, not by reading the boards natively.
- **Body, normal flips and wrong plan Jacobians:** none, on any of the four body faces, for the fish and the swallow, in all four tie variants. The Shortboard has none in the default variant; the exact-tie variants fold its tuck:

| Shortboard, tuck + flips               | exact, parametric | exact, scaled | per column, parametric | **per column, scaled (default)** |
| -------------------------------------- | ----------------: | ------------: | ---------------------: | -------------------------------: |
| native                                 |               124 |           271 |                     27 |                            **0** |
| old route (clean-patches.md Table 3.2) |                54 |           242 |                     27 |                            **0** |

- **Seams of the default body (G0, G1, G2):** G0 gaps 6e-14 cm at the most. G1 at the band edge, apex and tuck edge, in degrees: Shortboard 0.033 / 7e-11 / 0.037; fish 0.040 / 4e-11 / 0.030; swallow 0.048 / 5e-11 / 0.018 (the budget is 0.05). G2 jumps 0.0024 to 0.0082 per cm.
- **Caps.** The fish's and the swallow's tail caps have no flip at all. The nose caps (all three) and the Shortboard's tail cap have flips only at the parameter ends, within 1.1e-6 (u) and 2.5e-6 (w) at the nose and 5e-7 (u) and 1.0e-5 (w) at the Shortboard's tail, as the old route's (1.4e-6 and 3.2e-6; 5e-7 and 1.1e-5). G0 gaps are 1.4e-13 cm at the most; beyond 1 cm of a corner G1 is exact to 2e-10 degrees and G2 to 1e-10 per cm. Within 0.1 to 1 cm of a corner the cap seams break G1 (the layout's three-sheet corners, clean-patches.md section 1):

| G1 beyond 0.1 cm of a corner (degrees) | nose deck end | rail ends | tuck ends | bottom end | tail deck end | rail ends | tuck ends | bottom end |
| -------------------------------------- | ------------: | --------: | --------: | ---------: | ------------: | --------: | --------: | ---------: |
| shortboard                             |         0.080 |     1.217 |     1.606 |      0.295 |         3.312 |     2.106 |         0 |      1.896 |
| old route, Shortboard (Table 3.4)      |         0.085 |     1.228 |     1.606 |      0.294 |         3.745 |     2.161 |         0 |      2.068 |
| fish                                   |         0.098 |     1.233 |     1.658 |      0.333 |         1.578 |     3.831 |     7.147 |      3.208 |
| swallow                                |         0.172 |     1.291 |     1.814 |      0.517 |         1.506 |     3.728 |     6.905 |      4.075 |

- **Three-sheet corners** (the largest angle between the three sheets' normals 1 cm from the corner, degrees):

| band edge / tuck edge | nose        | tail        |
| --------------------- | ----------- | ----------- |
| shortboard            | 6.45 / 9.88 | 22.1 / 12.5 |
| fish                  | 6.49 / 9.90 | 5.70 / 6.23 |
| swallow               | 7.28 / 11.4 | 7.05 / 10.1 |

### 6.6 Where the yield acts (M)

| Board               | Stretch (s)      |                Arc (cm) | Band minimum (authored)           | Tuck there (authored) |
| ------------------- | ---------------- | ----------------------: | --------------------------------- | --------------------- |
| all three, the nose | 0 to 0.010       | 2.05 (x 188.0 to 186.7) | 0.346 (1.034)                     | 0.346 (0.944)         |
| fish, wing tip      | 0.9265 to 0.9424 |                     3.3 | 0.349 (1.035), at x 0.08, y 11.76 | 0.318 (0.388)         |
| swallow, wing tip   | 0.9204 to 0.9378 |                    3.65 | 0.346 (1.038), at x 0.30, y 9.81  | 0.313 (0.376)         |

### 6.7 The knot choices (M)

Curves over tolerance, out of 26, at `step` 0.1 and `minData` 2 (throwaway test, not in the tree; the always-on test pins the default's column):

| Board              | `'outline'`: controls / misses | `'rail'` (default) | `'all'` |
| ------------------ | ------------------------------ | ------------------ | ------- |
| shortboard         | 72 / 6                         | 109 / 2            | 215 / 2 |
| fish-shortboard    | 95 / 9                         | 156 / 5            | 229 / 4 |
| swallow-shortboard | 102 / 9                        | 160 / 4            | 230 / 4 |

## 7. What the owner should decide

1. **Is the yield the rule you want at a tip?** The authored band (1.03 cm) cannot stand where the outline's radius is about 0.6 cm. The rule cuts it to 0.6 of the radius over about one band of arc and gives it back smoothly. The alternatives are a longer, gentler taper (a larger `smooth`; more of the board is touched) or a taper the shaper sets as a handle. _Recommendation: keep it as the experiment's default; it touches 2 cm at the nose and 3.3 to 3.7 cm at a wing tip, nothing else, and it is one line, `NATIVE_RAIL`._
2. **The authored corners in the stations' bottom curves and the Shortboard's tail deck curve.** They are typed numbers and are carried across (section 4). Rounding them at import is a change to the file's numbers. The cost of leaving them: 0.26 to 0.29 mm of shoulder height at the peak, over about 1 cm of arc on the bottom rail, and 0.045 mm at the Shortboard's tail. _No recommendation: it depends on whether they are corners the shaper meant._
3. **The Shortboard's thin tail tuck** (decision 5): unchanged.

## 8. What this does not do

- The contour kind `'stations'`, bottom features, boards that are not mirrors and rail keys with deck or bottom edge angles: the source refuses them (section 5).
- No crease law (the one-model plan's labs 0 to 4) was started, and nothing here decides 5, 6 or 7.

## 9. Method (rerunnable)

Code: `test-support/clean-native.ts` (the source), `clean-assemble.ts` (fit and net, shared), `clean-old.ts` (today's engine's reader), `clean-probe.ts` (the old route), `clean-native.test.ts` (always on, about 35 s: the import scan, the helpers against closed forms, the boards' oracles, the V), and the study parts of `clean-patches.measure.test.ts`, which take `CLEAN_SOURCE=native` (then `K` defaults to `'rail'`, `CLEAN_K`, and `minData` to 2, `CLEAN_MIN`).

```
OUT=<dir>; T="pnpm --filter @openshaper/board2 exec vitest run src/study/clean-patches.measure.test.ts"
COMPILE_STUDY=1 CLEAN_SOURCE=native PATCH_PART=notch COMPILE_OUT=$OUT $T                                   # 6.5: containment, the three boards
COMPILE_STUDY=1 CLEAN_SOURCE=native CLEAN_BOARD=swallow-shortboard PATCH_PART=caps COMPILE_OUT=$OUT $T     # 6.5: caps, seams, corners (and fish-shortboard, shortboard)
COMPILE_STUDY=1 CLEAN_SOURCE=native CLEAN_BOARD=swallow-shortboard PATCH_PART=body COMPILE_OUT=$OUT $T     # 6.5: body ties (and the others)
COMPILE_STUDY=1 CLEAN_SOURCE=native PATCH_PART=viz COMPILE_OUT=$OUT $T                                     # viz-data.json of the 3D page (below)
pnpm --filter @openshaper/board2 exec vitest run src/study/test-support/clean-native.test.ts                # 6.1, 6.3 and the V, on every commit
```

The private artifact "Patches in 3D" (version 5) was republished from this route's boards: its `data.json` is the `viz` part's output on commit `9653e87` (sha256 5093e7b86fe5...), and its text says what was authored, what is a design choice and what was carried across. Version 4 showed the old route.

Tables 6.1, 6.2, 6.3, 6.4, 6.6 and 6.7 and the old-route dump of section 1 came from throwaway tests that are not in the tree; the always-on test holds their statements (the misses, the panels' deviation, the yield's stretches, the feet, the wall) to the bounds above. Measured on the final code on 2026-12-03.
