# One model: a plan for pro-level surface modelling in a much smaller code base

Prepared 2026-11-30 on `experiment/nurbs-overhaul` at `aaeb4d1`. **Phase 0 (section 6) was done on 2026-12-01; everything after it is still a plan.** The measurements below are from `aaeb4d1`. The plan answers three asks: ways to reach pro-level surface modelling, a simpler and faster geometry model, and cutting the BoardCAD link.

## 1. The short version

1. **Make the surface one exact NURBS B-rep, built by construction from the design intent. Nothing fitted, nothing sampled.** Mesh, volume, specs, sections, STEP and the analysis views all read it. This is how pro CAD works, and it is the only reading that satisfies `.claude/CLAUDE.md` principle 2 (one surface definition) without an exception. A two-part study confirms it before the engine is touched (section 4).
2. **Collapse to one pipeline first, then swap the surface underneath it.** About 20k lines of "old layers", and an as-yet-unsplit part of 22k lines of web code the new editor does not reach, are there because three generations of the board model are still in the repo. Removing them is decision-light and makes the surface swap small and measurable.
3. **BoardCAD becomes an importer and nothing else.** The link has four strands that need different handling: code and model, files, licence, and wording (section 5). Only the first needs no decision from you.
4. **Pro features come after, ordered by value per line:** a continuity inspector (small, the code exists and nothing calls it), creases, more contours and tails, then the question of fields against stations (section 4, table 3).

Three decisions gate the work (section 9). Everything in Phase 0 and most of Phase 1 needs none of them.

## 2. What the repository is today (measured)

Method and limits are in section 10. Lines are TypeScript lines, tests and benches excluded unless stated. The whole repository is about 239k lines; **production source is 132.5k lines in 473 files** and the rest, about 106k, is tests, fixtures and benches.

**Table 1: layers.**

| Package                                                              |              Production lines | What it holds                                                                                                                                            | Fate in this plan                                                                        |
| -------------------------------------------------------------------- | ----------------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `geom`                                                               | 28.4k (**9.5k not wired in**) | The NURBS core: bases, curves, surfaces, fitting, constrained fairness solver, trimming, CDT mesher, quadrature, continuity measures, B-rep, STEP writer | **Keep.** It is the kernel of the one model                                              |
| `board2`                                                             |       18.0k (2.7k prototypes) | The rails engine (`trim/`, 8.6k), the document types, the older sections engine, the classic converter, two scratch prototypes                           | Keep the rails engine; the rest goes                                                     |
| `store`                                                              |                         10.6k | The rails store (6.3k); the classic board store, edits and the sections store (4.9k)                                                                     | Keep rails; classic goes                                                                 |
| `kernel`                                                             |                         10.2k | The BoardCAD-descended model: Bézier `BezierBoard`, loft, tessellation, rail facets, guides, fins                                                        | **Goes.** About two dozen names are re-homed first                                       |
| `apps/web`                                                           |                         42.4k | The workspace (9.5k), the shell (menus, dialogs, files, share, docs pages) and the classic editor UI                                                     | Classic UI goes; its size is slice 1b's first deliverable                                |
| `export`                                                             |                          7.4k | PDF, DXF, STL, STEP, construction templates                                                                                                              | Port to the plain-data input that already exists                                         |
| `render3d` 4.8k, `render2d` 4.3k, `io` 3.5k, `ui` 1.3k, `units` 0.8k |                         14.7k |                                                                                                                                                          | `render2d` loses its classic editor; `io` becomes the only place BoardCAD's model exists |

**Table 2: reachability from the production entries** (`main.tsx`, `sw.ts`, and the workers they start).

| Bucket                                    |                        Lines | What it is                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------- | ---------------------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reachable                                 |                       119.4k |                                                                                                                                                                                                                                                                                                                                           |
| **(a) Dead today**                        |                    **12.4k** | **9.5k is the unwired part of `geom`**: CDT mesher 3.6k, solver and fairness 1.8k, continuity 1.3k, plan 0.7k, edge-fit 0.7k, curve measures 0.5k, B-rep helpers 0.4k, linear algebra 0.3k, surface ops 0.2k, fit 0.2k. The rest is the two prototypes (2.7k) and `UnitSettings` (0.1k, a legacy stateful wrapper only its own test uses) |
| **(b) Old layers, live**                  |                    **20.1k** | `kernel` 10.2k, `render2d` 4.3k, `store` classic and sections 4.9k, `board2` classic converter 0.7k. All of it is still reachable, because 59 files of the new editor path import it                                                                                                                                                      |
| **(c) Classic-shaped, live, outside (b)** | **up to 22k, not yet split** | The part of `apps/web` the workspace does not reach: `App.tsx` (2.9k), the shell, and the classic editor (Sidebar, panes, inspector, 3D classic mesh path). The shell is needed; the classic editor is not. Splitting them is the first deliverable of slice 1b. About 1.9k of `export` is reached only through classic exporters         |

**What the numbers say**

- **The pro-level toolkit is already written and is not used.** Roughly 9.5k lines of `geom` (the mesher, the fairness solver, the continuity measures, B-rep helpers) are tested against analytic oracles and called by no production code. The rails engine instead carries its own grid-and-stitch mesher, its own STEP fitter and its own volume correction. One model means wiring in what exists, then deleting the duplicates.
- **The new editor needs very little from the old layers.** `apps/web/src/workspace/` has no mention of `BezierBoard`. The narrow new path (workspace, rails store, rails engine, worker) imports about two dozen names: `Vec2`; the Bézier chain pieces (`Spline`, `Knot`, `splineFromKnots`, `knot`, `withHandles`); the classic projection (`BezierBoard`, `board`, `crossSection`, `getLength`, `getCrossSectionAreaAt`); fins (`noFins`, `FinConfig`, `ResolvedFin`); `ghostDeviation`; `apexLine`; `stationCurvesOf` and `minusHalf` from the store root; `EditorFrame` and `Bounds` from `render2d`. The 59-file figure is the number of import sites, not the amount of logic.
- **The critical path is the classic projection, not the kernel.** `store/rails/project.ts` builds a classic board from 64-point engine probes. Its readers are the three workspace slices (`useRailsProjection`), Resize and the gallery (`board-sizing.ts`, `selectSpecs`), the ghost (`App.tsx:1549`), the 2D section pane, the inspector, the specs readouts and the legacy `.brd` export. Replace those readers and `BezierBoard` survives only in `io` and `export`.
- **The exporters already have a plain-data input.** `export/src/curves-input.ts` takes outline, rocker, deck and sampled sections with "no board model", filled by the worker. DXF and 1:1 PDF need no classic board in the engine path today.
- **The engine's test boards are BoardCAD data.** The nine-board set that 27 test files use is built at test time by reading BoardCAD golden files and running them through the classic converter (`board2/test-support/board-set.ts`, `classic-samples.ts`). They must become native fixtures before the converter can go (slice 0b).
- **Weight (production build of this tip).** JavaScript is 3.51 MB raw and 1.10 MB gzipped in 52 chunks. The `/app` page loads **2.39 MB raw, 715 KB gzipped, in 29 chunks** up front. The engine pair (`nurbs-worker` and `nurbs-core`) is **675 KiB raw (about 240 KB gzipped)**, loaded on demand and now precached.

## 3. What "pro level" means here

| Capability                      | The bar                                                                | Today                                                                                                                                                                                                                       | Gap                                                        |
| ------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| One exact surface               | A NURBS B-rep every reader and export uses; STEP exact                 | An analytic loft is the definition; the STEP is a fitted net (7.9k to 12.3k control points, 0.4 mm accepted at 80% of a 0.5 mm tolerance); a mesh and a classic projection are further sampled copies. Four representations | Large; the heart of the plan                               |
| Tessellation by tolerance       | A chordal tolerance you choose (0.01 to 0.05 mm for export)            | Grid and stitch: 0.14 to 0.22 mm at the 99th percentile, 0.74 mm worst, at view quality                                                                                                                                     | `geom/mesh` (CDT) exists and is unwired                    |
| Measured continuity             | G1 everywhere except designed creases, G2 at joins, with numbers shown | C2 along, C1 across; panel-to-rail joints G1, curvature neither matched nor measured                                                                                                                                        | `geom/continuity.ts` exists and is unwired. **Small**      |
| Real creases                    | Vee crest, chines, channel lips and floors as true edges               | Only the rail edge. Channels are smooth bumps; the panel is C1 at the stringer                                                                                                                                              | Large; needs a surface that can carry a kink on a boundary |
| Volume and areas                | Quadrature of the surface                                              | Closed mesh volume plus `panelGap`, within 0.4 to 0.9 parts in 10^4                                                                                                                                                         | `geom/integrate` exists and is reachable                   |
| Speed                           | At most 30 ms from drag to pixels                                      | Build 3 to 7 ms warm, mesh 20 to 50 ms; long boards miss the budget                                                                                                                                                         | Mostly met; the swap must not regress it                   |
| Contour and tail range          | About a dozen contour kinds, eleven tail templates, wings              | Four contour kinds, six tail shapes                                                                                                                                                                                         | Medium, after the surface is settled                       |
| Typed measurements, delta layer | Type a volume or a width and the board re-solves; edits ride along     | Readouts and Resize only                                                                                                                                                                                                    | Large; not before the surface                              |

## 4. The ways

All three ways can sit behind the same reader boundary (section 6), so the choice can be made on evidence.

**Way 1, recommended: the surface is built exactly from the intent.** Every ingredient of the deck and bottom panel is a B-spline, so the panel is one:

`S(x, t) = ( x,  w(x)·U(x, t),  R(x) + T(x)·V(x, t) )`

with the station curves skinned along the board on a common knot vector (`geom` has `skinCurves`, `makeCompatible`, degree elevation and knot refinement; its skinning interpolates homogeneous control points, so rational conics stay exact). Products of B-splines are B-splines, so there is no division by `w(x)` and no sampling. The rail strips are conic blends, which are exactly rational quadratics. STEP then writes the same patches (`geom`'s STEP writer already has a rational-surface branch) with no fit; the mesher, the quadrature and the continuity measures read them directly. What would have to change from today's loft, all of it testable:

- **Blend at equal parameter `t`, not at equal `u`.** Today the loft tabulates `v(u)` by inverting the station chain's `u(t)`, which is not polynomial. This changes the surface between stations slightly; it is a new definition, not a re-expression. The shape at the stations is unchanged.
- **Replace the least-thickness softening**, which is a non-integer power, with a polynomial or spline softening.
- **Along-board blend.** `skinCurves` is a global interpolation (editing one station moves the surface a little everywhere); today's local C2 quintic blend is local. Both are exact B-splines. The study compares them, because locality is what makes a station edit feel like a station edit.
- **End the panel on the band edge as an iso-curve**, so the trim disappears except at the tips, where either a cap patch or a trimmed corner is used (the study decides; notch and pin tails are the hard cases).
- **Check whether the rail strip is exact along the loop.** It is only if the map from the seven recipe numbers to the control polygon and weight is polynomial in the laws. If it uses angles or normalised normals, the laws must move to control-polygon quantities, which is a modelling decision for you. This is cheap to check and is the first thing the study looks at.

_Kernel-math note (as `CLAUDE.md` requires)._ Formulation: above. Continuity: C2 along from the B-spline blend; across the stringer C^(p-1) by a mirrored net; panel to rail G1 by construction, G2 only with an extra matched row, measured by `continuity.ts`. Tips and tails, stringer and apex: study outputs. Assumptions: station curves are functions of `u` (the half-curve rules); thickness stays positive. Failure modes: degree growth from products (higher-degree patches are heavier to evaluate, and some CAD importers resample them, so the study reports the degrees it reaches); overshoot of a global skin; a closed-form relief that is not polynomial. The full note is the deliverable of study part 2.

**Way 2: the framework's compile.** Fit untrimmed patches by constrained least squares with a fairing energy to the analytic section field (your framework, rev. 2). It handles anything the field can express and matches the document. Its costs: the field and the patches are two representations (an owner decision under principle 2); the per-edit solve is asserted, not measured; accuracy (0.02 to 0.05 mm) and 300 to 800 control points are the framework's own estimates.

**Way 3: stay as built.** Analytic loft, mesh, fitted STEP. Zero work. The weak output stays weak and principle 2 keeps its exception.

**Table 3: the ways against the constraints** (M = measured, A = asserted by a document, ? = unknown).

|       | Principle 2          | At most 30 ms                           | Exact STEP  | Accuracy              | Control points   |
| ----- | -------------------- | --------------------------------------- | ----------- | --------------------- | ---------------- |
| Way 1 | Yes, by construction | ? (a skin is a few small banded solves) | Yes, no fit | Exact by construction | ? (study)        |
| Way 2 | Needs your exception | ? (A: one factored solve per drag)      | A: yes      | A: 0.02 to 0.05 mm    | A: 300 to 800    |
| Way 3 | Needs your exception | M: yes except long boards               | No, a fit   | M: 0.4 mm             | M: 7.9k to 12.3k |

**The study (two parts, no UI, no format change).** _Part 1, measurement:_ build three boards (a shortboard, the Funboard, the channels board) the Way 1 and Way 2 ways in a worktree, with `geom` pieces. Report build time per edit, control points, G1 and G2 along every edge by `continuity.ts`, the difference from today's loft (the surfaces must agree to 0.5 mm or the difference is explained), behaviour at a notch and a pin tail, and a STEP the OpenCascade check reads. Success for Way 1: at most 2,000 control points (1,000 without channels), at most 10 ms warm, G1 within 0.05 degrees at every joint, no holes at the tips. _Part 2, paper:_ what crown(x) and rocker-plus-contours would mean for the file format, the converter from stations, and the Deck and Bottom steps (it sizes decision 3 below).

**What to add on top, in order of value per line:** (1) the continuity and gap inspector, S to M; (2) creases at the stringer, chines and channel lips, L, and it needs the Way 1 patch layout; (3) more contour kinds and tails, M each; (4) deck and bottom as continuous fields instead of stations, L to XL, changes the file format, so your call after the study; (5) a delta layer with locked-measurement re-solve, L; (6) a machine profile and hand-finish map, L, a separate product.

## 5. Cutting the BoardCAD link: four strands

1. **Code and model (no decision needed).** The link is structural, not textual: only about 160 mentions of "BoardCAD" exist. The model is the `kernel` package and the classic projection. End state: BoardCAD's model exists in `packages/io` only, as a plain legacy type the readers produce and a converter turns into the rails document. Nothing else knows `BezierBoard`.
2. **Files.** Keep reading `.brd`, `.s3d`, `.s3dx` and `.srf`: they are the on-ramp, and `CLAUDE.md` already says to import BoardCAD's files and not its algorithms. The golden files stay as importer tests. The `.brd` **export** needs a classic board sampled from the engine, which is a fourth representation; I recommend dropping it (decision 2).
3. **Licence and attribution (needs you; not legal advice).** `NOTICE.md` says the kernel is "a behavioral port of BoardCAD-LE", pinned to golden data, "which makes OpenShaper a derivative work", and that GPL-3.0-or-later honours that. Deleting the kernel narrows what is derived; it does **not** relicense anything. Still derived afterwards: `legacy-crypto.ts` (a line-referenced port of `BrdReader.java`), `srf-reader.ts` (ported from `SrfReader.java`), `brd-reader.ts`, the units constants and formatting (ported from `cadcore.UnitUtils`), the three sample `.brd` files and starter templates BoardCAD shipped, and behaviour parity in the hot-wire construction module. I recommend keeping GPL-3.0-or-later (principle 5 already makes the project free and open) and rewriting `NOTICE.md` to name exactly what remains derived, keeping the About credit. I will not edit `NOTICE.md` until you decide.
4. **Wording (needs you).** User-visible copy that frames OpenShaper as BoardCAD's rebuild: `package.json` description, `README.md`, the marketing footer ("A modern rebuild of BoardCAD"), `About`, the help text ("BoardCAD's station-linear blend", "Downloads the board as a BoardCAD .brd file"), and the Files and Editing docs pages. I will propose replacement wording for you to approve and change none of it unasked. Separately, `tools/golden-exporter` (Java, needs a sibling `../boardcad-le`) and the `CLAUDE.md` line about that checkout can be archived once the importers' goldens are frozen.

## 6. Order of work

Every slice leaves the branch green and is proved by lint, typecheck, `turbo run test`, build, both Playwright suites, and the 2D and 3D canvas hashes (`canvas-hashes.mjs`, `webgl-shots.mjs`) unchanged for anything that should not look different.

**Phase 0: freeze and tag. No behaviour change, no decision needed. Done 2026-12-01.**

- 0a. **Done locally; the push to origin was refused.** The tag `archive/pre-one-model` is at `aaeb4d1`, so every study number in the docs stays reproducible. Pushing it failed with HTTP 403 from the session that made it, which can push branches but evidently not create tags. Until someone with that right pushes it (`git tag -a archive/pre-one-model aaeb4d1 -m "before the one-model consolidation" && git push origin archive/pre-one-model`), the commit id `aaeb4d1` is the durable pointer, and the docs name both.
- 0b. **Done for the tests.** The nine boards of the rails tests are files in `packages/store/src/rails/test-support/fixtures/`, in the text `railsToJson` writes. `fixtures.test.ts` holds each to what the converters make today, byte for byte, and checks that it revives and writes back to the same text; `generated-boards.ts` keeps the old way of building them for that test, and both go when the classic converter does. Only one of the nine, `mirror`, ever came from a BoardCAD file (the golden shortboard); the rest came from the section store's test documents and the five starter templates. The store suite (1,433 tests, characterization snapshots included) passes on the fixtures with no snapshot written or changed. **Not done:** the app's own starter templates are still sections files converted when opened. Converting what the app ships changes the bundle, so it is its own slice with its own proof. The sections engine's tests in `board2` still build boards from BoardCAD goldens; they go with the sections engine in 1d.
- 0c. **Done.** `railproto` and `tailproto`, the four trim studies that read them (`bridge`, `grid`, `native`, `step` `.measure` tests), their two support files, and `UnitSettings`: 43 files, 6,920 lines. `notchFreeTwin`, the one helper a running test used, moved to `trim/test-support/notch-free.ts`. The docs that recorded the studies keep their numbers and say where the code is.
- Proof: lint, typecheck, `turbo run test --force` (12 of 12 packages) and the build pass. Because none of this is reachable from the production entries, the built site was compared file by file with the build of `aaeb4d1`, which is stronger than comparing canvas hashes: all 55 content-hashed assets (every JS and CSS chunk, the engine workers) have the same names and the same sha256. The other 20 files differ only by the build's own id (the `static-loader-data` file names, the 17 prerendered pages and manifests that name them, and the order of one manifest's routes), the sitemap's date, the service worker's per-page revision hashes, and one line of build metadata in `ssr-manifest.json` that listed the deleted `settings.ts`. The Playwright suites run in CI on the push.

**Phase 1: one pipeline.** Order is fixed by dependencies.

- 1a. **Phones.** The view-only workspace layout you chose. The tabbed layout cannot go before this.
- 1b. **The reader boundary.** One narrow surface interface (specs, sections, outline, rocker, probes, mesh, STEP). Re-point each reader of the classic projection to it, one at a time. Then delete `store/rails/project.ts`.
- 1c. **Importers.** The readers produce a plain legacy type inside `io`; the converter moves there from `board2/classic`.
- 1d. **Delete the classic editor**: tabbed layout and Settings switches (settings version 4), Sidebar and panes, reference points (decided), the classic 3D mesh path, the sections-engine UI and worker support, the classic store and sections store, `render2d`'s classic editing (the viewport and hit helpers the slices use stay).
- 1e. **Retire the kernel.** `Vec2` and Bézier evaluation to `geom`; fins to their own small module; `ghostDeviation` and `apexLine` to the board package; then delete `kernel`.
- 1f. **Exporters** read `curves-input` and the engine's mesh and STEP. The hot-wire construction module (1.3k lines, reads `BezierBoard`) is ported, not dropped, unless you say otherwise.
- Expected effect: **between 25k and 45k production lines gone** (20k of old layers is certain; the classic UI is the unknown) and a similar share of tests. User-visible changes: phones view-only (decided), reference points (decided), the classic editor and its switches, and `.brd` export if decision 2 goes that way.

**Phase 2: the surface swap** (after the study and decision 1). Way 1 (or the fallback) behind the reader boundary: compile to a B-rep, mesh with `geom/mesh`, volume with `geom/integrate`, STEP exact. Delete the engine's own mesher, STEP fitter and `panelGap`, and wire in the 9.5k lines of `geom` that are dead today. Anything in `geom` still unused after this is cut.

**Phase 3: pro features,** in the order of section 4.

## 7. Targets I propose to be held to (proposed, not measured)

|                             | Target                                                                                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Drag to pixels              | At most 30 ms at the 99th percentile, nine boards, mid-range laptop                                                               |
| Compile (document to B-rep) | At most 10 ms warm                                                                                                                |
| STEP                        | Exact by construction; at most 2,000 control points with channels, 1,000 without; valid by the OpenCascade check in CI; under 1 s |
| Export mesh                 | A chordal tolerance you set, default 0.05 mm                                                                                      |
| Volume                      | Quadrature, within 1e-6 of the analytic oracles                                                                                   |
| Continuity                  | G1 within 0.05 degrees except designed creases; G2 mismatch reported at joins                                                     |
| Weight                      | `/app` up front at most 715 KB gzipped (today's figure) and falling as the classic UI goes; engine at most 240 KB gzipped         |
| Code                        | Production source at most about 100k lines (from 132.5k)                                                                          |

## 8. Risks

- **The study may fail at the tips or the notch.** Then Way 2 (more code, an exception to principle 2) or Way 3 is the answer, and the plan up to Phase 2 is unaffected.
- **Deleting the classic editor removes things people use.** Reference points, the classic views, the sections read-only mode, the classic switches, `.brd` export, and the phone layout. Each is listed so you can veto it.
- **Size of each slice.** Each is sized for one agent in one session and is gated; usage limits have cut agents off before, so every slice ends committed and pushed.
- **Static analysis is approximate** (section 10). Slice 1b's first deliverable replaces the web split with a real inventory.

## 9. Decisions that are yours

1. **The surface definition.** Way 1, exact construction (recommended, the study confirms it); Way 2, the framework's fit; or Way 3, as built. This gates Phase 2 only.
2. **`.brd` export.** Drop it and keep the import (recommended: it needs a sampled classic board, which is the fourth representation); or keep it as a labelled legacy export, which keeps the classic projection alive. This gates slice 1b's last step.
3. **Licence and wording.** Keep GPL-3.0-or-later and let me draft the `NOTICE.md` rewrite and new copy for your approval (recommended); or take it further with advice outside this project. This gates any edit to `NOTICE.md`, `README.md`, marketing and help text; nothing else.

Deferred until the study reports: stations against fields, how far creases go, a delta layer, a machine profile.

**Next, unless the owner says otherwise:** slice 1a (the view-only phone layout), which the tabbed layout's removal depends on, and the compile study, which needs no UI. Both wait for a go. Pushing the archive tag also waits for one.

## 10. Method and limits

- Reachability was computed by a script of my own, an import-graph walk over the repo's TypeScript parser (it is not in the repo; it can be added under `tools/`). Entries are `main.tsx`, `sw.ts` and the workers started by `new Worker(new URL(...))`. A named import through a barrel file resolves to the file that defines the name; a namespace import keeps everything the barrel re-exports. Granularity is the whole file, and type-only imports count as imports. `knip` was not run (it would have meant downloading a package). Tests, benches, `testing/` and `test-support/` directories, `e2e/`, `tools/` and `*.generated.ts` are excluded from "production".
- Static reachability over-approximates. Bucket (b) is exact as to what exists; "needed by the new path" is an upper bound, because one shared barrel (the 3D view's classic mesh path, the engine worker) pulls in whole files for a few names. I therefore give the narrow figure (the names listed in section 2) as the real migration surface.
- Bucket (c) is a bound, not a measurement: it includes the shell, which is needed.
- Control-point counts, STEP sizes, mesh deviations and timings are the figures recorded earlier on this branch; the targets in section 7 are proposals. The framework's accuracy and control-point figures are its own estimates.
- `/app` weight is from a fresh production build of this tip (`apps/web/dist`): chunks named by `app/index.html` (scripts and module preloads), gzip at level 9.
