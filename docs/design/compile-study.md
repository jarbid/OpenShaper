# The compile study, part 1: can the surface be built exactly from the intent?

Branch `compile-study`, from `experiment/nurbs-overhaul` at `b231a8f`. This run covers stages 1 and 2 of the brief (the rail strip; the panels on the Shortboard). Stages 3 to 5 (tips and notch, the other boards and STEP, the paper on fields) were not started. It answers the question `docs/design/one-model-plan.md` section 4 puts to "Way 1": can one exact NURBS B-rep be built by construction from the board document, with nothing fitted?

Every number is marked **M** (measured here, by the commands given), **D** (taken from a document) or **A** (assumed). Lengths are in mm unless stated; the engine works in cm.

## Summary

**Verdict: Way 1, as specified, does not hold on these boards.** The surface cannot yet be built exactly from today's document within the plan's limits. Each failure names a definition that would have to change first, and each of those is an owner decision. Way 2 is the next thing to try on the same boards, and stage 2 ends by saying what it would need.

**Stage 2 (the Shortboard's panels).** Measured: they can be built from `geom` operations plus a B-spline product (written and oracle-tested in the study), and they reproduce the stations to 0.002 mm, C2 along the board. Three things fail:

- **The fit is still there.** The document's rocker, deck and outline are parametric chains, not B-splines in x, and the outline is vertical at both ends. The product form needs them fitted: 64 intervals give 0.08 mm in the body and 0.55 mm at the end stations.
- **The stations do not correspond.** They have different knot structures. Blending them at equal parameter folds the bottom's cross-curves next to the tucked-edge corners, at 172 to 180° with dY/dt reversing. The deck's best case misses G1 by 0.58° away from any corner.
- **Size and speed.** 3,300 to 10,600 control points per panel, and 0.7 to 2.8 s per warm build for both panels. The targets are 2,000 control points for the whole board and 10 ms.

The best variant, the local quintic on C1-timed stations, is within 0.41 mm (deck) and 0.07 mm (bottom) of today's loft in the body. The equal-t blend is the likely cause of the difference, but it was not separated from the 0.08 mm W fit. Not measured: the panel-to-rail joint, holes and the tips (stage 3).

**Stage 1 (the rail strip).** As the kernel builds it, the strip is **not** a rational B-spline along the loop. Across, at each of its 716 to 1,063 loop samples, it is an exact rational quadratic (a conic). Along, it exists only at those samples, with the view mesh linear between them. Its control polygon depends on the laws through six things that are not rational: the loop's unit normal, the panel read at an offset plan point (an inverse of a parametric panel), the soft minimum and Gaussian smoothing of the local feature size, three clamps (`bandMin`, `bandHard`, `edgeShort`/`wallMin`), `tan` of an angle, and the relief's quintic fade. The nearest strip that is exact by construction is the same conic built in the board's section plane x = const, standing on the panel's band-edge iso-curve. Its weights are `(1−ρ, ρ, 1−ρ)` times the panels' cross-derivatives, which makes the tangent shoulder and the apex rational with no change of shape.

How far that strip is from today's (M, nine boards, body without the outer 5 cm):

- **Band and tuck read square to the outline** (not polynomial, a diagnostic): 0.02 to 0.09 mm in both directions, at the reference's own resolution (0.05 to 0.07 mm). The swallow is the exception at about 0.6 mm, from its vee taken onto the bottom panel in place of the tuck's fade.
- **The same numbers read across the board**, which is what makes the strip polynomial: 0.05 mm where the outline is within 5° of the stringer, rising to 1.4 to 2.7 mm where it turns 15 to 60°.
- **Keys converted once to across-the-board widths:** 0.1 mm at the 99th percentile, 1.1 to 2.2 mm at worst near the body's ends.

Two costs decide the matter:

- **Degree.** The exact strip on an exact product panel has along-board degree of at least h + e + max(a, r) + 3s: about 18 with a global cubic skin, 24 with the local quintic blend.
- **The ends.** At the tips the section plane runs parallel to the outline, and the construction is undefined there (stage 3).

## Stage 1: the rail strip

### Question

Is the strip, as the engine builds it, exactly a rational B-spline in (loop parameter or x, section parameter)? Where does its dependence on the laws stop being polynomial? If it is not exact, what is the nearest exact definition, how far is it from today's rail on the nine boards, and which of the seven recipe numbers survive?

### Method

- **Reading.** `trim/rails.ts`, `keys.ts`, `loop.ts`, `outline.ts`, `solid.ts` (`withLeastThickness`, `railStrips`, `buildTrimMesh`), `native.ts`, `station.ts` and `probe.ts`.
- **Ground truth.** The kernel's view mesh, `trimMeshOf(buildRails(board))`. Its strip rows are `railStrips(mesh.panels).point` at `railPlace(loop, laws, i)` for every built loop sample `i`, with 14 deck rows and 10 tuck rows. They are exact at the samples and linear between. Its panels are the lofted height fields held to the least thickness, on a 0.7 cm grid. The truth was not rebuilt on a finer loop, because two of the law steps count samples, not centimetres (`smoothReach`, `featureSkip`), so a finer loop is a slightly different surface.
  - Its own resolution, the "floor", was measured as the distance from exact strip points half way between its rows to the mesh: **0.052 to 0.068 mm (M)**. Differences under about 0.07 mm are below what this reference can show.
- **Distances.**
  - 3D point-to-triangle distance through a uniform cell grid (`study/test-support/distance.ts`; exact nearest distance, points over 5 cm off counted apart).
  - Both directions: candidate points to the kernel mesh; kernel strip points (25 per half per sample) to the candidate's surface. The candidate's surface is its rows at the same loop samples, joined between neighbours on one side.
  - Body: loop samples 5 cm or more from both ends, on an outer rail (`kind` 0) and off a corner arc. Everything else is "ends".
- **Command:** `COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/rail-strip.measure.test.ts` (about 20 s). It writes `stage1.md` and `stage1.json` to `<dir>`.

### What the kernel builds (derivation)

At loop sample `i`, with outline point `c`, unit inward normal `n`, and the laws limited by `railLaws`:

| Step              | As built                                                                                                                                                                                               | Class                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Loop              | Outline chain sampled at 160 points a segment, corners replaced by arc samples, resampled by arc length; `n` by finite differences                                                                     | **Sampled.** The strip exists at the samples only                                                                                                                        |
| Laws along        | Each recipe number: monotone (Fritsch–Carlson limited) cubic in x between keys, the plus or minus side's by the sign of y                                                                              | Piecewise cubic C1 in x: a B-spline in x. The limiter makes the map from keys to it non-linear, but its output is exact. The side switch is a jump at the ends           |
| Width limits      | `min(bandHard·lfs, max(bandMin, softMin(band, bandShare·smooth(lfs))))`, `softMin(a,b) = (a^−5 + b^−5)^−1/5`; `lfs` a brute-force inscribed-disc radius, `smooth` a Gaussian of 0.35 cm along the loop | **Not rational** (fractional powers, min/max, a Gaussian over samples)                                                                                                   |
| ρ and apex clamps | `clamp(ρ, rhoInset, 1 − rhoInset)`, `clamp(apex, apexInset, 1 − apexInset)`                                                                                                                            | Piecewise; inactive on all nine boards (below)                                                                                                                           |
| Edge angles       | `tan(degrees)`                                                                                                                                                                                         | Transcendental, but only a change of unit: key the tangent and it is gone                                                                                                |
| Band edge (foot)  | `q = c + width · n`, height `z = panel(q)` read off the height field                                                                                                                                   | **Not rational:** `n` is a unit normal (a square root for any outline that is not a Pythagorean-hodograph curve), and `panel(q)` of a parametric panel needs its inverse |
| Slope and tangent | `slope = −∇panel(q)·n`, `tangent = z + width · slope`                                                                                                                                                  | `∇` of a parametric panel is rational (a Jacobian quotient); with the unit `n`, not rational                                                                             |
| Apex              | `za = tb + apex·(td − tb)`; if `td − tb < wallMin` the wall is opened to `wallMin`                                                                                                                     | Rational if the tangents are; the opening is a branch (inactive on all nine boards)                                                                                      |
| Shoulder          | `max(td − width·tan(deckEdge), za + edgeShort·(td − za))`, likewise the tuck                                                                                                                           | A branch; with zero edge angles the first argument always wins                                                                                                           |
| Across            | `P(t) = (k0 q + (k1 + k2) c, k0 z + k1 shoulder + k2 za)`, `k = (s², 2wst, t²)/(s² + 2wst + t²)`, `w = ρ/(1−ρ)`                                                                                        | **Exact rational quadratic.** With homogeneous weights `(1−ρ, ρ, 1−ρ)` it is the same curve and its weights are polynomial in ρ                                          |
| Relief            | the tuck adds `relief(x(t), y(t)) · (1 − 10t³ + 15t⁴ − 6t⁵)`                                                                                                                                           | **Not a conic** where the relief is non-zero at the foot                                                                                                                 |

So the strip is exact across and not along. Three of its steps (ρ, the tangent height, the apex) are rational: they go exactly into homogeneous weights with no change of shape. Everything else is not rational, and each item has to be redefined or dropped.

### The nearest exact definition

Build the conic in the plane x = const of the board instead of square to the outline. On each side of the board, with a Way 1 panel `S(x, t) = (x, Y, Z) = (x, W·U, R + T·V)` that ends on its band edge at t = 1:

- `P0(x) = S(x, 1)`, the band edge as an iso-curve of the panel. No offset, no inverse.
- `P1(x) = (x, W, τ)`, with `τ = Z + (W − Y)·Z_t / Y_t` the panel's own tangent on the wall. Since `Y = W·U`, the half width cancels: `(W − Y)/Y_t = (1 − U)/U_t`, so `τ = N/D` with `N = Z·U_t + (1 − U)·Z_t` and `D = U_t`, both evaluated at t = 1.
- `P2(x) = (x, W, za)`, with `za = ((1 − α)·N_b·D_d + α·N_d·D_b)/(D_b·D_d)`, the apex between the bottom's and the deck's tangent heights.
- Weights `(1 − ρ, ρ, 1 − ρ)·D_b·D_d` on the three rows. The rows are then polynomial in x, so the strip is a rational B-spline with three rows across, exactly G1 with its panel at the band edge (P0→P1 lies along `S_t`), and vertical at the apex (P1 and P2 share y = W). An edge angle becomes a shoulder offset `width·e(x)` with `e` the keyed slope.

**Its degree along x** (A: the degrees of the factors; the arithmetic is exact). Take `a`, `r`, `s`, `h`, `e` as the along-board degrees of W, of R and T, of the station skin (U, V), of ρ and of the apex law. Then:

- `N` has degree r + 2s, and `D` has degree s.
- The apex row has degree h + e + r + 3s.
- The foot row has degree h + max(a, r) + 3s.

| Case                                    | a, r, s, h, e | Along-board degree of the strip |
| --------------------------------------- | ------------- | ------------------------------- |
| Cubic laws, global cubic skin           | 3, 3, 3, 3, 3 | **18**                          |
| Cubic laws, local quintic blend         | 3, 3, 5, 3, 3 | **24**                          |
| Linear laws, global cubic skin          | 3, 3, 3, 1, 1 | 14                              |
| Band edge at a fixed u, end speed fixed | `D` constant  | h + e + r + s = **12**          |

The degree is high because G1 with the panel and a vertical apex on the outline together force the denominator `U_t`, and the apex brings in the other panel's. The last row of the table removes `D` by fixing what the stations may do at the band edge, and that is a modelling constraint. OpenCascade's B-spline surfaces stop at degree 25 (`Geom_BSplineSurface::MaxDegree`; D, not tested here). The plan already names degree growth as a failure mode; this is it, in numbers.

**Where it breaks.** The section plane needs the outline to cross it. Near the nose and the tail the outline turns square to x, and a band measured across the board grows without bound. The candidate is undefined, with a band wider than the half width, at 2 to 22 loop samples a board, all at the ends (M). The ends need a cap patch or a trimmed corner. That is stage 3, and this run does not settle it.

### Numbers (M)

**Table 1.1: the kernel's limits, and what they change.** Samples is the number of loop samples. "Width changed" counts samples where a width the kernel builds differs from the key's by more than 1e-6 cm (mostly the soft minimum). The other four columns count samples where the floor `bandMin`, the cap `bandHard`, the ρ and apex clamps, or the wall opening were active. The last two columns give the largest movement of a strip point, raw keys against built laws, at the same t.

| Board              | Samples | Width changed | Floor | Cap | ρ, apex | Wall | Body mm | Ends mm |
| ------------------ | ------: | ------------: | ----: | --: | ------: | ---: | ------: | ------: |
| mirror             |     747 |           586 |    20 |   0 |    0, 0 |    0 |   0.006 |   6.111 |
| asymmetric         |     716 |           607 |     0 |   0 |    0, 0 |    0 |   0.000 |   3.434 |
| swallow            |     807 |           639 |     0 |   0 |    0, 0 |    0 |   0.000 |   0.148 |
| fish               |     741 |           530 |     0 |   0 |    0, 0 |    0 |   0.000 |   0.006 |
| fish-shortboard    |     813 |           725 |     0 |   0 |    0, 0 |    0 |   0.006 |   6.166 |
| funboard           |     890 |           637 |    15 |   0 |    0, 0 |    0 |   0.000 |   0.000 |
| longboard          |   1,063 |           756 |    24 |   0 |    0, 0 |    0 |   0.000 |   0.000 |
| shortboard         |     747 |           586 |    20 |   0 |    0, 0 |    0 |   0.006 |   6.111 |
| swallow-shortboard |     830 |           762 |     0 |   0 |    0, 0 |    0 |   0.014 |   6.148 |

`mirror` and `shortboard` are the same geometry (they differ in `meta` only), so their rows agree. No board has a non-zero edge angle, so `tan` and `edgeShort` change nothing here. **In the body the limits move the strip by at most 0.014 mm. At the tips they move it by up to 6.2 mm**, so they are a tip mechanism (stage 3).

**Table 1.2: the candidate against the kernel, body.** Each cell gives the max, the 99th percentile and the mean, in mm. The candidate uses the keys' own numbers, band and tuck measured across the board, and relief on the bottom panel. "Square widths" divides the widths by cos φ (φ is the outline's angle to the stringer), which is not polynomial: a diagnostic of what the plane alone costs.

| Board              | Candidate → kernel    | Kernel → candidate    | Square widths → kernel | Kernel → square widths |
| ------------------ | --------------------- | --------------------- | ---------------------- | ---------------------- |
| shortboard         | 0.279 / 0.177 / 0.036 | 1.475 / 0.339 / 0.029 | 0.056 / 0.051 / 0.017  | 0.034 / 0.026 / 0.004  |
| asymmetric         | 0.400 / 0.207 / 0.031 | 2.659 / 0.539 / 0.029 | 0.067 / 0.056 / 0.015  | 0.086 / 0.017 / 0.002  |
| swallow            | 0.589 / 0.508 / 0.065 | 1.947 / 0.605 / 0.072 | 0.593 / 0.512 / 0.060  | 0.641 / 0.567 / 0.060  |
| fish               | 0.113 / 0.087 / 0.027 | 1.930 / 0.365 / 0.020 | 0.059 / 0.056 / 0.016  | 0.080 / 0.019 / 0.002  |
| fish-shortboard    | 0.278 / 0.177 / 0.033 | 1.470 / 0.327 / 0.025 | 0.055 / 0.051 / 0.018  | 0.041 / 0.027 / 0.004  |
| funboard           | 0.184 / 0.140 / 0.037 | 0.604 / 0.213 / 0.023 | 0.060 / 0.055 / 0.020  | 0.032 / 0.015 / 0.004  |
| longboard          | 0.122 / 0.091 / 0.032 | 0.450 / 0.189 / 0.015 | 0.072 / 0.066 / 0.023  | 0.021 / 0.010 / 0.003  |
| swallow-shortboard | 0.280 / 0.177 / 0.034 | 1.470 / 0.346 / 0.026 | 0.056 / 0.051 / 0.018  | 0.038 / 0.027 / 0.004  |

(`mirror` = `shortboard`.)

**Table 1.3: kernel → candidate in the body, by outline angle φ.** Each cell gives the max and the 99th percentile, in mm, with the number of points in brackets. There were no body samples at 60° or more.

| Board      | φ < 5°              | 5–15°               | 15–30°             | 30–60°              |
| ---------- | ------------------- | ------------------- | ------------------ | ------------------- |
| shortboard | 0.045 / 0.020 (10k) | 0.348 / 0.188 (13k) | 1.370 / 0.768 (9k) | 1.475 / 1.375 (650) |
| asymmetric | 0.049 / 0.020       | 0.446 / 0.127       | 1.470 / 0.686      | 2.659 / 1.708       |
| swallow    | 0.638 / 0.607       | 0.600 / 0.508       | 1.497 / 0.812      | 1.947 / 1.811       |
| fish       | 0.067 / 0.017       | 0.428 / 0.160       | 1.474 / 0.781      | 1.930 / 1.734       |
| funboard   | 0.062 / 0.029       | 0.328 / 0.186       | 0.539 / 0.399      | 0.604 / 0.547       |
| longboard  | 0.065 / 0.026       | 0.329 / 0.180       | 0.414 / 0.358      | 0.450 / 0.435       |

The worst point is always the band-edge foot (t = 0), at the ends of the body, where φ is 30 to 48°.

**Table 1.4: keys converted once.** Each key's band and tuck are divided by cos φ at the key's own x (floored at `skewMin` = 0.2 as `builtWidth` does) and interpolated as today. That keeps the numbers' meaning at the keys and is exact between them. Body, max / p99 / mean in mm.

| Board              | Candidate → kernel    | Kernel → candidate    |
| ------------------ | --------------------- | --------------------- |
| shortboard         | 0.131 / 0.103 / 0.020 | 1.070 / 0.093 / 0.011 |
| asymmetric         | 0.334 / 0.158 / 0.021 | 2.227 / 0.212 / 0.013 |
| swallow            | 0.593 / 0.512 / 0.061 | 1.403 / 0.574 / 0.063 |
| fish               | 0.083 / 0.055 / 0.017 | 1.266 / 0.038 / 0.005 |
| fish-shortboard    | 0.132 / 0.103 / 0.021 | 1.064 / 0.099 / 0.011 |
| funboard           | 0.107 / 0.071 / 0.024 | 0.130 / 0.089 / 0.010 |
| longboard          | 0.277 / 0.105 / 0.027 | 0.311 / 0.169 / 0.009 |
| swallow-shortboard | 0.132 / 0.103 / 0.021 | 1.064 / 0.101 / 0.012 |

**Table 1.5: the other non-rational steps.**

| Board              | Relief at the tuck foot, max mm | Loop normal vs outline chain, max ° | Loop point vs outline, mm |
| ------------------ | ------------------------------: | ----------------------------------: | ------------------------: |
| shortboard         |                               0 |                               0.034 |                     0.008 |
| asymmetric         |        0 (channels end inboard) |                               0.143 |                     0.005 |
| swallow            |                       **1.806** |                               0.070 |                     0.003 |
| fish               |        0 (concave ends inboard) |                               0.134 |                     0.002 |
| fish-shortboard    |                               0 |                               0.027 |                     0.006 |
| funboard           |                               0 |                               0.054 |                     0.011 |
| longboard          |                               0 |                               0.046 |                     0.010 |
| swallow-shortboard |                               0 |                               0.034 |                     0.007 |

The swallow's vee reaches the band edge, at 1.8 mm. Taken onto the bottom panel without the fade, it is the swallow's 0.59 to 0.64 mm in Tables 1.2 and 1.4, even where φ < 5°. The sampled loop is within 0.011 mm and 0.14° of the outline chain. With a 2 cm band that angle is 0.05 mm, below the floor.

**Table 1.6: `probeRails` against the kernel**, by station. Each cell gives the station's x in cm and the max distance of the 64 probe points to the kernel's surface in mm. On every station the worst point lies within 5 cm of the wall. A trailing "−" marks the minus side.

| Board              | Stations                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| shortboard         | 1.0: 0.429; 30.5: 0.115; 92.7: 0.163; 157.5: 0.234; 185.4: 0.155                                                                    |
| asymmetric         | 0.0: 1.951; 20.0: 0.267, −0.116; 45.0: 0.227, −0.169; 80.0: 0.204, −0.494; 115.0: 1.037, −1.209; 165.0: 0.202, −0.220; 180.0: 1.612 |
| swallow            | 11.0: 0.991; 24.0: 0.122; 40.0: 0.192; 70.0: 0.114; 100.0: 0.145; 130.0: 0.175; 160.0: 0.257; 185.0: 1.609                          |
| fish               | 6.0: 1.330; 16.0: 0.424; 32.0: 0.207; 64.0: 0.098; 100.0: 0.243; 120.0: 0.166; 150.0: 0.223; 170.0: 2.070                           |
| fish-shortboard    | 30.5: 0.098; 92.7: 0.157; 157.5: 0.241; 185.4: 0.105                                                                                |
| funboard           | 1.0: 0.753; 30.5: 0.148; 109.2: 0.090; 198.1: 0.221; 226.1: 0.177                                                                   |
| longboard          | 1.0: 0.541; 30.5: 0.125; 129.5: 0.150; 243.8: 0.216; 271.8: 0.626                                                                   |
| swallow-shortboard | 30.5: 0.062; 92.7: 0.155; 157.5: 0.243; 185.4: 0.086                                                                                |

`probeRails` builds the first-order section the candidate approximates, with `builtWidth` and the kernel's own limits. Its gap to the kernel is 0.06 to 0.43 mm in the body of the shortboards and up to 2.1 mm at a station 18 cm from the fish's nose. The Board Lab's figures (D: 0.29 mm body, 1.08 mm tips at 41 × 41) inherit this gap. Its tip figures in particular were measured against a reference that is itself 0.4 to 2 mm off the kernel there.

### Recipe numbers

| Number                   | In the exact strip                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hardness`, `tuckShape`  | **Survive unchanged** (ρ goes into the weights). The clamp is dropped; it was never active                                                                                                                                                                                                                                                                                  |
| `apex`                   | **Survives unchanged** (a fraction between the two tangent heights). Costs degree; the clamp was never active                                                                                                                                                                                                                                                               |
| `band`, `tuck`           | **Change meaning:** measured across the board at fixed x, not square to the outline. Read literally, that moves the rail by up to 1.5 to 2.7 mm where the outline is at 15 to 60°. Converted at each key, by 0.1 mm (p99) and 1.1 to 2.2 mm at worst. The soft minimum and the feature-size limits go; in the body they move nothing (≤ 0.014 mm), at the tips up to 6.2 mm |
| `deckEdge`, `bottomEdge` | **Change unit:** a slope (the tangent of today's angle), or a shoulder offset. The `edgeShort` stop goes. No board uses them                                                                                                                                                                                                                                                |
| (relief fade)            | **Changes:** a bottom feature becomes part of the bottom panel that the tuck stands on. 0.6 mm on the swallow, 0 on the others                                                                                                                                                                                                                                              |
| (`wallMin`)              | Dropped in the body; never active on these boards. Its job at knife-edge tips moves to stage 3                                                                                                                                                                                                                                                                              |

### Verdict (stage 1)

The rail strip as built is a sampled sweep of exact conics, not a rational B-spline. Its control polygon reaches the laws through a unit normal, a height-field inverse, a soft minimum, a Gaussian, clamps and a fade. An exact strip exists. It is the same conic in the section plane, on the panel's band-edge iso-curve, with ρ, the tangent shoulder and the apex carried in the weights. In the body it reproduces today's rail to the reference's resolution (0.02 to 0.09 mm) only if band and tuck keep their "square to the outline" meaning, which is not polynomial. With the meaning changed to "across the board", the shift is 0.05 mm where the rail is parallel to the stringer and 1.4 to 2.7 mm where the outline turns 15 to 60° near the ends. Converting the keys once brings that to 0.1 mm at the 99th percentile.

Two costs are structural, and they are the owner's to weigh:

- **Degree.** The exact strip's along-board degree is 18 to 24 with the planned panels. It is 12 only if the stations are constrained at the band edge.
- **The ends.** The tips cannot use the section plane at all.

Way 1's rail is possible. It is not "a conic blend, exactly a rational quadratic" for free. Next-best exact definition, sketched and not built: keep the strip's three control rows as the primary data. The deck's last row of control points and the strip's first row are made collinear by construction, and the recipe numbers become offsets of those rows. Then the strip's degree is the panel's, G1 holds by the shared rows rather than by a rational shoulder, and band, hardness and apex become control-polygon quantities. That redefines the recipe, an owner decision.

## Stage 2: the panels, on the Shortboard

### Question

Can the Shortboard's deck and bottom panels be built as exact B-spline skins from its document, with `geom`'s operations only? How do they compare with the kernel's loft on deviation, control points, degree, warm build time, continuity and the reach of one station edit? The plan's success criteria for Way 1 are:

- at most 2,000 control points (1,000 without channels);
- at most 10 ms warm;
- G1 within 0.05° at every joint;
- within 0.5 mm of the loft, or the difference explained;
- no holes at the tips.

### Method

- **Board.** `shortboard` (= `mirror` geometry), plus side only (it is a mirror board). It has five stations, at x = 0.95, 30.48, 92.71, 157.48 and 185.35 cm.
- **Construction** (`study/test-support/panels.ts`). A panel is `S(t, v) = (X(v), W(v)·U(t, v), R(v) + T(v)·V(t, v))`.
  - `v` runs along the board, affine in x between the end stations. `t` runs across along the station curves.
  - Each station chain (a cubic Bézier chain in normalised (u, v)) becomes one exact clamped cubic B-spline (`chainCurve`). There are two variants:
    - even knot intervals (the chain's own parameter);
    - "C1", with knot intervals re-timed so every smooth knot is C1, and the spare knots removed.
  - The curves are made compatible (`makeCompatible`) and then blended along v in one of two ways:
    - "skin": `skinCurves`, global cubic, with `params` = the stations' normalised x;
    - "quintic": the kernel's own local C2 quintic of `trim/along.ts`, applied to each control coordinate and written as an exact degree-5 B-spline with triple knots (`hermiteQuintic`).
  - `Y = W·U` and `Z = R + T·V` are exact B-spline products and sums (`productCurve`, `sumCurves`: Bernstein products on the union of the breakpoints, then every knot their continuity does not need removed with `removeKnot`). These are not in `geom`; they are written in the study's test-support, held to oracles in `bspline-ops.test.ts` (6 tests, pass), and are candidates for `geom`.
  - **W, R and T are not B-splines in x** in the document (finding 1 below). They are each replaced by a cubic interpolant at n + 1 even x (`interpolateCurve`), with n = 64. This is a fit, and its error is reported as its own row.
- **Reference.** The kernel's panels as the mesh holds them (`trimMeshOf(...).panels`, the lofted height fields held to the least thickness), inside the kernel's own band-edge loops (the feet of `railStrips` at every loop sample). Distance is `|Δz| / √(1 + |∇z|²)`, the normal distance to first order.
  - Exact panel to kernel: 81 even t at every x from 5 cm to L − 5 cm in steps of 0.5 cm, off the stations (the construction used the stations only).
  - Kernel to exact panel: 81 even fractions of the half width at the same x; the exact panel's t is found by 50 bisections on its iso-curve.
  - At the three body stations: a sanity check, which should read ≈ 0.
- **Continuity** (`geom/continuity.ts` `knotContinuity`, `study/test-support/compare.ts`):
  - every interior knot line along x, read on 79 iso-curves;
  - every interior knot line across t, read on 41 iso-curves off the stations, split into lines that are corner knots of some station chain ("crease", designed) and the rest ("smooth");
  - the stringer: the angle between the normal at t = 0 and its mirror image.
- **Timing.** Warm: 5 warm-up runs, then 30 timed runs; median and 95th percentile; both panels. Two figures: the whole document-to-surfaces path, and the panels with the fits held (a station edit).
- **Reach.** Station 2 (x = 92.71): its deck knot 1 raised by 0.02 in v, about 1.2 mm. The panels are rebuilt and the max |Δz| at equal (t, v) is reported per station interval. The kernel loft's reach for the same edit is measured at equal (x, y).
- **Command:** `COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/panels.measure.test.ts`. It takes about 13 minutes, almost all of it in the timing loops. It writes `stage2.md`.

### Numbers (M)

**Table 2.1: W, R and T as cubic interpolants in x.** Max error in mm against the document, read at 4,000 points off the samples.

| Intervals | W, all stations |     R |     T | W, body | R, body | T, body |
| --------: | --------------: | ----: | ----: | ------: | ------: | ------: |
|         8 |           6.264 | 1.805 | 0.904 |   6.264 |   1.805 |   0.904 |
|        16 |           2.671 | 0.337 | 0.131 |   2.484 |   0.337 |   0.131 |
|        32 |           1.118 | 0.045 | 0.013 |   0.416 |   0.044 |   0.007 |
|        64 |           0.554 | 0.005 | 0.002 |   0.080 |   0.002 |   0.001 |
|       128 |           0.327 | 0.000 | 0.000 |   0.003 |   0.000 |   0.000 |

**Table 2.2: the panels.** "Build ms" is the median and p95 of the whole path, then of the panels only. Deviations are max / p99 / mean in mm. "(356 off)" in the skin rows is one point per x, at y = 0: the skin leaves Y(t = 0) about 2e-15 cm above zero, and the inverse rejected y = 0. That is a rounding artifact of the measurement, not of the surface. `tAtY` now reads such a point as t = 0; the run was not repeated for it.

| Variant    | Panel  | Control points    | Degree (across, along) | Build ms                     | Exact → kernel        | At stations | Kernel → exact                  | Worst at x, t |
| ---------- | ------ | ----------------- | ---------------------- | ---------------------------- | --------------------- | ----------- | ------------------------------- | ------------- |
| skin       | deck   | 13 × 254 = 3,302  | 3, 6                   | 697 / 745; 693 / 800         | 1.902 / 1.801 / 0.381 | 0.000       | 1.847 / 1.448 / 0.178 (356 off) | 56.5, 0.47    |
| skin       | bottom | 13 × 255 = 3,315  | 3, 6                   | (both panels)                | 0.443 / 0.383 / 0.084 | 0.002       | 0.443 / 0.381 / 0.056 (356 off) | 112.5, 0.29   |
| skin C1    | deck   | 27 × 255 = 6,885  | 3, 6                   | 1,448 / 1,543; 1,453 / 1,545 | 1.577 / 1.369 / 0.254 | 0.000       | 1.584 / 1.261 / 0.220 (356 off) | 55.0, 0.88    |
| skin C1    | bottom | 26 × 255 = 6,630  | 3, 6                   |                              | 0.429 / 0.338 / 0.068 | 0.001       | 0.436 / 0.296 / 0.052 (356 off) | 65.0, 0.93    |
| quintic    | deck   | 13 × 393 = 5,109  | 3, 8                   | 1,335 / 1,441; 1,382 / 1,493 | 1.053 / 0.898 / 0.231 | 0.000       | 1.053 / 0.835 / 0.168           | 67.5, 0.34    |
| quintic    | bottom | 13 × 392 = 5,096  | 3, 8                   |                              | 0.104 / 0.075 / 0.016 | 0.002       | 0.104 / 0.082 / 0.015           | 17.5, 0.28    |
| quintic C1 | deck   | 27 × 392 = 10,584 | 3, 8                   | 2,755 / 2,916; 2,787 / 2,947 | 0.407 / 0.346 / 0.074 | 0.000       | 0.405 / 0.336 / 0.067           | 55.0, 0.72    |
| quintic C1 | bottom | 26 × 392 = 10,192 | 3, 8                   |                              | 0.067 / 0.030 / 0.007 | 0.001       | 0.067 / 0.029 / 0.007           | 62.5, 0.93    |

Over these points the least thickness changes the kernel's panels by at most 0.035 mm, so it is not the source of any of these differences.

**Table 2.3: continuity.** "Smooth" and "crease" lines across t are counted per surface. Angles are the max tangent angle at the knot (G1); jumps are the max curvature jump in 1/cm (G2).

| Variant    | Panel  | Lines along x (G1°, G2) | Smooth lines across t (G1°, G2) | Crease lines across t (G1°) | Stringer G1° |
| ---------- | ------ | ----------------------- | ------------------------------- | --------------------------- | ------------ |
| skin       | deck   | 62: 0, 0                | 1: 156, 5.5                     | 2: 24.2                     | 0            |
| skin       | bottom | 62: 0, 0                | 1: 180, 5.7e4                   | 2: 177.2                    | 0            |
| skin C1    | deck   | 62: 0, 0                | 5: **0.227**, 2.0               | 4: 2.0                      | 0            |
| skin C1    | bottom | 62: 0, 0                | 5: 179, 2.2e5                   | 3: 47.7                     | 0            |
| quintic    | deck   | 64: 6e-13, 6e-14        | 1: 7.6, 3.5                     | 2: 148.8                    | 0            |
| quintic    | bottom | 64: 6e-13, 6e-14        | 1: 9.6, 5.1                     | 2: 177.4                    | 0            |
| quintic C1 | deck   | 64: 6e-13, 6e-14        | 5: **0.582**, 3.6               | 4: 2.3                      | 0            |
| quintic C1 | bottom | 64: 6e-13, 6e-14        | 5: 180, 3.6e4                   | 3: 172.5                    | 0            |

The panel-to-rail joint was **not measured**: no exact strip was built on these panels (stage 1 gives its degree). Tips and holes were not measured (stage 3).

**Table 2.4: reach of one station edit.** Station 2 (x = 92.71), deck knot 1 raised by 0.02 in v. Max |Δz| in mm per station interval.

| Blend       | 0.95–30.5 | 30.5–92.7 | 92.7–157.5 | 157.5–185.4 |
| ----------- | --------: | --------: | ---------: | ----------: |
| skin C1     |     0.063 |     1.192 |      1.192 |       0.043 |
| quintic C1  |     0.114 |     1.192 |      1.192 |       0.061 |
| kernel loft |     0.097 |     1.192 |      1.255 |       0.068 |

### Findings

1. **The hypothesis's premise does not hold for the document.** Rocker, deck and outline are parametric cubic chains whose handles are not at thirds in x. As functions of x they are not polynomial: each inverts a cubic x(s). The outline is also vertical at the tail and the nose, so w(x) behaves like a square root there. The loft never had them as B-splines either: it tabulates R, T and w at 0.1 cm with Hermite cubics and finite-difference slopes for w (`loft.ts`). An exact W·U product therefore needs one of two changes:
   - explicit-in-x rocker and deck, which is a constraint on their handles and an editor change;
   - the outline's own parameter along the board, with R and T explicit in x composed in (degree about 9; not built).

   Otherwise it is a fit. At 64 intervals the fit is within 0.08 mm in the body but 0.55 mm at the end stations, and its knots are what drive the count (item 3).

2. **Equal-t blending of these stations is the wrong correspondence.** The five station curves have two or three segments, with corner knots at different u: the bottom's tucked edge is a pair of corners at u = 0.93 to 0.98, and the deck's corner sits at 0.91 to 0.96. Blending at equal t pairs points that do not correspond. Each knot line was located (M, a one-off diagnostic on 41 iso-curves, not kept in the repo):
   - **Bottom: folds.** Every line within 0.001 to 0.007 in t of a station's tucked-edge corner (t = 0.927, 0.933 and 0.971 in the C1 variants) reads 172 to 180°. On each, dY/dt has opposite signs on the two sides, with no near-zero speed (0.24 to 1.4). The cross-curve doubles back between stations, at v = 0.13 to 0.84 (x ≈ 25 to 155 cm). At t = 0.931 the quintic C1 bottom is also nearly a cusp (speed 0.03). Neighbouring stations' tucked edges sit at nearby but different t, and the blend folds one over the other. These lines are counted as "smooth" in Table 2.3 because their t is not exactly a crease's. They are better read as crease lines that fold.
   - **Deck: G1 misses, no fold.** The lines 0.013 or more from any corner (t = 0.841, 0.855, 0.868, 0.906) miss G1 by 0.08 to 0.58°. Y does not reverse and the speeds are healthy. Two G1 curves whose speed ratios differ at the knot are blended, which is the mechanism expected. The deck's corner line (t = 0.941) reads 2.0 to 2.3°.
   - The even-interval variants are worse (156° on the deck at t = 1/3), because 2- and 3-segment stations put their knots at unrelated t.

   The largest deviations sit at t 0.7 to 0.9, near the same lines. Today's loft blends at equal u, so it never meets this. The best variant (quintic C1) is within 0.41 mm (deck) and 0.07 mm (bottom) of the loft in the body, under the 0.5 mm criterion. The equal-t blend is the likely cause of that difference: the stations themselves agree to ≤ 0.002 mm, and the peak lies between stations near the misbehaving knot lines. But it was not separated from the W fit's 0.08 mm, so the difference is attributed, not isolated. Making the stations compatible in structure (the same segment count with corresponding knots, the tucked edge as one shared knot) is a precondition, not an option. That is a constraint on the Deck and Bottom editing steps.

3. **Count and time are an order of magnitude off.** 3,300 to 10,600 control points per panel, against at most 2,000 for the whole board. The along-board count (254 to 393) is about four times the 64 fit intervals: a degree-6 or degree-8 product keeps C2 at every W knot, so each knot costs 4 to 6 control rows. Re-timing for C1 doubles the across count (13 to 27), because station knots no longer coincide. Build is 0.7 to 2.8 s warm for both panels, against 10 ms. The study's code is not optimised (`makeCompatible` over 50 to 60 curves, knot removal one knot at a time). A factor of 100 is not credible from that alone while the counts stay where they are.
4. **What held.**
   - The along-board joints are exact: C2, with G1 and G2 at rounding.
   - The stringer is G1 at 0° (the chains are flat at u = 0).
   - The panels reproduce the stations exactly (≤ 0.002 mm).
   - Locality is no worse than today's: one edit at the middle station moves the two neighbouring intervals by its full size and the outer two by 0.04 to 0.11 mm, for both blends and for the kernel loft alike. With five stations, the global skin is effectively as local as the quintic. It may not be on a board with more stations; this was not measured.

### Kernel-math note (as `CLAUDE.md` asks) for the construction tested

- **Formulation:** above.
- **Continuity:**
  - C2 along x for both blends, the product keeping C2 at every factor's knot;
  - across t, C0 at station corners and C1 (C1 variant) or G1-at-stations (even variant) elsewhere, measured to fail G1 between stations where the stations' knot structures differ;
  - G1 at the stringer by symmetry, since the chains are flat at u = 0.
- **Nose and tail:** not built. The panels span the end stations (0.95 to 185.35 cm) only, and the tips are stage 3.
- **Apex:** the panels run to the wall (u = 1) and are not ended on the band edge; the iso-curve band edge of stage 1 was not built.
- **Assumptions:**
  - The plus side alone (a mirror board).
  - U rises with t (violated between stations by the fold, item 2).
  - W, R and T are replaced by interpolants.
- **Known failure modes:**
  - the fold of equal-t blending across stations of different structure;
  - degree 6 to 8 along x before any strip (stage 1 adds 12 to 24 more);
  - control-point growth from the W, R and T knots.

### Verdict (stage 2)

On the Shortboard, Way 1 as specified does not hold. The panels can be built from `geom` operations plus a B-spline product, and they reproduce the stations exactly with C2 along the board. Three things fail:

- **The fit is still there.** The document's rocker, deck and outline are not B-splines in x, so the product form needs them fitted (64 intervals for 0.08 mm in the body, 0.55 mm at the end stations).
- **The station curves do not correspond.** Blending them at equal parameter folds the surface near the wall wherever their knot structures differ. The best variant is within 0.41 mm of the loft but misses G1 by 0.58° on the deck and folds on the bottom.
- **Size and speed are off by an order of magnitude.** 3,300 to 10,600 control points per panel and 0.7 to 2.8 s per build, against 2,000 for the whole board and 10 ms.

None of the failures is a numerical accident. Each one names a definition that would have to change:

- explicit-in-x rocker and deck, or the outline's parameter along the board;
- stations with one shared knot structure;
- fewer, coarser along-board knots, which means a different way of carrying the outline than a fitted W(x).

For the plan:

- **The decision.** Way 1 is not ready to be chosen. It becomes testable again only after those three redefinitions, each an owner decision that changes the Deck and Bottom steps and the meaning of the rocker and outline handles.
- **Way 2.** To try Way 2 on the same boards: `approximateSurface` with fairness (`geom/fit`, `geom/solver`), fitted to the loft's own height fields over the band-edge region. Its knots are chosen for the tolerance, not inherited from W(x). It would be measured on the same table: control points, deviation in both directions, warm solve time, and G1 at the stringer and at the band edge. It needs the owner's exception under principle 2.
- **Stations against fields.** Item 2 is an argument for fields (crown(x) and the like), or for stations with one fixed structure, over free-form stations.
