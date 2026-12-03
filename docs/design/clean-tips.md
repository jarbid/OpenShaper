# The clean model's tips: why the net folds at the nose and the tail, and what fixes it

Prepared 2026-12-02 on branch `clean-tips`, from `3733272` of `clean-model` (the clean-model paper, `docs/design/clean-model.md`, and its probe). A measurement study. No production code, no file format and no editor step is changed.

Every number is marked **M** (measured here, by the command given in section 5), **D** (from a document) or **A** (assumed or argued). Lengths are in mm unless stated; the engine works in cm. `s` runs along the outline from the nose crossing (0) to the tail crossing (1); on the Shortboard, s 0.01 is 2.0 cm of outline.

> **Status: stages 1 and 2 written. Stage 2 is a negative at the nose: no cheap fix inside the one net removes the nose fold on the Shortboard; two clear the tail's panels; none clears the tuck's fold at the tail. The study stopped there, when the session restarted: stage 3 (tip caps) was measured but never written up; its measurements are copied into section 3 below, and the cap work continued, in a different layout, in `docs/design/clean-patches.md`, which is the place to read the result.**

## Summary for the shaper (one page)

_Never written: the study was stopped at the restart. Read the status line above, section 3 (what the fair caps cost) and `docs/design/clean-patches.md`._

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

## 2. The cheap fixes, tested (stage 2)

### In plain words

Every cheap fix keeps the paper's sheet (one net per half, every line exactly on the surface) and changes only how the panel's lines are laid out near a tip, or how the very last column is solved. **None of them removes the fold at the nose.** Two of them remove the panels' fold at the tail. **None removes the tuck's fold at the tail.**

The reason is now measured, not guessed. At a fold near the nose the column is **running backwards along itself** just before the band edge: its speed across turns negative between the last contour line and the band edge (M, below). That is not the plan corner the paper blamed (fix 1 takes the corner away and the fold stays), and not bad data. It is how a smooth curve behaves when it has to change speed suddenly: on the panel the column's points are packed into the panel's width, which shrinks to nothing at the tip, while on the rail they spread over the band, which does not shrink. Each line keeps the same place in the sheet along the whole board, so the column is asked to go from crawling to running at the band edge, and a curve that is smooth to second order cannot do that without first stepping back. The step back is a fixed fraction of the rail's size; once the panel is narrower than a few times that, the panel folds. The tuck at the tail folds the same way: there the tuck is half a millimetre wide and sits between the rail and the bottom panel, which are not.

Two facts about the Shortboard's own nose make it harder still:

- **The band at the nose equals the outline's radius of curvature.** The outline's tightest bend is 4.88 mm in radius, 4 mm from the tip; the band there is 4.86 mm (M). The band edge, which is the outline moved in by the band, is at the point where it would form a cusp. Today's kernel limits the band to the local feature size, which here is that radius; the clean model has no limit. Any construction that keeps the band edge as a line all the way to the tip inherits that near-cusp.
- **The stringer runs backwards right at the tip** (in the paper's rule): over the first 0.4 cm of outline (s 0.0001 to 0.0018) its x goes toward the nose by up to 0.015 mm, because the outline's control polygon has its third point 0.2 mm ahead of the tip (M).

### What was tried

| Name                     | What it changes                                                                                                                                                                                                                                                                                                                                                                                                                             | Why                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `paper`                  | nothing (the negative control)                                                                                                                                                                                                                                                                                                                                                                                                              |                                                                               |
| T1 `bezier 0.5`          | The paper's fix 1: each panel line on a curve that leaves the stringer square and arrives at the band edge along the rail's direction (a quadratic Bezier; its middle point is the band edge moved in along the normal by half the panel's width). In the body, where the normal is square to the stringer, this is exactly the paper's straight line at even spacing. At the tip the stringer now leaves the pole at a speed, not at zero. | Removes the plan corner; gives the pole a fan of directions                   |
| T2 `bezier 0.5+tipPoles` | T1, and the very first and last columns solved with zero slope and zero curvature across at the band and tuck edges, so their panels are exactly one point                                                                                                                                                                                                                                                                                  | Removes the tip column's 0.5 mm wander (fact 2 of stage 1, its cost accepted) |
| T3 `paper+tipPoles`      | The paper's rule with the tip columns held to one point                                                                                                                                                                                                                                                                                                                                                                                     | Separates the two causes                                                      |
| T4 `bezier 0.5 r1`, `r2` | No pole: the panel ends at the tip in a strip 5 or 10 mm wide in the stringer plane (the Bezier's middle point moved in by half of `sqrt(qy^2 + r^2)`, `r` 1 or 2 cm)                                                                                                                                                                                                                                                                       | Kind (b) of stage 1                                                           |
| `+edgeSpeed`             | Each column's speed at the band and tuck edges set to the panel's last chord                                                                                                                                                                                                                                                                                                                                                                | To stop the column having to change speed at the edge                         |
| denser lines             | Two more contour lines next to the band edge (fractions 0.975 and 0.99)                                                                                                                                                                                                                                                                                                                                                                     | Tests the mechanism: it should shorten the fold, not remove it                |

### What each measured

**Table 2.1: the fold test** (M, Shortboard, `TIPS_PART=folds`; 7 contour fractions unless stated; flips are pairs of neighbouring samples whose normals are more than 90 degrees apart, out of about 285,000 samples a range; stretches are in s, nose first).

| Construction                  | Deck panel                                   | Deck rail                                     | Tuck                                         | Bottom panel                             |
| ----------------------------- | -------------------------------------------- | --------------------------------------------- | -------------------------------------------- | ---------------------------------------- |
| paper                         | 1,602 flips; nose to 0.0398, tail from 0.987 | 131; tail from 0.986                          | 299; 0.929 to 1                              | 1,608; nose to 0.0340, tail from 0.984   |
| T3 paper+tipPoles             | 1,395; nose to 0.0398, tail from 0.987       | 210; **new: nose to 8.9e-4**, tail from 0.986 | 201; **new: nose at 8.9e-4**, 0.929 to 0.996 | 1,401; as paper                          |
| T1 bezier 0.5                 | 935; nose to 0.0350, tail from 0.9987        | 130; tail from 0.986                          | 304; 0.933 to 1                              | 1,096; nose to 0.0295, tail from 0.9975  |
| T2 bezier 0.5+tipPoles        | 365; nose to 0.0350, **tail clear**          | 209; nose to 8.9e-4, tail from 0.986          | 206; nose at 8.9e-4, 0.933 to 0.996          | 495; nose to 0.0295, tail from 0.9994    |
| T4 bezier 0.5 r1              | 183; nose to 0.0335, **tail clear**          | 130; tail from 0.986                          | 305; 0.933 to 1                              | 151; nose to 0.0282, **tail clear**      |
| T4 bezier 0.5 r2              | 186; nose 2e-5 to 0.0285, **tail clear**     | 131; tail from 0.986                          | 305; 0.933 to 1                              | 136; nose 2e-5 to 0.0220, **tail clear** |
| paper+edgeSpeed               | 23,025; everywhere                           | 2,251                                         | 579                                          | 21,078; everywhere                       |
| T1+edgeSpeed, T4 r1+edgeSpeed | about 23,500; everywhere                     | about 2,000                                   | about 480                                    | about 20,500; everywhere                 |
| paper, 9 fractions            | 1,726; nose to 0.0220, tail from 0.989       | 131; tail from 0.986                          | 286; 0.939 to 1                              | 1,753; nose to 0.0200, tail from 0.987   |
| T2, 9 fractions               | 369; nose to 0.0195                          | 209; nose to 8.9e-4, tail from 0.986          | 187; nose at 8.9e-4, 0.939 to 0.996          | 2,067; nose to 0.0178, tail from 0.994   |
| T4 r1, 9 fractions            | 233; nose to 0.0155, tail clear              | 132; tail from 0.986                          | 286; 0.939 to 1                              | 235; nose to 0.0145, tail clear          |

**Table 2.2: poles and the stringer** (M; pole spread: the largest angle between normals across the panel at eps from the tip, deck nose / deck tail / bottom nose / bottom tail, each at eps 1e-2, 1e-4, 1e-6; zero at a pole that has a tangent plane. For T4 there is no pole, and the number is how much the normal turns across the tip's strip).

| Construction           | Pole spread (deg)                                        | Stringer x running backwards                  | Controls per half | Build, cold (ms) |
| ---------------------- | -------------------------------------------------------- | --------------------------------------------- | ----------------: | ---------------: |
| paper                  | 180 180 180; 157 180 180; 180 180 180; 178 180 180       | 35 places, worst 0.015 mm, s 0.0001 to 0.0018 |             2,232 |               66 |
| T3 paper+tipPoles      | 180 180 180; 157 180 180; 180 180 180; 178 180 180       | as paper                                      |             2,232 |               43 |
| T1 bezier 0.5          | 169 179 179; 6.5 175 180; 154 178 179; 4.0 180 180       | none                                          |             2,232 |               39 |
| T2 bezier 0.5+tipPoles | 169 175 174; **6.5 19 19**; 154 173 173; **4.0 0.8 2.8** | none                                          |             2,232 |               39 |
| T4 bezier 0.5 r1       | 167 133 134; 7.2 7.3 7.4; 166 134 134; 3.2 0.9 0.0       | 50 places, worst 0.028 mm, s 0.0001 to 0.0026 |             2,232 |               10 |
| T4 bezier 0.5 r2       | 177 128 130; 7.3 3.6 3.6; 180 131 133; 5.5 1.1 0.1       | 67, worst 0.049 mm, same stretch              |             2,232 |               10 |
| T2, 9 fractions        | 21 76 81; 7.7 2.3 2.2; 91 180 180; 2.3 180 180           | none                                          |             2,520 |                  |

(The cold build times vary with what ran before in the same process; the paper's warm build of 5 ms, D, is unchanged by any of these rules, which only change closed formulas per column.)

**The mechanism, read off the surface** (M, `TIPS_PART=diag`, T2): at s 0.02 and 0.01 the fold sits between the 0.95 contour line and the band edge; there the column's derivative across, projected on its own chord, is -0.06 to -0.11 (it runs backwards), while along the board nothing reverses (the derivative along s turns by under 4 degrees over 1e-3 in s). Between the 0.9 and 0.95 lines it runs forwards (+0.036). In the tuck at s 0.94 the same: -0.006 to -0.11 along the chord, between the tuck's lines. The control net agrees: on the deck panel its rows next to the band edge are turned over in plan in every column from 2 to 13 (s up to 0.03), while the line points themselves are in order in every column but the first pair (`TIPS_PART=cells`).

### What it means

- **Kind (a), a true pole inside the one net, does not work at the nose**, with any of the rules tried. Moving the corner out of the columns (T1) and holding the tip column to a point (T2) each help (T2 has four times fewer flips than the paper on the deck and clears the deck's tail), but the fold's reach at the nose barely moves (0.040 to 0.035 in s, 8 to 7 cm of outline), because the cause is the speed change at the band edge, which neither touches. **Holding the tip column to a point has a measured cost**: the deck rail and the tuck then fold right at the nose tip (s below 9e-4), as fact 2 of stage 1 predicted: the tip column's rail leaves the band edge with zero slope and zero curvature, and the rail beside it folds.
- **Kind (b), no pole, does not work at the nose either** on this board: its stringer runs backwards near the tip (the stringer point set in from the band edge along the normal lands past the outline's centre of curvature, which at this nose is under 5 mm away), and the speed change at the band edge is still there.
- **At the tail both T2 and T4 clear the panels**, because the Shortboard's tail band is 1 mm, so the rail there is small against the panel. T4 (no pole) clears both panels; T2 clears the deck and leaves the bottom's last 0.06 % of s. T2's deck pole has a cone of 19 degrees (not G1); T4 has no pole at all.
- **Setting the edge speed per column** made the whole board fold: the columns swing far off between their lines (y up to 105 cm at s 0.5) while every line is still met to 6e-12 cm. The constraint is met (the band edge's speed equals the panel chord's) but the energy no longer holds the curve between the lines. I did not find why within the study; it is not a usable result and is recorded as tried.
- **More lines next to the band edge shorten the nose fold by half** (s 0.040 to 0.022 for the paper, 0.034 to 0.016 with T4) and do not remove it, as the mechanism predicts: the backward step is a fixed fraction of the rail's size at the band edge.
- **The tuck's fold at the tail is a body problem near the tail**, not a pole problem: it moves with the lines (0.929 to 0.939) and no tip rule touches it. It is the same speed change, between a half-millimetre tuck and its neighbours.

**The stop rule, stated.** In one net whose lines keep their place across the sheet along the whole board, a range that shrinks to nothing next to one that does not makes every column change speed sharply at their shared line, and a C2 column steps backwards there by a fixed fraction of the larger range. So no construction of this kind is fold-free where one range is much narrower than its neighbour: at a pole of the panels, and at a tuck of half a millimetre. That rules out every cheap fix of the panel's layout. What can work changes which ranges shrink together: either the tip is closed by its own patch (stage 3), or the whole section shrinks to the tip together, so that no range is narrow against its neighbour (stage 3 tests this first, inside the one net, since it is cheaper).

## 3. Stage 3 as left at the restart: faired caps inside the one net (measured, not written up)

**What was built.** `fairCap` (`test-support/clean-tips.ts`): the net's own columns near each tip (the nose's first 15 columns, the tail's last 8 to 27) are not built from the lines but determined by geom's fair solver (`prepareFairSolver`) between the body's end columns, the outline and holds on the stringer (12 holds), so no column of the cap carries the contour, band or tuck lines. Everything below was copied from the study's output files as left at the restart (`TIPS_PART=capcost`, `TIPS_PART=folds`); **the reviewer has not rerun it** (the cap's `0.05/0.92` entry, added by the patches study, was rerun and is in `clean-patches.md`).

```
COMPILE_STUDY=1 TIPS_PART=capcost TIPS_CAPV='cap s 0.05/0.78 holds 12' COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-tips.measure.test.ts
COMPILE_STUDY=1 TIPS_PART=folds TIPS_VARIANTS='["cap s 0.05/0.97 holds 12","cap s 0.05/0.78 holds 12","cap s 0.05/0.78 exact"]' COMPILE_OUT=<dir> ...
COMPILE_STUDY=1 TIPS_PART=folds TIPS_VARIANTS='["cap s 0.05/0.78 holds 12 pull 1e2","cap s 0.05/0.78 holds 12 pull 1e4","cap s 0.05/0.78 holds 12 pull 1e6"]' COMPILE_OUT=<dir> ...
```

**Table 3.1: what the faired caps give up** (M, Shortboard, caps `0.05 / 0.78`, 12 holds: the nose cap is 15 columns, 11.0 cm of outline; the tail cap 27 columns, 50.0 cm). The largest distance, inside the cap, of each design line from where it should be:

| Line                                    |                 Nose cap (mm) |                     Tail cap (mm) |
| --------------------------------------- | ----------------------------: | --------------------------------: |
| deck stringer                           |                         1.114 |                             2.809 |
| deck contour at 0.2                     |                         1.769 |                            13.850 |
| deck contour at 0.4                     |                         3.628 |                            25.012 |
| deck contour at 0.6                     |                         5.570 |                        **30.639** |
| deck contour at 0.7                     |                         6.539 |                            30.426 |
| deck contour at 0.8                     |                         7.479 |                            27.664 |
| deck contour at 0.9                     |                         8.389 |                            22.082 |
| deck contour at 0.95                    |                         8.838 |                            18.731 |
| deck band edge                          |                     **9.339** |                            14.410 |
| deck rail, conic at 0.25 / 0.5 / 0.75   |         5.631 / 3.017 / 2.266 |            10.453 / 7.269 / 6.736 |
| apex                                    |                         1.899 |                             6.310 |
| tuck, conic at 0.75 / 0.5 / 0.25        |         1.609 / 4.365 / 7.470 |            9.027 / 9.482 / 10.963 |
| tuck edge                               |                         9.824 |                            10.744 |
| bottom contour at 0.95 / 0.9 / 0.8      |         9.222 / 8.619 / 7.444 |          11.317 / 14.413 / 20.441 |
| bottom contour at 0.7 / 0.6 / 0.4 / 0.2 | 6.308 / 5.216 / 3.210 / 1.589 | 24.051 / 25.043 / 20.984 / 11.701 |
| bottom stringer                         |                         1.167 |                             2.795 |

The cap's solve: factor 297 ms, first solve 8 ms, re-solve 3.7 ms (median); 3,480 unknowns; 2,232 controls per half, as the paper's net. Its seams with the body, and every knot inside the caps, are G1 and G2 to rounding (7.9e-14 degrees, 4.2e-15 1/cm); across the mirror (the stringer, the nose and tail crossing columns) the normals agree exactly and the curvature jumps up to 0.12 1/cm at the nose crossing's column.

**Table 3.2: folds with faired caps** (M; flips are pairs of neighbouring samples whose normals are more than 90 degrees apart, by `foldScan`).

| Construction                                                        |                    Deck panel | Deck rail | Tuck                       | Bottom panel                                                                                                 |
| ------------------------------------------------------------------- | ----------------------------: | --------: | -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| caps 0.05 / 0.97, 12 holds (tail cap 8 columns)                     |                             0 |         4 | **117** (s 0.929 to 0.973) | 0                                                                                                            |
| caps 0.05 / 0.78, 12 holds (tail cap 27 columns)                    |                             0 |         0 | 0                          | 0 (235 plan-Jacobian samples at s above 0.9999: the tail's end wall, not a fold; the normals are consistent) |
| caps 0.05 / 0.78, exact (every outline and stringer control held)   | **72** (nose, s below 0.0018) |         0 | 0                          | **69** (nose, s below 0.0018)                                                                                |
| caps 0.05 / 0.78, 12 holds, **pulled toward the lines**, weight 1e2 |                        **53** |         0 | 7                          | **59**                                                                                                       |
| the same, weight 1e4                                                |                       **715** |         0 | 31                         | **686**                                                                                                      |
| the same, weight 1e6                                                |                     **1,622** |   **163** | 41                         | **1,561**                                                                                                    |

**Pole spread** (the largest angle between normals round each of the net's four tip poles, deck nose, deck tail, bottom nose, bottom tail, at 1e-6 of the pole): 3.3, 17.8, 2.7, 7.4 degrees for caps 0.05 / 0.97; 3.3, 14.8, 2.7, 5.3 for caps 0.05 / 0.78 with 12 holds; and 9, 180, 14, 180 degrees once the cap is pulled toward the lines at weight 1e2 (180 at every pole for 1e4 and 1e6): the net's pole turns inside out.

### What it means

- **Fair caps do not fold, if the tail cap is long enough (0.78: 50 cm of the tail), and they give up the lines**: up to 9.3 mm at the nose and 30.6 mm in the tail cap, where the contours are far from the shaper's.
- **A shorter tail cap leaves the tuck's fold** (0.97: 117 flips from s 0.929), as stage 2 found: the thin tuck is a body defect that only a cap swallowing it removes.
- **Pulling the cap back toward the lines brings the folds back**, at a weight of 1e2 already and by hundreds at 1e4 and 1e6. A cap that is fold-free and holds the lines is not found by this construction.
- **The net's poles stay**: the cap leaves each pole as a corner, and its normals spread 3 to 18 degrees at 1e-6 of it (not G1).

## 5. Method (rerunnable)

Code (study only, skipped unless `COMPILE_STUDY=1`): `packages/board2/src/study/clean-tips.measure.test.ts` and `test-support/clean-tips.ts` (the fold test, the plan rules), with small additions to the paper's probe: `clean-net.ts` (an optional panel placement rule `panelAt`, and an optional tip-column solve `tipPoles` with zero first and second derivatives at the band and tuck edges), `clean-curves.ts` (today's drops read at the same placement), `clean-probe.ts` (the two options passed through). With neither option the probe builds the paper's net exactly as before.

```
COMPILE_STUDY=1 TIPS_PART=readout COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-tips.measure.test.ts
COMPILE_STUDY=1 TIPS_PART=folds TIPS_VARIANTS='["paper"]' COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run src/study/clean-tips.measure.test.ts
COMPILE_STUDY=1 TIPS_PART=folds TIPS_VARIANTS='["paper","paper+tipPoles","bezier 0.5","bezier 0.5+tipPoles","bezier 0.5 r1","bezier 0.5 r2"]' COMPILE_OUT=<dir> ...   # Table 2.1, 2.2 (add CLEAN_GS='[0.2,0.4,0.6,0.7,0.8,0.9,0.95,0.975,0.99]' for 9 fractions)
COMPILE_STUDY=1 TIPS_PART=iso TIPS_S='[0.94,0.97]' TIPS_RANGE=2 COMPILE_OUT=<dir> ...   # one iso across a range: points and normals
COMPILE_STUDY=1 TIPS_PART=diag TIPS_VARIANT='bezier 0.5+tipPoles' TIPS_SV='[[0.02,17.3],[0.94,20.97]]' COMPILE_OUT=<dir> ...   # Su, Sv against the column's chord; outline radius at the tips
COMPILE_STUDY=1 TIPS_PART=cells TIPS_VARIANT=paper COMPILE_OUT=<dir> ...   # the deck panel's line points and control net, cell by cell, in plan
```

The board and net options are the clean probe's (`CLEAN_BOARD`, `CLEAN_GS`, `CLEAN_CONTOURS`, ...); this study defaults to the paper's probe board (contours as lines at the 7 fractions 0.2 to 0.95).
