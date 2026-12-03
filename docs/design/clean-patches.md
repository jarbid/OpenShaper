# One surface per element: a layout for the clean model, and what it costs

Prepared 2026-12-03 on branch `clean-patches`, from `5004ffa` of `clean-tips` (the clean-model paper, `docs/design/clean-model.md`, and the tips study, `docs/design/clean-tips.md`). A paper with one bounded probe on the Shortboard. No production code, no file format and no editor step is changed.

Every number is marked **M** (measured here, by the command given in the method section), **D** (from a document) or **A** (assumed or argued). Lengths are in mm unless stated; the engine works in cm.

> **Status: stage 1 (the layout) written; stage 2 (the construction rules) next.**

## Summary for the shaper (one page)

_Written at the end._

## 1. The layout (stage 1)

### In plain words

The board is cut into the pieces a shaper names: the **deck** (one sheet, rail to rail), the **bottom** (one sheet, rail to rail), on each side the **deck rail** (band edge down to the apex) and the **tuck** (apex down to the tuck edge), and two **caps** that close the ends: the nose cap over the tip, and the tail cap over the tail's corners and its edge. Every piece is one smooth sheet of its own, a full rectangle of control points, with no trim curve. The rail's zones, blends and keys are stretches of the deck rail and tuck sheets, cut out exactly where the sheet already has a knot, so they cost nothing.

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
| Apex at a cap seam                                      | 3, T-junction  | The cap's side passes straight: neutral; held by the rail ends' ties                                                                                                               |
| **Band +, band -, tuck +, tuck - at each cap seam (8)** | **3**          | **No exact tie (above). The probe frees the cap's 3 x 3 corner block of control points from the ties and fairs it, then measures the normal and curvature spread round the point** |
| The tip, inside the cap                                 | 1              | Interior of one sheet: no pole                                                                                                                                                     |
| The stringer inside the caps                            | 1              | Interior of one sheet, mirror-symmetric by construction (each control point and its mirror)                                                                                        |

## 2. The construction rules (stage 2)

## 3. The probe on the Shortboard (stage 3)

## 4. One net against one surface per element (stage 4)

## 5. The notch, the lips, two halves (stage 5)

## 6. Method (rerunnable)

## 7. Questions for the owner
