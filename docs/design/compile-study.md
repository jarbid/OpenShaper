# The compile study, part 1: can the surface be built exactly from the intent?

Branch `compile-study`, from `experiment/nurbs-overhaul` at `b231a8f`. This run covers stages 1 and 2 of the brief (the rail strip; the panels on the Shortboard). Stages 3 to 5 (tips and notch, the other boards and STEP, the paper on fields) were not started. It answers the question `docs/design/one-model-plan.md` section 4 puts to "Way 1": can one exact NURBS B-rep be built by construction from the board document, with nothing fitted?

Every number is marked **M** (measured here, by the commands given), **D** (taken from a document) or **A** (assumed). Lengths are in mm unless stated; the engine works in cm.

## Summary

_Stage 2 is written below stage 1; this summary is completed when stage 2 is._

**Stage 1 (the rail strip).** As the kernel builds it, the strip is **not** a rational B-spline along the loop. Across, at each of its 716 to 1,063 loop samples, it is an exact rational quadratic (a conic). Along, it exists only at those samples, with the view mesh linear between them. Its control polygon depends on the laws through six things that are not rational: the loop's unit normal, the panel read at an offset plan point (an inverse of a parametric panel), the soft minimum and Gaussian smoothing of the local feature size, three clamps (`bandMin`, `bandHard`, `edgeShort`/`wallMin`), `tan` of an angle, and the relief's quintic fade. The nearest strip that is exact by construction is the same conic built in the board's section plane x = const, standing on the panel's band-edge iso-curve. Its weights are `(1−ρ, ρ, 1−ρ)` times the panels' cross-derivatives, which makes the tangent shoulder and the apex rational with no change of shape.

How far that strip is from today's (M, nine boards, body without the outer 5 cm):

- **Band and tuck read square to the outline** (not polynomial, a diagnostic): 0.02 to 0.09 mm in both directions, at the reference's own resolution (0.05 to 0.07 mm).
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
