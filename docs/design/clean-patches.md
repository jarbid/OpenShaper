# One surface per element: a layout for the clean model, and what it costs

Prepared 2026-12-03 on branch `clean-patches`, from `5004ffa` of `clean-tips` (the clean-model paper, `docs/design/clean-model.md`, and the tips study, `docs/design/clean-tips.md`). A paper with one bounded probe on the Shortboard. No production code, no file format and no editor step is changed.

Every number is marked **M** (measured here, by the command given in the method section), **D** (from a document) or **A** (assumed or argued). Lengths are in mm unless stated; the engine works in cm.

> **Status: stages 1 (the layout) and 2 (the construction rules) written; stage 3 (the probe) next.**

## Summary for the shaper (one page)

_Written at the end._

## 1. The layout (stage 1)

### In plain words

The board is cut into the pieces a shaper names: the **deck** (one sheet, rail to rail), the **bottom** (one sheet, rail to rail), on each side the **deck rail** (band edge down to the apex) and the **tuck** (apex down to the tuck edge), and two **caps** that close the ends: the nose cap over the tip, and the tail cap over the tail's corners and its edge. Each cap is one sheet built in one go, cut along the outline into an upper and a lower face, so **the outline is an edge of the solid all the way round the board**. Every piece is one smooth sheet of its own, a full rectangle of control points, with no trim curve. The rail's zones, blends and keys are stretches of the deck rail and tuck sheets, cut out exactly where the sheet already has a knot, so they cost nothing.

The pieces meet along curves the shaper knows: the **band edges**, the **apex** (which is the outline, exactly), the **tuck edges**, and the two cap seams across the board. Where pieces meet, they are joined so the surface is curvature-continuous (G2), except at the **eight corners of the caps**, where three pieces meet. Those eight points are where the difficulty of this layout lives (below): a closed board covered by four-sided sheets with no point collapsed must have at least eight such places, the same way a box has eight corners.

```
 PLAN, deck side (nose right)                                       SECTION (body), plus side

   x=0                                         x_n   x_tip             deck stringer (interior line, crown is smooth)
    |<- tail cap ->|<------------- body ------------>|<- nose cap ->|        |
    +--------------*=================================*----------+   ......DECK.......*  band edge  (seam, G2)
    |  corners,    |  DECK RAIL+  (zones, blends:    | \          \           (one)       \
    |  tail edge   |  stretches cut at knots)        |  \ NOSE     \                     DECK RAIL+ (one per side)
    |  (one sheet) *---------------------------------*   \  CAP      \                      \
    |              |                                 |    | (one    )|                       * apex = outline (seam, G2)
    |  TAIL CAP    |  DECK  (one sheet, full width,  |    |  sheet) )|                      /
    |              |  no seam at the stringer)       |    /         /                  TUCK+ (one per side)
    |              *---------------------------------*   /         /                    /
    |              |  DECK RAIL-                     |  /         /        tuck edge  *  (seam, G2)
    +--------------*=================================*----------+   .....BOTTOM...../
                                                                            (one, full width)
   *  a corner where three sheets meet (valence 3): band+, band-, tuck+, tuck- at each cap seam = 8
   == the band edges (deck | deck rail); the apex and tuck edges lie below, on the rail
```

| Element (one sheet each) | Its four edges                                         | Along (u)                                     | Across (v)                                      | Editor (tap)                                               |
| ------------------------ | ------------------------------------------------------ | --------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------- |
| Deck                     | band edge +, band edge -, nose-cap seam, tail-cap seam | body stretch of `s`, the body's knots         | band edge - to band edge + through the stringer | Deck, nearest station                                      |
| Bottom                   | tuck edge +, tuck edge -, the two cap seams            | as the deck                                   | tuck edge - to tuck edge +                      | Bottom, the contour under the tap                          |
| Deck rail (per side)     | band edge, apex, the two cap seams                     | as the deck                                   | band edge to apex                               | Rails, the zone or blend whose stretch holds the tap       |
| Tuck (per side)          | apex, tuck edge, the two cap seams                     | as the deck                                   | apex to tuck edge                               | Rails, as above                                            |
| Nose cap                 | deck end, rail end +, bottom end, rail end -           | round the tip: rail end + to rail end -       | deck end to bottom end, over the tip            | Outline (the nose-half corner rule: the cap's own stretch) |
| Tail cap                 | as the nose cap                                        | round the tail: corner +, tail edge, corner - | as the nose cap                                 | Tail; the corner whose stretch of `u` holds the tap        |

### The rule that forces eight special points (why no layout has "four meet everywhere")

Cover a closed surface shaped like a ball (a board is one) with four-sided sheets. At a point where `c` sheet corners meet (a straight side passing through counts as no corner, so a T-junction is neutral), count `4 - c`. **For any such covering the counts add up to 8** (Euler's formula: `V - E + F = 2` with every face four-cornered; A, by algebra, checked on a box: 8 corners of 3, and on the paper's net: two halves glued round their whole edge, whose four corners are straight, 2 sheets each). So a board cannot be covered by four-sided sheets that meet four at every corner. Something has to give at eight "quarter turns":

- **a collapsed edge (a pole)**: the clean-model paper's net, where the deck and bottom panels shrink to a point at each tip. The tips study measured that these fold on the Shortboard (D: the paper's net folds within 8 cm of outline at the nose; no cheap fix removes it);
- **a flattened corner** (two sheets each with a straight 180 degree corner): the tips study's faired caps. They do not fold, but only because they let go of the design lines: 9.3 mm off the band edge in the nose cap and up to 30.6 mm off the contours in a 50 cm tail cap; and they are not G1 at the corner: the normal spreads by 3 to 18 degrees at 1e-6 from it (D, `tips-capcost.md` and Table f12/f13 of the tips study's notes);
- **corners where three sheets meet**, eight of them, like a box: this layout.

### Where the difficulty moves: the three-sheet corners

Two sheets join smoothly by **ties**: the control rows next to a seam on one side are set from the rows on the other side, so the two sheets share the seam curve, its tangent plane and its curvature across. A tie that is exact for every point of the seam, with cubic sheets, must use **one constant ratio of the two sides' speeds across** along the whole seam, and no sideways shear (A, by algebra: the cross derivative of one side must equal a multiple of the other's, and a product of two splines is not a cubic spline unless one factor is constant).

At a corner where three sheets meet, those exact ties are impossible: each tie makes the corner direction of one sheet parallel to the corner direction of its neighbour across the seam, and around three sheets that makes all three seam directions parallel (A, by algebra; worked in section 2). So **no layout with three-sheet corners has all its seams G2, or even G1, by exact ties.** At each such corner either:

- the seam ties are given up within a span or two of the corner and the surface is smooth there only to some measured angle (this probe), or
- a local construction is added: extra knots near the corner and ties whose ratio and shear vary along the seam. Published constructions reach G1 with cubic sheets that way; curvature continuity (G2) around a three-sheet corner needs sheets of higher degree than cubic (D, the literature on surfaces round extraordinary points; A for this board). `geom` has neither.

So the layout's trade, stated before any measurement: **the one net had two collapsed edges at each tip that fold; this layout has eight corners that cannot be G2 by construction.** What it buys is below.

### Where the knots sit: does the body really shed the fine detail? (measured first)

A seam is one curve shared by both sides, so its knots are in both sheets. The deck's edge is the band edge, which is the outline moved in by the band; so the deck carries every knot the band edge has, along its whole length. The saving the owner expects ("one surface trying to do too much") exists only if the fine detail sits where a cap can take it. Measured on the Shortboard (M, `PATCH_PART=knots`, Table 1.1):

**Table 1.1: knots along the board, and what each curve needs by itself** (each curve refitted alone on the stretch, ends free, at its budget: 0.05 mm for lengths, 1e-3 for the dimensionless laws).

| Curve                               | Nose cap (s 0 to 0.05) | Body (s 0.05 to 0.95) | Tail cap (s 0.95 to 1) | The paper's `K` |
| ----------------------------------- | ---------------------: | --------------------: | ---------------------: | --------------: |
| `K` itself (interior knots)         |                     12 |                    46 |                     10 | 68 (72 columns) |
| outline, by itself (controls)       |                     16 |                **17** |                     11 |              72 |
| band edge line (3D), by itself      |                     17 |                **28** |                     14 |              72 |
| tuck edge line (3D), by itself      |                     18 |                    22 |                     11 |              72 |
| deck drops (7 lines), by themselves |                 4 to 6 |               7 to 22 |                 4 to 7 |              72 |
| bottom rises (7 lines)              |                      4 |               4 to 11 |                      4 |              72 |
| rail laws (band, tuck, rho, apex)   |                4 to 14 |              10 to 20 |                 4 to 8 |              72 |
| edge heights, stringer heights      |                     12 |              11 to 25 |                 4 to 5 |              72 |
| **edge slopes** (deck, bottom)      |               19 to 20 |            **46, 77** |                     11 |              72 |

What it says:

- **Most of `K`'s knots are not the tips'.** The body holds 46 of the 68 interior knots, and the outline needs only 17 controls there by itself. The paper's `K` came from one adaptive fit of the whole outline, which refines everywhere while it chases the tip. With a `K` built region by region, the paper's own net would need about 44 columns from the outline (nose 16, body 17, tail 11) or about 55 if `K` must also carry the band edge (body 28), against 72 (A, from the own counts). **That saving is available to the one net too; it is not a gain of per-element sheets.**
- **The deck inherits the band edge**, which needs 28 controls in the body by itself (the outline's 17 and the band law's own detail). The deck's own lines need at most 22. So the deck would have about 28 columns, not the "about 20 spans" stage 6 found for the deck by itself (D): the shared band edge sets it, as predicted.
- **The edge slopes are the expensive laws** (46 and 77 controls in the body, at 1e-3): they carry today's sample-by-sample kinks (the paper, Table 9.1: they missed their budget on `K` too). They live on the band and tuck edges, so whichever sheet carries those edges carries their knots, or misses the budget, in either model.

So in the body both models need the same columns along: about 28, set by the band edge (A, from the own counts; a knot of the one net is a column only at its own `s`, so the tip's knots never reached the body's columns either, they only added columns near the tip). The difference between the models along the board is in the ends, not the body. The probe builds on the paper's `K` (so the import fits are the paper's, unchanged) and reports the count as built and with a per-region `K`.

### What carries over from the paper, and what changes

| Paper's rule (section 2 of `clean-model.md`)                                                 | Here                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Design curves on one knot vector `K` (outline, laws, contours)                               | **Carries.** The import fits are the paper's; `K`'s knots inside each cap belong to that cap only, so the body does not carry the tip's knots                                                                                          |
| Rules 1 to 4: the outline's normal, band and tuck edges, panel lines, the rail's conic lines | **Carry** in the body unchanged, for every element                                                                                                                                                                                     |
| Rule 5: each column the smoothest cubic through its line points                              | **Changes**: each element's column is its own cubic (its own knots across, its own range), and the pieces of one column are tied at the band edge, apex and tuck edge                                                                  |
| One frozen `v` per line across the half                                                      | **Changes**: each element has its own `v` in [0, 1]; the ratio of speeds across a seam is a per-seam constant (exact) or a per-column number (G2 only to a measured tolerance), section 2                                              |
| The stringer: mirror seam, tangent along y                                                   | **Goes**: the deck and the bottom are one sheet each across the stringer, so the crown is smooth there with nothing to check; a vee is a repeated knot at the stringer line of the bottom (a designed crease)                          |
| The tips: the panels collapse to a point (a pole)                                            | **Goes**: two caps, each one sheet, faired by `geom` between its four seams, keeping the outline as its apex line exactly and the sheet vertical there; the stringer's heights held at stations; every other line ends at the cap seam |

### The decisions, and what was rejected

- **Full-width deck and bottom, not halves.** No stringer seam to hold (the paper held it by a tangent condition and a mirror); a crown is smooth across the stringer by construction; a vee is a designed crease (a repeated knot) where the paper needed a dropped condition; an asymmetric board has one deck whose two edges are its two band edges. Cost: an asymmetric board's two outlines share the deck's knots along (the paper's one `K` for both halves, unchanged).
- **The rail in two sheets across per side, split at the apex.** The apex is the outline exactly, so the outline becomes a real edge of the solid (in STEP and in the editor). With exact ties, one sheet or two across is the same surface (the ratio of speeds at the apex is then a constant either way, section 2); with per-column ratios, the split lets the tuck run at its own speed, which is the tips study's tuck fold (the tuck about 1 mm wide over the last 14 cm). Rejected: deck rail and tuck as one sheet (no gain, and the outline only an iso-line), and the band-edge-to-tuck-edge rail as part of the deck or bottom (that is the one net again).
- **Along, the rail is one sheet per side from cap to cap**, its zones and blends cut out at its own knots (exactly, no tie: a cut by knot insertion leaves the two sides one surface). The deck's edge meets those cuts as T-junctions (neutral). Rejected: a sheet per zone with ties between (ties where none are needed).
- **The tips and the tail's corners close by caps, not poles.** The nose cap starts where the outline's knots start to crowd (s 0.05, 11 cm of outline from the tip on the Shortboard); the tail cap holds both tail corners and the tail edge (from s 0.95, x 4.5 cm on the Shortboard). The caps hold the outline's fine knots, so the body does not. Rejected: corner sheets of their own at the tail (each corner would bring two more three-sheet corners and its fine knots would reach the deck through the band edge it shares), and poles (the tips study).
- **The swallow's notch** goes inside the tail cap: the cap's apex line is the outline from the cap seam round the wing, along the notch wall to the crotch, and its mirror. The cap is faired, not built from lines, so the band edge turning back along the notch wall (what folded the paper's columns) does not arise; whether one faired sheet can wrap a wing without folding is not known (argued only, stage 5).
- **Channel lips** are lines of the bottom sheet placed from the outline (the paper's rule), each a knot line across; a lip's crease is a repeated knot. The channels can be cut out of the bottom at those knots as faces, at no cost. Not built.
- **Asymmetric boards** keep the same eight elements; the caps lose their mirror condition; the deck and bottom carry both outlines' knots along. Not built.

### The cap seams and corners, one by one

| Point or seam                                           | Sheets         | How it is met                                                                                                                                                                      |
| ------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Band edge, apex, tuck edge (body)                       | 2              | Ties, per column of the body (section 2): exact G2 with a constant speed ratio, or a per-column ratio (G2 to a measured tolerance)                                                 |
| Zone and blend ends on the rail; their T-junctions      | 2 (and 3 at T) | Cut by knot insertion: one surface, C2 (G2 and more) by construction                                                                                                               |
| The deck and the bottom across the stringer             | 1              | Interior of one sheet: C2                                                                                                                                                          |
| Cap seams (deck end, rail ends, bottom end)             | 2              | Ties: the cap's first three rows set from the body's last three, a constant ratio, exact G2, except within the corner blocks                                                       |
| Apex at a cap seam                                      | 4              | The cap is cut at its own apex line (the outline round the tip) into an upper and a lower face, tied there like the body's apex, so four faces meet: regular, held by the ties     |
| **Band +, band -, tuck +, tuck - at each cap seam (8)** | **3**          | **No exact tie (above). The probe frees the cap's 3 x 3 corner block of control points from the ties and fairs it, then measures the normal and curvature spread round the point** |
| The tip, inside the cap                                 | 2              | On the cap's apex line (upper and lower faces): no pole                                                                                                                            |
| The stringer inside the caps                            | 1              | Interior of one sheet, mirror-symmetric by construction (each control point and its mirror)                                                                                        |

## 2. The construction rules (stage 2)

Written to `.claude/CLAUDE.md`'s "Changing kernel math". The probe's code is `packages/board2/src/study/test-support/clean-patches.ts`.

### In one paragraph, for the owner to say back

The body (between the two caps) is built one control column at a time, as in the paper, from the same lines: the paper's rules 1 to 4 give each column's points on the stringer, the contour lines, the band edge, the rail's conic lines, the apex, the tuck's lines, the tuck edge and the bottom's lines. The column is then not one cubic but four, one per element (deck from band edge to band edge, deck rail, tuck, bottom from tuck edge to tuck edge), each with its own knots across, each the smoothest that passes through its own lines; where two of them meet, the second starts in the direction the first ends in, at a fixed multiple of its speed, and with the matching curvature. Because the same rule is applied to every column, and the rule is linear, every line lies on its element exactly, and two neighbouring elements share their edge, their tangent plane and their curvature across it, along the whole board. The caps are then made last, each in one go: a sheet over the tip that starts from the body's end with the same edge, tangent plane and curvature, keeps the outline as its edge round the tip and stands vertical there, and is otherwise the smoothest sheet that does so. At the eight cap corners where three sheets meet, no such rule can hold (section 1); there the cap is left free over a few control points and the probe measures what that costs.

### Formulation

**The design curves** are the paper's, unchanged: the outline `O(s)` and the laws on the shared knot vector `K` (fitted once at import; section 5 of the paper). `s` runs along the outline from the nose crossing (0) to the tail crossing (1). The caps cover `s < s_n` and `s > s_t` (on the Shortboard 0.05 and 0.95).

**The body: one chain per column.** For control column `i` of `K`, the paper's rules 1 to 4 give the line points `L_i,l` (plus side). The column is a cubic curve `c_i(v)`, `v` in [0, 4], made of four pieces with a triple knot at each seam:

| Piece (element)    | `v`    | Lines it passes through, at their `v`                                                         | Conditions                                                  |
| ------------------ | ------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| deck, full width   | [0, 1] | band edge - (0), deck lines at `0.5 - g/2` and `0.5 + g/2`, stringer (0.5), band edge + (1)   | mirror-symmetric in y (each control point and its mirror)   |
| deck rail (+)      | [1, 2] | band edge (1), the conic's lines at `1 + t`, apex (2)                                         | vertical at the apex (no plan part of the derivative there) |
| tuck (+)           | [2, 3] | apex (2), the tuck conic's lines at `3 - t`, tuck edge (3)                                    |                                                             |
| bottom, full width | [3, 4] | tuck edge + (3), bottom lines at `3.5 - g/2` and `3.5 + g/2`, stringer (3.5), tuck edge - (4) | mirror-symmetric in y                                       |

Knots across: a knot at every line; a spare knot in each piece's first and last span (the paper's reason: so the conditions at a seam leave the energy freedom to settle); the seams triple. Every piece has its own range of `v`, so its speed across is its own.

**The tie at a seam** (band edge, apex, tuck edge), at the seam's `v = v_k`, with the one-sided derivatives of the column:

`c'(v_k+) = λ c'(v_k-)`, `c''(v_k+) = λ² c''(v_k-)`

Each is three linear rows on the column's control points (geom's raw constraints, the one-sided basis derivatives at the knot as coefficients). Position is shared by the triple knot. `λ` is the ratio of the two pieces' speeds. Rows of this form give the right piece the left one's tangent direction and its curvature vector (`κ = c'' x c' / |c'|³` is unchanged when `c'` scales by `λ` and `c''` by `λ²`).

The column is then **the cubic of least bending energy `∫ |c''|² dv`** (parametric, per piece's own `v`) that meets its lines, its ties, its vertical apex and its mirror conditions. As in the paper, the solve is geom's fair solver (`prepareFairSolver`, `solveFairInto`); the line points and zero right-hand sides are its values, the rest is a fixed linear map.

**Two kinds of tie, the decision the probe measures:**

- **(A) exact**: `λ` at each seam is **one constant for the whole board** (the median over the body's columns of the natural ratio below). Then the map is the same for every column, the surface's cross derivative on each side of the seam is `Σ_i N_i(s) c_i'(v_k±)`, and the right side is exactly `λ` times the left for every `s`: **G1 and G2 by construction**, to rounding. It is the one net with each element's range stretched by a constant, which is the tips study's `railScale` generalised: per-element sheets with exact ties do not let the speed ratio vary along the board.
- **(B) per column**: `λ_i` is each column's **natural ratio**: the speed the right piece's own lines ask for at the seam (the chord from the seam's point to its first line, over the `v` step) over the speed the left piece's lines ask for. Then the right side's cross derivative is `Σ_i N_i(s) λ_i c_i'(v_k-)`, which is parallel to the left side's only at the columns' own points: **G1 and G2 to a measured tolerance** (`CLEAN_BUDGET.g1Degrees` = 0.05 degrees is the gate), not by construction. What it buys: no piece is asked to change speed at a seam, which is the mechanism of every fold the tips study found (the stop rule).

**The caps.** A cap `C(u, w)` on `u, w` in [0, 1]: `u` runs round the tip from the plus side's rail end (0) to the minus side's (1), `w` from the deck end (0) over the tip to the bottom end (1). Knots: in `u`, the deck piece's knots across (mapped `u = 1 - v`), the bottom's (mapped `u = v - 3`) and the outline's knots inside the cap (`s` in [0, s_n] mapped to `u = (s_n - s) / (2 s_n)` on the plus side, mirrored on the minus side), a double knot at the tip `u = 1/2`; in `w`, the deck rail's and tuck's knots across (mapped `w = (v - 1) / 2`), a triple knot at the apex `w = 1/2`, and spare knots for the interior. The cap is built by geom's fair solver over the whole sheet (least bending energy of its shape), with:

1. **Its four edges**: the body's end column at `s_n`, split at the band and tuck edges (fixed control points, exact: every knot of the end column is a knot of the cap's edge).
2. **Ties to the body**: the cap's second and third rows (and columns) from the body's first and second derivatives along `s` at `s_n`, `C_w = -λ_c S_s`, `C_ww = λ_c² S_ss` on the deck and bottom ends, `C_u = -λ_c S_s`, `C_uu = λ_c² S_ss` on the rail ends, with `λ_c = 2 s_n` at the nose and `2 (1 - s_t)` at the tail (which makes the cap's `u` the outline's `s` on the apex line: next item). Exact G2 by construction along each cap seam, **except in a 3 x 3 block of control points at each of the cap's four corners**, which is left free (the three-sheet corner, below).
3. **The outline**: the cap's control row at the apex (`w = 1/2`, a triple knot, so the row is the curve) is the apex line: the outline in plan and the apex height in z, mapped as above. Exact. The row below it differs from it only in z (the sheet is vertical at the apex: the outline is the plan silhouette), and the row above follows by the apex tie with the body's `λ` at the apex.
4. **The stringer**: the cap's middle column (`u = 1/2`, the stringer profile over the tip) held at four stations each on the deck and the bottom, at the deck line's and rocker's heights, with x spread evenly in `w` from the cap seam to the tip.
5. **Mirror symmetry**: each control point is the mirror (y to -y) of its partner across `u = 1/2` (geom's `mirror` rule), the middle column in y = 0.

Every other line of the body (the contours, the band and tuck edges, the rail's conic lines) **ends at the cap seam**: in the cap, the deck, the rail and the bottom are the smoothest sheet between the body's end, the outline and the stringer. The probe measures the cost of that (distance from today in the cap).

### Construction order, and what an edit rebuilds

1. The design curves (import, once).
2. **The body, column by column** (each column independent of the others): rules 1 to 4, then the chain solve. Kind (A): one factored solve for every column; kind (B): one per column (its ties' coefficients carry its own `λ_i`), cached per column.
3. **The caps**, each one solve whose factor depends only on the knots and `λ_c` (cached per board); the values come from the body's three end columns' rows and the outline.
4. The faces: the body net cut at its seams (triple knots: a split, no insertion) and at `s_n`, `s_t` (knot insertion); the caps cut at their apex row.

| Edit                                  | Rebuilds                                                                                                                                                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An outline control point              | Its column and its two neighbours (their normals); the cap at that end if the column is within the cap's reach (the three body columns that span `s_n`) or inside the cap (the outline is the cap's apex row) |
| A rocker or deck-line control point   | Its column; the cap if inside the reach or the cap (the stringer stations)                                                                                                                                    |
| A band, tuck, conic or edge law value | Its column: **both elements that share the edge follow at once**, since the chain solves them together; the cap if inside the reach                                                                           |
| A contour value                       | Its column                                                                                                                                                                                                    |
| A cap's shape                         | Only through the curves above; the cap has no handles of its own (question for the owner)                                                                                                                     |

**A shared curve moved** (the band edge, by the band law, or the outline): the chain re-solves every element of the columns it reaches together, so the deck and the rail never disagree, even for a moment; nothing is re-tied after the fact.

### Continuity class

| Where                                  | Class                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| Inside every element, along and across | C2 (cubic, simple knots), except the cap's tip (C1 in `u`, a double knot, G2 by symmetry) |
| Band edge, apex, tuck edge, body       | (A) G2 by construction; (B) G2 to a measured tolerance                                    |
| Cap seams, away from the corners       | G2 by construction                                                                        |
| The cap's apex line                    | G2 by construction (the same tie as the body's apex)                                      |
| The stringer (deck and bottom, caps)   | Interior of a sheet: C2 (deck, bottom), C1 + mirror (caps)                                |
| **The eight cap corners**              | **Not by construction: measured** (below)                                                 |

### Behaviour at the nose, the tail, the stringer and the apex

- **Nose and tail.** No pole: the body ends at a full section at `s_n`, `s_t`, where the deck is still 9 cm wide at the nose seam on the Shortboard (A, from the outline: y 5.6 cm at 10 cm of outline) and 25 cm at the tail seam. The tip is inside the cap, on its apex row, as an ordinary point of the outline curve. The cap is not built from the lines, so a band edge that comes near the outline's radius at the nose (the tips study: the band 4.86 mm where the outline's radius is 4.88 mm) does not enter the construction.
- **Stringer.** Interior to the deck, the bottom and the caps: no condition, no seam. The crown is C2 across it. A vee is a triple knot at the stringer line of the bottom (C0, a designed crease), not built here.
- **Apex.** A seam: the outline exactly (the apex line's control points are the outline's and the apex heights), vertical there. Whether the rail stands outside the outline anywhere (a silhouette other than the outline) is a property of the data, as in the paper; measured.

### The three-sheet corners: why no tie holds there

At a corner where deck, deck rail and cap meet, call the three seam directions leaving the corner `a` (band edge, along the board), `b` (the cap's deck end, across the deck) and `c` (the cap's rail end, down the rail). An exact tie across the band edge makes the deck rail's corner direction across that seam (`c`) parallel to the deck's (`b`); an exact tie across the deck end makes the cap's direction across it (`c`) parallel to the deck's (`a`); and across the rail end, the cap's (`b`) parallel to the rail's (`a`). So `a`, `b` and `c` would all be parallel: no surface. With the body's end a straight section, `b` and `c` are already opposite (the end column runs straight across the band edge), so only the cap's two ties at the corner conflict: the cap's corner is a straight angle (its two edges leave the corner in opposite directions, a 180 degree corner), and its first derivatives there are forced both along the end column and along the board. The probe gives up the ties in the cap's 3 x 3 corner block and lets the fair solve choose those nine control points; the cap's corner then has two opposite edge directions, so its normal at the corner itself is set by second-order terms (A).

How it is measured: the normal's spread (largest angle between normals) and the mean curvature's spread over the three sheets at distance `eps` from the corner, for `eps` from 1 cm down to 1e-4 cm; and the seams' normal angle and curvature jump as a function of the distance from the corner (`boundaryContinuity` along each seam, the profile).

What would make it G1: let the ties' ratio and a sideways shear vary along the cap seams near each corner (with extra knots there so that the products stay inside the sheets' spline space), and skew the body's end so the three sheets meet at about 120 degrees each. That is a known kind of construction (G1 with cubic sheets round a corner where three meet); geom has nothing for it, and G2 there would need sheets of higher degree. Not built.

### Assumptions

- A mirror board (the probe); the caps' mirror rule and the half chain rely on it. An asymmetric board needs both sides' chains (the deck and bottom pieces then lose their mirror rule, the rails are built per side).
- The band and tuck edges stay inside the board and do not cross in the body: no clamp, as in the paper.
- `s_n` and `s_t` are chosen per board (here by hand from where `K`'s knots crowd and where the tail's corners start) and frozen.
- In (A), one `λ` per seam suits every column; if the natural ratio varies a lot along the board, the pieces have to change speed inside themselves (the tips study's mechanism), which the fold test will show.
- In (B), the natural ratio varies slowly from column to column, so the seam's angle error stays small; the measurement checks it.

### Known failure modes

- **(A) folds where the natural ratio is far from the constant**: near the tail, where the band and the tuck are about 1 mm (D) and the deck 25 cm wide.
- **(B) G1 and G2 broken by a little at every seam**, most where `λ_i` changes fastest from column to column.
- **The eight corners**: not G1 (by construction, above); the measured spread says by how much and over how large a patch.
- **The caps let go of the lines** (contours, band and tuck edges inside the cap): the shape there is the fairest between its edges, the outline and the stringer stations, not the shaper's contours. The tips study's faired caps (inside the one net, D) were 9.3 mm off the band edge at the nose and up to 30.6 mm off the contours in a 50 cm tail cap; here the caps are shorter (11 cm of outline at the nose, 10 cm at the tail) and tied to the body, so this should be smaller: measured.
- **The cap's 180 degree corners** could fold the cap near them: the fold test reads every face, with a grid that runs geometrically to the corners.

### One tolerance budget

`packages/board2/src/study/test-support/clean-budget.ts` (`CLEAN_BUDGET`), unchanged: the import's fits at 0.05 mm and 1e-3, a seam that is not a designed crease within 0.05 degrees. Curvature jumps are reported, not gated. The construction adds nothing: the solves meet their lines and ties to geom's constraint tolerance (measured).

## 3. The probe on the Shortboard (stage 3)

## 4. One net against one surface per element (stage 4)

## 5. The notch, the lips, two halves (stage 5)

## 6. Method (rerunnable)

## 7. Questions for the owner
