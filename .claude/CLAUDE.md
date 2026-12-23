# OpenShaper — Project Guide

OpenShaper is a modern surfboard CAD/CAM app. Its geometry is designed from first
principles for quality: fair, continuous surfaces and exact CAD export. It began as a
rebuild of the legacy Java/Swing **BoardCAD-LE** (`../boardcad-le`, kept **untouched**,
read-only) and has since moved well beyond it. BoardCAD-LE is a source of file formats
and shaping vocabulary, not of geometry: import its files; do not port or preserve its
algorithms. It runs in the browser (static SPA) and as a Tauri desktop app from one
codebase. It is a **free, open-source** project licensed **GPL-3.0-or-later** — the same
copyleft as the BoardCAD it descends from (see `LICENSE` / `NOTICE.md`). No accounts, no
backend, no paywall: everything runs client-side.

> **Never modify `../boardcad-le`.** It is read-only reference for file formats and
> vocabulary.

## Instruction priority and scope

- This file is the project-wide source of truth. Follow a more-specific `CLAUDE.md`
  for files below its directory; use `AGENTS.md` for generic repository guidance.
- Resolve conflicts by specificity, then by the instruction that best serves user
  intent and geometric quality. Ask only when the choice materially changes
  the design or scope.
- Read only the files and history needed for the task. Prefer targeted `rg`/`glob`
  searches and narrow file ranges over repository-wide dumps. Do not inspect
  generated output, dependencies, or unrelated plans unless the task requires it.

## Architecture

Monorepo (pnpm + Turborepo). Strict layering — dependencies point **inward** toward the
pure kernel; nothing in `kernel`/`io`/`units` may import React, the DOM, or Three.js.

```
apps/web        React product UI            depends on: ui, store, render2d, render3d, units, kernel
apps/desktop    Tauri shell over apps/web
packages/kernel PURE geometry + board model (no UI, no AWT, immutable)   <- the core
packages/io     file readers/writers                                     depends on: kernel
packages/units  metric/imperial + fractions                             (pure)
packages/store  board document store, command/undo, selectors           depends on: kernel
packages/render2d  canvas viewport + 2D editor draw                      depends on: kernel, store
packages/render3d  three.js board mesh + scene                          depends on: kernel
packages/export PDF/DXF/STL exporters + construction/print templates    depends on: kernel
packages/ui     design-system components                                 (React)
docs/specs      extracted legacy file-format specs + importer fixtures
```

### Non-negotiable principles (these fix the legacy's core problems)

1. **Pure kernel.** Geometry/board math is framework-agnostic, side-effect-free, and
   immutable. No `getInstance()` singletons (the legacy `BoardCAD.getInstance()` pattern
   is banned). State lives in `store`, not in globals.
2. **One surface definition, checked against mathematics.**
   - The board has exactly one surface definition. Views, specs and every export
     read it. Never add a second representation that is fitted to, sampled from or
     blended from the first; a change that needs one is a design question for the
     owner.
   - Kernel tests use analytic oracles: shapes whose volume, area and curvature are
     known in closed form, convergence tests, and continuity checks at every join.
     Never weaken a tolerance just to make a change pass.
   - Legacy golden files (`docs/specs/golden/`) test the `.brd` and `.s3dx`
     importers only: parsing, units, and the deviation report of the import. They are
     not a kernel oracle. `docs/specs/divergences.md` is frozen as the record of the
     BoardCAD port.
3. **Parameterize what the legacy hard-coded.** No magic tolerances or fixed integration
   resolutions (legacy `VOLUME_X_SPLITS=10`). Volume/area use adaptive refinement.
4. **UI never blocks.** Heavy compute (volume, meshing, CAM) runs in Web Workers; the
   render layer uses dirty-region/incremental updates, never full-scene regeneration.
   The `useSpecsWorker` hook (`apps/web/src/use-specs-worker.ts`) is the concrete
   pattern: it posts monotonically-increasing-id requests to a module worker, drops
   stale responses, and falls back to synchronous compute when `Worker` is undefined
   (tests / prerender). See `docs/design/specs-worker.md` for the full write-up.
5. **All client-side.** No server, database, or auth — the app is a static SPA that ships
   to any free static host. Every feature is free; never add a paywall or tier gate.

## Commands

```sh
pnpm install --frozen-lockfile
pnpm dev                                      # web app at http://localhost:5173
pnpm dev:desktop                              # Tauri shell
pnpm typecheck                                # all workspace TypeScript checks
pnpm test                                     # all Vitest suites
pnpm build                                    # production web build
pnpm lint                                     # ESLint (incl. layering rules) + prettier --check
pnpm coverage                                 # per-package line coverage (Vitest v8)

# Targeted checks
pnpm --filter @openshaper/kernel test
pnpm --filter @openshaper/web test
pnpm --filter @openshaper/web e2e
pnpm --filter @openshaper/web e2e:offline
```

CI runs `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` after
`pnpm install --frozen-lockfile`, plus both Playwright suites (`e2e`, `e2e:offline`)
in a separate job. Match that gate for changes intended for a PR.

## Conventions

- TypeScript strict, ESM, `verbatimModuleSyntax` — use `import type` for type-only imports.
- Pure functions over classes in the kernel; `Vec2` (`packages/kernel/src/vec2.ts`)
  replaces the legacy `java.awt.geom.Point2D`.
- Tests colocated as `*.test.ts`, run by Vitest.
- Commit only when asked; never touch `../boardcad-le`.
- **The tail is always at x=0**, nose toward +x. This is a rule, not something to
  detect: never infer which end is the tail from a board's shape. A format that
  stores boards the other way round (SurfCAD `.srf`) is converted by its reader as
  a fixed property of that format.
- New board edits are plain pure functions in `packages/store/src/edits.ts` (not
  command classes); wire them through the store's `commit(next, label)` to land on
  the past/future undo stack.
- Use Prettier conventions when editing. The repository currently has no
  guaranteed auto-formatting hook. A local `.claude/hooks/` hook may format edited
  files, but it is gitignored and absent in fresh clones and cloud sessions. Use
  `pnpm exec prettier --write <files>` for specific files, or `pnpm format` for the
  whole repository.

## Surfboard features: researched, simple first

Applies to every feature a shaper sees (deck, bottom, rails, edges, tails, fins, rocker).

- **Research it first.** Base the feature, its presets, names and default numbers on how
  surfboards are actually designed for that feature. Record the sources, and where
  shapers disagree, in the feature's design note. Mark any number no source gives as
  our own choice.
- **Simple by default.** Open on a pick-and-choose list of common settings, named the way
  shapers name them, with a sensible one already chosen. No numbers needed to get a good
  board.
- **Deeper on demand.** The detail (curves, points, numbers) sits one step further in and
  edits the same stored data as the preset. A preset is a starting point, never a
  separate mode, and nothing is lost going back to the simple view.

## Changing kernel math

Before code, write in the PR or design note: the formulation, its continuity class,
behaviour at nose, tail, stringer and apex, every assumption, and known failure
modes. The owner must be able to explain it back; if not, it is not ready.

- Fix the cause, never the symptom: no clamps, smoothing passes or extra fits to
  hide a ripple, overshoot or flip.
- One shared numerics package with conditioned solvers (QR, condition estimates).
  Do not re-implement basis functions or least squares anywhere else.
- Measure errors off the samples a fit used, in both directions.
- One tolerance budget end to end, stated in one named file.

## Change and verification workflow

- Inspect the relevant package, tests, and existing patterns before editing; keep
  changes scoped to the requested behavior.
- For kernel, I/O, units, or store changes, add or update colocated regression
  tests and run the affected package tests. Keep stated tolerances; never loosen
  one just to pass.
- For web behavior changes, run the affected Vitest tests; use `e2e` or
  `e2e:offline` when the browser, routing, service worker, or prerendered output
  is involved.
- Run `pnpm typecheck` for TypeScript changes and `pnpm build` for changes that
  affect package boundaries, Vite/SSG configuration, exports, or deployment.
- Do not claim a check passed unless it was run. Report blocked checks and their
  cause explicitly.

The editor sidebar is the one piece of UI with enough moving parts to be worth a map:
its tabs, which tool sits in which tab, per-view relevance and every tunable dimension
are data in `apps/web/src/sidebar-sections.ts` and `SIZING` in `Sidebar.tsx`, not
scattered through JSX. See `docs/design/sidebar.md` for a "want to change X, edit Y"
table before nudging it.

See `apps/web/CLAUDE.md` for the display-units convention (loads automatically when
working under `apps/web`).

## Behaviour locks and performance tools

See `ARCHITECTURE.md` for the module map and `QUALITY_REPORT.md` for measured numbers.

- **Characterization snapshots** pin what the app does today:
  `packages/kernel/src/characterization.test.ts` (loft/mesh/specs),
  `packages/io/src/roundtrip.characterization.test.ts` (every sample file),
  `packages/store/src/board-store.characterization.test.ts` (editing actions). A
  refactor of I/O, store or UI must leave them unchanged. A snapshot diff means a
  behaviour change: never `vitest -u` it in a refactor. For the kernel, a snapshot diff
  caused by a deliberate geometry change is expected and justified by the analytic
  tests, not routed to `PROPOSALS.md`.
- **Bit-identical claims need a diff, not a tolerance.** For a kernel speed-up, dump
  full-precision outputs before and after and compare them exactly.
- **Rendering changes:** `apps/web/tools/perf/canvas-hashes.mjs` (2D) and
  `webgl-shots.mjs` (3D) hash the canvases after a fixed script on a production build.
  Run against the old and new builds; identical hashes = identical pixels.
- **Performance:** `pnpm --filter @openshaper/store bench` (compute),
  `apps/web/tools/perf/browser-perf.mjs` (load, drag cost, renders, memory; desktop +
  throttled phone) and `who-renders.mjs` (per-component renders, dev server). Measure
  before and after; record the numbers in the commit or report.
- **If unsure whether a change is user-visible** (including analytics data, file bytes,
  download timing), don't make it: write it up in `PROPOSALS.md`. Deliberate kernel
  geometry changes are exempt (see principle 2 and "Changing kernel math").

## React and rendering conventions

- `AppShell` (`App.tsx`) subscribes to the live board, so it re-renders on every drag
  move. Heavy children it renders must be `memo`'d and receive stable props
  (`useCallback`, refs, primitives). Components that need the board subscribe to the
  store themselves. `Sidebar` and `ThreeDPane` follow this.
- Don't copy props into state with an effect (`useEffect(() => setX(prop))`): it costs a
  second commit per change. Re-sync during render instead (`useSyncedText` in
  `use-numeric-field.ts`).
- The 3D `<Canvas>` uses `frameloop="demand"`. Anything that mutates the camera or scene
  outside React props must call `invalidate()`.
- Ask for meshes through `tessellateAsync(board, faceSize, signal)`, passing the
  effect's `AbortSignal`, so superseded jobs are dropped (`mesh-queue.ts`). Use
  `useBoardOffset` to place board-coordinate overlays on the centred hull.
- Caches keyed by immutable kernel objects are `WeakMap`s. If something long-lived keeps
  the keys alive (the 200-step undo history keeps boards), bound the cache (see the mesh
  LRU in `render3d/geometry.ts`).
- Shared helpers to reuse rather than re-copy:
  - `sameTarget` (`@openshaper/store`)
  - `escapeXml` (`export/src/xml.ts`)
  - `readStored`/`writeStored` (`apps/web/src/persisted.ts`)
  - `idb.ts`
  - `latin1Decode` (`io/src/legacy-crypto.ts`)

## Build notes

- Package `build` scripts are `tsc --noEmit`: packages are consumed from `src` through
  their `exports`, so nothing reads a `dist/`. Test files are type-checked with the rest.
- The web `build` keeps its own `tsc -b`, because the Cloudflare deploy runs
  `pnpm build` without `pnpm typecheck`.

## Model delegation

| Use **Opus** for                                                                                              | Use **Sonnet** for                            | Use **Haiku** for                                     |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------- |
| Architecture decisions; geometry algorithm correctness; kernel formulation and its review; adversarial review | Feature implementation, UI, I/O, store, tests | Scaffolding, boilerplate, mechanical codegen, renames |

## User-facing features must be documented

`/docs` (`apps/web/src/pages/docs/`) is the reference documentation for the editor.
Adding a fin setup or system, an export format, a starter template or a keyboard
shortcut requires an entry in `apps/web/src/docs/registry.ts` and a section on the
page it names — `apps/web/src/docs/coverage.test.ts` enumerates the app's own
definitions and **fails the build** otherwise.

Its limit, stated plainly: the test proves an entry _exists_, never that the prose
is _accurate_. It can be satisfied with a heading and a filler sentence. What it
removes is silent omission — features shipping while nobody remembers docs exist.

Two related rules:

- Keyboard shortcuts live in `apps/web/src/shortcuts.ts`, not in the key handler.
  The handler, the tooltips and `/docs/shortcuts` all read that table, so a chord
  is defined once.
- Docs pages are precached by the service worker (unlike the marketing pages), so
  they stay readable offline. `apps/web/tools/precache-guard.ts` enforces both
  directions.

## Repo commands

`.claude/commands/` is tracked in git — unlike `.claude/skills/`, which is gitignored
and absent from a fresh clone — so these are available to everyone:

- `/review-pr [n]` — read-only review of an open PR: what's new, UI/UX gaps, KISS.
  Writes a plan; never edits code or posts to GitHub.

Built-in commands that pair with it: `/run`, `/code-review`, `/simplify`.

Current project status/roadmap: see `docs/ROADMAP.md`.
