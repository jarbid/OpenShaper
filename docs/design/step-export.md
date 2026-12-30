# STEP export

## The new engine

The new engine's Export menu (`docs/design/curves-exports.md`) gives the board as a STEP file, for CAD and CAM, and as
an STL file, for printers and mesh programs. The code is in `packages/board2/src/clean/`: `solid.ts`, `pocket-solid.ts`,
`step.ts` and `stl.ts`. Everything from "The older engine" on is about the editor that ships.

### How the STEP file is made

- **Nothing is fitted.** The finished board already is a handful of B-spline surfaces: a deck, a bottom and the faces of
  the rail. The file holds these surfaces as they are, number for number, in mm.
- **They already share their edges.** The deck's and the bottom's border _is_ the rail's edge, with a few knots put in
  (`core/panel.ts`). So where two faces meet they are apart by rounding only: at most 0.00000000002 mm over 49 boards.
  The file states 0.00001 mm. `solidOf` adds what a solid needs to say: which edge belongs to which two faces, and which
  side is out.
- **A hard edge is an edge of the solid already**, the one between the rail and the bottom or the deck. Where the board is
  hard, the two faces meet there at an angle (up to 73° on the starting boards); where the edge has faded out they meet
  smoothly, within 0.05° (up to 0.1° within 1 cm of a corner of the deck or the bottom, and 0.2° beside a nose of 2 mm).
  So the rail is not cut into pieces where an edge fades: it is smooth along the board there, and there is nothing to cut
  at.
- The writer is `writeStep` of `packages/geom` (AP214, one closed `MANIFOLD_SOLID_BREP`). It measures the solid first and
  refuses one that is open or inside out.

### What is in it

- **One solid for the board**, named after it.
- **A name on every face**: Deck, Bottom, Rail left, Rail right, and where the board has them Nose fillet, Tail edge,
  Corner fillet, Notch wall and Crotch fillet. Left and right are those of someone on the board who looks to the nose. Two
  corners on a side are numbered from the nose. 4 faces on a mid length, 16 on a squash with wings. Channels add faces of
  their own, named too (`core-channels.md` 10): 31 on a shortboard with four wedges.
- **A plain body beside it for each fin box**, or two for an FCS X-2 fin (its two round plugs). Each is the hole of the
  real box (`fin-boxes.md`): its outline is straight lines and true arcs, and a box with a flange has a second, narrower
  step under a flat ledge. They are the fins' own (`standFins`, `core/fins.ts`), named after them: "Side left fin box".
  Some sizes are scaled off drawings and photos, so check them with a box in the hand before you cut. The board itself is
  whole. A body stands 5 mm out of the bottom (`POCKET_OUT`), and each floor is where the box's is. With the mouth on the
  bottom itself, OpenCascade cut the boxes out of three boards of five wrongly.
- In the header the board's name, the date it was given and "OpenShaper"; no person.

The file of a starting board, with its fin boxes, is 0.5 to 1.1 MB. It takes 0.2 to 0.4 s, its check included.

### Where a name is looked for

There is no one place. OpenCascade gives a body the name of its product, and reads the names of faces only with a switch
that is off by default ([its documentation][occ]). SimLab lets one choose between the body's name and the part's
([options][simlab]). Rhino takes the name of the body, SolidWorks another one ([a forum][rhino-places]; also
[another][rhino-meta] and [SolidWorks' help][sw], both excerpts). So the name stands on both, and each fin box is a part
of its own. A program that keeps parts apart shows the file as an assembly of the board and its boxes.

[occ]: https://occt3d.com/dev/content/get-manifoldsolidbrep-entity-names-stepcafcontrolreader/index.html
[simlab]: https://help.altair.com/simlab/help/en_us/topics/userinterface/STEP_Import_Options.htm
[rhino-places]: https://discourse.mcneel.com/t/named-parts-in-step-files/336
[rhino-meta]: https://discourse.mcneel.com/t/step-import-metadata/126818
[sw]: https://help.solidworks.com/2024/English/SolidWorks/Sldworks/t_reading_step_iges_acis_sw.htm

### What was checked

- `solid.test.ts`, on the six starting boards and nine more (round tail, pin, a nose of 2 mm, swallow, wings, hard edges
  that fade, go all round or lie on the deck, hollows and a vee that run off the tail): closed, turned outward, no hole
  through it, its volume that of `measureClean`, and its faces the board's own.
- `step.occt.test.ts` (`pnpm test:occt`), the nine: OpenCascade finds valid solids, as many faces, edges and corners as
  were written, the bodies' names, the volume, and no gap to close.
- By hand, with the full OpenCascade 7.9 on all fifteen: the volumes agree within 0.004 cm³, the largest tolerance is
  0.0000001 mm, its smallest; with the switch on, every face's name comes back. On 34 boards with corners as small as the
  engine takes them it finds one valid solid too, with every face and that tolerance.
- By hand too, the fin boxes cut out of the board in OpenCascade: the starting boards with their own, and 26 more pairs of
  a board and a set-up. Always one valid solid, less just what the boxes have inside the board.
- With the real holes (30 December 2026), by hand again: the six starting boards, each with the boxes of FCS II, FCS
  Fusion, FCS X-2 and Futures as a quad, FCS II and Futures as a thruster, and the five long boxes. All 66 cuts give one
  valid solid. What each box shares with the board is within 0.5 % of its depth over the bottom added up column by column.
  The volume of the whole board before the cut, less that after it, differs from the share by up to 3 cm³. That is not
  foam left behind: on the Fish, where it is largest, what the cut board still shares with each hole is 0 (US 10½ in,
  1-Shot 8 in, FCS 10 in and a Futures thruster).
  `step.occt.test.ts` keeps one such cut, on a board with a flat bottom, where the share is
  known from the boxes alone.

- Three boards with channels have joined these tests since: wedges that run off a squash tail, round grooves off a swallow's
  walls, and flat floors that end before the tail.

### Limits

- **OpenCascade cannot offset or shell this solid**; FreeCAD is built on it. It gives up at once, for two reasons:
  - At the four places where the deck's edge turns from the side of the board to its nose and tail, and the same on the
    bottom, the two directions of the surface lie on one line, and it wants a normal from them
    (`BadNormalsOnGeometry`). It does not show in the shape. Only other surfaces would change it, not the file.
  - The rail's two halves, over and under the widest line, meet smoothly but at different speeds (`C0Geometry`). This one
    the file could change: a rail face can be cut along its widest line with no fit. Cut there by hand, the rails of a
    Mid length, a Shortboard and a Fish could be offset, 3 mm in and 1 mm out. It is not done, as the deck and the
    bottom would still stop it.

  What it would say after these two is not known. Its simpler way does give a solid 3 mm smaller, and calls it valid, but
  only by allowing gaps of 5 to 6 mm at the corners of the tail and the nose, and on a round tail what it gives is of no
  use at all. A cut and a section work. The older engine's solid cannot be offset or shelled there either.

- **Not opened yet in Fusion 360, Rhino, SolidWorks or a CAM program.** The list under "What CI cannot prove" is the one to
  go through; number 4, offset and shell, is the one to watch.
- No face has a side shrunk to a point, and none is a sliver. On the starting boards the smallest is a corner fillet of
  39 mm², on the Fish, and the shortest edge is 0.5 mm, a piece of such a fillet's border. With corners as small as the
  engine takes it is 12 mm² and 0.14 mm. A channel's lip can leave the board closer beside such a corner than that: 0.05 mm
  on a shortboard with four wedges. A program that joins what is nearer than that needs a finer setting.
- A deck's corner that falls on the joint of two rail faces, within 0.00001 mm, would make an edge too short to write, and
  the file is refused. It takes a rare chance: about one board in 100,000.
- The fin boxes' walls and floors are written as B-splines too. A program that looks for "holes" may not see them as such.

### The STL file

- `stlOf` writes it: binary, mm, 4 to 8 MB for a starting board, 0.1 to 0.2 s. The fin boxes are not in it.
- **It is within 0.05 mm of the board**, as the lines on paper are. How near the triangles are is all that spaces them
  (`STL_DETAIL` in `clean/budget.ts`): they are small where the board bends and long where it is straight. The screen's
  own triangles go by how far the outline turns, which in a corner of 2 mm puts points closer together than the file's
  numbers can tell apart.
- **It is one closed skin**, turned outward: every edge has two triangles. All its numbers have the same step,
  0.00024 mm, so that corners in one place are the same bit for bit; past 4 m, along the board, it is twice that.
- **No two lines across the board crowd each other** (`crowd`). Beside a corner of the deck or the bottom this matters
  most: the outline does not turn there, so a line close by runs along the panel's end and past the corner, nearer to it
  than the file can tell, and the skin came out folded on itself. It happened on one board in a hundred, and on one pin
  in three with a tail radius of 3 to 4 mm. Of lines that crowd, the one nearest to the tip stays.
- `stl.test.ts` checks this on the fifteen boards: closed, and the surface near the planes of the triangles (one in
  seven). Four boards that once came out folded are in it too.
- By hand, every triangle, on 43 boards at the engine's limits: 0.05 mm with corners as small as it takes, 0.055 mm with
  hollows of 15 mm that come in within 5 cm. All closed.
- By hand, other programs: trimesh finds the fifteen files watertight and turned one way, and manifold3d, which is strict
  about that, takes them as they are; so they do 34 with the smallest corners. From 4 million points of the starting
  boards' surfaces the nearest triangle of the file is 0.047 mm away at most. No printer's program has opened one yet.

## The older engine

Status: **shipped**. `Export ▸ STEP (surfaces)` writes an ISO 10303-21 (Part 21)
file describing the board as a solid bounded by true B-spline surfaces.
Code: `packages/kernel/src/bspline-surface.ts`,
`packages/kernel/src/board-surface.ts`, `packages/export/src/step.ts`.

## Why

Roadmap 7.2. Everything we could export before was either a mesh (STL) or 2D
curves (DXF). A mesh is not a surface: a CAD system sees a few hundred thousand
flat triangles, so it cannot offset the body for a hot-wire allowance, shell it
for a hollow build, or run a clean finishing toolpath. STEP is the open format
that carries the actual curved surfaces, so it is the wedge against being locked
into Shape3D or AKU.

**Correction to the roadmap's premise.** `docs/ROADMAP.md` used to say legacy
BoardCAD shipped STEP and we dropped it. It did not — `docs/specs/ASSESSMENT.md`
lists domain I (Export) exhaustively as `DxfExport`, `StlExport`, `GCodeDraw` and
a dead `PdfDraw`. This is new work, not a port, so the golden-data rule's porting
phase does not apply and correctness rests on analytic oracles instead.

## Shape of the file

```
ADVANCED_BREP_SHAPE_REPRESENTATION → MANIFOLD_SOLID_BREP → CLOSED_SHELL
  ADVANCED_FACE  hull +Y   ← B_SPLINE_SURFACE_WITH_KNOTS (deg 3,3)
  ADVANCED_FACE  hull −Y   ← the same net mirrored
  ADVANCED_FACE  end cap   ← PLANE
  ADVANCED_FACE  end cap   ← PLANE
```

Six `EDGE_CURVE`s, four `VERTEX_POINT`s. Schema is AP214 (`AUTOMOTIVE_DESIGN`):
strict AP203 requires a config-control chain of about twenty ceremony entities
that add nothing here, while AP214 is what OCC and FreeCAD emit by default and is
therefore the best-tested import path.

`MANIFOLD_SOLID_BREP` rather than an open shell because a
`SHELL_BASED_SURFACE_MODEL` imports as a surface body — no volume, and no
shell/offset without a manual stitch, which defeats the purpose.

Two hull patches rather than one V-closed patch: a V-bottom is a genuine crease at
the stringer and two faces represent it honestly, and the −Y half carries no new
information so the fit runs once and is mirrored.

### What makes it watertight

Not tolerance. Two exact properties:

- the seam control columns are exactly `y = 0` (the kernel snaps them), so the
  writer's coordinate-keyed `CARTESIAN_POINT` cache resolves both patches' seam
  to the same entity ids;
- a clamped B-spline surface's boundary **is** the B-spline curve over its
  boundary control row with the same knot vector, so each `EDGE_CURVE` references
  the surface's own points.

That is also why there are no `PCURVE`s: `EDGE_CURVE` accepts a plain 3D curve and
the edges lie on the surface exactly, not within tolerance. If an importer ever
objects, wrap the edge geometry in `SURFACE_CURVE` with a 2-D
`B_SPLINE_CURVE_WITH_KNOTS` pcurve — the parameter-space edges are the sides of
the unit rectangle.

### Orientation

Measured, never assumed. A wrong `same_sense` or loop direction produces a file
that parses, imports and looks plausible while being inside-out. The rule is easy
to get wrong: **mirroring flips handedness, so the two hull patches take opposite
`same_sense` flags.** The writer samples the real surface normal and the real loop
winding; `step.test.ts` re-derives both from the emitted text and checks every
face points away from the solid.

## Fitting

Global interpolation, Piegl & Tiller A9.1/A9.4. Three properties of the board made
it harder than a textbook skin.

**Creases.** `loftSection` blends adjacent stations with a weight that is
piecewise linear in x, so the hull has a tangent break at every cross-section. A
single smooth bicubic would round those off and the STEP solid would be a
different board than the STL. Each strip between stations is fitted independently
and the pieces concatenated, landing an interior knot of multiplicity 3 at each
station: C0 there, C∞ elsewhere. The join is exact — both strips are clamped to
the same data row, so their shared control point is the same number.

**The `MIN_DIM` floor.** `loftSection` floors width and thickness at 0.5 cm, so at
a pointed tip it reports a 5 mm ring where the board has none. An interpolating
fit passes through that bad point exactly, and density cannot repair it (measured:
2.9 mm out at the golden longboard's nose, unmoved by tripling the rows). The fit
therefore spans only the region where the floor does not bite, which costs 30 µm
of length on the golden boards, and the cap closes it there.

**Tips.** The nose and tail turn through ninety degrees of outline in a couple of
centimetres while the middle is nearly ruled, so no single density serves both.
Rows cluster quadratically into a pointed tip, then the fit subdivides against a
measured deviation until it is inside tolerance.

Refinement is **not monotone**: subdividing only the failing intervals makes the
chord parameterization sharply non-uniform, and a cubic conditions badly across
that, so a later pass can be worse than an earlier one (0.0103 → 0.0221 cm on the
shortboard). Grading the subdivision did not fix it. The fit keeps the best pass
rather than the last, which makes the result at least as good as the base density
by construction.

## Numbers

Measured on the golden boards (Node 22), against the exporter it sits beside:

| board      | STEP   | time  | STL     | time  | deviation |
| ---------- | ------ | ----- | ------- | ----- | --------- |
| shortboard | 666 KB | 0.5 s | 30.4 MB | 0.9 s | 0.0032 cm |
| funboard   | 882 KB | 0.9 s | 43.2 MB | 1.2 s | 0.0040 cm |
| longboard  | 986 KB | 0.7 s | 54.8 MB | 1.7 s | 0.0121 cm |

Around fifty times smaller, and faster than the STL export already running
synchronously on the main thread — which is why STEP stays synchronous too.
Principle 4 (UI never blocks) is still owed a shared
`packages/export/src/export.worker.ts` covering STL + DXF + STEP together,
following `render3d`'s `tessellate.worker.ts`; the case for it is now driven by
STL, not STEP.

### Tolerance

The fit targets 0.005 cm and is held in CI to **0.015 cm**, measured
independently of the refiner's own metric. Derivation:

- **Physical ceiling.** A CNC blank cutter finishes at 0.1–0.5 mm, hand sanding
  removes at least 1 mm, and EPS/PU blank stock varies by ±1 mm. 0.15 mm is at the
  finest of those and 7× below the rest.
- **Numerical floor.** The lofted surface is itself only defined to about 5 µm:
  `pointAtArcFraction` interpolates linearly between `ARC_TABLE_SAMPLES = 64`
  samples per Bézier segment, so its chord error is (h²/8)·κ — roughly 4e-4 cm on
  a 2 cm rail-apex segment at κ = 3.3 /cm. No fit can beat that.

What remains at 0.15 mm is confined to the last centimetre of a pointed tip.

`BoardSurfaceModel.deviation` is a **sampled estimate, not a bound** — the refiner
probes a coarser grid than the tests do and reads about 3× optimistic on the
funboard.

### The dialog

`Export ▸ STEP (surfaces)…` opens `ExportStepDialog` with exactly two controls,
persisted under `bs.step`:

- **Units** — `auto` (follow the editor's selector) or an explicit mm/cm/in. The
  file declares its own unit, so this is cosmetic: an importer lands the board at
  the right size whatever it says. Worth exposing anyway, because the numbers
  inside the file are what someone reads when debugging a CAM setup.
- **Accuracy** — draft 0.02 cm / standard 0.005 cm / fine 0.002 cm, mapped by
  `STEP_TOLERANCE_CM` onto the fit's `tolerance`.

Station rows and ring columns are deliberately **not** exposed. They are means to
the accuracy end, and surfacing them would ask a shaper to reason about B-spline
control nets to get a board out. Accuracy is the one knob they can judge against
something real — a blank cutter's finishing pass.

Note that even `draft` is finer than that finishing pass, so the control mostly
exists to let someone shrink a longboard file; there is rarely a reason to move
off `standard`.

## Not included, on purpose

- **Fins.** Including them means either fitting foiled blade surfaces (a second,
  harder problem with leading- and trailing-edge degeneracies) or emitting them
  faceted, which contradicts the whole point of the format. The STEP file is the
  blank surface a machine cuts; box and plug footprints are already at true scale
  and position on the DXF's `FINS` layer, which is where a shaper uses them.
- **Concave (swallow / fish) tails.** A different topology — two pods joined by a
  notch wall, nine faces rather than four. `stepExportSupport` reports this and the
  menu item is disabled with the reason, because a wrong board that imports
  cleanly is worse than no file. This is the obvious next increment.
- **Pointed tips carry a sub-millimetre flat**, from the `MIN_DIM` trim above. The
  mesh instead fans such an end to a true apex, so the two differ over the last few
  millimetres of a tip — inside the kernel's own floor — in exchange for a cap face
  every importer accepts.

## What CI cannot prove

The test suite checks the file against our intent: structure, reference
integrity, real-literal legality, knot counts, topology counts, unit scaling,
determinism, and a schema-free Part 21 decoder that reads the file back and
compares the reconstructed surface to the loft. It cannot check that the file
_opens usefully_.

Run this by hand before merging any change to the entity graph, for **Fusion 360,
Rhino, SolidWorks and FreeCAD** × **shortboard, longboard, and a board with an
`80-20-hard` rail**:

1. Imports with no error or repair dialog.
2. Appears as **one solid body**; measured volume within 1% of the spec panel.
3. Length, max width and max thickness match the spec panel to ≤ 1 mm.
4. `Offset` / `Shell` by 3 mm succeeds without failing faces.
5. Zebra or curvature analysis shows C0 bands **at station positions only** —
   bands anywhere else mean the fit is wrong.
6. The tail cap is a planar face of the right width, not a point.
7. A 3-axis parallel finishing toolpath generates on the deck.

Record results (app name + version) below when the pass is run.

| date       | app                    | board                           | result                          |
| ---------- | ---------------------- | ------------------------------- | ------------------------------- |
| 2026-08-14 | Autodesk online viewer | shortboard, funboard, longboard | Imports and displays correctly. |
| 2026-08-14 | Rhino 8                | shortboard, funboard, longboard | Extensive testing, no problems. |

Still unexercised: SolidWorks and FreeCAD, and the `80-20-hard` rail board (whose
profile crease is the case most likely to expose a v-direction fitting problem).
Rhino accepting the solid does settle the two things most likely to be wrong —
that it arrives as one closed solid rather than loose faces, and that it is not
inside-out — so the no-`PCURVE` decision and the per-patch `same_sense` derivation
are both confirmed against a real kernel.
