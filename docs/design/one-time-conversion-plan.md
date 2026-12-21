# Plan: one-time conversion to the clean engine (2026-12-16)

Status: **the order of work (section 3) is replaced by `live-engine-plan.md` (2026-12-21)**; the tolerance, the principle of section 2b and the owner decisions stand. A plan, replacing the run-time-fit route in `fast-track.md` sections 3 to 5 (the state, gates and owner calls there stay as the record). Written after the owner's direction of 2026-12-16: fit the template boards once, to within a few mm; after that the new surfaces ARE the board, and no run-time fit exists. Tags: M measured, A argued, P proposal.

## 1. The model of work

- The clean model (ring of nose fillet, rails, corner fillets, notch walls, crotch; plus one deck fill and one bottom fill) is the board. Its control points and knots are the stored geometry.
- **Conversion** is a separate, offline tool: authored template or imported board in, clean surface out. It runs once per board. It is allowed to be slow and to fit.
- **Engine** is everything after: edits move controls or laws of the clean surface directly; viewer, specs, 2D, STEP and tap-a-patch read that one surface. Nothing in the engine reads the old authored panel.
- Edits keep one surface definition. Geometry edited = exported.

## 2. Tolerance (owner-confirmed 2026-12-16: 0.3 cm max, 0.1 cm typical)

"A few mm" is read as: conversion deviation from the original at most 0.3 cm everywhere, typically below 0.1 cm; every join G2 except designed creases; curvature smooth (no sign flips, no spikes) judged by the existing measured checks. These are looser than CLEAN_BUDGET (0.005 cm curve fit, 0.03 cm end thickness), and they live as a separate `CONVERSION_BUDGET` beside `CLEAN_BUDGET` (maxDeviation 0.3, typicalDeviation 0.1 as the 95th percentile); `CLEAN_BUDGET` itself is unchanged. A: the measured end steps (4e-3 to 3e-2 cm) and nose gap (about 5.8e-2 cm) already sit well inside this, so the end-treatment work (E2 rule, row 1b) stops being a blocker.

## 2b. Design principle: simple on the surface, deep on demand (owner, 2026-12-18)

It must be super simple to click and place a feature (a channel, a concave, a vee) with very light, minimal tools. Whoever wants to get granular can dig deeper and control the fine details. Three tiers over ONE stored definition: click and place with board-derived defaults; a few sliders; the granular laws, profile and creases. Going deeper never changes what is stored, and going back to simple never loses detail. Work follows established aerospace and nautical surface-design workflow (control curves in plan, spines with laws, profiles, continuity per curve, curvature feedback), not new inventions. See `bottom-features-authoring.md`.

## 3. Steps

1. **Re-gate, no new code (M).** Re-read the recorded clean-model measurements (ends, ring laws, fills, rows 0 to 9, thickness) against section 2. Output: which boards and regions already pass, which do not. Cheap; reuses what is on the branch.
2. **Plan-map folds (new defect check).** The bottom fill's plan map shows 108 folds outside the corner zones (the deck has 0). Correction from step 1: all 108 sit inside the corner zones, not outside them (see `convert-regate.md`). Round k2 (`convert-k2.md`) then found they are not plan-map folds: det J is positive at all of them and the plan stays inside the outline; they are normal flips at the Funboard nose corner within 1e-2 cm of the singular point. Ring against today's mesh passes for Funboard and Longboard (worst 0.070 cm, worst p95 0.058 cm). A fold is a defect at any tolerance. Measure where, sign and size of det J, same grid as the deck, overlap with samples. Fix by the plan-map formulation if real (Opus note first, per "Changing kernel math").
3. **Conversion tool for the nine template boards (fish, swallow, asymmetric included).** Reuse the existing ring and fill fits; keep the native route, step 0.1, spacing 0.05. The mm tolerance replaces fill-first and the end-edge rule where they were only there for 0.03 cm. Notched tails: trim the notch only (one deck, one bottom trimmed by the notch), as decided. Output per board: clean surface file plus a conversion report (max and typical deviation, join continuity, curvature checks, flips).
4. **Review the converted templates.** 3D page republish of the nine boards; owner looks at rails, tails, notch, stringer (flat and smooth there), bottom features. Converted templates are then locked as the base set.
5. **Native editing on the clean surface (A, needs an Opus note).** Which handles move what: plan outline, rocker, thickness, band, tuck, apex laws, tail and nose shapes. Edit speed target is local updates, not a re-fit; plan edits (which move knots) get an explicit rule or an exact rebuild in a worker. The older drag-floor and frozen re-solve work (geom `solveFairRedataInto`) is reused where it fits.
6. **Production swap in slices** (`swap-inventory.md`: 1b-0b workspace hashes, then 1b-1 to 1b-6, S0 to S4): viewer, specs, 2D sections and outline, exact STEP, tap-a-patch to editor. The characterization digests (P0) prove what changes.
7. **Importer for old boards.** `.brd` and other formats go through the same conversion tool at import, with the deviation report shown to the user.
8. **Docs and registry.** User-facing features documented; PROPOSALS.md for anything uncertain and user-visible.

## 4. What stops, what stays

- Stops (kept as measured record on the branch, not extended): rung 2b-2 (ring from both fills), rule E2, row 1b polishing, the Kronecker-Gram assembly API, the compile split for run-time fitting, the end-strip rays gate.
- Stays: pure kernel; geom for all fitting and solving; flag-off bit-identity hash `9da3f92116c4e75b6eef76493d9a1b707cf70ee30c3db28d88b7f21c8272ce93`; one tolerance budget in one file; no clamps or smoothing to hide a defect; `../boardcad-le` untouched; no PR unless asked.

## 5. Owner calls this plan needs

1. (Answered 2026-12-16: 0.3 cm max, 0.1 cm typical.)
2. Plan edits (outline, band, tuck) move knots: exact rebuild with visible latency in a worker, or a coarser preview.
3. The nose gap and bottom-map flips are handled by section 2 and step 2, not by owner choice, unless the report says otherwise.
