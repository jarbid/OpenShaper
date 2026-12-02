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

## Stage 6: the least-squares fit

Branch `compile-fit`, from `a5b9d7b` (stages 1 and 2 above). Way 2 of `one-model-plan.md` section 4 is measured here: today's analytic loft is the _input_, and a constrained, faired least-squares net is fitted to it on the engine's own patches, ends included. The question: how many control points and how much time does the net need for 0.1, 0.05 and 0.02 mm against the kernel, with what smoothness at every seam? Does an edit stay local and fast? What breaks?

Every number is marked **M** (measured here), **D** (from a document) or **A** (assumed). Lengths are in mm unless stated. "Per half" means one half net; a mirror board's file holds two.

### Summary

**Verdict: on mirror boards the Patches can be the model by a fit. At the owner's smoothness bar (G2 except designed creases) the net is about 1.5k control points per half (3.1k for a board), 0.10 to 0.15 mm from today's loft on the rail, and 0.5 to 0.9 mm from it at the tips. The plan's targets (300 to 800 points, 0.02 to 0.05 mm) are not met.**

The G1 net is the better fit and the worse surface. It reaches 0.05 mm in the body with 1.8k control points per half (a third of today's STEP fit's count, at a third of its error), but its band-edge curvature jumps are 6 to 30 times today's loft's own (27 to 129 1/cm against 3.9 to 4.6), and no position number shows them. It does not meet the bar. The G2 net does.

**The G2 net (M, shortboard, on the 0.1 mm G1 knots, 1,530 controls per half)** held out: body 0.127 mm (p99 0.017), band edge 0.141, apex 0.130, keys 0.056, **ends 0.88 (p99 0.47)**. On the 0.02 mm knots (3,723 per half) body 0.112, band edge 0.124, apex 0.112, ends 0.53. The cost falls slowly with knot density and does not reach zero; the G2 net's own refinement stalls at 3.4k to 4.7k per half with the same figures, and at 4.7k its body rippled to 0.55 mm. The funboard's cost is smaller: 0.05 to 0.08 mm (G2 on the G1 knots).

**What the fit cannot reach, and why.**

- **The 0.02 mm held-out maximum is not reached** on any board at any size tried (up to 4.2k per half, 8.3k for the board). In the body the 99th percentile is 0.008 to 0.014 mm. The maximum is capped by the kernel itself:
  - its panels carry crease lines inside the band edge (the station chains' corners), a slope step of up to 1.0 to 1.9 degrees within 0.01 cm, which hold a smooth net 0.05 to 0.13 mm off;
  - the kernel exists along the loop only at its samples, so the net cannot resolve the loop more finely than the 1.07 cm between the samples the fit uses.
- **The ends.** The panel ranges collapse to a pole at each tip, and the kernel's tip limits (the lfs-limited band, the `bandMin` floor) change faster along the loop than the samples resolve. The G1 net holds the shortboard's ends at about 0.2 mm (0.42 at one tail-tip point), the G2 net at 0.5 to 0.9 mm, the funboard's at 0.06 mm (its pin tail is 1.2 cm thick).
- **Size against today's STEP fit** (M, same distance tool): 9.9k control points for 0.13 to 0.19 mm (D: 7.9k to 12.3k across boards). The plan's 300 to 800 (A, the framework's estimate) is not reached: 3.1k for a board at G2 and 3.6k to 4.6k at G1 are about 4 to 6 times its upper figure.

**Time (M): about 0.5 s per solve at 1.8k control points, because `geom` rebuilds the factor on every call.** An edit measured here takes about 570 ms: 58 to 68 ms of kernel build and mesh (the harness's; the data sites need only the panels and the strip places, so a minimal path is cheaper, and it was not measured), 6 to 8 ms of kernel evaluation and 470 to 510 ms of fit. That is about 19 times the 30 ms drag budget with `geom` as it is. A re-solve with new data on a cached factor (two banded triangular solves per coordinate) is what would meet the budget; it is **assumed (A), not measured**, because `geom` does not expose it. The 570 ms measures `geom` today. It is not a verdict on the route.

**Locality is the kernel's, not better.** A station or band key moves controls across the same span the loft itself moves. An outline edit re-samples the whole loop, so every site slides and every control moves. A small edit gives a proportionally small change (net change over kernel change 0.99 to 1.04).

**STEP is exact from the net, with no second fit.** OpenCascade reads it as one valid closed solid: 352 kB, no tolerance growth.

**What every patch route pays, whatever the intent model.** None of these is a limit of a fit; each is a layout decision (6b):

- the swallow's notch needs its own patch (the half-loop's band edge is not monotone in x along the notch wall, so the stringer pairing folds there by 1.6 to 2.6 mm);
- the asymmetric board's channel lips are iso-lines only if the across parameter is the distance in from the band edge (only its plus half was fitted, at 4,028 controls; it stalled at 0.49 mm with a body maximum of 2.9 mm at the lips), and its two halves, with different loop parameters, cannot share one stringer B-spline without a design decision;
- today's boards carry kinks nobody designed (next point). Any G2 model departs from them by 0.05 to 0.15 mm, once. A clean intent model pays that at import. A fit keeps paying it, because the loft stays the definition of the intent.

**Today's kinks, visible in the Zebra look now (M).** On every board the laws are held flat past the last key, so they are only C0 there (a 0.9 to 1.9 degree tangent step along x). The station chains' corners leave crease lines inside the panels: up to 1.03 degrees on the shortboard's deck and 1.78 on its bottom, 8.25 degrees at the asymmetric board's channel lips. Neither is designed, and neither is changed here: a change is kernel math and goes through the kernel-math process.

**What separates the routes (not settled by these numbers):** the per-edit path (a re-fit, against exact construction); whether the loft stays as the compiler's input or goes; principle 2; and the cost of changing the document and the editor's steps.

**Principle 2.** Under Way 2 the net is the one surface every view, spec and export reads, and the analytic loft becomes the compiler's input. The cost is that the model is 0.05 to 0.2 mm (G1) or 0.1 to 0.9 mm (G2) away from the loft the editor's numbers describe, and the distance is decided by the fit, not by construction. It is an exception the owner has to grant. Its size is set less by the fit than by three things in today's kernel:

- the crease lines inside the panels;
- the sampled loop;
- the tip limits.

Removing them is the same redefinition stage 2 asked of Way 1.

### 6a. The Shortboard

#### Question

How many control points and how much time does the net need for 0.1, 0.05 and 0.02 mm held out, per region, ends included? What smoothness does it have at every seam? How large are the kernel's own steps there, and what does G2 cost on top of G1?

#### Method (enough to rerun)

- **Command.** `COMPILE_STUDY=1 FIT_PART=<part> COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/fit.measure.test.ts`.
  - The parts are `kernel`, `refine`, `fair`, `edits` and `baseline`. `FIT_BOARD` picks the board (default `shortboard`).
  - The runs here used `FIT_BEND=1e-6`, `FIT_PASSES=16`, and `FIT_GRID=0.5` (`1` for 6b and for the out6a4 rerun).
  - Code: `study/test-support/fit-layout.ts`, `fit-net.ts`, `fit-refine.ts`, `fit-measure.ts`, `fit-seams.ts` and `fit-kernel.ts`.
  - Run times: `refine` takes 1 to 3 min, the others under 1 min.
- **Layout: one tensor-product bicubic net H(s, v) per half.**
  - `s` is the outline loop's own arc length, from the nose's crossing of the stringer (sample 0, y = 0 exactly) to the tail's crossing, interpolated between built samples 373 and 374. The loop is regular at both tips, so no edge has the square-root speed that x has there. The band-edge loop's arc length would do as well. The loop's is used because the strips are exact at its samples.
  - `v` runs across in four ranges, each one engine patch: deck panel (stringer to deck band edge), deck blend (band edge to apex, the kernel's conic `t`), tuck (apex to bottom band edge) and bottom panel.
  - A panel's iso pairs the band edge with the stringer point at the same x. That needs the band edge's x to be monotone along the half. On the shortboard it turns once, by about 0.01 cm, at the nose's flat (**M**).
  - The band edges and the apex are knot lines in v. The rail keys and loop piece ends are knot lines in s: four kept. The two at the nose's 0.3 cm flat are dropped (closer than 2.5 samples to the end).
  - The rail zones, the corners and the tail edge are knot-bounded sub-rectangles of the net, which split exactly into faces by knot insertion. The tensor structure carries every s-knot across all four ranges.
- **Continuity by knot multiplicity.**
  - G1 variant: double knots (C1) at the seams and feature lines.
  - G2 variant: simple knots (C2).
  - The data parameters are speed-matched for this. Each range's width in v is the median of its arc length across. Per sample, a quintic map from the fixed site `tau` to the arc fraction has, at each seam, the harmonic mean of the two ranges' natural speeds, and zero second derivative at both ends. End slopes lie in [0, 2], and every map is monotone (**M**). At the poles the slope reaches 0.
- **Mirror planes.** At the deck stringer, the bottom stringer, the nose crossing and the tail crossing, exact linear constraints are placed at the edge's Greville abscissae:
  - y = 0;
  - G1: the across derivative has no x or z part;
  - G2: the second across derivative has no y part.
    A crease would keep y = 0 only. No seam on the shortboard is a designed crease: its bottom stringer step is 0.014 degrees (**M**).
- **Sites and data.**
  - A site is (loop sample, native across parameter): the y-fraction for a panel, the conic `t` for a strip. Sites are frozen from the base board, so an edit changes only the right-hand side.
  - The strips use the even samples: 187 isos, 16 points per blend.
  - The panels use every sample (they are analytic everywhere): 24 points per range.
  - In all, 24,310 points.
- **The solve.** `geom`'s `approximateSurface` with `fairness: { bend }`, `constraints`, and fixed `uv`. No solver or basis code is in the study.
- **Refinement** (`fit-refine.ts`). It is driven only by the fit's own data. Each pass:
  1. Measure every data point's normal residual by projection onto the net.
  2. Fit each sample's iso alone in the net's v basis (`approximateCurve`) to get the across floor.
  3. Put a miss down to its v span if that floor is at least half of it, else to its s span, and bisect the marked spans. An s span is split only if each half keeps two strip isos.
     The refinement stops at `0.5 × target`, at 6,000 controls, or when no marked span can be split ("stalled").
- **Held-out truth.**
  - Panels: a plan grid of 0.5 × 0.25 cm (1 × 0.5 cm in 6b and the out6a4 rerun) inside the band edge, read analytically from `TrimMesh.panels`, with the relief on the bottom. Kernel to net is the closest point by `projectPointsToSurfaceInto`, seeded at the nearest fit site. A projection over 0.2 mm is rechecked by brute force (41 × 801 grid). Net to kernel is the first-order normal distance to the height field, `|dz| / sqrt(1 + |grad z|^2)`, taken half way between samples.
  - Strips: the odd samples only, where the kernel is exact. Kernel to net: 33 points per conic, projected. Net to kernel: the net's iso at the sample's s, measured in the sample's section plane (loop normal, z) against a 401-point polyline of the conics.
  - The loop spacing of 0.54 cm (1.07 cm between fit isos) bounds what can be resolved along the loop.
  - Never on fit points.
- **Regions**, first match wins:
  - ends: within 5 cm of either tip in x;
  - band edge and apex: within 3 mm;
  - stringer: within 5 mm, panel points only;
  - keys: within 2 cm of a rail key's x;
  - body: everything else.
- **Kernel baseline** (`fit-kernel.ts`, part `kernel`). Central or one-sided finite differences with one Richardson step, on the kernel's own functions: `railStrips().point` at a place, and `Panels.both`.
  - Band edges and apex: at every half sample, in the section plane.
  - Stringer: y = 0+ against y = 0- every 1 cm.
  - Rail keys: along x on the strip at t = 0, 0.1, …, 1. Outline from the built half width, laws straight from the keys; in the body the limits move the strip at most 0.014 mm (stage 1).
  - Panel crease lines: the largest change of the slope angle across the board over 0.01 cm inside the band edge, every 4th sample.
- **Seams of the net** (`fit-seams.ts`).
  - The band edges and apex: `knotContinuity` on 201 v-isos in the body and 41 at each end.
  - Feature lines: `knotContinuity` on 81 s-isos.
  - Mirror edges: the normal against its mirror, and the cross curvature vector's y part times 2.

#### Table 6.1: the kernel's own steps (M, shortboard half; angle in degrees, curvature step in 1/cm, max / p99 / median)

| Seam                          | Where    | G1 step (max)                                          | Curvature step     | Curvature either side, max |
| ----------------------------- | -------- | ------------------------------------------------------ | ------------------ | -------------------------- |
| deck band edge                | body     | 1.1e-3                                                 | 4.60 / 3.73 / 0.14 | 4.34                       |
| deck band edge                | ends     | 1.2e-2                                                 | 23.2               | 23.0                       |
| bottom band edge              | body     | 1.7e-3                                                 | 3.93 / 2.70 / 1.17 | 2.64                       |
| bottom band edge              | ends     | 5.6e-5                                                 | 14.5               | 13.6                       |
| apex                          | body     | 2e-9                                                   | 3.15 / 2.61 / 0.36 | 7.42                       |
| apex                          | ends     | 6e-9                                                   | 4.75               | 10.9                       |
| deck stringer                 | every cm | 7e-4                                                   | 0                  | 0.09                       |
| bottom stringer               | every cm | 0.014                                                  | 0                  | 2.33                       |
| rail keys x 30.48, 92.71      | strips   | 4e-5                                                   | < 5e-4             | 0.007                      |
| rail key x 157.48 (the last)  | strips   | **0.88**                                               | 0.92               | 0.89                       |
| deck panel inside band edge   | body     | **1.03** (x 8.3, y 10.0); 28 of 83 sections over 0.1   |                    |                            |
| bottom panel inside band edge | body     | **1.78** (x 144.4, y 17.0); 73 of 83 sections over 0.1 |                    |                            |

- **Smoothness as designed.** The band edge is G1 by construction and steps in curvature, by 0.14 to 1.2 1/cm (median) in the body. The apex steps by 0.36 (median) to 3.2. The stringer is smooth.
- **Two kinks that are not designed.**
  - The monotone-cubic laws are _held flat past the last key_, so they are only C0 there, a 0.88 degree tangent step along x (1.3 to 1.9 degrees on the swallow and the funboard, Table 6.7).
  - The panels carry the station chains' corner lines inside the trimmed region: on the bottom, a 3 mm wide shelf near the band edge at x ≈ 45 to 55 (slope -0.011, +0.010, 0.000, -0.010 over 0.4 cm).
- The band or tuck is at `bandMin` on 10 of 374 half samples, all at the tail.

#### Table 6.2: G1 refinement, held out (M, shortboard, per half)

Max / p99 / rms in mm, kernel → net; net → kernel in brackets (max). The rows are the target the refinement was asked for. All three runs stalled: marked s spans could not be split within two strip isos per half span.

| Target | Controls (s × v)   | v spans per range | Fit ms (last solve) | Refinement ms | Body                          | Keys          | Band edge             | Apex          | Stringer      | Ends                  |
| ------ | ------------------ | ----------------- | ------------------: | ------------: | ----------------------------- | ------------- | --------------------- | ------------- | ------------- | --------------------- |
| 0.1    | 1,815 (55 × 33)    | 6, 7, 8, 6        |                 507 |         4,194 | 0.047 / 0.014 / 0.004 (0.035) | 0.022 (0.023) | 0.057 / 0.040 (0.057) | 0.033 (0.033) | 0.007 (0.008) | 0.418 / 0.185 (0.216) |
| 0.05   | 3,300 (68 s spans) | 9, 9, 11, 9       |               1,383 |         6,704 | 0.084 / 0.008 / 0.002 (0.067) | 0.030 (0.027) | 0.114 / 0.060 (0.102) | 0.023 (0.023) | 0.007 (0.006) | 0.225 / 0.173 (0.195) |
| 0.02   | 4,158 (70 s spans) | 13, 12, 12, 11    |               2,503 |        11,573 | 0.093 / 0.008 / 0.003 (0.086) | 0.025 (0.028) | 0.090 / 0.053 (0.040) | 0.023 (0.023) | 0.007 (0.006) | 0.282 / 0.173 (0.186) |

- **Fit data.** The fit's own data residual stops at 0.12 to 0.15 mm, always at the tips. Kernel evaluation of all 24,310 data points takes 8 to 9 ms.
- **Body maximum.** It does not fall below 0.05 mm as the net grows, and gets slightly worse. Its worst points are at the panel crease lines: x 22 to 50 near the band edges, on the bottom shelf above.
- **The ends' 0.42 mm** is one point at the tail tip (x 0.0, y 1.6). It stays after the brute-force recheck, which improved 5 to 9 projections per run.
- **Projections.** 2 to 3 did not converge, all near a pole. They are counted at the distance they reported.
- **s bisections asked for by each range** (0.1 mm run): deck 1, deck blend 14, tuck 0, bottom 13. That is how much of the s count each patch would need alone: the deck needs about 20 spans, but the tensor net gives it 48.

#### Table 6.3: seam continuity of the nets (M, `knotContinuity`; G1 in degrees, G2 jump in 1/cm)

| Seam                                | G1 net, 0.1 mm knots | G1 net, 0.02 mm knots | G2 net (any) |
| ----------------------------------- | -------------------- | --------------------- | ------------ |
| deck band edge, body                | 0; 27                | 0; 71                 | 0; 0         |
| bottom band edge, body              | 1e-11; 67            | 2e-11; 129            | 0; ≤ 1e-10   |
| apex, body                          | 0; 2.7               | 2e-11; 2.0            | 0; ≤ 4e-12   |
| band edges, ends                    | 0; 560 to 1,690      | 0; 200 to 730         | 0; 0         |
| rail keys                           | 0; 0.01 to 0.36      | 0; 0.008 to 0.35      | 0; 0         |
| stringers (mirror)                  | 0; ≤ 1e-14           | 0; ≤ 1e-14            | 0; ≤ 1e-14   |
| tips (mirror), 2 pole readings each | 0; ≤ 5e-7            | 0; ≤ 2e-7             | 0; ≤ 4e-7    |

- **G1 holds everywhere by construction**, at rounding level.
- **The G1 net's curvature at its band-edge seams is 6 to 30 times the kernel's own step** (27 to 129 against 3.9 to 4.6 in the body). The C1 knot leaves curvature free, and the position fit does not control it. Fairness up to 1e-3 does not change it (Table 6.5).
  - This is a curvature ripple of a G1 fit that no position number shows.
  - At the tips the panel ranges collapse to a pole, where `continuity.ts` cannot read (2 degenerate readings per tip edge).

#### Table 6.4: what G2 costs, on the same knots (M, shortboard)

The G2 net is fitted on the G1 net's knots with the double knots made simple. It is compared with the G1 net in the body: net points on a 400 × 200 grid, projected.

| G1 knots of | Controls (G2) | Deck panel | Near deck band edge | Deck blend | Near apex |  Tuck | Near bottom band edge | Bottom panel |
| ----------- | ------------: | ---------: | ------------------: | ---------: | --------: | ----: | --------------------: | -----------: |
| 0.1 mm      |         1,530 |      0.019 |               0.032 |      0.138 |     0.147 | 0.145 |                 0.023 |        0.005 |
| 0.02 mm     |         3,723 |      0.013 |               0.017 |      0.096 |     0.097 | 0.098 |                 0.026 |        0.029 |

- **The G2 net held out on the 0.1 mm knots:** body 0.127 (p99 0.017), keys 0.056, band edge 0.141, apex 0.130, ends 0.88 / p99 0.47. On the 0.02 mm knots: body 0.112, band edge 0.124, apex 0.112, ends 0.53.
- **The G2 nets' own refinement** stalled at 3.4k to 4.7k per half with the same figures. At 4.7k the body rippled to 0.55 mm (bottom, 19 v spans).
- **The cost falls slowly with knot density (0.15 to 0.10 mm in the blends).** It does not plateau, but over this range it stays above the 0.05 and 0.02 targets.
- **Where it comes from.** The cost is largest at the apex and in the blends, where the conic's curvature changes fastest and the kernel steps by up to 3 to 5 1/cm. The band edges cost 0.02 to 0.03 mm.
- The deviation G2 imposes is what the owner's bar costs on this rail with these spans. It is separate from the approximation error, which Table 6.2 gives.

#### Table 6.5: fairness (M, shortboard, the 0.1 mm G1 knots, 1,815 controls)

Max held out, kernel→net / net→kernel, mm. The last column is the G2 jump of the G1 net at the deck band edge / apex / bottom band edge (1/cm).

| bend | variant | fit ms | body        | keys        | band edge   | apex        | stringer | ends        | G1 net seam G2 jumps |
| ---: | ------- | -----: | ----------- | ----------- | ----------- | ----------- | -------- | ----------- | -------------------- |
|    0 | G1      |    532 | 0.041/0.035 | 0.020/0.020 | 0.057/0.039 | 0.033/0.033 | 0.006    | 0.364/0.206 | 27 / 2.7 / 67        |
| 1e-6 | G1      |    535 | 0.041/0.035 | 0.020/0.020 | 0.057/0.039 | 0.033/0.033 | 0.006    | 0.364/0.206 | 27 / 2.7 / 67        |
| 1e-4 | G1      |    498 | 0.041/0.035 | 0.020/0.020 | 0.058/0.040 | 0.033/0.033 | 0.006    | 0.192/0.202 | 27 / 2.7 / 66        |
| 1e-3 | G1      |    596 | 0.041/0.035 | 0.020/0.020 | 0.065/0.044 | 0.033/0.033 | 0.006    | 0.310/0.201 | 27 / 2.6 / 58        |
| 1e-2 | G1      |    515 | 0.041/0.035 | 0.020/0.020 | 0.101/0.075 | 0.034/0.034 | 0.002    | 0.220/0.271 | 26 / 2.0 / 35        |
|    0 | G2      |    507 | 0.126/0.126 | 0.056/0.056 | 0.141/0.128 | 0.129/0.129 | 0.006    | 0.882/0.491 | 0                    |
| 1e-2 | G2      |    489 | 0.126/0.124 | 0.056/0.056 | 0.175/0.162 | 0.129/0.129 | 0.002    | 0.547/0.490 | 0                    |

- **`geom`'s fit fairness** (thin plate, one constant speed per direction from the box diagonal) changes nothing measurable up to 1e-3 on these knots. At 1e-2 it starts to cost at the band edge.
- **It is still needed when spans are fine.** Without it, a 2.8k net (minIsos 2, earlier run) rippled to 3.7 mm held out between isos. With 1e-6 the same net read 0.08 mm.
- **It does not tame the G1 seams' curvature.** One weight over ranges 25 to 100 times apart in width (deck 18.2 against blend 2.1 in v) cannot be right for both.
- What would help is a per-range or seam-local curvature term, which `fairnessMatrixOf` does not offer in a fit.

#### Table 6.6: the baseline, today's STEP fit, through the same distance (M, shortboard)

`railsSolid(built)` gives:

- 9,910 control points in 14 faces (6 splits): panels 27 × 57 and 19 × 15 (1,824), strips 8,086, across spans 2 and 5;
- 944 ms;
- its own reported deviation 0.391 mm.

Kernel → STEP net (closest point): panels on a 0.5 × 0.25 cm grid; strips at every other sample, 17 points per conic, onto every strip face.

| Face   | Body                  | Band edge             | Ends                  |
| ------ | --------------------- | --------------------- | --------------------- |
| deck   | 0.130 / 0.092 / 0.023 | 0.147 / 0.111 / 0.043 | 0.123 / 0.074 / 0.018 |
| bottom | 0.078 / 0.032 / 0.008 | 0.144 / 0.084 / 0.040 | 0.140 / 0.123 / 0.033 |
| strips | 0.143 / 0.071 / 0.014 | -                     | 0.190 / 0.097 / 0.021 |

The STEP fit used the samples measured here, so these are not held out.

**The gap, explained by measurement.**

- **Knot placement along the loop is most of it.** Today's strips hold 8,086 of the 9,910 controls. That is about 8,086 / (5 + 8) ≈ 620 control columns along the loop, 310 per half, against 55 per half in the 0.1 mm G1 net for all four ranges at once. Today's strip refinement chases the kernel at the sample level, through the soft minimum, the Gaussian and the tip limits. The faired net does not.
- **The panels' plan box.** Today's panels are height fields over a box (1,824 controls), partly trimmed away. The net's panel ranges need 9 rows across.
- **Fairness is not the gap** (Table 6.5).
- **The kernel's kinks** (Table 6.1) put a floor of about 0.05 to 0.13 mm under any smooth surface. Today's 0.4 mm target sits above it; 0.02 mm sits below it.
- **The tips** cost both fits about 0.2 mm.

**The plan's 300 to 800 points at 0.02 to 0.05 mm (A) is not reached.**

- 3.6k (two halves of 1,815) gives 0.05 mm in the body and 0.2 at the ends.
- 0.02 mm is not reached at 8.3k.

By the brief's own rule, 0.02 mm cannot be reached under 5,000 control points on this board, so the sweep was not taken further.

#### Verdict (6a)

On the Shortboard a G1 net on the engine's own patches reaches 0.05 mm held out in the body with 1.8k control points per half, about 0.5 s per solve. That is a third of today's STEP fit's count, at a third of its error. It does not reach 0.02 mm anywhere at its maximum: the kernel's own panel crease lines and the sampled loop set the floor. The ends stay at about 0.2 mm. G1 holds exactly, but the net's curvature jumps at the band edges are 6 to 30 times the kernel's own. A G2 net is smooth by construction and costs about 0.1 to 0.15 mm at the apex and in the blends.

**For the plan:**

- Way 2 is viable at about 0.05 to 0.1 mm if the owner accepts G1 seams, or at about 0.15 mm with G2.
- Both numbers are set by today's kernel rather than by the fit. A kernel that is G2 at the band edge and apex and has no interior panel creases would let the fit approach its approximation error, which falls as the spans shrink.
- That is the same redefinition stage 2 asked of Way 1. Decision 1 therefore stays one decision with the intent model.

### 6c. Edits (Shortboard)

#### Method

- **Command.** Part `edits`.
- **Base net.** The 0.1 mm G1 refinement (1,815 controls, 55 × 33).
- **The edits.** Each is applied to the document, the kernel is rebuilt, and it is evaluated at the frozen sites (same loop samples, same native parameters). The net is then refitted on the same knots and options.
- **Times.** Median of 3 runs. "Build + mesh" is `buildRails` plus `trimMeshOf`; only the panels held to the least thickness are needed.
- **"Kernel moved".** The largest change of a data point.
- **Reach.** Controls that move more than 1 % and 0.1 % of the largest control move, and the x range of their positions.

#### Table 6.8: edits (M)

| Edit                                                | Loop samples | Build + mesh ms | Data eval ms | Fit ms (assembly + solve) | Kernel moved, max mm | Net moved, max mm | Controls > 1 % / > 0.1 % | x at 1 %      | x at 0.1 %   | Net / kernel |
| --------------------------------------------------- | -----------: | --------------: | -----------: | ------------------------: | -------------------: | ----------------: | ------------------------ | ------------- | ------------ | -----------: |
| station x 92.71, deck knot 1 +0.02 in v             |          747 |            68.1 |          8.1 |                       492 |                1.255 |             1.312 | 219 / 449 of 1,815       | 12.4 to 174.9 | 7.5 to 180.4 |         1.04 |
| rail key x 30.48, band +2 mm                        |          747 |            61.4 |          8.1 |                       509 |                2.149 |             2.120 | 312 / 440                | 1.8 to 86.1   | 0 to 90.4    |         0.99 |
| outline knot 2 (x 90.13), out 2 mm with its handles |          747 |            57.9 |          5.5 |                       472 |                2.055 |             2.056 | 1,670 / 1,799            | 0 to 187.8    | 0 to 188.0   |         1.00 |
| rail key x 30.48, band +2 cm (large)                |          747 |            59.4 |          5.7 |                       496 |                 20.8 |              20.5 | 453 / 634                | 1.8 to 142.0  | 0 to 153.1   |         0.99 |

- **Time is the solve.** About 500 ms against 60 ms of kernel build and 6 to 8 ms of evaluation, so the solve is the largest share by far. With the build (which a drag pays anyway) an edit takes about 570 ms, 19 times the 30 ms budget, unoptimised.
- **The split between assembly and solve inside `approximateSurface` is not exposed** and was not measured.
- **The factor.** `approximateSurface` (through `solveLsq`) assembles and factors H = AᵀWA + F on every call. `prepareFairSolver` reuses its factor, but only constraint _values_ may change between its solves; its data targets are fixed when it is prepared. **What `geom` would need is a re-solve with new data targets on a cached factor**, which is two banded triangular solves per coordinate plus the stored Schur step. That cost was not measured.
- **Reach.** A station or band edit moves controls across the stations or keys either side, which is the loft's own reach (stage 2 measured the loft moving the neighbouring intervals by the full edit). The fit adds no reach and removes none.
- **The outline edit moves every control.** The loop is re-sampled by arc length, so every site slides along the loop. The loop happened to keep 747 samples, so the matrix stayed the same, but the data moved everywhere. An outline edit is not local in this parameterisation; a site defined on the outline's own parameter would be.
- **Small edits give proportional changes** (0.99 to 1.04).

### 6d. STEP (Shortboard)

#### Method

```
COMPILE_STUDY=1 pnpm --filter @openshaper/board2 exec vitest run -c vitest.occt.config.ts src/study/fit-step.occt.test.ts
```

- **The net.** The 0.1 mm G1 refinement, run here without feature lines: 1,925 controls per half (55 × 35), 3,850 in the file.
- **The B-rep.** The plus net and its mirror are two faces sharing four edges: both stringers and both tip crossings, each the net's own boundary curve. They are assembled with `makeBrep` and `orientBrep` and written by `writeStep` (mm file, cm model). There is no second fit. It is read back with the repository's OpenCascade pattern.

#### Results (M)

- `checkBrep`: ok, largest edge gap 6e-14 cm.
- File: 351,573 bytes, 3,840 entities, declared uncertainty 1e-5 mm, written in 194 ms.
- OCCT:
  - one solid and one shell, `isValid` true, 2 faces, 4 edges, 4 vertices;
  - tolerance growth 3e-6 mm;
  - a point inside is inside and one far away outside, so the shell closes;
  - GProp 27.23 L against `massProperties`' 27.39 L (0.6 %, GProp being coarse on B-splines).

**Verdict.** The fitted net is exact STEP as it stands, at 2 faces and 352 kB. Splitting it into the engine's patches as faces (knot insertion, `splitSurface`) was not done. The tip edges pass through the poles of the panel ranges, and OCCT accepted them as they are.

### Kernel-math note (as `CLAUDE.md` asks) for the fit tested

- **Formulation.** The minimiser of `Σ_k |H(s_k, v_k) − K_k|² + β ∫|H″|²` over a bicubic B-spline net H per half, subject to exact linear mirror-plane rows. The `K_k` are kernel points at frozen sites (loop sample, native across parameter), the parameters are speed-matched (above), and the knots are chosen by data-driven bisection.
- **Continuity class.**
  - G1 variant: C1 at band edges, apex, rail keys and piece ends, C2 elsewhere.
  - G2 variant: C2 everywhere in the net.
  - Mirror planes: G1 (G1 variant) or G2 (G2 variant) by the constraints, measured at ≤ 1e-14 in the body. Designed creases would be y = 0 only; none on the shortboard or funboard.
- **Nose and tail.** The panel ranges collapse to a pole, where neither G1 nor G2 is defined or measured. The ends hold 0.2 to 0.4 mm on the shortboard and 0.06 on the funboard. The tail's crossing lies between built samples and is held only by the plane constraints.
- **Stringer.** Exact y = 0 and G1/G2 by constraint.
- **Apex.** A knot line. G1 keeps the kernel's curvature step free; G2 smooths it at 0.10 to 0.15 mm cost.
- **Assumptions.**
  - A mirror board.
  - The band edge monotone in x along each half (fails on the swallow's notch wall).
  - The loop starts on the stringer at the nose.
  - Speed-matched parameters frozen from the base board.
- **Known failure modes.**
  - **Ripple between isos** with no fairness (3.7 mm held out at 2.8k).
  - **G1 seam curvature excursions**, 6 to 30 times the kernel's.
  - **The fold** where the stringer pairing is not monotone (the swallow's notch, 6b).
  - **Global motion of sites** under an outline edit.
  - **A stall** once the net is as fine along the loop as the kernel's samples allow.
  - No clamp, smoothing pass or second fit hides any of them.

### 6b. The other boards: swallow, asymmetric, funboard

#### Method

- **Settings.** The Shortboard's, unchanged: part `refine` with `FIT_BOARD=<name> FIT_VARIANTS='["G1"]' FIT_TARGETS='[0.01]' FIT_BEND=1e-6 FIT_GRID=1`, then part `kernel`.
- **Scope.** One target (0.1 mm), G1, with G2 fitted on the same knots. The plus half only.
- **Outputs.** In `scratchpad/fitwork/out6b`. Region definitions as in 6a.

#### Table 6.7: the kernel's own steps (M; angle in degrees, curvature step in 1/cm)

| Board      | Deck band edge, body: max / median | Bottom band edge, body | Apex, body | Last-key tangent step     | Panel crease lines inside the band edge (deck; bottom) |
| ---------- | ---------------------------------- | ---------------------- | ---------- | ------------------------- | ------------------------------------------------------ |
| swallow    | 38.5 / 0.18                        | 6.2 / 0.12             | 7.7 / 0.10 | 1.92 (x 11), 1.32 (x 160) | 0.29; 0.25 degrees                                     |
| asymmetric | 0.58 / 0.17                        | 0.40 / 0.11            | 4.4 / 0.03 | 1.59 (x 20), 1.00 (x 165) | 0.26; **8.25 degrees** (channel lips, x 115.9, y 19.7) |
| funboard   | 3.6 / 0.15                         | 4.2 / 0.99             | 4.7 / 0.19 | 1.35 (x 226.06)           | 1.19; 1.91 degrees (bottom near the stringer, x 28.1)  |

- G1 at every band edge and at the apex: ≤ 2.4e-3 degrees on all three.
- Stringers: swallow and funboard smooth (≤ 4e-3 degrees). The asymmetric board's plus half is smooth too (6e-5 degrees, curvature step 0.02 to 0.03).
- `bandMin` is active on 0 (swallow), 0 (asymmetric) and 7 of 445 (funboard) half samples.
- Every board's laws are held flat past both end keys, a 1.0 to 1.9 degree kink along x.

#### Swallow (notch, vee, concave)

- **Monotonicity, checked first (M).** Along the plus half, the deck band edge's x runs from 183.9 at the nose down to 0.38 at the tail corner (sample 358). It then rises again to 10.94 at the notch bottom (sample 402) along the notch wall. **It is not monotone, so pairing stringer points by x folds along the notch wall.** By the brief's rule the notch needs its own patch.
- **Fitted anyway, through the Shortboard's layout,** to show where it breaks:
  - 3,306 controls per half (76 s spans × v spans 8, 7, 8, 9); stalled at a data residual of 2.73 mm at x 11.1, the notch bottom.
  - Held out: body p99 0.023 mm, but max 1.0 mm. Keys 1.76 / 1.61 (p99), band edge 2.55 / 1.67, apex 1.60 / 1.57, all at x 7.7 to 11.1, the notch. Ends 0.79 / 0.36, stringer 0.024.
  - The G1 net's deck band edge curvature jump reaches 3,440 1/cm in the body.
  - G2 on the same knots: up to 1.2 to 1.3 mm from G1 near the tuck and bottom band edge.
- **Outside the notch the net behaves as on the Shortboard.**
- **Not built: the notch patch.** One possibility is a four-sided patch between the notch wall's band edge, the tail corner and the iso at the notch bottom's x. Its seam with the half net would be an s-iso: the same B-spline by construction if the notch patch takes the net's v basis.

#### Asymmetric (channels: lips as creases)

- **Layout.** The halves differ, so the Shortboard layout's mirror constraint at the stringer does not describe this board. Two half nets with their own loop parameters cannot share one stringer B-spline: the deck and the bottom stringer points of a sample sit at different x. That pairing is a design decision, and it was not made.
- **The plus half, fitted to measure the channels** (the stringer is smooth here: 6e-5 degrees, so the mirror rows cost nothing measurable):
  - 4,028 controls (68 s spans × v spans 8, 7, 10, 22); stalled at 0.49 mm.
  - Held out: body 2.9 mm (p99 0.64), keys 2.3, band edge 0.26, apex 0.063, stringer 0.009, ends 0.47.
  - The misses sit at x 114 to 131, y 17 to 18: the channel lips.
- **Why the lips cannot be creases in this layout.** The channels are two 0.8 cm grooves, up to 3 mm deep, 3 cm in from the rail, over x 70 to 150. They follow the outline. A panel iso is a fixed _y-fraction_ of the band edge's half width, so a lip is not an iso-line of the net, and no knot line, simple or multiple, can carry it. The refinement spent 22 bottom spans and still misses by 2.9 mm.
  - Lips as true edges need the panel's across parameter to be the distance in from the band edge (or the lips as their own patch boundaries).
  - That is a layout change. It also asks which parameter the channel feature is defined in, an intent question.
- G2 on the same knots adds at most 0.07 mm (bottom).

#### Funboard (the board whose STEP fit once ran 780 s)

- **The Shortboard's settings unchanged.** 2,320 controls per half (72 s spans × v spans 5, 6, 6, 6). Refinement 3.4 s, last solve 0.77 s, kernel evaluation 11 ms. Stalled at a data residual of 0.23 mm at x 41.6, y 0.
- **Held out (max / p99, mm):**
  - body 0.130 / 0.062;
  - keys 0.121 / 0.072;
  - band edge 0.090 / 0.057;
  - apex 0.049 / 0.024;
  - stringer 0.005 kernel → net, 0.098 net → kernel;
  - **ends 0.055 / 0.039**, better than the Shortboard's. Its pin tail is 1.2 cm thick, and `bandMin` is active on only 7 samples.
- **The body maximum** sits at x 30 to 42 on the bottom near the stringer, where the bottom panel's crease line (1.91 degrees at y ≈ 0) runs: again the kernel's own kink.
- **G2 on the same knots** costs at most 0.08 mm (near the bottom band edge 0.076). Held out at the band edge 0.14 and apex 0.058.
- **G1 seam curvature in the net**: 27 to 30 1/cm at the band edges in the body, against the kernel's 3.6 to 4.2.
- **No run took minutes.** The whole refinement and measurement took about a minute (**M**), against the 780 s (**D**) once taken by today's STEP fit.

#### Verdict (6b)

- **The funboard behaves like the Shortboard and better at its ends:** 2.3k per half for about 0.13 mm (body) and 0.06 mm (ends), with the kernel's panel creases again setting the body's maximum.
- **The swallow and the asymmetric board each break the layout at one designed feature, and each break is a layout decision for the owner:**
  - the notch needs its own patch;
  - channel lips need an across parameter in which they are iso-lines;
  - two different halves need a shared stringer parameter.
- None of these is a limit of the least-squares fit itself.
