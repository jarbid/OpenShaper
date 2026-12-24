# The files the new engine gives

The new engine's screen (`/app?engine=curves`) has an **Export** menu: full-size paper templates (PDF), a drawing for a
cutter (DXF), the board as a solid for CAD and CNC (STEP) and as a mesh for a 3D printer (STL). This note is about the
menu and the first two; the solid and the mesh have their own (`step-export.md`, "The new engine").

## Where the lines come from

`drawBoard` (`packages/board2/src/clean/drawing.ts`) reads everything off the finished, checked surface:

- **Outline**: the widest line of the rail (row 2 of the rail ring), nose to tail, a swallow's notch included.
- **Stringer**: the deck's and the bottom's middle row, closed by the ring at the two ends, so it rounds the nose and
  the tail. Behind a notch it starts where the notch begins.
- **Cuts across**: the surface cut by a plane (`traceClean`, `section.ts`). Usual places: 6, 12 and 24 in from the tail
  and from the nose, the middle and the widest point; places within 1 cm are one. Or evenly spaced from the tail.

No line is drawn from a stored curve. One pair of numbers is: the nose's and the tail's rocker are written as the Rocker
panel has them, the rocker line at the very end, because the drawn profile ends on the rail's widest line there.
A place where the board is in more than one piece across has no cut; the templates say so.

## Tolerance

`DRAWING.chord` in `clean/budget.ts`: the straight line between two points is within 0.05 mm of the line on the
surface. Between two knots the curves are cubics, so the step follows from the second derivative. A cut is halved until
the surface at its quarters and middle is that near.

## The PDF

- Page 1: name, numbers, a 100 mm and a 4 in ruler, and a map of the pages.
- Outline: the half from the stringer (the two sides never differ on this engine), the stringer line, a tick every
  25 cm or 12 in from the tail, the half width at each place.
- Rocker and deck along the stringer over a level line, with rocker and thickness at each place.
- Cross-sections: half of each, with its stringer and the height of the bottom there.
- Sheets: A4 with mm and cm, US Letter with inches; either can be chosen. Each drawing is turned the way that takes
  fewer sheets. Sheets share 1 cm: a dashed line, and two crosses that fall on each other when laid right.
- Plotter: the same on one page as long as it needs to be.

## The DXF

R12, mm. Layers: `OUTLINE` (the whole outline, closed), `STRINGER`, `ROCKER` (bottom line), `DECK`, `SECTIONS` (half
cuts, in a row), `LABELS` (their names; leave out when cutting).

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

## Not yet

Fins on the outline. Fin boxes in the STEP file: `stepOf` takes them (`pockets`), and the menu has none to give yet.
