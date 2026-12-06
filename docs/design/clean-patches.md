# One surface per element: a layout for the clean model, and what it costs

Prepared 2026-12-03 on branch `clean-patches`, from `5004ffa` of `clean-tips` (the clean-model paper, `docs/design/clean-model.md`, and the tips study, `docs/design/clean-tips.md`). A paper with one bounded probe on the Shortboard. No production code, no file format and no editor step is changed.

Every number is marked **M** (measured here, by the command given in the method section), **D** (from a document) or **A** (assumed or argued). Lengths are in mm unless stated; the engine works in cm.

> **Status: stages 1 to 4 written; stage 5 done for the notched tails (section 5), not for the lips or two halves. Verdict: one sheet per element with exact joins and caps is fold-free on the Shortboard and G2 at every seam but eight corners; its caps are 1.5 to 3.8 mm from today's board, and the corners are not G1.**

> **Later, 2026-12-06: the layout is reduced to six faces** (one surface for each rail, one for each end; `docs/design/clean-reduced.md`). The ten faces here are the same surfaces with a knot not yet taken out; the construction rules of section 2 are unchanged except that the apex tie is at speed ratio 1 where the reduced layout is used.

> **Reviewed and reproduced, 2026-12-03** (by the session owner, before merging; the study agent's own report carries no authority). The commands of section 6 were rerun; the numbers below match the paper's unless said otherwise.
>
> - **Reproduced (M):** the knots (Table 1.1); the body's four constructions (Tables 3.1, 3.2); the caps and seams of the exact variant (Tables 3.3 to 3.5, 3.7); the seams read with the solid's own orientation; the distance from today (Table 3.8, with its third column corrected: it belonged to the other variant's range); the edit times; the STEP read-back (one valid solid, 10 faces, 20 edges, 12 vertices; volume 27.3804 L ours, 27.3799 L OpenCascade's); the hybrid's folds (3 flips in the deck rail and 5 in the tuck at s 0.913 to 0.919, pole spread 3.3 to 20.6 degrees at 1e-6).
> - **Differs:** the exact variant's drags measure 1.3 to 2.5 ms (an outline control point 2.5 ms, the others 1.3 to 1.5), not 1.1 to 2.0; the whole board warm 38 ms; a drag at the nose cap's seam 12.3 ms.
> - **Not rerun:** the clean-model paper's own 13-minute measure, after the optional `keep` filter was added to `fit-measure.ts` (the default path is unchanged, by reading the diff); stage 5 was never built.
>
> **Three things to read the result with.**
>
> 1. **The tail cap's seam at s 0.92 is a tuned cut, not a rule.** The exact body's thin tuck folds from s 0.936 (x about 6.9 cm from the tail). With the seam at 0.90, 0.92, 0.93 or 0.935 no body piece folds (the caps were checked at 0.92 and 0.93 only: no flip in either); at 0.94 the tuck folds (100 flips, s 0.9364 to 0.9400). So "fold-free" means fold-free once the tail cap swallows the thin tuck's fold: the cap starts 9.9 cm from the tail and the fold begins about 6.9 cm from it, a margin of about 3 cm.
> 2. **At the tail the corners are not points.** Where the tail cap meets the rails, the surface breaks by up to **24.3 degrees at the rail end and 19.1 at the tuck end**, along the first centimetre of each of the four seams from its corner (23.2 and 18.4 degrees beyond 0.1 cm of it), not only at the corner. It grows when the cap starts later (30.2 degrees at the rail end for a seam at 0.93). At the nose the same stretches break by 0.64 and 1.05 degrees. The per-column variant has about 2 degrees at the rail end (Table 3.4), and breaks the 0.05 degree budget at the body's seams instead.
> 3. **In the body this layout adds nothing** (section 2): with exact joins the elements are the paper's one net split at its seams, each element's range stretched by a constant. A join that does give each element its own speed (per column) is only G1 to 0.1 degree. What the layout adds is the caps, the full-width deck and bottom, and ten native faces.

## Summary for the shaper (one page)

**The question.** Is one smooth sheet per element (deck, bottom, each rail, the tips) a better way to hold clean, pro-quality geometry than the paper's one sheet per half of the board?

**The layout.** Eight sheets, each a full rectangle with no trim curve: the **deck** and the **bottom** each one sheet rail to rail (no seam at the stringer), on each side a **deck rail** (band edge to apex) and a **tuck** (apex to tuck edge), and a **cap** over each end (the nose; the tail's corners and edge). Each cap is cut along the outline, so **the outline is an edge of the solid all the way round**: ten faces in STEP.

```
            tail cap         body (deck, deck rails, tucks, bottom)            nose cap
   PLAN   +------+*=============================================*-------+
          |corners|  DECK RAIL +    (zones = stretches of it)    |  NOSE  \
          | tail  *---------------------------------------------*   CAP   >  tip inside the cap
          | edge  |  DECK  (one sheet, stringer inside it)       |        /
          |       *---------------------------------------------*       /
          |       |  DECK RAIL -                                  |      /
          +------+*=============================================*-------+
   * = a corner where three sheets meet: band edge + and -, tuck edge + and - (below), at each cap seam: 8 in all
   SECTION (body): deck | band edge | deck rail | APEX = outline | tuck | tuck edge | bottom (and the mirror side)
```

**What every layout must pay.** A closed board covered by four-sided sheets with nothing collapsed must have **eight special corners** (the way a box has eight). The paper paid with collapsed points at the tips, which fold. This layout pays with eight corners where three sheets meet; **no exact join can be smooth there** (worked in section 2).

**What was measured on the Shortboard** (M; the paper's board, the paper's import):

- **Built with exact joins and the tail cap holding the last 16 cm** (section 3.7): **no fold anywhere the fold tests read** (each face, and every seam read with the solid's own outward orientation), at the tips or in the thin tuck, where the one net folds over 8 cm of the nose and the last 14 cm of the tuck (D). **Every seam is curvature-continuous by construction** (to 1e-10), except at the eight corners, which are not even tangent-continuous: 0.01 to 0.06 degrees right at the corner, up to 23 degrees along the tail cap's rail end within a centimetre of it.
- **Drags as fast as the paper's**: 1.1 to 2.0 ms in the body, 12.8 ms at a cap seam (the cap is rebuilt); moving a shared curve (the band edge) moves both sheets in the same 1.3 ms.
- **STEP**: OpenCascade reads one valid closed solid with ten faces; its volume agrees with ours to 0.001 %.
- **The cost**: the caps let go of your contours and of the band and tuck edges inside them, so they are **1.5 mm (nose) and 3.8 mm (tail) from today's board**, where the body is within 0.1 to 0.3 mm. And **more control points, not fewer**: about 5,300 in the file against the one net's 4,464; neither is near the plan's 2,000.
- **"The one surface tries to do too much" is real, and exactly where you said**: the speed across the band edge and the tuck edge must change seven-fold along the board. A sheet per element can follow that only by joins that are smooth to 0.1 degree instead of exactly (that variant also cures the tuck, with a shorter tail cap); exact joins between sheets allow exactly what the one net allowed.

**Verdict.** Better than the paper's net (which folds at both tips and in the tuck), and better than the one net closed by the tips study's faired caps over the same stretches (measured here beside it: 2.4 mm and 7.4 mm from today's nose and tail, a few folds left in the rail and tuck, a 3 to 21 degree spread at its four flattened corners), but **not ready**: the caps must keep the lines (next probe), and the eight corners need either your acceptance as designed points or a local construction in geom. The difficulty moved from the tips' folds to the caps' fidelity and the eight corners. Questions in section 7.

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
- **a flattened corner** (two sheets each with a straight 180 degree corner): the tips study's faired caps. They do not fold, but only because they let go of the design lines: 9.3 mm off the band edge in the nose cap and up to 30.6 mm off the contours in a 50 cm tail cap; and they are not G1 at the corner: the normal spreads by 3 to 18 degrees at 1e-6 from it (D, section 3 of `clean-tips.md`, Tables 3.1 and 3.2, copied from the tips study's output files);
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
- **The swallow's notch** goes inside the tail cap: the cap's apex line is the outline from the cap seam round the wing, along the notch wall to the crotch, and its mirror. The cap is faired, not built from lines, so the band edge turning back along the notch wall (what folded the paper's columns) does not arise; whether one faired sheet can wrap a wing without folding was not known here; section 5 measures it: it can, with the seam rule and the stringer's stations of section 5, on the fish and swallow tails.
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
4. **The stringer**: the cap's middle column (`u = 1/2`, the stringer profile over the tip) held at three stations each on the deck and the bottom (five on a notched tail, section 5), at the deck line's and rocker's heights, with x spread evenly in `w` from the cap seam to the tip (to the crotch on a notched tail).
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

The probe's board is the paper's (D): `K` from the outline (72 columns), contours as lines at the 7 fractions 0.2 to 0.95, rail and tuck lines at conic parameters 0.25, 0.5, 0.75, the import fits unchanged. The caps start at s 0.05 (x 179.9 cm, 11 cm of outline from the nose) and s 0.95 (x 4.5 cm). Every construction is geom's (`prepareFairSolver`, `solveFairInto`, `splitSurface`, `refineKnots`, `removeKnot`, `makeBrep`, `writeStep`); the measures are geom's `boundaryContinuity` and the tips study's `foldScan`. Commands in section 6.

### 3.1 The body: exact ties fold the tuck; per-column ties do not, and cost G1

The four ways of building the body (two kinds of tie, two ways of weighing each piece's bending energy), measured on the body's stretch (s 0.05 to 0.95), with the fold test's grid run geometrically to both cap seams:

**Table 3.1: the natural speed ratio at each seam** (M, `PATCH_PART=body`): how much faster the right piece's own lines ask it to run, at the seam, than the left piece's, over the body's columns.

| Seam                       | Smallest | Median | Largest | Where the largest is |
| -------------------------- | -------: | -----: | ------: | -------------------- |
| band edge (deck to rail)   |    0.024 |  0.074 |   0.178 | s 0.055 (nose seam)  |
| apex (rail to tuck)        |    0.850 |  0.976 |   5.557 | s 0.946 (tail seam)  |
| tuck edge (tuck to bottom) |    7.849 | 22.596 |  53.972 | s 0.946              |

The ratio across each seam changes by a factor of about 7 along the body (7.4 at the band edge, 6.5 at the apex, 6.9 at the tuck edge). An exact tie fixes it at one value.

**Table 3.2: the body, four constructions** (M, `PATCH_PART=body`; flips are pairs of neighbouring samples whose normals are more than 90 degrees apart, of about 285,000 samples a piece; G1 the largest angle between the two sides' normals along the seam, G2 the largest jump of the curvature across it).

| Ties, energy           |  Deck | Deck rail | Tuck                            | Bottom | Band edge G1 / G2                  | Apex G1 / G2      | Tuck edge G1 / G2                  |
| ---------------------- | ----: | --------: | ------------------------------- | -----: | ---------------------------------- | ----------------- | ---------------------------------- |
| exact, parametric      |     0 |         0 | **54 flips, s 0.937 to 0.950**  |      0 | 7.0e-11 deg / 1.1e-11 1/cm         | 3.5e-11 / 3.0e-11 | 1.5e-10 / 1.3e-10                  |
| exact, scaled          |     0 |         0 | **242 flips, s 0.928 to 0.950** |      0 | 7.6e-11 / 1.3e-11                  | 9.2e-11 / 2.2e-11 | 7.6e-11 / 5.2e-11                  |
| per column, parametric |     0 |         0 | **27 flips, s 0.931 to 0.950**  |      0 | 0.085 deg / 2.6e-4                 | 3.8e-11 / 0.0049  | 0.0092 / 3.3e-4                    |
| **per column, scaled** | **0** |     **0** | **0**                           |  **0** | **0.103 deg** (rms 0.024) / 0.0105 | 3.0e-11 / 0.0073  | **0.066 deg** (rms 0.015) / 0.0069 |

What it shows:

- **With exact ties the tuck folds near the tail**, the tips study's tuck fold (D: s 0.929 to 1 in the one net) inside the body's stretch here, with either energy. The tie is exact (G1 and G2 to 1e-10), so the seams are perfect and the surface is not: the tuck piece, about 1 mm wide there (M, `PATCH_PART=tuckdiag`), runs backwards between its lines (its derivative across points against its own chord, -0.99 of it, from s 0.9305 on).
- **Per-column ratios alone do not cure it** (27 flips): with every piece's energy integrated in its own `v`, the 25 cm deck and bottom pieces outweigh the 1 mm tuck, whose shape is then decided by its neighbours' (M, the same diagnosis).
- **Per-column ratios with each piece's energy weighed by its own size (scaled) give a fold-free body**, tuck included, to s 0.95. The price: **the band edge is G1 only to 0.103 degrees** (rms 0.024) and the tuck edge to 0.066, against the plan's 0.05 (`CLEAN_BUDGET.g1Degrees`); the curvature across jumps by up to 0.01 1/cm (today's step at the band edge: about 4 1/cm, D). The apex stays G1 exactly, because both sides of it are vertical there by construction.
- So the owner's "UV would vary too much" is **measured**: the speed across the band edge and the tuck edge must change by a factor of 7 along the board, and only a construction that lets it change per column (inexactly) keeps the tuck from folding. Per-element sheets give that freedom; they do not give it exactly.

The construction meets its lines and ties to 2e-8 to 3e-8 cm (M): looser than the paper's 1.7e-13, because the ties' coefficients (one-sided second derivatives at a triple knot, up to about 6e4) scale the rows; still five orders below the budget's 0.05 mm.

### 3.2 The caps

**Table 3.3: the caps** (M, `PATCH_PART=caps`, on the per-column, scaled body).

|                                                               | Nose cap                                                                                  | Tail cap                                                   |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Controls                                                      | 46 x 17 = 782                                                                             | 42 x 17 = 714                                              |
| Factor, solve (cold)                                          | 42 ms, 1.8 ms                                                                             | 31 ms, 1.5 ms                                              |
| Conditions met to                                             | 1.7e-10 cm                                                                                | 2.3e-10 cm                                                 |
| Tip knot of the apex line removed (C1 by symmetry), deviation | 5.4e-14 cm                                                                                | 3.4e-15 cm                                                 |
| Folds (flips), the grid run to both ends in u, then in w      | 46 and 74 (upper), 48 and 82 (lower), **all within 1.4e-6 of a corner in u, 3.2e-6 in w** | 30 and 96, 6 and 76, **all within 5e-7 in u, 1.1e-5 in w** |
| Folds anywhere else                                           | none                                                                                      | none                                                       |

**Table 3.4: the cap seams** (M; G1 in degrees, G2 in 1/cm; the distance is from the nearer end of the seam, which is a three-sheet corner, or for the apex a four-sheet point).

| Seam                      | G0 gap (cm) | G1 at the corner | G1 beyond 0.1 cm | G1 beyond 1 cm | G2 beyond 1 cm |
| ------------------------- | ----------: | ---------------: | ---------------: | -------------: | -------------: |
| nose: deck end            |     1.1e-13 |            122.6 |            0.085 |        5.7e-12 |        1.7e-13 |
| nose: deck rail ends      |     6.1e-14 |            122.6 |            1.228 |              0 |              0 |
| nose: tuck ends           |     4.3e-14 |            178.0 |            1.606 |              0 |              0 |
| nose: bottom end          |     8.5e-14 |            178.0 |            0.294 |        7.7e-12 |        2.5e-13 |
| nose: apex round the tip  |     4.3e-14 |          7.7e-11 |          7.7e-11 |        7.7e-11 |        3.7e-11 |
| tail: deck end            |     4.0e-15 |            148.5 |            3.745 |        4.9e-13 |        6.6e-14 |
| tail: deck rail ends      |     3.8e-15 |            148.5 |            2.161 |              0 |              0 |
| tail: tuck ends           |     5.4e-15 |            167.0 |          5.8e-13 |              0 |              0 |
| tail: bottom end          |     4.2e-15 |            167.0 |            2.068 |        5.3e-13 |        3.9e-14 |
| tail: apex round the tail |     2.1e-15 |          7.3e-12 |          6.3e-12 |        2.8e-12 |        2.9e-12 |

**Table 3.5: the three-sheet corners** (M; the largest angle between normals of the three sheets at points `eps` from the corner, seven directions into each sheet).

| Corner                                 | eps 1 cm | 0.1 cm | 0.01 cm | 0.001 cm | 1e-4 cm |
| -------------------------------------- | -------: | -----: | ------: | -------: | ------: |
| nose, band edge (deck, deck rail, cap) |      6.4 |   0.74 |    0.26 |     0.74 |    11.2 |
| nose, tuck edge (tuck, bottom, cap)    |      9.9 |   1.82 |    0.81 |     0.79 |    0.79 |
| tail, band edge                        |     21.4 |   4.96 |    4.55 |     4.47 |    2.95 |
| tail, tuck edge                        |     12.3 |   2.35 |    2.16 |     2.21 |    2.60 |

What it shows:

- **Away from the eight corners, every cap seam is G1 and G2 to rounding**, and the apex round both tips too: the caps do what the ties promise. The outline is an edge of the solid all the way round.
- **At the eight corners the surface is not G1**: the normal's spread does not shrink as the distance does; it settles at 0.3 to 0.8 degrees at the nose and 2 to 4.5 degrees at the tail. Along the cap seams the angle is over 1 degree within 1 mm of a corner (up to 3.7 at the tail) and back to rounding within 1 cm.
- **The cap itself folds within a few micrometres of each corner** (1e-6 of its parameter): its corner is a straight angle (section 2), and the fair solve's choice for the corner block turns the sheet over in a sliver there. It is small, but it is a fold, and a shaper's CAM would not care while a CAD kernel's offset might.
- Fixing the corners needs the local construction named in section 2 (ties that shear and vary near the corner, extra knots); with cubic sheets it can give G1, not G2.
- **What the caps let go of** (the contours, band and tuck edges inside the caps) is measured in section 3.4.

### 3.3 Control points

**Table 3.6: control points per element** (M, from the faces written to STEP; a face's edge rows are its own, so a seam's row is counted on both sides, as in a STEP file).

| Element                    | Along x across |  Controls | Notes                                                                                                 |
| -------------------------- | -------------- | --------: | ----------------------------------------------------------------------------------------------------- |
| Deck (full width)          | 50 x 21        |     1,050 | 50 columns: the paper's `K` inside the body (46 knots) and the two cap seams                          |
| Bottom (full width)        | 50 x 21        |     1,050 |                                                                                                       |
| Deck rail, each side       | 50 x 9         |   450 x 2 |                                                                                                       |
| Tuck, each side            | 50 x 9         |   450 x 2 |                                                                                                       |
| Nose cap (upper and lower) | 46 x 9, twice  |       828 | 46 across: the deck's 17 knots and the outline's 12 tip knots on both sides                           |
| Tail cap (upper and lower) | 42 x 9, twice  |       756 |                                                                                                       |
| **The board, in the file** |                | **5,484** | the paper's one net: 4,464 in its file (two faces of 2,232, D); the plan's target 2,000 per board (D) |

With `K` rebuilt for the body alone (Table 1.1: the band edge needs 28 controls there by itself), the body would have about 30 columns instead of 50 (A): about 2,350 for the six body faces and 1,584 for the caps, **about 3,900 per board** (A). The one net, rebuilt on a `K` region by region the same way, would come to about 55 x 31 x 2 = 3,400 per board (A, section 1). **Neither meets the plan's 2,000.** Per-element sheets cost more control points than the one net, not fewer: the seams' rows are held on both sides, and each cap's columns must carry both the deck's knots across and the outline's knots round the tip (the knots of two shared curves meet in one direction of the cap).

### 3.4 Distance from today's board

The body by the paper's own measure (`measureNet`, held out, both ways, its regions; kept to the body's x range, with the paper's net measured on the same range beside); the caps both ways against today's view mesh (exact at the loop samples, straight between them, so its chord error is inside these numbers; the paper's net measured the same way beside, over the same stretch of s).

**Table 3.8: distance from today, mm** (M, `PATCH_PART=import`; max / p99, today to the new surface; then the new surface to today, max / p99).

The two per-element columns are each measured on their own range of `s` (cuts 0.05 / 0.95 and 0.05 / 0.92), so each has its own column for the paper's net over that same range: the third column is the paper's net over the first's range (x 4.5 to 179.9 cm), the fourth over the second's (x 9.9 to 179.4 cm, reproduced by the reviewer, who found the original third column was set beside the second).

| Region                      | Per element, per-column ties (cuts 0.05 / 0.95) | The paper's one net, same range (0.05 / 0.95) | Per element, exact ties (cuts 0.05 / 0.92, section 3.7) | The paper's one net, same range (0.05 / 0.92) |
| --------------------------- | ----------------------------------------------- | --------------------------------------------- | ------------------------------------------------------- | --------------------------------------------- |
| body                        | 0.239 / 0.046; 0.112 / 0.055                    | 0.146 / 0.071; 0.091 / 0.064                  | 0.168 / 0.089; 0.175 / 0.097                            | 0.146 / 0.072; 0.091 / 0.064                  |
| keys                        | 0.193 / 0.053; 0.103 / 0.057                    | 0.107 / 0.066; 0.076 / 0.064                  | 0.115 / 0.078; 0.123 / 0.102                            | 0.107 / 0.066; 0.076 / 0.064                  |
| band edge                   | 0.215 / 0.122; 0.072 / 0.069                    | 0.196 / 0.123; 0.066 / 0.057                  | **0.280 / 0.252; 0.288 / 0.262**                        | 0.136 / 0.121; 0.064 / 0.057                  |
| apex                        | **0.047 / 0.044**; 0.046 / 0.044                | 0.195 / 0.133; 0.189 / 0.162                  | 0.103 / 0.065; 0.104 / 0.083                            | 0.148 / 0.114; 0.169 / 0.133                  |
| stringer                    | 0.003; 0.014                                    | 0.003; 0.014                                  | 0.003; 0.014                                            | 0.003; 0.014                                  |
| nose cap (11 cm of outline) | **1.669 / 1.644; 1.627 / 0.846**                | 1.295 / 0.899; 0.361 / 0.275                  | **1.599 / 1.528; 1.509 / 0.779**                        | 1.295 / 0.899; 0.361 / 0.275                  |
| tail cap                    | **3.199 / 3.143; 2.410 / 1.759** (10 cm)        | 2.291 / 1.587; 0.443 / 0.366                  | **4.755 / 4.692; 3.759 / 3.056** (16 cm)                | 2.291 / 1.320; 0.443 / 0.342                  |

**A caveat on the ends' first direction (today to the surface):** the mesh points are taken by x beyond the cap seam's x at the band edge, but the seam is not at one x (the rail end runs out to the outline), so some points of the body's rail are measured against the cap's edge (p99 close to max in every such cell shows it). Read the ends by the second direction (the surface to today), which uses the whole mesh; the summary does.

**The one net closed by the tips study's faired caps** over the same stretches (s 0.05 and 0.92, 12 holds; M, the same measure): nose 2.407 / 2.216, tail **7.449 / 6.359** mm (the surface to today); its fold test (M, `clean-tips.measure.test.ts`, `TIPS_PART=folds`, variant `cap s 0.05/0.92 holds 12` added): 3 flips in the deck rail and 5 in the tuck at s 0.913 to 0.919 (beside its tail cap's seam), pole spread 3.3 to 20.7 degrees at 1e-6 from its four flattened corners.

What it shows:

- **In the body the import cost is the paper's**, within 0.1 mm either way: 0.1 to 0.3 mm. The per-column body is closer at the apex (0.05 against 0.2 mm), the exact one farther at the band edge (0.29 against 0.06 mm, the surface to today): its single speed ratio at the band edge fits some columns worse.
- **The caps are 1.5 to 3.8 mm from today** (the surface to today), against 0.3 to 0.4 mm for the paper's net over the same stretch. That is the price of letting go of the lines inside the caps (the contours, the band and tuck edges): the cap is the smoothest sheet between its seams, the outline and three stations on the stringer, not the shaper's nose. The longer tail cap (16 cm) is the farthest. A cap that kept more of the lines (each as a condition of the cap's solve) is the obvious next step; the tips study's faired caps (D) lost the lines too and folded again when pulled back to them, so it is not known to work.

### 3.5 Edit time

**Table 3.7: build and edit times** (M, `PATCH_PART=time`, median of 20 after 3 warm-up runs, Node, one core; per-column, scaled body). An edit changes the design curves' control values, rebuilds the paper's normals for the columns it reaches, rebuilds those columns' chains (each with its own solver again, since its ratio and its energy's weights follow its line points), the cap it reaches, and evaluates the body net on a view grid over the s-span it reaches (0.5 cm along, 64 across: a stand-in for the view mesh).

| What                                                                               | Columns rebuilt               | Median ms | p95 ms |
| ---------------------------------------------------------------------------------- | ----------------------------- | --------: | -----: |
| Cold: the whole board (every column's solver and solve, both caps)                 | 72                            |       321 |        |
| Warm: the whole board, again                                                       | 72                            |   **172** |    222 |
| An outline control point, 2 mm out                                                 | 3                             |   **7.0** |    9.1 |
| A rocker control point, 1 mm                                                       | 1                             |   **2.8** |    5.2 |
| A deck-line control point, 1 mm                                                    | 1                             |   **3.1** |    5.7 |
| **A band value, 2 mm: a shared curve moves, the deck and the rail follow at once** | 1                             |   **4.4** |    6.8 |
| A deck contour value, 1 mm                                                         | 1                             |   **4.3** |    6.8 |
| An outline control point at the nose cap's seam, 2 mm out (the cap follows)        | 3, and the nose cap (12.5 ms) |  **18.7** |   22.5 |

- A drag stays inside the 30 ms budget everywhere measured; the cap edit is the slowest (the cap is solved again from scratch, its factor included). The paper's one net: 1 to 3 ms a drag, 5 ms the whole board (D).
- The whole board is 35 times slower than the paper's (172 against 5 ms, D): every column has its own factor, because its ratios and its energy's weights follow its own line points. With exact ties and the parametric energy, one factor serves every column (as the paper's), but that body folds (Table 3.2).
- **A shared curve moved** (the band edge) costs what any one-column edit costs: the chain re-solves the deck, the rail, the tuck and the bottom of that column together, so the neighbours cannot disagree. Nothing is re-tied after the fact.
- What is cached: the columns not reached and their solvers; the caps not reached. Not cached: a reached cap's factor (it depends on the apex ratio read off the body at the seam, which an edit there changes).

### 3.6 STEP

**Native faces, read back by OpenCascade** (M, `clean-patches-step.occt.test.ts`, per-column, scaled body; 5 min 20 s, most of it the read-back fold test):

| Check                                                      | Result                                                                                                          |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| geom's `checkBrep`                                         | ok; largest edge gap 1.1e-13 cm                                                                                 |
| File                                                       | 490 kB, 5,240 entities, 5,484 controls, written in 0.46 s                                                       |
| OpenCascade reads                                          | **one valid solid**, 1 shell, **10 faces, 20 edges, 12 vertices**; tolerance growth 1e-7 mm                     |
| Inside / outside                                           | a point inside is inside, one far away outside                                                                  |
| Volume: ours (geom) / OpenCascade's GProp                  | **27.3901 L / 27.3904 L** (0.001 %; the paper's net read 27.40 / 27.87, 1.7 %, D)                               |
| The fold test on OpenCascade's own evaluation of each face | 0 flips on all ten faces (this test's grid does not reach the micrometre slivers at the cap corners, Table 3.3) |

One face per sheet, every face an untrimmed rectangle, every edge a seam the shaper can name (band edges, apex, tuck edges, the cap seams, the outline round each tip). The volume agrees with OpenCascade's to 0.001 %, where the one net's read 1.7 % apart: Why is not measured (A: probably OpenCascade's integration copes better with ten faces of moderate shape than with one face that collapses to points at the tips).

### 3.7 The exact body with a longer tail cap: G2 by construction everywhere but the eight corners

Table 3.2 says the exact body folds only in its tuck, after s 0.928, where the tuck is under about 1.2 mm wide. Moving the tail cap's seam to s 0.92 (x 9.9 cm, so the cap holds the last 16 cm of outline) puts that stretch inside the cap, which is not built from the tuck's lines. Measured (M, `PATCH_CUTS='[0.05,0.92]'`, exact ties, parametric energy):

| Check                                   | Result                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body folds (deck, rails, tucks, bottom) | **none** (the fold test to both cap seams); and no fold-back across any seam: every seam read with the solid's own outward orientation of both faces (`PATCH_PART=solidseams`) stays under 23.2 degrees beyond 0.1 cm of its ends, and to rounding beyond 1 cm. Right at a corner point the angle reads up to 160 degrees, where the cap's normal is not defined (its straight corner) |
| Body seams                              | **G1 7.7e-11 deg, G2 1.3e-10 1/cm at most**: by construction, to rounding                                                                                                                                                                                                                                                                                                              |
| Caps' folds                             | **none**, the corner slivers of Table 3.3 included (nose cap 46 x 17, tail cap 50 x 17)                                                                                                                                                                                                                                                                                                |
| Cap seams beyond 1 cm of a corner       | G1 and G2 to rounding; the apex round both tips too                                                                                                                                                                                                                                                                                                                                    |
| Cap seams within 1 cm of a corner       | up to 0.64 degrees (nose), **23 degrees** (tail, the deck rail's end)                                                                                                                                                                                                                                                                                                                  |
| Corner spread at 1e-3 / 1e-4 cm         | nose 0.010 / 0.012 (band edge), 0.054 / 0.040 (tuck edge); tail 0.057 / 0.058, 0.015 / 0.015 degrees: small, not zero: not G1                                                                                                                                                                                                                                                          |
| Times                                   | whole board warm 40 ms (one factor for every column, plus the caps); an edit 1.1 to 2.0 ms; an edit at the nose cap's seam 12.8 ms                                                                                                                                                                                                                                                     |
| Distance from today                     | Table 3.8, middle column: body as the paper's but the band edge 0.29 mm; caps 1.5 and 3.8 mm                                                                                                                                                                                                                                                                                           |
| STEP                                    | see below                                                                                                                                                                                                                                                                                                                                                                              |

**STEP of this variant** (M, `clean-patches-step.occt.test.ts` with `PATCH_CUTS='[0.05,0.92]' PATCH_TIE=exact PATCH_METRIC=parametric`): geom's `checkBrep` ok, largest edge gap 1.7e-13 cm; 476 kB, 5,090 entities, **5,316 controls** (body faces 46 columns along; caps 46 x 9 and 50 x 9, twice each); OpenCascade reads **one valid solid, 10 faces, 20 edges, 12 vertices**, tolerance growth 2e-6 mm; inside and outside right; **volume 27.3804 L ours, 27.3799 L OpenCascade's** (0.002 %); its own fold test on OpenCascade's evaluation: 0 flips on all ten faces.

So **this variant meets "G2 at every seam by construction" except at the eight corners** (which no exact tie can meet, section 2), has no fold anywhere the fold test reads, and keeps the paper's edit speed. Its costs are the caps' distance from today (1.5 mm at the nose, 3.8 mm over the tail's last 16 cm) and the corners (not G1; 23 degrees of normal angle along the tail cap's rail end within a centimetre of its corner). Which tail it suits depends on how much of the tail the cap must take: here the thin tuck sets it.

## 4. One net against one surface per element (stage 4)

All on the Shortboard; D is the paper and the tips study, M this probe.

|                                     | One net per half (the paper)                                                                                                                           | Per element, exact ties, caps at s 0.05 / 0.92                                                                | Per element, per-column ties, caps at s 0.05 / 0.95               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Faces                               | 2 (half and mirror), or 8 cut out by knot insertion                                                                                                    | **10** native, untrimmed; the outline an edge all round                                                       | 10, as left                                                       |
| Control points in the file          | 4,464 (D)                                                                                                                                              | 5,316 (M: body faces 46 columns along; caps 1,728)                                                            | 5,484 (M)                                                         |
| With `K` rebuilt region by region   | about 3,400 (A)                                                                                                                                        | about 3,900 (A)                                                                                               | about 3,900 (A)                                                   |
| Whole board, warm                   | 5.1 ms (D)                                                                                                                                             | 40 ms (M)                                                                                                     | 172 ms (M)                                                        |
| A drag in the body                  | 1.2 to 3.0 ms (D)                                                                                                                                      | **1.1 to 2.0 ms** (M)                                                                                         | 2.8 to 7.0 ms (M)                                                 |
| A drag at a cap seam                | (no caps)                                                                                                                                              | 12.8 ms (M: the cap re-solved)                                                                                | 18.7 ms (M)                                                       |
| A shared curve moved (band)         | 1.2 ms (D): one net                                                                                                                                    | 1.25 ms (M): the column's chain, both sides at once                                                           | 4.4 ms (M)                                                        |
| G2 by construction                  | every seam, the mirrors too (D)                                                                                                                        | **every seam but the 8 corners** (M: 1e-10)                                                                   | the apex and the cap seams; not the band and tuck edges           |
| G2 by a tie that is not exact       | -                                                                                                                                                      | -                                                                                                             | band edge G1 0.103 deg, tuck edge 0.066 (M): over the 0.05 budget |
| Only G1 or less                     | the poles at the tips: not even G1, folded (D)                                                                                                         | **the 8 corners: not G1** (0.01 to 0.06 deg at 1e-4 cm; 23 deg along the tail cap's rail end within 1 cm, M)  | the 8 corners: 0.3 to 4.5 deg (M)                                 |
| Folds                               | nose 8 cm, tail 2.5 cm, tuck 0.929 to 1 (D); with the tips study's faired caps at 0.05 / 0.92: 8 flips beside the tail cap seam, poles 3 to 21 deg (M) | **none** (M)                                                                                                  | micrometre slivers at the 8 cap corners (M)                       |
| Tips                                | poles, folded (D); faired caps instead: 2.4 mm (nose), 7.4 mm (tail) from today (M)                                                                    | caps, fold-free, 1.5 mm (nose) and 3.8 mm (tail, 16 cm) from today (M)                                        | caps, 1.6 and 2.4 mm (M)                                          |
| Body from today                     | 0.15 mm body, 0.2 apex (D)                                                                                                                             | 0.17 body, 0.29 band edge, 0.10 apex (M)                                                                      | 0.24 body, 0.05 apex (M)                                          |
| STEP read by OpenCascade            | 1 valid solid, 2 faces; volume 1.7 % off ours (D)                                                                                                      | 1 valid solid, 10 faces, 20 edges; volume 0.002 % (M)                                                         | 1 valid solid, 10 faces, 20 edges; volume 0.001 % (M)             |
| Editor taps                         | the same map (D)                                                                                                                                       | the same map: deck, bottom, rails as faces; a cap is Outline (nose) or Tail, the corner by its stretch of `u` | the same                                                          |
| Rules and ties, lines of study code | 330 (D, `clean-net.ts`)                                                                                                                                | 1,138 in `clean-patches.ts` (M, `wc -l`), of which about 450 the chain and 690 the caps and the B-rep         | the same file                                                     |

**What is easier with one surface per element:**

- **The tips.** A cap replaces the pole. On the Shortboard, with exact ties, nothing folds anywhere (the one net folds over 8 cm at the nose); the caps carry the tip's fine knots, the body does not.
- **The thin tuck,** two ways: either the per-column ratio (each element runs at its own speed, the stop rule's cause removed, at a G1 cost), or a cap long enough to hold it (exact, at a distance cost).
- **STEP and the editor.** Ten native faces, each an element the shaper names; the outline is a real edge; OpenCascade's volume agrees with ours to 0.001 %.
- **The stringer.** No mirror seam: the deck and the bottom are single sheets; a vee is a knot.

**What is harder:**

- **The eight corners.** Not G1 by any exact tie (section 2), and measured not G1 (Tables 3.5, 3.7). Making them G1 needs a local construction geom does not have; G2 there needs higher degree than cubic.
- **The caps let go of the lines**, and are 1.5 to 3.8 mm from today's nose and tail. Holding more lines in a cap is untested and was where the tips study's faired caps folded again (D).
- **More code** (about 3.5 times the paper's rules) and **more control points**, not fewer.
- **Per-column ties** (the variant that keeps the tail's cap short) break the plan's G1 gate at the band edge by two times, and make the whole board 35 times slower to build.

**What did not move:** the plan's 2,000 control points per board is met by neither model (about 3,400 to 3,900 even with a per-region `K`, A). In the body the two models need the same columns along: the band edge sets them (Table 1.1).

### Recommendation

**Per-element sheets with exact ties and caps (section 3.7)** as the next design to carry forward, rather than the paper's poled net or the one net closed by faired caps. Against the paper's net: no fold at the tips or in the tuck. Against the one net with the tips study's faired caps over the same stretches (the hybrid the brief names, measured here beside it): its caps are about half as far from today (1.5 against 2.4 mm at the nose, 3.8 against 7.4 at the tail), its corners spread 0.01 to 0.06 degrees at 1e-4 cm against 3 to 21 at the hybrid's four flattened corners at 1e-6, it has no fold where the hybrid keeps 8 flips beside its tail seam, and it gives ten native faces with no stringer seam. (The tips study's earlier faired caps at 0.05 / 0.78 were fold-free too, D, but 9 to 31 mm off the lines.) It keeps the paper's drag times, G2 by construction at every seam but the eight corners, and the tap map. It is a hybrid in one sense: in the body the elements are exactly the one net's columns split at their seams with each element's range of `v` its own (section 2: exact per-element ties allow nothing more), and what is genuinely new is the caps and the full-width deck and bottom. Do not claim more for it than that.

It is not ready, for three reasons, in order:

1. **The caps' distance from today** (1.5 mm at the nose, 3.8 mm at the tail) is outside the paper's proposed import gate (0.5 mm within 5 cm of a tip, D). The next probe: a cap that also holds the contours and the band and tuck edges where they enter it, tested with the fold test.
2. **The eight corners are not G1.** At 1e-4 cm the spread is 0.01 to 0.06 degrees on this board, but along the tail cap's rail end it is 23 degrees within a centimetre of the corner. Either accept a designed singularity there (the owner's call: say so in the spec), or build the local G1 construction (extra knots and varying ties near each corner) in geom.
3. **Where the cap starts is set by the data** (here the thin tuck forced the tail cap to 16 cm of outline). It must be a rule (for example: where the tuck or the band falls below a stated width), and it must be checked on the nine boards.

If the owner will not accept a cap that leaves the lines, or eight corners that are not G1: **the per-column variant** (Table 3.2, last row) keeps the caps shorter and the tuck unfolded, at the price of G1 0.1 degrees at the band edge, which breaks the plan's gate. The paper's poled net cannot be recommended: it folds at both tips and in the tuck (D). The one net with faired caps is fold-free only when its caps let go of the lines by more than this layout's (D and above).

### Unknowns

- The other eight boards (none built here, but the fish and swallow tails: section 5), a pin tail, the funboard.
- A cap that keeps more lines: does it stay fold-free?
- The view mesh (`geom/mesh` on ten faces) and the drag-to-pixels time.
- Whether the corner sliver folds of the per-column variant matter for CAM offsets.

## 5. The notch (stage 5)

Written to `.claude/CLAUDE.md`'s "Changing kernel math". Code: `tailSeam`, `stringerEnd` and the changes to `buildCap` in `test-support/clean-patches.ts`; the plan-containment check in `test-support/clean-contain.ts`. **Done: the fish and swallow tails of the two notched shortboards (M). Not done: the lips (as knot lines of the bottom) and two halves (a deck and bottom carrying both outlines), as before.**

The report that started it: on the experimental branch's 3D page the top deck ran over the V cut out of the fish and swallow tails. It did, and none of the paper's checks could see it: the fold test, the seam continuity and the analytic oracles all pass on a sheet that covers air. The check that encodes the complaint is new (below), and the fix is judged by it.

### The check: plan containment (M)

Every face is sampled on a 160 x 60 grid; each sample is projected to plan and tested against the full closed outline of the authored board (`buildLoop(loopDefOf(outline, corners))`: the exact outline with its corner radii, spacing 0.02 cm), both for being inside it and for its distance to it. A sample outside by more than the tolerance is counted. The tolerance is `CLEAN_BUDGET.curveFit` (the outline curve is held to it) plus the reference polyline's chord sagitta at the smallest corner radius: 0.0053 cm on the notched boards, 0.0051 on the Shortboard. Never loosened: a face that fails is wrong.

Before, with the seam at s 0.95 (right for the Shortboard) and the paper's cap:

| Board   | Face                    | Samples outside, of 9600 | Furthest outside (cm) |
| ------- | ----------------------- | -----------------------: | --------------------: |
| fish    | deck / bottom           |                282 / 310 |           4.89 / 4.99 |
| fish    | tail cap, upper / lower |              6572 / 7814 |           3.99 / 4.48 |
| swallow | deck / bottom           |                470 / 492 |           6.78 / 6.83 |
| swallow | tail cap, upper / lower |              6608 / 7786 |           4.72 / 5.01 |

The body's last columns run across the V (x between the wing tips and the crotch), and the cap, built for a tip at the end of the outline, spans what is left. Moving the seam alone (s 0.88 and 0.85) was not enough: 2,500 to 2,600 samples of each cap were still outside, up to 6.7 cm, because the cap's stringer stations sat in the V.

After (the construction below), `PATCH_PART=notch` on the three shortboards: **0 samples outside on every face of all three**; the least-covered faces are within 0.0027 cm of the outline, the tail caps within 0.0014 cm (swallow) and 0.0021 cm (fish).

### Formulation

The same cap as section 2 (one faired sheet over the tip, the outline as its apex row, vertical there, the stringer's stations on its middle column), with four changes that apply **only where the outline's x is nearer the tail's end somewhere short of the crotch than at it** (a notched tail, tested to `CLEAN_BUDGET.curveFit`). On any other tail every one of them is the identity: the Shortboard's nose cap (3128 control values) and tail cap (2856) and its body net (16416) are bit-for-bit those of the commit before (M, a one-off comparison, not kept as a test).

1. **The seam is a rule (`tailSeam`).** The tail cap starts where the outline, running to the tail on the outer rail, first reaches x = `z`, the notch zone: 1.5 times the crotch's x, the sections model's `tail.zone` under `auto` (9.87 cm fish, 16.92 cm swallow; the study reads it from the outline's first knot, as board2's `RailsBoard` has no `tail` field). Every column of the body then lies wholly at x > z, in board. s 0.8827 fish, 0.8427 swallow; any other tail keeps its own cut (0.95). The 1.5 is the sections model's; the cap does not derive it.
2. **The stringer's stations lie on the stringer (`stringerEnd`).** The board's centreline ends at the crotch, short of the apex line's end (the wing tips): the stations are spread over the s the stringer takes from the seam to the s at which its x first reaches the crotch's (bisection on the stringer curve), not to s = 1. (Stations read at `s_t + (1 - s_t) f` sat in the V: the cap's stringer then ran to the V and back.)
3. **One tie scale along w, `lam_w = 2 |s_end - s_t|`** for the deck end's and bottom end's second and third rows, in place of `2 (1 - s_t)`. The cap's w-speed at the seam is then the speed that the stringer's run to the crotch needs. With `2 (1 - s_t)` the stringer runs at about twice that speed, overshoots the crotch and returns: a zigzag with 761 to 838 normal flips round the crotch (M, on the two caps), none after. The scale is one number for the whole cap, not one per column: the cross-boundary derivative row is then an exact multiple of the body's along the whole seam, as in section 2 (A); per-column scales would make it so only at the columns' own points. Exact G2 is kept (below).
4. **Five stations per side and two spare knots in w in each half** (default: three and none; the stations are `3 + spare knots`). With three, the stringer's meridian between the last station and the apex, the crotch's short end face between two edge rounds, is left to fairness alone; with the apex tie's curvature ratio carried across the apex, fairness backtracks into the V there: the stringer's least x is 0.28 cm short of the crotch's (swallow) and 0.13 cm (fish). **The pair was found by a scan, not derived** (`PATCH_PART=captrial`, Table 5.1), and the scan says two things. The solver's conflicts are predicted by counting: the middle column has `7 + 2 spare` degrees of freedom in x for the stations' `2 n` conditions, and a condition is dropped exactly where `n > 3 + spare`, that is (0, 4), (0, 5) and (1, 5): all 16 cells, both boards. The backtrack is not predicted: it shrinks as the last station nears the apex and is 0.0000 in (2, 5) and (3, 5) on both boards, two neighbouring cells, a region. (1, 4) also contains both boards, but its neighbours leak or conflict; it is not used, and (2, 5) is the smaller cell of the region.

Table 5.1. The stringer's least x less the crotch's (cm), swallow / fish, over spare knots in w (rows) and stations per side (columns). 0 is no backtrack. "conflict": the solver drops a condition (more stations than the middle column has freedom for: `n > 3 + spare`); 14 and 6 normal flips on the fish at (3, 2) and (3, 3), none anywhere else. Bold: the default on a notched tail.

| spare knots | 2 stations    | 3             | 4                  | 5                   |
| ----------: | ------------- | ------------- | ------------------ | ------------------- |
|           0 | -0.67 / -0.32 | -0.28 / -0.13 | conflict           | conflict            |
|           1 | -0.68 / -0.33 | -0.32 / -0.15 | -0.0005 / -0.00003 | conflict            |
|           2 | -0.71 / -0.34 | -0.39 / -0.18 | -0.043 / -0.017    | **0.0000 / 0.0000** |
|           3 | -0.69 / -0.33 | -0.40 / -0.19 | -0.114 / -0.051    | 0.0000 / 0.0000     |

### Continuity class

Unchanged from section 2: the cap's seams are exact (G2 by construction, to rounding) except in the 3 x 3 block at each of the cap's four corners; the apex row is G2 by the same tie; the tip is C1 in u (a double knot), G2 by symmetry. Measured on both notched tail caps (`PATCH_PART=caps`, `CLEAN_BOARD`): G0 gap at most 1.9e-14 cm; G1 beyond 1 cm from a corner at most 1.1e-12 degrees; G2 jump beyond 1 cm at most 1e-13 per cm; no normal flip in either half of either cap; constraint residual 3e-11 cm. The corners are as in section 2 and larger than the Shortboard's: the normals of the three sheets differ by 5.7 degrees (fish) and 7.0 degrees (swallow) at 1 cm from the band-edge corner, and 6.2 and 10.3 degrees at the tuck-edge corner, down to about 2 to 5 degrees at 0.01 cm (Shortboard nose: 0.3 to 0.8).

### Behaviour at the crotch, the wing tips, the stringer and the apex

- **Crotch.** A concave corner of the outline, radius 0.2 cm (authored), in the middle of the cap at u = 1/2: a vertical wall on the apex row, rolling to the deck and the bottom over its own edge rounds, the stringer's meridian a C open to the board. The apex row is the outline curve exactly (its fit to the authored outline is `curveFit`, 0.005 cm; the cap adds nothing). Nothing of the cap is outside the outline.
- **Wing tips.** Two convex corners of radius 0.6 cm on the apex row, inside the cap. The rails of the body end at the seam, before them: **the rail section at a wing tip is not designed, it is the fairest sheet between the seam's rail section, the outline and the stringer's stations** (section 2's last failure mode, now at a corner). Whether the tuck is a hard edge there is the owner's open decision 5 (`docs/design/one-model-plan.md`).
- **Stringer.** Ends at the crotch (the board's centreline does not exist in the V); its stations are the paper's stringer lines between the seam and there.
- **Apex.** As section 2: the outline in plan, the apex height in z, vertical.

### Assumptions

- The tail is at x = 0, nose toward +x, and the board is mirror-symmetric (the cap's mirror rule).
- One crotch on the stringer and a single wing tip per side (V, fish, swallow). A notch with several teeth (a bat tail's) needs a different seam rule; `tailSeam` takes the first crossing of the zone and does not look further.
- The outline's x falls to the zone on the way to the wing tip once (the bisection finds the first crossing), and the stringer's x falls to the crotch's on its run (it finds the first).
- The zone is 1.5 times the crotch's x, from the sections model; an authored zone that is not `auto` is not read here.

### Known failure modes

- **A second tie scale.** `lam_w` reads the stringer's run and the cap's w-tie reads the body's seam rows; a board whose stringer curves very differently from its deck seam would break the pairing. Both notched boards agree to the tolerance; nothing else is measured.
- **Five stations and two spare knots are a measured choice** (Table 5.1: (2, 4) and (3, 4) do not contain the swallow, (3, 2) and (3, 3) flip on the fish; the conflict bound `n <= 3 + spare` is a count for these knots across the rail). A deeper notch, a different crotch radius or another number of knots across the rail may need another pair. The containment check on the board fails first. It is a study part (`PATCH_PART=notch`), and `clean-native.test.ts` runs a coarser version of it (100 x 36 samples per face on a 0.05 cm loop) on every commit, on the natively authored fish and swallow (`docs/design/clean-native.md`).
- **The corner blocks** are larger than on the Shortboard (5.7 to 10.3 degrees at 1 cm), so a notched tail's three-sheet corners are the part to look at in 3D and in a CAM offset.
- **The cap's rail section is not the shaper's** (above): the contours, band and tuck edges end at the seam.

## 6. Method (rerunnable)

Code (study only, skipped unless `COMPILE_STUDY=1`): `packages/board2/src/study/clean-patches.measure.test.ts`, `clean-patches-step.occt.test.ts`, `test-support/clean-patches.ts` (the chain, the caps, the faces and their B-rep), an optional `keep` filter added to `test-support/fit-measure.ts` (default: unchanged; the paper's own measure was not rerun after the change), and one more cap entry in `clean-tips.measure.test.ts`. It reuses the paper's probe (`runProbe`: the import fits and the paper's net and normals) and the tips study's fold test. No solver, basis or least-squares code was written: the column chains and the caps are `prepareFairSolver` / `solveFairInto` with geom's raw rows, DOF rules (`fix`, `mirror`, `offsetFrom`) and constraints; the cap's edges and ties are `refineKnots`, `subCurve`, `reverseCurve`, `reparameterize`, `removeKnot`; the faces `splitSurface`; the B-rep `makeBrep`, `orientBrep`, `checkBrep`, `writeStep`; continuity `boundaryContinuity`; projection `projectPointsToSurfaceInto`.

```
OUT=<dir>; T="pnpm --filter @openshaper/board2 exec vitest run src/study/clean-patches.measure.test.ts"
COMPILE_STUDY=1 PATCH_PART=knots  COMPILE_OUT=$OUT $T     # Table 1.1 (seconds)
COMPILE_STUDY=1 PATCH_PART=body   COMPILE_OUT=$OUT $T     # Tables 3.1, 3.2 (PATCH_TIES, PATCH_METRICS: JSON lists)
COMPILE_STUDY=1 PATCH_PART=tuckdiag COMPILE_OUT=$OUT $T   # the tuck's chords and derivative near the tail
COMPILE_STUDY=1 PATCH_PART=caps   COMPILE_OUT=$OUT $T     # Tables 3.3 to 3.5 (PATCH_TIE, PATCH_METRIC, PATCH_STATIONS)
COMPILE_STUDY=1 PATCH_PART=notch  COMPILE_OUT=$OUT $T     # section 5: plan containment of every face (CLEAN_BOARD is ignored: the three shortboards)
COMPILE_STUDY=1 PATCH_PART=captrial CLEAN_BOARD=swallow-shortboard COMPILE_OUT=$OUT $T   # Table 5.1 (CAP_TRIALS: JSON list of {spare, stations}); and fish-shortboard
COMPILE_STUDY=1 PATCH_PART=time   COMPILE_OUT=$OUT $T     # Table 3.7 (PATCH_REPS)
COMPILE_STUDY=1 PATCH_PART=import COMPILE_OUT=$OUT $T     # Table 3.8 (seconds)
COMPILE_STUDY=1 PATCH_PART=solidseams COMPILE_OUT=$OUT $T # every seam with the solid's own orientation (section 3.7)
COMPILE_STUDY=1 TIPS_PART=folds TIPS_VARIANTS='["cap s 0.05/0.92 holds 12"]' COMPILE_OUT=$OUT pnpm --filter @openshaper/board2 exec vitest run src/study/clean-tips.measure.test.ts   # the hybrid's folds
COMPILE_STUDY=1 pnpm --filter @openshaper/board2 exec vitest run -c vitest.occt.config.ts src/study/clean-patches-step.occt.test.ts --disableConsoleIntercept   # section 3.6, about 5 min
```

Defaults: the per-column ties with the scaled energy, caps at `PATCH_CUTS='[0.05, 0.95]'`. Section 3.7: add `PATCH_CUTS='[0.05,0.92]' PATCH_TIE=exact PATCH_METRIC=parametric` (`PATCH_TIES='["exact"]'` for the body part). The board options are the clean probe's (`CLEAN_BOARD`, `CLEAN_GS`, ...); the default is the paper's probe board. Every part except `time` and `import` also runs on the boards read from their authored data instead of from today's engine: add `CLEAN_SOURCE=native` (`CLEAN_K`, default `rail`, and `CLEAN_MIN`, default 2, then apply; `docs/design/clean-native.md`).

## 7. Questions for the owner

1. **Carry forward per-element sheets (deck, bottom, two deck rails, two tucks, two caps), with exact ties?** _Recommendation: yes_ (section 4): fold-free on the Shortboard, G2 by construction at every seam but eight corners, STEP as ten named faces, drags as fast as the paper's.
2. **The eight cap corners cannot be G2, and are not G1 as built.** Accept them as a designed singularity of the spec (tiny on the Shortboard's nose, up to 23 degrees within 1 cm of the tail cap's corner), or ask for the local G1 construction in geom? _Recommendation: ask for G1 there (a geom feature), and accept that G2 at those eight points is out of reach with cubic sheets._
3. **The caps give up the contours and the band and tuck edges inside them** (1.5 to 3.8 mm from today). Is a cap the shaper edits only through the outline, the stringer and the seam acceptable? _Recommendation: no, not as is; the next probe makes the cap hold the lines where they enter it, and the import gate (0.5 mm within 5 cm of a tip) stays._
4. **Where a cap starts: a rule, or a handle?** _Recommendation: a rule (the outline's knots and the band and tuck widths decide it), shown to the shaper, not a handle._
5. **Per-column ties (G1 0.1 degrees at the band edge) as a fallback** if 3 fails? _Recommendation: keep it measured, not chosen; it breaks the plan's 0.05 degree gate._
6. **Control points: neither model meets 2,000 per board.** _Recommendation: drop the target or restate it per face; the band edge sets the body's columns in either model._
7. **Next step.** _Recommendation:_ a cap that holds its lines (fold test, distance), then the nine boards with a cap-start rule, then the notch inside a cap; geom's corner construction in parallel.
