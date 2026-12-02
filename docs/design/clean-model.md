# The clean patch model: the surface the editor edits is the surface that is exported

Prepared 2026-12-02 on branch `clean-model`, from `58cbfd2` of `experiment/nurbs-overhaul`. A paper with one bounded probe on the Shortboard. No production code, no file format and no editor step is changed.

Every number is marked **M** (measured here, by the command given), **D** (from a document) or **A** (assumed). Lengths are in mm unless stated; the engine works in cm.

> **Status: skeleton.** Sections are filled one at a time and committed after each.

## Summary for the shaper (one page)

_To be written last, from the sections below._

## 1. The model

What the patches are, how they are parametrised, and how they meet. Known before starting (D, `compile-study.md` stage 6): one net per half with knot-bounded ranges gives shared seams for free and G2 across them at no construction cost; the swallow's notch needs its own patch; channel lips need an across parameter in which they are iso-lines; two different halves need a shared stringer parameter; the panels' range collapses to a pole at each tip.

## 2. The design curves (the shaper's intent), and the rail

What a shaper's intent is in this model, as B-splines on one shared knot structure, and what `band` and `tuck` become.

## 3. Click a patch, reach its editor

Per step: what it edits, the handle, what a tap chooses, and what the tap's refinements become.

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
