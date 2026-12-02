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

All for the Shortboard's plus half (a mirror board: the file holds one half, the solid two). **The probe's board** below is: `K` from the outline's own fit (72 columns), 7 contour fractions (0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 0.95), rail and tuck lines at conic parameters 0.25, 0.5, 0.75, contours fitted along the board (`lines`). How each number was measured is in section 9.

**Control points.**

|                                                                                               |                         Count | Mark                        |
| --------------------------------------------------------------------------------------------- | ----------------------------: | --------------------------- |
| Per half, the net (72 columns x 31 rows)                                                      |                     **2,232** | M                           |
| Per board (two halves)                                                                        |                         4,464 | M                           |
| With 3 contour fractions instead of 7 (72 x 23)                                               |                1,656 per half | M                           |
| With `K` from the outline, band and tuck together (112 columns), 3 fractions                  |                2,576 per half | M                           |
| Cut into patch faces: deck panel 72 x 12, deck rail 72 x 8, tuck 72 x 8, bottom panel 72 x 12 |                2,880 per half | A (from the knot structure) |
| For comparison: stage 6's G2 net, fitted                                                      |                1,530 per half | D                           |
| For comparison: today's STEP fit                                                              |               9,910 per board | D                           |
| The plan's target                                                                             | 2,000 per board with channels | D                           |

The plan's 2,000 per board is not met: this model needs about 2.2 times it, because every s-knot the outline needs (its corners) runs across every row, and the panels need enough contour lines to follow today's contours (section 9).

**Time** (M, median of 50 runs after 5 warm-up runs, Node, one core of this machine; `CLEAN_PART=time`).

| What                                                                                       | Columns rebuilt |       Median ms | p95 ms |
| ------------------------------------------------------------------------------------------ | --------------: | --------------: | -----: |
| Factor the across solve (once per board, or when a line is added)                          |               - | 18 to 21 (cold) |        |
| Every column, first time (cold)                                                            |              72 |        35 to 36 |        |
| Every column and the net (warm)                                                            |              72 |         **5.1** |    6.3 |
| The whole board on a view grid (0.5 cm along x 64 across, positions and first derivatives) |              72 |             9.5 |   13.6 |
| Edit: an outline control point, 2 mm out                                                   |               3 |         **3.0** |    3.3 |
| Edit: a rocker control point, 1 mm                                                         |               1 |         **1.8** |    4.7 |
| Edit: a deck-line control point, 1 mm                                                      |               1 |         **1.2** |    2.0 |
| Edit: a rail control value (band), 2 mm                                                    |               1 |         **1.2** |    2.5 |
| Edit: a deck contour control value (`lines`), 1 mm                                         |               1 |         **2.1** |    2.2 |
| Edit: a station's contour (`stations`), middle station                                     |              24 |             7.5 |   11.1 |

An edit's time is: the rules and the across solve for the columns it reaches, the new net, and the view grid over the s-span those columns reach. The view grid stands in for the view mesh: `geom/mesh` on the net's faces was not run (A). What is cached: the across factor (per board), the outline normals of untouched columns, and every untouched column.

**What reaches the pixels in 30 ms.** The geometry of a drag is 1 to 3 ms for a control-point edit and under 8 ms for a station edit (M), against today's 3 to 7 ms build and 20 to 50 ms mesh (D). The mesh is not measured: a full re-grid of the board is 9.5 ms (M), a CDT mesh of the faces is unknown (A). On the Shortboard the budget looks met with room; a long board's column count follows the outline's knots, not its length (A, not measured).

## 5. The document and the way in

### The file (a sketch, not a decision)

A board file holds the design curves and nothing derived from them. Every array of numbers is a list of control values on the one knot vector, so the file is small and the surface is rebuilt from it exactly.

```
{
  "format": "openshaper", "model": "clean", "version": 1,
  "meta": { ... }, "symmetry": "mirror",
  "knots": [ ...interior knots of K in [0, 1]... ],        // one knot vector for the board
  "outline": { "plus": [[x, y], ...] },                    // control points; "minus" when asymmetric
  "rocker": [z, ...], "deck": [z, ...],                    // stringer heights, one per column
  "rail":   { "plus": { "band": [...], "tuck": [...], "hardness": [...], "tuckShape": [...],
                        "apex": [...], "deckEdge": { "height": [...], "slope": [...] },
                        "bottomEdge": { "height": [...], "slope": [...] } } },
  "contours": { "fractions": [0.25, 0.5, 0.75],
                "deck":   [{ "x": 92.71, "drops": [...] }, ...],      // stations
                "bottom": [{ "x": 92.71, "drops": [...] }, ...],
                "features": [ ... vee, concave, channels as laws and extra lines ... ] },
  "across": { "v": [ ...frozen v of every line... ] },
  "creases": [ ... designed creases: which line or which s, and how hard ... ],
  "fins": { ... }, "build": { ... }
}
```

Keys stay possible: a law can be stored on a coarse subset of `K` (its keys) and refined onto `K` exactly when the board is built, so the rail map's zones and the contours' keys need not become 70 numbers each in the file or on the screen.

### The way in: which import gives the best quality

**The owner's answer (2026-12-02):** "To convert an old board to the new model, can use a fit approach if it's the best quality way." So the new model itself is never fitted: every board the editor makes, edits, exports and measures is built exactly from its design curves. Only an old board coming in may be fitted, once, with a deviation report like the BoardCAD importer's.

There is no route from today's document to this model without some fit, even for the outline: today's outline is a Bézier chain, only G1 at its smooth knots and rounded by arcs at its corners, and today's rocker and deck are functions of x where the model needs them along the outline's `s`. The question is what to fit.

"Quality" here has two parts that pull apart: **smoothness** (the new board is G2 everywhere whatever route is taken, because the model is; section 9 measures it) and **fidelity**, to today's surface or to today's intent. Today's surface carries undesigned kinks (laws held flat past the last key, 0.9 to 1.9 degree steps; station-chain corners inside the panels, 1.0 to 1.8 degrees; the tips' sample-resolved limits, stage 6, D). A G2 board cannot follow them, so "fidelity to the surface" has a floor of about 0.05 to 0.15 mm whatever is fitted (stage 6, D).

| Route                                                                        | What is fitted                                                                                                                                                                                                                                                                              | What it keeps                                                        | What it loses on purpose                                                                                                     | The report the owner sees (Shortboard, this probe, M)                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **(a) Fit the design curves to today's built board** (the probe's P1)        | Each design curve by itself, 1D or 2D, to what today's engine builds along the outline: the outline to the rounded loop, each rail law to the built (limited) law at every loop sample, the stringer heights, the edge heights and slopes                                                   | Today's shape wherever it is smooth, the tips' limited rail included | The undesigned kinks; anything between the contour lines that the fairest curve does not follow                              | Body 0.146 mm, keys 0.107, band edge 0.124 (p99), apex 0.195, stringer 0.003, ends 0.815 (p99 0.174), both directions (M, section 9)                                                                                                                                           |
| **(b) Re-author the starter templates natively; (a) for users' saved files** | Nothing for templates; as (a) for saved files                                                                                                                                                                                                                                               | Templates exactly as the new editor makes them                       | For templates: today's exact shapes (they become new designs, close to the old by eye)                                       | Templates: none (they are new boards). Saved files: as (a)                                                                                                                                                                                                                     |
| **(c) Fit the intent the document carries**                                  | The outline's chain and corner radii (as (a), it is already intent); the rail keys' seven numbers at the keys (interpolated through the keys, not through today's limited samples); each station's contour read off its own chain at the contour fractions (the probe's `stations` variant) | The shaper's numbers exactly at the keys and the stations            | The kinks, as (a), and also today's tip limits (soft minimum, feature size): near the tips the rail is whatever the keys say | Body: rail as (a), panels 1.05 mm (M, below); keys exact; tips: today's limits move the rail there by up to 6.1 mm (stage 1, Table 1.1, D), so the tip numbers grow, and some boards' keys would put the band past the board near a tip (the editor must refuse it, section 7) |
| (rejected) Fit a free surface and keep it                                    | A net per half, as stage 6                                                                                                                                                                                                                                                                  | Today's surface to 0.1 to 0.15 mm (stage 6, D)                       | Editability: the rules cannot reproduce a free net, so the board could not be edited by its design curves                    | Not a route: the result is not a board of this model                                                                                                                                                                                                                           |

**Recommendation: (a) for every curve that shapes the surface, (c) only where it costs nothing, and (b) for the templates.**

- The outline is fitted to the document's own rounded outline, which is both (a) and (c): 0.047 mm (M).
- The panels' contour lines are fitted to today's built panels (a), seven times closer in the body than reading the stations (c) (M, below). The stations stay as the places where the shaper edits them afterwards.
- The rail laws are fitted to today's built laws along the outline (a). Through the keys only (c) would keep the key values exactly, but in the body the two differ by at most 0.014 mm (stage 1, D), and at the tips (c) moves the rail by up to 6.1 mm (D).
- The tips are where today's numbers are not intent but limits applied by the engine (soft minimum, feature size, floors). There the design laws are fitted to what today's engine builds (a), so the tip does not change shape by millimetres on import and no band crosses the board.
- The starter templates are made natively (b), so a new board never carries an import cost.
- The report states, per region and in mm both ways, how far the new board is from the old (the measure of section 9), and lists what was dropped on purpose (each kink, with its size), so a shaper can see that a 1.8 degree crease line inside the deck is gone because nobody drew it.

**What the probe shows about import quality (M, section 9).** The probe built the panels two ways. `lines` fits each contour fraction's drop along the board to today's built panel (route (a) for the panels). `stations` reads each station's contour off its own chain at the contour fractions and blends those along the board (route (c) for the panels). With 7 contour fractions, today to new, mm:

| Panels by      | Body (max / p99)  | Keys  | Band edge (p99) | Apex  | Ends (p99) |
| -------------- | ----------------- | ----- | --------------- | ----- | ---------- |
| `lines` (a)    | **0.146 / 0.071** | 0.107 | 0.124           | 0.195 | 0.174      |
| `stations` (c) | 1.049 / 0.940     | 0.109 | 0.136           | 0.195 | 0.174      |

So for the panels **(a) is the better import, by a factor of seven in the body**: blending the stations by the new model's rule (at equal fractions of the way to the band edge) puts the panels about 1 mm from where today's loft (which blends at equal fractions of the way to the wall) put them between the stations. The stations themselves agree. With 3 contour fractions, either way, the body is 1.5 to 1.7 mm off: the model needs enough contour lines to follow today's contours where they turn toward the rail. That is the model's own trade (each line is a row of 72 control points), not the import's.

| What old files lose, any route                        | Size (D unless marked)                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------- |
| Bézier handles become B-spline control points         | presentation only                                                   |
| Station-chain corner lines inside the panels          | 1.0 to 1.8 degrees (shortboard), 8.25 (asymmetric channel lips)     |
| Laws held flat past the last key                      | 0.9 to 1.9 degree steps along x                                     |
| The tips' soft limits                                 | up to 6.1 mm at the tips under (c); measured under (a) in section 9 |
| The band's exact meaning (control polygon, section 2) | 0.002 mm in the body, 0.24 mm at the tips (M, section 9)            |

## 6. What goes and what comes

Production lines (tests and test support excluded), counted on this branch (M, `wc -l`).

**Goes, or moves to the legacy reader.**

| Module                                                                                                             | Lines | Fate                                                                           |
| ------------------------------------------------------------------------------------------------------------------ | ----: | ------------------------------------------------------------------------------ |
| `board2/src/trim/` loft, loop, keys, rails limits, station chains, along, relief, outline, probe, seams, curvature | 2,825 | Moved to `io` as the legacy reader (option A or B), not used by the new kernel |
| `board2/src/trim/solid.ts` (grid-and-stitch mesh, strips, least thickness, `panelGap`)                             | 1,115 | Deleted: the mesh comes from `geom/mesh` on the net's faces                    |
| `board2/src/trim/step.ts` (the STEP fitter)                                                                        | 1,857 | Deleted: STEP is the net's faces, written as they are                          |
| `board2/src/trim/native.ts` (build orchestration)                                                                  |   823 | Rewritten around the net                                                       |
| `board2/src/trim/doc.ts`, `board.ts`, `convert.ts`                                                                 |   876 | Replaced by the new document; `convert.ts` goes with the classic converter     |
| `store/src/rails/project.ts` (the classic projection)                                                              |   326 | Goes in slice 1b in any case                                                   |
| `apps/web/src/workers/nurbs-core.ts` (the engine calls)                                                            | 1,424 | Rewritten around the net (mesh, specs, STEP, patches)                          |

**Comes.**

| Module                              | Estimate (A) | What it is                                                                                                        |
| ----------------------------------- | -----------: | ----------------------------------------------------------------------------------------------------------------- |
| The document and its validation     |          500 | Section 5                                                                                                         |
| The rules and the across solve      |          400 | `clean-net.ts` is 330 lines of study code                                                                         |
| Faces, B-rep and STEP assembly      |          400 | Cut the net at its seams, assemble with `makeBrep`                                                                |
| Patch lookup for the tap            |          150 | (s, v) to patch, stretch and refinement                                                                           |
| The converter and its report        |   600 to 900 | Section 5                                                                                                         |
| The tolerance budget                |           30 | One named file                                                                                                    |
| Wired in, already written in `geom` |        0 new | Mesher 3,556; fair solver 3,051; fits 2,759; B-rep 1,830; STEP 1,277; continuity 1,288; plan 718; integration 688 |

Net effect on the kernel: about 4,800 lines deleted or rewritten, about 2,000 to 2,500 added, and about 2,800 moved to the legacy reader.

**The editor has to be rebuilt where it writes, not where it draws.** The Deck, Bottom, Rails and Tail steps were built on stations, keyed curves and corner radii. Their screens can mostly stay; every drag's write path changes, and some screens change meaning:

| Step            | Today's code (lines)                                                                                  | What changes                                                                                                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Outline, Tail   | `TailPanel` 431, `TailHandles` 384, `tail-handles` 343, `store/rails/tail-shapes` 974                 | Handles become the outline's control points; a corner radius becomes a fillet written into the outline's control points near the corner; tail shapes become outline templates |
| Rocker and foil | (classic editors)                                                                                     | Control values along the outline's s, dragged up and down                                                                                                                     |
| Deck            | `DeckPanel` 355, `DeckSlice` 265, `deck-slice` 147, `StationStrip` 416, `store/rails/deck-shapes` 561 | A station holds drops at fixed fractions, not a chain; the slice shows the true section of the net                                                                            |
| Bottom          | `BottomPanel` 420, `BottomSlice` 364, `ContourPlan` 591, `store/rails/contours` 744                   | Contours become laws on bottom lines; channels add lines                                                                                                                      |
| Rails           | `RailPanel` 909, `RailMap` 686, `RailSlice` 365, `store/rails/zones` 673                              | The map's zones become the laws' keys; the dials write law values; the edge height and slope are new numbers the panel must show                                              |

That is about 9,000 lines whose write paths change, in a workspace of 9.7k and a rails store of 5.5k.

### Order of slices, each with a gate

1. **Kernel behind the reader boundary** (after one-model-plan slice 1b). The document, the rules, the net, its faces. Gate: analytic oracles (a board whose lines are straight and parallel gives planes and a ruled rail exactly; a board of revolution gives its known volume to 1e-6); every seam's G2 jump below rounding on the nine converted boards; OpenCascade reads the STEP as one valid closed solid.
2. **Converter and report.** Gate: the nine boards and five templates convert; the per-region import table is within the thresholds the owner sets (section 10, question 3).
3. **Mesh, specs and volume from the net** (`geom/mesh`, `geom/integrate`). Gate: volume against the oracles; the mesh's chordal tolerance; drag to pixels within 30 ms on the longboard (`browser-perf.mjs`, desktop and throttled phone).
4. **Steps re-pointed**, one per sub-slice: Outline and Tail, Rocker, Rails, Deck, Bottom. Gate: `tap-step.test.tsx`'s table passes unchanged; each step's tests rewritten to the new write path.
5. **The continuity inspector** on every seam. Gate: zero, to rounding, everywhere except designed creases, on the nine boards.
6. **Delete** the loft, the grid mesher, the STEP fitter and `panelGap`. Gate: line counts; 2D and 3D canvas hashes unchanged for screens that should not change.

## 7. Kernel-math note

Written to `.claude/CLAUDE.md`'s "Changing kernel math". The probe's code is `packages/board2/src/study/test-support/clean-net.ts` (the rules and the solve) and `clean-curves.ts` (the import fits).

**In one paragraph, for the owner to say back.** Each half of the board is one bicubic B-spline sheet. Along the board its columns follow the outline's control points; across, each column is the smoothest cubic through a fixed list of points (the stringer, the contour lines, the band edge, the rail's conic points, the apex, the tuck's, the bottom's) that stands square to the stringer at both ends and vertical at the apex. Every one of those points is computed from that column's own design numbers by a closed formula. Because the same smoothing is applied to every column, and the smoothing is linear, each design line lies on the sheet exactly, all the way along. Because the sheet is one B-spline with single knots, it is curvature-continuous everywhere, so every seam is G2 without being checked into place.

**Formulation.** With `N_i(s)` the cubic B-spline basis on `K` and `M_j(v)` the across basis, the half net is

`N(s, v) = Σ_i Σ_j N_i(s) M_j(v) P_ij`, with `P_i• = A · L_i + 0`,

where `L_i` stacks the column's line points (rules 2 to 4 of section 2, closed-form in column `i`'s control values and its outline normal) and `A` is the linear map "least `∫ |c''(v)|² dv` subject to `c(v_l) = L_il` for every line `l`, `c'(v) ∥ y` at both stringers and `c'(v_apex) ∥ z`". `A` is computed once per board (`prepareFairSolver`, factor of the constrained system) and applied per column (`solveFairInto`). Since `A` is linear and the same for every column, `N(s, v_l) = Σ_i N_i(s) L_il`: line `l`, exactly.

**Continuity class.**

- Along `s`: C2 (cubic, simple knots), so G2 along the rail through every key and zone end. A triple knot (C0) only where a corner is designed hard.
- Across `v`: C2 (cubic, simple knots at every line), so the band edges, the apex and the tuck edge are G2 seams. A designed crease is a repeated knot at its line (G1 at double, C0 at triple), or the column split into two solves that share the crease line.
- The stringer: `N_v ∥ y` at v = 0 and the last v (a constraint of `A`), so the half meets its mirror at G1; a surface that meets its mirror square has the same second fundamental form on both sides (the mixed term `M = -<N_v, n_s>` is zero because `N_v` is along y and `n_s` has no y part), so G2 follows. A vee is the same construction with the bottom stringer's tangent condition dropped (C0 crease).
- The tip crossings: the outline crosses the stringer square and the first two (and last two) columns share the tip's normal and the laws are flat there, so `N_s ∥ y` along the rail's part of each tip edge.

**Nose and tail.** The deck and bottom panels collapse to a point at each tip (the band edge meets the stringer there): a pole. The rail wraps round the tip with the outline. G1 at a pole is not given by the construction; the probe measures how the normals round each pole behave (section 9).

**Stringer.** Above. Two different halves need one shared stringer line, so one `K` for both halves (section 1).

**Apex.** The apex line is the outline in plan, exactly (`N(s, v_apex)` has the outline's control points), and the sheet is vertical there, so the outline is the plan silhouette as long as no other part of the rail stands outside it. That is a property of the data, not of the construction: a fair cubic can bulge past a tight turn. The probe measures it.

**Assumptions.**

- A mirror board (the probe); an asymmetric board shares `K` and the stringer lines.
- The band edge's x is monotone along each half (fails at a notch, which then needs its own net).
- The line `v` are frozen per board: a very large edit of the rail's proportions does not re-space them.
- Every law is flat at the tip crossings (mirror symmetry).
- Bands and tucks small enough that the panel lines do not cross: the rules have no clamp, so a law that puts the band edge past the stringer makes a folded board. The editor must refuse such a value; the geometry does not hide it.

**Known failure modes.**

- **Overshoot across** where the lines' spacing changes fast (a tight rail beside a wide panel): the smoothest cubic through the points can ripple between them. Measured, not damped.
- **A bulge of the rail outside the outline** near a tight turn (above).
- **Poles at the tips** (above).
- **Outline control polygon turning fast** (a tight corner): the polygon's normal changes fast from column to column, so band and tuck, set along it, are less like "square to the outline" there (section 9 measures it).
- **Knot vector shared by everything**: a fine corner in the outline puts columns along the whole width of the board.

**One tolerance budget**, in one named file: `packages/board2/src/study/test-support/clean-budget.ts` (`CLEAN_BUDGET`): a length-valued design curve is fitted at import to 0.05 mm, a dimensionless law to 1e-3 (under 0.03 mm on the surface), and a seam that is not a designed crease must hold G1 within 0.05 degrees. The construction itself adds nothing: the across solve meets its lines to geom's constraint tolerance (measured below 1e-12 cm).

## 8. Risks and unknowns

## 9. The probe (method and numbers)

## 10. Questions for the owner
