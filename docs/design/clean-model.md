# The clean patch model: the surface the editor edits is the surface that is exported

Prepared 2026-12-02 on branch `clean-model`, from `58cbfd2` of `experiment/nurbs-overhaul`. A paper with one bounded probe on the Shortboard. No production code, no file format and no editor step is changed.

Every number is marked **M** (measured here, by the command given), **D** (from a document) or **A** (assumed). Lengths are in mm unless stated; the engine works in cm.

> **Status: sections 1 to 3 written; the probe and sections 4 to 10 follow.**

## Summary for the shaper (one page)

_To be written last, from the sections below._

## 1. The model

### In plain words

Each half of the board is **one smooth sheet of control points**, like a net thrown over the board. It runs **along** the outline, from where the nose crosses the stringer, around the rail, to where the tail crosses the stringer. It runs **across** from the deck's centre line, over the deck, down the rail past the apex, under the tuck and across the bottom to the bottom's centre line. The two halves meet along the stringer (deck and bottom) and at the two tip crossings, and they meet there by construction: the edge of one is the edge of the other.

The patches the Patches look shows are **regions of that sheet**, cut along lines that run the length of the board:

```
 across (v) ->   deck stringer | deck panel | band edge | deck rail | APEX | tuck | tuck edge | bottom panel | bottom stringer
 along (s): nose crossing .. nose corner .. rail zones .. tail corner .. tail edge .. tail crossing

          s = 0 (nose, on the stringer)
            |
   +--------+--------+--------+--------+   v = 0     deck stringer   (shared with the other half)
   |  deck panel (collapses to a point |
   |  at each tip: the band edge meets |
   |  the stringer there)              |
   +===================================+   band edge  (a line on the surface)
   |  deck rail  | corner | zones | ...|
   +===================================+   apex       (the outline, exactly, in plan)
   |  tuck       | corner | zones | ...|
   +===================================+   tuck edge
   |  bottom panel (a point at each tip)
   +--------+--------+--------+--------+   v = end   bottom stringer (shared)
            |
          s = 1 (tail, on the stringer)
```

Rail zones, the corners (fillets) and the tail edge are stretches **along** the sheet between lines across it; the deck, the rail, the tuck and the bottom are stretches **across** it between lines along it. A face of the exported solid is one such rectangle, cut out of the sheet exactly (knot insertion), so its edges are the same curves as its neighbours'.

What makes this different from today: **the lines are the design.** The shaper's outline, rocker, deck line, deck and bottom contours and the rail's numbers set a small number of lines that run the length of the board (section 2). The sheet passes through every one of them exactly. Between them, the sheet is the smoothest surface that does so. Nothing is lofted, sampled or fitted when the board is built or edited.

### Exactly

- **One net per half,** `N(s, v)`, a tensor-product B-spline of degree 3 in both directions (the layout stage 6 measured, `compile-study.md` 6a, D).
- **Along, `s` in [0, 1]:** one clamped cubic knot vector `K`, shared by every design curve of the board. `s` is a fraction of the outline's length, nose crossing to tail crossing. Interior knots are simple (C2). A designed corner with no fillet (a notch's hard corner) is a triple knot (C0); none on the Shortboard.
- **Across, `v`:** a clamped cubic knot vector with a simple knot at every line's `v`, plus spare knots beside the stringers and the apex (section 7). Each line has a fixed `v`, chosen once for the board from the lines' typical spacing and frozen, so an edit does not move it.
- **Ranges across** (each one patch): deck panel (deck stringer to band edge), deck rail (band edge to apex), tuck (apex to tuck edge), bottom panel (tuck edge to bottom stringer). Their boundaries are lines, so they are knot lines of the net.
- **How the patches meet.** Every seam is a knot line of one net, so the patches either side share the boundary curve by construction and meet with the net's continuity there: **C2 at a simple knot (G2 and more), G1 or C0 only where a knot is repeated on purpose** (a designed crease: a hard rail edge, a vee crest, a channel lip, a notch's corner). No seam needs a matching construction, so none can fail.
- **The stringer and the tips.** Each half's net is built with its across tangent along y at both stringers (v = 0 and the last v), and its along tangent along y at both tip crossings; the mirror half is the same net with y negated. That is G1 by construction and, for a surface meeting its mirror square, G2 as well (section 7).

### Why one net per half, and not separate patches

|                           | One net per half (chosen)                                                                                        | Separate patches with seam constructions                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Shared edges              | Free: a knot line is one curve for both sides                                                                    | Each seam's curve must be passed to both patches; rows either side must be matched         |
| G2 at a seam              | Free: a simple knot                                                                                              | Needs three rows either side tied by a G2 condition at every seam, re-solved on every edit |
| Different knots per patch | Not possible: every s-knot runs across every range (stage 6: the deck asked for 20 spans, the net gave it 48, D) | Possible                                                                                   |
| Faces for STEP            | Cut out exactly by knot insertion                                                                                | Native                                                                                     |
| Tips                      | The panels collapse to a point (a pole) at each tip                                                              | A cap patch per tip, with an N-sided G2 filling problem                                    |

The cost of one net is the shared s-knots (about 2.5 times more columns than the deck panel alone needs, stage 6, D). The gain is that "G2 at every seam" is a property of the layout and not a check that can fail after an edit. It is the same layout stage 6 measured, so its seams, poles and STEP are known to work as a net (D); what is new here is where the control points come from.

### What needs its own patch, or a choice

- **The swallow's notch.** Along the notch wall the band edge turns back toward the nose, so the deck panel's columns (each pairs a band-edge point with the stringer point at the same x) would fold (stage 6b, D: 1.6 to 2.6 mm). The notch needs its own net: the rail ring continues round the notch as part of the half's net, and the deck and bottom between the wing's tail edge and the notch wall become a second net bounded by the band edge along the notch wall, the band edge along the wing's end, and the stringer behind the crotch. Not probed here (section 8).
- **Channel lips.** In this model a lip is a line, placed by a rule relative to the outline (for example: the tuck edge moved in by the channel's inset), not a fraction of the half width. So a lip is an iso-line of the net by construction, and a crease is a repeated knot at its v. That removes stage 6's obstacle (D: the y-fraction parameter could not carry a lip). Not probed here.
- **Two different halves (asymmetric boards).** The two nets must share the stringer lines exactly, so both halves use one knot vector `K` and one stringer line. Each half's outline is then parametrised by the shared `s`, not by its own length. A choice for the owner (section 10), not probed.

## 2. The design curves (the shaper's intent), and the rail

### In plain words

A shaper's intent becomes a short list of curves that run the length of the board, each a B-spline on the same knot vector, plus a few numbers per station. The surface is built from them by fixed rules, the same rules every time, with no fitting, no inverse, no unit normal of a curve, no soft minimum and no clamp. Every line the rules produce lies on the board exactly.

### The design curves

All are cubic B-splines in `s` on `K`; "law" means a 1D B-spline (a number that varies along the board), "curve" a 2D one. Index `i` is a control column.

| Design curve                                                             | What it is                                                                                                                                                                                                                    | Kind                                      |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Outline** `O(s)`                                                       | The board's outline in plan, nose crossing to tail crossing, corners and tail shape included. It is the apex line in plan, exactly                                                                                            | 2D curve                                  |
| **Deck line** `zd(s)`, **rocker** `zr(s)`                                | The deck's and the bottom's heights on the stringer                                                                                                                                                                           | 1D laws                                   |
| **Band** `b(s)`, **tuck** `t(s)`                                         | How far in from the outline the deck and the bottom start to turn (cm)                                                                                                                                                        | 1D laws                                   |
| **Hardness** `ρd(s)`, **tuck shape** `ρt(s)`                             | How square each blend is (today's conic ρ)                                                                                                                                                                                    | 1D laws                                   |
| **Apex** `α(s)`                                                          | Where the apex sits between the bottom's and the deck's tangents at the wall                                                                                                                                                  | 1D law                                    |
| **Edge heights** `zqd(s)`, `zqb(s)` and **edge slopes** `σd(s)`, `σb(s)` | The deck's and the bottom's height at the band edge and how steeply they run toward the outline there                                                                                                                         | 1D laws                                   |
| **Deck and bottom contours**                                             | At each station, the contour from the stringer to the band edge, as its drop at fixed fractions `g` of the way across (0 at the stringer, 1 at the band edge). Between stations each fraction's drop is a law along the board | numbers per station, one law per fraction |
| **Bottom contours** (vee, concave, channels)                             | A contour is a change to the bottom lines' heights (vee, concave) or extra lines placed from the outline (channel lips)                                                                                                       | laws                                      |
| **Fins**                                                                 | Unchanged: placed on the surface, not part of it                                                                                                                                                                              |                                           |

### The rules that turn them into lines (per control column `i`)

1. **The outline's normal, on its control polygon.** `n_i` is the unit vector square to the chord from control point `i - 1` to `i + 1`, pointing in. It is computed from control points, not from the curve, so the lines built with it are B-splines. At each tip the first two columns take the tip's own direction (the stringer's), so the tip stays a mirror.
2. **Band edge and tuck edge.** `q_i = O_i + b_i n_i`, `p_i = O_i + t_i n_i`.
3. **Panel lines.** On the deck, the line at fraction `g` sits at `(q_i.x, g q_i.y)` with height `zd_i - (zd_i - zqd_i) φ_g,i`; `φ_g` is the contour's drop at `g`, blended from the stations and placed at the column's x. The deck stringer line is the `g = 0` line (height `zd`), the band edge the `g = 1` line. The bottom likewise from `p_i`, `zr` and `zqb`.
4. **Rail lines.** The deck blend is today's conic, built at the column: foot `(q_i, zqd_i)`, shoulder `(O_i, τd_i)` with `τd = zqd + b σd`, apex `(O_i, za_i)` with `za = τb + α (τd - τb)`, weights `(1 - ρd, ρd, 1 - ρd)`. Its points at fixed conic parameters are the rail lines. The tuck likewise. The apex line is `(O_i, za_i)`.
5. **The sheet through the lines.** Column `i` of the net is the smoothest cubic across (least bending energy) that passes through the lines' i-th control points and has its tangent along y at both stringers and vertical at the apex. That is one fixed linear map, the same for every column, so the sheet's iso-line at each line's v **is** that line, along the whole board.

Rule 5 is the only one with a solve in it, and the solve is the same small factored system for every column (geom's fair solver, one factor per board, one triangular solve per column). It is a construction, not a fit: the lines are met exactly and the bending energy only decides what the lines leave free. The probe checks this by changing the energy's weight and finding the net unchanged.

### The rail: what `band` and `tuck` become

Today the band is measured square to the outline, through the outline's unit normal, read off the panel by an inverse, then softened and clamped near the tips (stage 1, D). None of that is polynomial.

Here the band is measured square to the outline **on the outline's control polygon**: the band edge's control point is the outline's, moved in along the polygon's normal by the band. What the shaper types is the band at the control columns. What the board has is the band edge curve that those columns make. Where the outline is gently curved the two agree closely; where the control polygon turns fast (the corners, the nose) they differ, and near the tips the band edge comes round the tip with the outline rather than growing without bound, which is what "across the board" (stage 1's exact strip) did. The probe measures the difference per region (section 9): that is the answer to "what does the shaper see instead, and is it a loss".

The other recipe numbers survive as they are (stage 1, D): hardness and tuck shape are the conic's ρ, the apex is the same fraction between the two tangents, and the edge angles become slopes (no board uses them). The soft minimum, the local-feature-size limits and the clamps go: near the tips the band is whatever the band law says, so a template must keep it inside the board (a check in the editor, not a clamp in the geometry).

### What the shaper sees instead

- **Handles are control points.** The outline is edited by its control points (a B-spline's control polygon), not by Bézier knots with in and out handles; a hard corner is a corner of the control polygon with a repeated knot. Whether to show points on the curve with derived handles instead is a presentation choice (question for the owner, section 10).
- **A station is a place where a contour is set, not a curve the surface is forced through.** The board's section at a station is drawn from the surface itself and passes through every line exactly; between the lines it is the smoothest curve. Dragging a contour handle moves the drop of one line at that station.
- **Laws, not keys.** Every number along the board is a law with its own control points. Today's keys (rail keys, contour keys) become the places where a law's control points sit; a coarse law refined onto `K` is the same curve exactly (knot insertion), so the shaper can keep editing a handful of keys.

## 3. Click a patch, reach its editor

A tap on the 3D board finds a point `(s, v)` of a net. Its range across (which pair of lines it is between) and its stretch along (which knot lines of `K` it is between) name the patch. Today the same question is answered from the view mesh's faces (`patches.ts`, `tap-step.ts`); here it is two lookups in sorted lists.

| A tap on                             | Is, in the net                                              | Chooses (today) | Chooses (this model) | The tap's refinement                                                                                                                                            |
| ------------------------------------ | ----------------------------------------------------------- | --------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The deck                             | deck panel range                                            | Deck            | Deck                 | The station nearest the tap's x (the stations are the contour laws' keys, so this is unchanged)                                                                 |
| The bottom                           | bottom panel range                                          | Bottom          | Bottom               | The contour under the tap: the contour whose lines bound the tap's v, at the tap's s. Exact, from the parameters, where today it is `contourAt` on a plan point |
| A rail zone, a blend, the whole rail | deck rail or tuck range, in a zone's or a blend's s stretch | Rails           | Rails                | The zone or blend whose stretch holds the tap's s                                                                                                               |
| The tail's edge                      | rail ranges, in the tail edge's s stretch                   | Tail            | Tail                 | The tail, no corner                                                                                                                                             |
| A corner in the tail half            | rail ranges, in a fillet's s stretch, x < L/2               | Tail            | Tail                 | That corner (by stretch, not by distance)                                                                                                                       |
| A corner in the nose half            | the same, x >= L/2                                          | Outline         | Outline              | That corner                                                                                                                                                     |
| A fin                                | not part of the net                                         | Fins            | Fins                 | That fin                                                                                                                                                        |

**The owner's mapping survives unchanged.** What changes is how a corner is found: today a tap within 5 cm of the corner's point (`CORNER_PICK_REACH`); here a tap inside the fillet's own stretch, which is the patch itself.

### What each step edits

| Step                | Edits                                                                                                      | Handle the shaper drags                                                                                      | What is rebuilt                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| **Outline**         | The outline curve `O` (and the nose and tail corners' fillets, which are part of it)                       | The outline's control points in plan                                                                         | The columns whose normal or position the point moves (that column and its two neighbours) |
| **Rocker and foil** | The rocker `zr` and deck line `zd`                                                                         | Their control points in the profile, moved up and down (their x comes from the outline's columns; section 7) | One column per control point                                                              |
| **Deck**            | The deck contour's drops at a station, the deck's edge height and slope                                    | A point of the contour at the chosen station, moved up and down                                              | The columns the station's laws reach (between its neighbouring stations)                  |
| **Bottom**          | The bottom contour and the contours (vee, concave, channels): bottom line heights and, for channels, lines | A contour's depth along the board (its law), or a point of the contour at a station                          | As the Deck step                                                                          |
| **Rails**           | Band, tuck, hardness, tuck shape, apex (and the edge slopes)                                               | The rail map's zone ends (the laws' keys) and the rail panel's dials                                         | The columns a key's law reaches                                                           |
| **Tail**            | The outline near the tail: the tail's control points, its corners' fillets, a notch's depth                | The tail's control points, a corner's radius handle                                                          | As the Outline step                                                                       |
| **Fins**            | Fins (not the surface)                                                                                     | As today                                                                                                     | Nothing in the net                                                                        |

**What has to be rebuilt in the editor.** The Deck, Bottom, Rails and Tail steps were built on stations, keyed curves and corner radii (`workspace/`, `store/rails/`). Their screens can stay; what each drag writes changes: a station drag writes a drop at a fraction of the way to the band edge, not a Bézier chain knot in (u, v); a rail key writes a law's control point; a corner radius writes the outline's control points near the corner (a fillet is part of the outline curve, not an arc on a loop). Section 6 sizes it.

## 4. The numbers

Control points, build time, the cost of each kind of edit, and what reaches the pixels in 30 ms.

## 5. The document and the way in

The file format sketch and the two ways today's boards come in.

## 6. What goes and what comes

Modules deleted and added (line counts), and the order of slices with a gate each.

## 7. Kernel-math note

Formulation, continuity class, nose, tail, stringer and apex, assumptions, failure modes, one tolerance budget.

## 8. Risks and unknowns

## 9. The probe (method and numbers)

## 10. Questions for the owner
