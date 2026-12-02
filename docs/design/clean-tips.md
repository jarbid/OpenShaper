# The clean model's tips: why the net folds at the nose and the tail, and what fixes it

Prepared 2026-12-02 on branch `clean-tips`, from `3733272` of `clean-model` (the clean-model paper, `docs/design/clean-model.md`, and its probe). A measurement study. No production code, no file format and no editor step is changed.

Every number is marked **M** (measured here, by the command given in section 5), **D** (from a document) or **A** (assumed or argued). Lengths are in mm unless stated; the engine works in cm. `s` runs along the outline from the nose crossing (0) to the tail crossing (1); on the Shortboard, s 0.01 is 2.0 cm of outline.

> **Status: stage 1 (the geometry of a tip, and a fold test that sees every fold) is written. Stages 2 to 4 follow.**

## Summary for the shaper (one page)

_Written at the end; see the status line above for what is in._

## 1. What the surface should do at a tip (stage 1)

### In plain words

Picture the nose from above. The deck has two parts: the flat-ish **panel** between the stringer and the band edge, and the **rail** from the band edge over the apex. In the clean model each half of the board is one sheet of control points, laid in **columns**: each column runs across the board, from the deck stringer, over the panel to the band edge, down the rail to the apex, back under the tuck and across the bottom to the bottom stringer. In the body a column is a straight line across the board in plan.

At the nose the band edge comes round and meets the stringer, so the panel gets narrower and narrower and ends in a point. The board's **surface** there is perfectly smooth: a shaper's nose has a deck that runs into the nose and a rail that wraps round it. What goes wrong is only how the sheet's columns are laid over it.

Near the nose each column has a **corner in plan**: on the panel it runs straight across (along y, as the paper's rule puts the contour lines at the band edge's x), and at the band edge it turns to follow the rail, which runs along the outline's normal, toward the tip. On the Shortboard's pointed nose that corner is 34 to 40 degrees in every column within the first 2.5 cm of outline. Each column is one smooth curve (C2), and a smooth curve forced through points that turn a corner swings past it. Here it swings by about half a millimetre in plan. That would not matter in the body, where the panel is 20 cm wide. At the nose the panel is 3 to 8 mm wide, so half a millimetre is the panel's own size, and the sheet folds over itself.

Two more things go wrong right at the tip:

- **The very last column is not a point.** The sheet's last column at the nose should be the tip's profile in the stringer plane, with the whole panel shrunk to the one point where the band edge meets the stringer. But that column is still one smooth curve across: it sits at that point for the whole panel and then has to move off along the rail, and a smooth curve cannot stand still and then move without a wiggle. It wanders 0.5 mm off the point.
- **The stringer barely moves at the tip.** The paper's rule puts the stringer point at the band edge's x. At the tip the band edge moves straight across (along y), so its x hardly changes, and the stringer line starts from the tip at zero speed. Every contour line then leaves the tip in the same direction (along y), and the panel's shape at the tip is set by second-order wiggles. The surface's tilt there is not defined at all.

The tail of the Shortboard is a different shape: a squash-like tail whose edge runs nearly straight across the board (within 7 degrees of square for the first 3 cm out from the stringer), then a corner. Along that straight edge the outline's normal points straight along the board, so any rule that finds the panel's stringer point by running the normal to the stringer divides by zero there.

And one fold the paper's scan could not see, because it read only the panels: **the tuck folds over the last 14 cm of the tail** (s 0.929 to 1), where the tuck is about 1 mm wide and the tuck's lines are packed into that millimetre while keeping their spacing in the sheet. The column bends back on itself in height by 0.17 mm there (M). This is not a pole problem; it is the "overshoot across" risk the paper named, made real.

### The numbers (M, Shortboard, the probe's board: `K` from the outline, 72 columns; contours as lines at 7 fractions)

**Table 1.1: the columns near each tip** (`TIPS_PART=readout`). `-n from +y` is the angle between the panel's direction in plan (along y) and the rail's (along the outline's inward normal reversed): the corner the column turns at the band edge. The last column is the x of the column's own curve over the deck panel, against the band edge's x, which every panel line has.

| Column | Greville s | Outline O (x, y) cm | Corner at the band edge (deg) | Band (cm) | Band edge q (x, y) cm | Column x - q.x over the panel: min / max (mm) |
| -----: | ---------: | ------------------- | ----------------------------: | --------: | --------------------- | --------------------------------------------- |
|      0 |     0.0000 | (187.96, 0.00)      |                          90.0 |      0.50 | (187.46, 0.00)        | -0.45 / 0.13                                  |
|      1 |     0.0006 | (187.96, 0.11)      |                          90.0 |      0.50 | (187.46, 0.11)        | -0.45 / 0.13                                  |
|      2 |     0.0018 | (187.98, 0.39)      |                          68.5 |      0.48 | (187.54, 0.21)        | -0.40 / 0.11                                  |
|      3 |     0.0037 | (187.73, 0.69)      |                          40.6 |      0.50 | (187.40, 0.31)        | -0.29 / 0.08                                  |
|      4 |     0.0057 | (187.39, 0.90)      |                          34.0 |      0.68 | (187.01, 0.34)        | -0.34 / 0.10                                  |
|      5 |     0.0077 | (187.07, 1.14)      |                          35.4 |      0.87 | (186.56, 0.43)        | -0.45 / 0.13                                  |
|      6 |     0.0097 | (186.73, 1.36)      |                          34.3 |      0.94 | (186.20, 0.58)        | -0.48 / 0.14                                  |
|      7 |     0.0117 | (186.41, 1.59)      |                          34.4 |      0.99 | (185.85, 0.77)        | -0.50 / 0.14                                  |
|     68 |     0.9867 | (0.06, 2.67)        |                          84.5 |      0.10 | (0.16, 2.66)          | -0.02 / 0.07                                  |
|     69 |     0.9928 | (0.00, 1.45)        |                          88.5 |      0.10 | (0.10, 1.45)          | -0.02 / 0.07                                  |
|     70 |     0.9977 | (0.00, 0.46)        |                          90.0 |      0.10 | (0.10, 0.46)          | -0.02 / 0.07                                  |
|     71 |     1.0000 | (0.00, 0.00)        |                          90.0 |      0.10 | (0.10, 0.00)          | -0.02 / 0.07                                  |

(Columns 0 and 1 use the tip's own direction by the paper's rule 1, so their "corner" is the full 90 degrees, but their panels are 0 and 1.1 mm wide.)

**Table 1.2: the outline near each tip** (the outline curve's tangent, from the crossing direction).

| From the tip (cm of outline) | Nose: O (x, y) cm; tangent from +y (deg) | Tail: O (x, y) cm; tangent from -y (deg) |
| ---------------------------: | ---------------------------------------- | ---------------------------------------- |
|                            0 | (187.96, 0.00); 0.0                      | (0.00, 0.00); 0.0                        |
|                          0.5 | (187.88, 0.49); 31.6                     | (0.00, 0.50); 0.3                        |
|                            1 | (187.52, 0.82); 56.4                     | (0.01, 1.00); 0.8                        |
|                            2 | (186.69, 1.39); 55.5                     | (0.03, 2.00); 2.8                        |
|                            3 | (185.87, 1.95); 56.2                     | (0.12, 3.00); 7.1                        |
|                            4 | (185.03, 2.50); 56.9                     | (0.31, 3.98); 16.0                       |
|                            5 | (184.19, 3.04); 57.6                     | (0.69, 4.90); 30.0                       |
|                           10 | (179.89, 5.59); 61.0                     | (4.45, 8.15); 56.4                       |
|                           20 | (170.91, 9.98); 66.7                     | (13.33, 12.71); 67.6                     |

The nose is a point rounded to about 1 cm radius (it turns 56 degrees in its first centimetre), then nearly straight at 55 to 60 degrees. The tail is squash-like: square for 3 cm, then a corner of about 3 cm radius.

**The tip columns' panels** (the s = 0 and s = 1 edges over the panel range, which should be one point): the deck strays **0.50 mm** from the pole point at the nose and 0.08 mm at the tail; the bottom 0.51 and 0.14 mm.

**Heights at the nose** (today's kernel): the deck along the stringer, 1 cm behind the nose pole, rises toward the nose at dz/dx = 0.494; the deck's edge slope law at the tip is 0.535. Today's tip is nearly one plane in the stringer plane (the stringer's slope and the rail foot's slope agree within 0.04), which matters for the pole conditions below. At the tail: -0.036 and 0.032.

### The fold test (a new one: the paper's scan misses folds)

The paper's scan counted the iso-curves on which a panel's normal turns over. It misses three kinds of fold: those nearer a tip than its first iso (s 5e-4, about 1 mm of outline), a whole iso turned over (no sign change along it), and any fold outside the two panels. OpenCascade's validity check sees none of them (D, the paper section 9).

The study's fold test (`clean-tips.ts`, `foldScan`) reads the net on a grid of s that is uniform (2,000 steps) **plus 120 steps on a geometric run from 1e-7 to 0.1 toward each tip** (so a fold a micrometre from a tip is seen), and 121 points across each of the four ranges (deck panel, deck rail, tuck, bottom panel). It counts:

- **normal flips**: two neighbouring samples (along or across) whose oriented normals (`Su x Sv`) point more than 90 degrees apart. A fold is a line where the parametrisation turns over; the oriented normal reverses across it, so a grid that straddles it shows a flip. This works on every range, the rail included.
- **plan Jacobian of the wrong sign** on the two panels, which are height fields over the plan: `det(Su_xy, Sv_xy)` must keep one sign (negative on the deck, positive on the bottom, as the net is oriented).
- the paper's count (isos with a mixed sign of the normal's z part) beside them, for comparison.

**Negative control** (M, the paper's net, `TIPS_PART=folds TIPS_VARIANTS='["paper"]'`): the test finds the known folds and more.

| Range        | Plan Jacobian wrong (samples, of 285,670) | Normal flips | Paper's count (isos) | Stretches of s with a finding                            |
| ------------ | ----------------------------------------: | -----------: | -------------------: | -------------------------------------------------------- |
| deck panel   |                                    11,934 |        1,602 |                  317 | 1e-7 to 0.0398 (8.0 cm of outline); 0.987 to 1           |
| deck rail    |                                         - |          131 |                    - | 0.986 to 1                                               |
| tuck         |                                         - |          299 |                    - | 0.929 to 1 (four stretches): **a fold the paper missed** |
| bottom panel |                                    12,108 |        1,608 |                  312 | 1e-7 to 0.0340; 0.984 to 1                               |

Pole spread (largest angle between normals across the panel, at eps from the tip): 180 / 180 / 180 degrees at eps 1e-2 / 1e-4 / 1e-6 for the deck at the nose; 157 / 180 / 180 at the tail; the bottom alike. The deck stringer's x runs backwards 35 times along s (worst 0.015 mm): the stringer line itself is not monotone (M).

### What a fold-free tip has to satisfy

Four facts, each settled before testing a fix:

1. **A column must not turn a corner its cubic has to overshoot** (the panel's direction meeting the rail's at the band edge), or the overshoot must be small against the panel's own width. At the nose that width falls to zero, so in the end the corner itself has to go.
2. **A true pole costs something in one C2 sheet (A, by algebra; checked in stage 2).** If the tip column is exactly one point over the whole panel range, and the sheet is C2 across the band edge (a simple knot), then just past the band edge the column has zero slope and zero curvature across: the tip column's rail leaves the band edge like `(v - v_be)^3`, so that point of the tip is degenerate too. The only other way is a repeated knot at the band edge, and since every knot line runs the whole length of the board, that would make the band edge a crease everywhere. So "a pole inside the one net" means a degenerate point at the band edge's tip as well; the question is whether the surface is still unfolded and smooth there.
3. **At a true pole, the panel's lines must leave the tip in different directions, all in one plane, turning steadily** from the stringer's direction (toward the tail) to the band edge's (across). That is the condition for the surface's tilt to be defined at the pole (G1) and for it not to fold at first order. The paper's rule fails it: every line leaves along y and the stringer at zero speed. For a rule in which the stringer leaves the pole at speed `mu h` along -x while the band edge leaves at speed `h` along y (fix 1 below), the plane condition is three relations between the tip slopes of the laws: the band edge's height is flat (`zqd' = 0`, already so), the deck stringer's slope `zd' = -mu h sigD` (the stringer continues the rail foot's slope through the tip), and each contour's drop has slope `zd' g^2`. Today's data nearly meets the second already (0.494 against 0.535, above).
4. **The stringer's x must fall steadily from nose to tail**, or the stringer folds. At a square tail (normal along x) a stringer point that moves with the normal runs backwards through the corner unless its offset is kept small there.

The geometry allows three kinds of tip:

- **(a) a true pole**, with the columns rearranged so fact 3 holds and the cost of fact 2 accepted. The paper's fix 1 is one; the tip columns held to one point is the other half.
- **(b) no pole**: the panel ends at the tip not in a point but in a short strip of the stringer plane, so the tip column is the tip's whole profile from a stringer point some way behind the band edge's crossing, over the panel and the rail. There is then no collapsed edge at all. The cost moves to the corner where the stringer edge meets the tip edge: both are mirror edges, so both of the sheet's tangents must vanish there (it maps a square corner onto a straight edge, like `z^2`), and the plane condition becomes a second-order one. This is new; the paper did not consider it.
- **(c) a separate tip patch** (the paper's fix 3, the owner's "fillet corners"): the panels stop short and a cap closes the tip.

**Stage 2 tests**, cheapest first, all keeping every line exactly on the surface: (T1) fix 1 as a quadratic plan path with a pole; (T2) T1 with the tip columns held to one point; (T3) the paper's rule with the tip columns held to one point (to separate the two causes); (T4) no pole, kind (b). The paper's fix 2 (plan by control points) gives up the apex line being the outline exactly, which is the model's headline property; it is argued in stage 2 rather than built unless the others fail. The tuck's fold at the tail is a separate mechanism and is tested separately.

## 5. Method (rerunnable)

Code (study only, skipped unless `COMPILE_STUDY=1`): `packages/board2/src/study/clean-tips.measure.test.ts` and `test-support/clean-tips.ts` (the fold test, the plan rules), with small additions to the paper's probe: `clean-net.ts` (an optional panel placement rule `panelAt`, and an optional tip-column solve `tipPoles` with zero first and second derivatives at the band and tuck edges), `clean-curves.ts` (today's drops read at the same placement), `clean-probe.ts` (the two options passed through). With neither option the probe builds the paper's net exactly as before.

```
COMPILE_STUDY=1 TIPS_PART=readout COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-tips.measure.test.ts
COMPILE_STUDY=1 TIPS_PART=folds TIPS_VARIANTS='["paper"]' COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-tips.measure.test.ts
COMPILE_STUDY=1 TIPS_PART=iso TIPS_S='[0.94,0.97]' TIPS_RANGE=2 COMPILE_OUT=<dir> ...   # one iso across a range: points and normals
```

The board and net options are the clean probe's (`CLEAN_BOARD`, `CLEAN_GS`, `CLEAN_CONTOURS`, ...); this study defaults to the paper's probe board (contours as lines at the 7 fractions 0.2 to 0.95).
