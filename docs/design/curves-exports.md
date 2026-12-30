# The files the new engine gives

The new engine's screen (`/app?engine=curves`) has an **Export** menu: full-size paper templates (PDF), rail bands
(PDF), a spec sheet (PDF), a drawing for a cutter (DXF), the board as a solid for CAD and CNC (STEP) and as a mesh for a
3D printer (STL). The solid and the mesh have a note of their own (`step-export.md`, "The new engine").

## Where the lines come from

`drawBoard` (`packages/board2/src/clean/drawing.ts`) reads everything off the finished, checked surface:

- **Outline**: the widest line of the rail (row 2 of the rail ring), nose to tail, a swallow's notch included.
- **Stringer**: the deck's and the bottom's middle row, closed by the ring at the two ends, so it rounds the nose and
  the tail. Behind a notch it starts where the notch begins.
- **Cuts across**: the surface cut by a plane (`traceClean`, `section.ts`). Usual places: 6, 12 and 24 in from the tail
  and from the nose, the middle and the widest point; places within 1 cm are one. Or evenly spaced from the tail.

One line is drawn from a stored curve, the **rocker**, because a shaper cuts it first and planes a concave into it
afterwards: a template of the finished stringer would take the concave's depth off the rails as well. It is square at the
ends, where it meets the deck's line, and its numbers are those of the Rocker panel, the card and the spec sheet. Where a
concave is planed into the stringer, the finished bottom is drawn too, dashed; a thickness is always the finished one.
A place where the board is in more than one piece across has no cut; the templates say so.

## Tolerance

`DRAWING.chord` in `clean/budget.ts`: the straight line between two points is within 0.05 mm of the line on the
surface. Between two knots the curves are cubics, so the step follows from the second derivative. A cut is halved until
the surface at its quarters and middle is that near.

## The PDF

- Page 1: name, numbers, a 100 mm and a 4 in ruler, and a map of the pages.
- Outline: the half from the stringer, the stringer line, a tick every
  25 cm or 12 in from the tail, the half width at each place, and each fin's base and boxes. The edges of channels are
  dashed lines, from where the set starts to where each edge ends.
  Where the two sides differ there are two, LEFT above its stringer and RIGHT below, and the cuts, the DXF, the spec
  sheet and the rail bands show both (`core-two-sides.md`, "The paper"). A board with equal sides has the paper it
  had.
- Rocker and deck along the stringer over a level line, with rocker and thickness at each place; the finished bottom
  dashed where a concave lifts it.
- Cross-sections: half of each, with its stringer and the height of the bottom there.
- Sheets: A4 with mm and cm, US Letter with inches; either can be chosen. Each drawing is turned the way that takes
  fewer sheets. Sheets share 1 cm: a dashed line, and two crosses that fall on each other when laid right.
- Plotter: the same on one page as long as it needs to be.

## The DXF

R12, mm. Layers: `OUTLINE` (the whole outline, closed), `STRINGER`, `ROCKER` (what a blank's bottom is cut to), `BOTTOM` (the
finished one, only where a concave lifts it), `DECK`, `SECTIONS` (half cuts, in a row), `FINS` (each fin's base, and its
boxes), `CHANNELS` (their edges on the bottom, both sides; the layer is there only with channels), `LABELS` (their names; leave out when cutting).

## Rail bands

How the flats are laid is in `rail-bands.md`, "On the new engine". `workers/nurbs-curves-bands.ts` turns a plan into
numbers and words; the dialog's picture (`RailBandsDialog.tsx`) and the PDF (`sheets/bands-pdf.ts`) are both made from
it. Landscape. First a plan, not to scale, with the lines the deck marks make, and a table of every mark; then each
place's cross-section at full size with its flats and two rulers. A section is never scaled: what the sheet cannot hold
of it runs off toward the stringer. The choices are kept while the screen is open, not after.

## Spec sheet

One portrait page: the outline with the fins' places, the side, three cuts across (a foot from each end and the
middle), all to one scale each and marked not to scale; the card's numbers; width, thickness and rocker at the usual
places; the bottom and the fins in words. The numbers and their words are those of the card over the 3D view
(`curves/number-rows.ts`, `numbersAt` in `clean/numbers.ts`).

No name is kept in the board file, so no file changes and none goes out with a board that is passed on: the shaper's
name is kept in this browser (`bs.curves.shaper`), and whom the board is for and the note are asked each time.

## How it runs

`apps/web/src/workers/nurbs-curves-export.ts` builds the board and writes the file; its worker shell keeps the screen
going. Without a `Worker` the menu runs it on the page. A new format is one entry in `WRITERS` there and one in
`ENTRIES` of `apps/web/src/curves/ExportMenu.tsx`. The writers are `@openshaper/export/sheets`, which reaches nothing of
the older editor (it shares `pdf-core`, `paper`, `dxf-text` and `brand`).

## What was checked

- Lines against the surface's own points between samples, the plan area against `measureClean`, the stringer against the
  stored rocker and deck, each cut against one forty times finer: `clean/drawing.test.ts`, the six starting boards.
- Rendered pages looked at; the rulers measure 100.0 mm and 101.6 mm at 254 dpi.
- Not checked: a print on paper; the DXF opened in a CAD program.

## Known limits

- **OpenCascade, and so FreeCAD, cannot offset or shell the solid.** At the four corners of the deck and of the bottom,
  where the edge turns from the side of the board to its nose and tail, the surface's two directions lie on one line, and
  it wants a normal from them. The shape is sound there, and a cut and a section work. Only other surfaces in `core/` would
  change it, not the file. The owner tries a file in their own CAD program first. More in `step-export.md`.
