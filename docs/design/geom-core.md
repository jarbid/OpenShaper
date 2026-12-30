# `@openshaper/geom` — the NURBS core (Phase 1 design)

Status: **binding design** for Phase 1 of `docs/design/geometry-overhaul.md` (§6,
rationale in §3). Written 2026-10-10 on `experiment/nurbs-overhaul`.
**Phase 1 is built and integrated (2026-10-21):** every module of §3 and every step of
§18 is done except what §18 lists as not done; the measured numbers are in §15.5 and §17,
and the deviations from this design are listed under "Integration" in §18. Sections marked
"As built" describe what the code does where it differs from the first draft.

It merges two independent proposals: **A** (performance first: data-oriented layout,
allocation-free kernels, incremental evaluation) and **B** (correctness first: literal
ports of _The NURBS Book_, invalid states unrepresentable, an auditable STEP path). At
each point the stronger idea was taken and the best of the other grafted on. §0 records
every choice in one line. When this document and a proposal disagree, this document
wins. Changing a decision recorded here needs an edit to this file in the same commit.

"P&T" is Piegl & Tiller, _The NURBS Book_, 2nd ed. (Springer, 1997). Algorithm numbers
(A2.1 …) and equation numbers refer to it and are cited in code comments where used.
Check each number against the book when the module is reviewed.

---

## 0. Decision record

| #   | Topic                    | Decision                                                                                                                                                                                                 | From  | Reason                                                                                                                         |
| --- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Code structure           | Internal `book/` layer of literal P&T ports in the book's notation, written allocation-free on typed arrays; the validating typed API calls it.                                                          | B + A | Each algorithm can be diffed against the book line by line, and the same code is the hot path, with no wrapper copies.         |
| 2   | Control-net storage      | One homogeneous `Float64Array` per net (`[w·x, w·y, w·z, w]`, P&T's **Pw**), stride `dim + 1`, surfaces u-major.                                                                                         | A     | Insertion, elevation and rational derivatives all act on Pw; one layout for curves, surfaces, pcurves and STEP; transferable.  |
| 3   | API boundary             | Inputs and outputs are Euclidean points plus separate weights; homogeneous data stays inside the package.                                                                                                | B     | P&T and STEP both write P and w separately, so tests and files compare like with like.                                         |
| 4   | `rational` flag          | Derived from the weights by the factory, never passed by a caller.                                                                                                                                       | B     | A flag a caller sets can lie; the polynomial fast path must be safe.                                                           |
| 5   | Knot vectors             | A validated `Basis` object per direction (`kind`, `degree`, `count`, `knots`, `domain`, `period`), shared by reference between versions.                                                                 | B + A | One validated object; `===` on it is the O(1) validity key for sample plans and solver factors.                                |
| 6   | Naming                   | `'clamped'` and `'periodic'`. "Open" is not used.                                                                                                                                                        | A + B | "Open" means "unclamped" in part of the literature.                                                                            |
| 7   | Periodic storage         | Unique control points, one period of knots, explicit period. No wrapped duplicates.                                                                                                                      | B     | Nothing can fall out of sync; hot loops stay branch-free through sample plans and precomputed windows.                         |
| 8   | Periodic operations      | Unroll to a clamped window three periods long (exact), run the clamped algorithm, read back the middle period.                                                                                           | new   | Reuses the clamped book code unchanged; no periodic variants of A5.x to get wrong.                                             |
| 9   | Near-coincident knots    | Rejected at construction (`knots-near-coincident`); knots computed inside geom snap to existing ones within `knotRel`.                                                                                   | B + A | Caller data never changes silently; our own rounding never creates sliver spans (which OCCT also rejects).                     |
| 10  | Domains                  | Never normalised implicitly. Fitters and primitives produce `[0,1]` (period 1); `reparameterize` is explicit and affine.                                                                                 | A + B | Derivative magnitudes and pcurves depend on the domain; silent changes break both.                                             |
| 11  | Out-of-domain parameters | Allocating evaluators throw beyond `paramRel`; `*Into` kernels and plans clamp (clamped) or wrap (periodic) without branching or throwing.                                                               | B + A | Catch caller bugs at the API; never throw inside a per-frame loop.                                                             |
| 12  | Immutability             | Factories freeze records; typed arrays are typed `ReadonlyF64`; copy-on-write; checksum property tests. No runtime registry.                                                                             | A     | Typed arrays cannot be frozen; B's `WeakSet` registry is hidden global state and does not survive a worker's structured clone. |
| 13  | Brands                   | Compile-time brands on validated types; `reviveCurve` / `reviveSurface` re-validate cloned or JSON values.                                                                                               | B     | Hand-built literals fail type-checking; data from a worker or file is validated once, explicitly.                              |
| 14  | Module state             | None. Scratch buffers are caller-owned and required by every `*Into` kernel. Constant tables (Gauss–Legendre) are computed at module load and never mutated.                                             | new   | Project rule (no hidden global state); reentrant by construction. Rejects A's default module scratch.                          |
| 15  | Dimensions               | `Dim = 1 \| 2 \| 3` with generic `NurbsCurve<D>`.                                                                                                                                                        | A + B | Rail laws in board2 are scalar splines; mixing pcurves and space curves becomes a type error.                                  |
| 16  | Tolerances               | One `Tolerances` record with cm defaults; a test forbids tolerance literals elsewhere in `src`.                                                                                                          | A + B | Project principle 3. Names from B where clearer, A's `knotRel`, `pivotRel` and `weightRatioMax` added.                         |
| 17  | Errors                   | `GeomError` for contract violations; `Result<T>` for data-dependent failures; the per-frame solve never throws and reports dependent and inconsistent rows plus multipliers.                             | A + B | A drag must not throw mid-gesture (A); every failure names its rows and values (B).                                            |
| 18  | Incremental evaluation   | Sample plans: cached spans and separable basis values, plus a CSR map from control point to samples (dirty updates). The per-sample weight matrix stays internal.                                        | A     | Covers Phase 3's incremental mesh update and derivatives with one public mechanism.                                            |
| 19  | Structural constraints   | A DOF map `x = T z + x_fixed` with `fix`, `fixAxes`, `slide`, `offsetFrom`, `mirror` and `copy`. Fix, axis locks, axis-aligned mirrors and copies hold bit-exactly.                                      | A + B | Apex rows, rail-frame axes and symmetry leave the constraint set, so m stays 5–60 and those locks are exact, not approximate.  |
| 20  | General constraints      | Range-space KKT through the Schur complement over an SPD factor, one step of iterative refinement, multipliers returned.                                                                                 | A + B | Both proposals agree; a full indefinite KKT LDLᵀ needs pivoting that destroys the sparsity.                                    |
| 21  | Factorisation            | Envelope (profile) Cholesky with reverse Cuthill–McKee ordering.                                                                                                                                         | A     | Mirror and `offsetFrom` elimination and periodic wrap create couplings no fixed index order keeps narrow; RCM handles all.     |
| 22  | Fairness target          | Edits penalise the **displacement** from the drag-start shape; fits penalise the shape itself. One option (`on`).                                                                                        | B + A | An edit must never flatten existing rocker or concave; a fit is a smoothing problem.                                           |
| 23  | Fairness metric          | Thin plate scaled per knot-span pair by the reference surface's mean `\|Su\|`, `\|Sv\|` on that span pair.                                                                                               | B + A | Affine-invariant (B) and free of parameter-speed bias round a tight tail (A's intent), still exact under Gauss–Legendre.       |
| 24  | Regularisation           | None implicit. `stiffness` is explicit; a singular reduced system is reported.                                                                                                                           | new   | Rejects A's `1e-8·trace` default: a magic constant.                                                                            |
| 25  | Solver oracle            | Dense null-space QR solve (`solveFairReference`), test-only.                                                                                                                                             | A + B | Independent algorithm; too slow for the drag path.                                                                             |
| 26  | CDT                      | Implement in-house on vendored robust predicates; `delaunator` and `@kninnug/constrainautor` as dev-only differential oracles; 5-day timebox, then vendor those two.                                     | A + B | No new runtime dependency, and our inputs break constrainautor's preconditions.                                                |
| 27  | Predicate sign           | Shewchuk's: `orient2d > 0` ⇔ counter-clockwise with y up. `robust-predicates` returns the opposite sign (checked in its source).                                                                         | B     | (u, v) is a y-up frame; one sign convention throughout.                                                                        |
| 28  | Trimmed integration      | One integrator: Green's theorem over the trim loops, exact for polynomial integrands; tensor Gauss–Legendre for natural-boundary faces. A's cut-cell integrator is deferred unless benchmark P22 misses. | B     | One code path; analytic solids and mesh-volume convergence are the independent oracles.                                        |
| 29  | Untrimmed faces          | `TrimmedSurface.outer = null` means the natural boundary. Trim loops only on surfaces clamped in both directions in Phase 1.                                                                             | A     | A periodic direction has no closed natural loop in (u, v); the board's trimmed faces (deck, bottom) are clamped.               |
| 30  | Trim-loop orientation    | Wrong orientation is reversed and reported as a warning issue.                                                                                                                                           | A     | The fix is unambiguous; reported, so never silent.                                                                             |
| 31  | Continuity               | geom measures gap, normal angle and cross-boundary curvature mismatch (B's definitions); classification needs thresholds from the caller.                                                                | B + A | Acceptance limits (0.1° at the apex) are product decisions that belong to board2.                                              |
| 32  | B-rep                    | Index-based records; cheap structural `makeBrep`; expensive geometric `checkBrep` report with per-edge measured gaps; seams derived from use; master representation per coedge.                          | B + A | Cheap to clone and diff; nothing stored that can contradict the geometry.                                                      |
| 33  | STEP numbers             | Shortest round-trip decimals by default (bit-exact self-check), a `precision` option, knot multiplicities computed from the formatted text.                                                              | B + A | What is checked is exactly what was written; reduced precision stays correct.                                                  |
| 34  | STEP validity            | `writeStep` runs `checkBrep` and refuses an invalid B-rep; uncertainty is measured, never assumed.                                                                                                       | B + A | OCCT's reader heals silently, so the writer must be the gate.                                                                  |
| 35  | OCCT pin                 | `occt-wasm` **5.3.5**, exact.                                                                                                                                                                            | B     | Newest release past a 14-day cool-off; the API used here is identical in 5.6.1 (checked in both typings).                      |
| 36  | OCCT protocol            | Path B (our STEP through `importStep`) plus Path A (a test-only native BREP writer through `fromBREP`, unhealed). OCCT's `getVolume` is a 1% sanity check only.                                          | A + B | B measured −0.43% GProp error on a polynomial prism, which rules out A's 1e-9 polynomial volume check.                         |
| 37  | OCCT tests               | `src/**/*.occt.test.ts`, own Vitest config, not in `pnpm test`, a required CI step on the branch.                                                                                                        | B + A | Type-checked with the package; a young upstream cannot block every package's tests.                                            |
| 38  | Cross-package tests      | geom tests never import `@openshaper/kernel` or any other workspace package.                                                                                                                             | B     | geom must stand alone; comparing with the classic engine is board2's deviation report (Phase 2).                               |
| 39  | Test helpers             | A `@openshaper/geom/testing` subpath: analytic solids, seeded PRNG, oracle solvers, unchecked STEP writer, STEP subset reader, native BREP writer.                                                       | B     | board2 reuses the same oracles; none of it ships through the main entry.                                                       |
| 40  | API review               | `index.ts` lists every export by name; `index.test.ts` pins the runtime export list.                                                                                                                     | B     | Every API change shows in a diff.                                                                                              |
| 41  | Benchmarks               | A's frame-budget targets plus B's throughput targets; a miss is reported, not failed, and triggers the listed tier-2 options.                                                                            | A + B | Targets grounded in measured probes; CI noise must not block work.                                                             |

---

## 1. Scope and non-goals

**In scope** (plan §6 Phase 1): knots and bases; B-spline and NURBS curves, clamped and
periodic, rational from the start; derivatives to second order (third for curves); arc
length; curvature; tensor-product surfaces with derivatives, normals, principal
curvatures, iso and boundary curves; knot insertion and refinement, degree elevation,
compatibility; interpolation and constrained least squares; the constrained
fairness solver; curves on surfaces, closest point and projection; trimmed surfaces,
constrained Delaunay tessellation, quadrature for area and volume; continuity
measures; a minimal B-rep; the STEP writer; the CI-only OCCT validator; oracles and
benchmarks.

**Not in Phase 1:** board concepts (tail at x = 0 is board2's rule; geom has no frame
convention); surface/surface and plane/surface intersection (Phase 2 adds
`intersectSurfacePlane` for cross-sections as cuts); degree reduction (knot
removal with a certified tolerance, P&T A5.8, joined Phase 1 with step A1: it
undoes insertion when cleaning up nets, and its bound is checked, not assumed); offsets and booleans; rotation-minimising frames; T-splines and
hierarchical splines; non-manifold or multi-shell B-reps; collapsed edges and poles in
STEP; trims on periodic surfaces; STEP reading in the product.

---

## 2. Package, layering, tooling

`packages/geom/package.json` follows `packages/kernel`: `"type": "module"`, `exports`
pointing at `src`, `build` and `typecheck` as `tsc --noEmit`, Vitest with colocated
`*.test.ts`, licence `GPL-3.0-or-later`. Additions: `"sideEffects": false` (true by
rule, §4.8). **No `dependencies`**, ever, in Phase 1 (Checkpoint A: no new runtime
dependency).

Scripts now: `build`, `typecheck`, `test`, `test:watch`, `coverage`. Added later:
`bench` (`vitest bench src --run`, with the first benchmark, F2), `test:occt`
(`vitest run -c vitest.occt.config.ts`, B4) and `bench:check` (§17). The root
`package.json` has `test:occt` too (`pnpm --filter @openshaper/geom test:occt`), so
`pnpm test:occt` from the repository root is the one command, locally and in CI. It is
not part of `pnpm test`: it needs the `occt-wasm` dev dependency and takes about 20 s.

devDependencies now: `@types/node`, `typescript`, `vitest` (the kernel's). Added in the
step that first needs them, each pinned exactly and test-only:

| Package                   | Version | Licence                                  | Step | Use                                 |
| ------------------------- | ------- | ---------------------------------------- | ---- | ----------------------------------- |
| `delaunator`              | 5.1.0   | ISC                                      | B2   | Differential oracle (unconstrained) |
| `@kninnug/constrainautor` | 4.1.0   | ISC                                      | B2   | Differential oracle (constrained)   |
| `occt-wasm`               | 5.3.5   | wrapper MIT OR Apache-2.0; WASM LGPL-2.1 | B4   | CI-only STEP / BREP validator       |

`@kninnug/constrainautor`'s `types` point at raw `.ts` source that our strict config
would type-check; its test import goes through a local `.d.ts` shim.

**ESLint** (`eslint.config.mjs`, additive):

- `geom` joins `LAYERS` as a pure layer: no other `@openshaper/*` package, no React,
  DOM or three.js, and no `node:*` imports in `src` (tests and benches exempt, as for
  every layer).
- Every existing package lists `geom` as forbidden, and a rule for `apps/*/src`
  forbids it too. No existing package may import geom until a later phase grants it
  explicitly (board2 in Phase 2). pnpm's strict `node_modules` is a second guard: an
  undeclared workspace package does not resolve.
- When the oracle devDependencies land (B2, B4), `geom`'s rule also forbids
  `occt-wasm`, `delaunator`, `@kninnug/constrainautor` and `./testing` in `src`
  ("test-only oracle; never shipped").

**Vitest.** `vitest.config.ts`: `include: ['src/**/*.test.ts']`, `environment: 'node'`,
`testTimeout: 20_000` (same budget and reason as kernel). From B4 it excludes
`src/**/*.occt.test.ts`, which `vitest.occt.config.ts` runs in a single fork (one 21 MB
WASM instance) with `testTimeout: 60_000`.

**CI** (the branch's `ci.yml` only, B4): after `pnpm test`, run
`pnpm test:occt` (the root script above), and upload `packages/geom/.occt-corpus/*.step`
(gitignored) as an artifact for the manual Rhino / Fusion / FreeCAD / SolidWorks import
matrix (`docs/design/step-export.md`). Turbo needs no change: its generic `test`,
`typecheck` and `build` tasks pick the package up.

**Notices.** When the predicates are vendored (B2), `NOTICE.md` gains the
`robust-predicates` attribution (Unlicense; port of Shewchuk's public-domain code).

---

## 3. Module layout

Dependencies inside geom point downward in this list. `book/`, `linalg/` and the
assembly helpers are internal: never re-exported from `index.ts`.

```
packages/geom/
  package.json  tsconfig.json  vitest.config.ts  (vitest.occt.config.ts — B4)
  src/
    index.ts              explicit named re-exports: the public API
    types.ts              shared value types (type-only module)
    tolerance.ts          Tolerances, DEFAULT_TOLERANCES, resolve/scale
    errors.ts             GeomError, issue and Result helpers
    array.ts              Scratch, readonly views, typed-array helpers
    vec.ts                Point2/Point3 maths, affine maps (exported as `vec`)
    quadrature.ts         Gauss–Legendre tables, adaptive Gauss–Kronrod 7–15
    book/                 literal P&T ports on raw arrays (internal)
      basis.ts            A2.1 findSpan, A2.2 basisFuns, A2.3 dersBasisFuns, A2.4 oneBasisFun
      curve.ts            A3.1 / A4.1 point, A3.2 derivatives, A4.2 rational derivatives
      surface.ts          A3.5 / A4.3 point, A3.6 derivatives, A4.4 rational derivatives
      periodic.ts         periodic span windows; unroll to / extract from a clamped window
      refine.ts           A5.1, A5.3, A5.4, A5.5, A5.6, A5.8, A5.9 (+ row/column form), eq. 5.36
      fit.ts              eqs. 9.4–9.6, 9.8, 9.68 and 9.69 centred; A9.1, §9.2.2, A9.4, A9.6 structure
      primitives.ts       A7.1 circle, A7.3 open conic, A8.1 revolve
    basis.ts              Basis factories, validation, knot generators, multiplicities, spans
    curve.ts              curve factories, accessors, copy-on-write edits, evaluation
    curve-ops.ts          insert, refine, elevate, split, sub-curve, reverse, reparameterise,
                          toClamped, Bézier decomposition, compatibility, transforms
    curve-measure.ts      tangent, curvature, frame, arc length, inverse arc length, bounds
    surface.ts            surface factories, accessors, edits, evaluation, iso/boundary curves
    surface-ops.ts        per-direction insert, refine, elevate, split, reverse, swap, …
    surface-measure.ts    normals, fundamental forms, principal curvatures, normal curvature
    plan.ts               sample plans: cached basis, full and dirty evaluation
    primitives.ts         exact lines, circles, conics, planes, revolutions, spheres, tori …
    linalg/               internal: dense.ts (Cholesky, pivoted LDLᵀ, Householder QR),
                          banded.ts (banded LU for A9.1), rcm.ts, envelope.ts
    fit/                  param.ts, interpolate.ts, approximate.ts, minimax.ts, skin.ts,
                          assemble.ts (internal: collocation rows, Gram matrices)
    solver/               dof.ts (DOF map), fairness.ts (energies), solver.ts
    project.ts            closest point on curve / surface / trimmed surface, batches
    curve-on-surface.ts   pcurve evaluation, chain-rule derivatives, iso pcurves,
                          curve-sample projection (`curveSampleProjector`, internal)
    edge-fit.ts           pcurve fitting (`projectCurveToSurface`) and 3D edge fitting
                          (`curveOnSurfaceTo3d`), the integration milestone (§6.15)
    trim.ts               trim loops, trimmed surfaces, validation, classification
    integrate.ts          Green's-theorem integration over trimmed domains, area
    pieces.ts             internal: rational Bézier pieces of 2D curves, subdivision certificates
    mesh/
      predicates.ts       orient2d / incircle wrappers, Shewchuk's sign (B2: arithmetic in vendor/)
      vendor/robust-predicates.ts  vendored adaptive stages (Unlicense), buffers per instance
      cdt.ts              constrained Delaunay triangulation
      refine.ts           Steiner refinement (B2: `insertSteiner` lives in cdt.ts, ~40 lines)
      tessellate.ts       trimmed surface → mesh; retargeting during a drag
    continuity.ts         gap, normal angle, curvature mismatch; knot and join continuity
    brep/
      brep.ts             makeBrep (structural), orient, transform, face accessors
      check.ts            checkBrep (geometric report)
      mass.ts             volume, area, centroid
      mesh.ts             edge-first watertight tessellation
    step/
      part21.ts           lexical rules (copied from export/src/step.ts, not imported)
      schema.ts           arity table of every emitted entity type
      write.ts            AP214 writer
      read.ts             subset reader: re-exported via ./testing for round-trip tests AND imported by
                          write.ts (the `precision` path measures the rounded text; §6.20, §14)
    testing/              subpath `@openshaper/geom/testing` (test-only helpers)
      index.ts  prng.ts  checksum.ts  solids.ts  reference-solver.ts  occt-brep.ts
```

---

## 4. Conventions

### 4.1 Units

geom has no units. Length-valued tolerance defaults assume **centimetres** (the
kernel's and board2's unit) at board scale (≤ 400 cm). `scaleTolerances(t, k)` converts
them. The STEP writer converts model units to file units (mm by default). Knots and
weights are never scaled.

### 4.2 Points and storage

- Public points are `Point2 {x, y}` and `Point3 {x, y, z}`, structurally identical to
  the kernel's `Vec2` and `Vert3`, so board2 passes kernel points through unchanged.
  Bulk inputs are `ArrayLike<number>` with an explicit stride.
- A control net is one `Float64Array` `cw` of homogeneous points. A curve of
  dimension `d` stores `count · (d + 1)` doubles. A surface stores
  `u.count · v.count · 4` doubles, **u-major**: point `(i, j)` starts at
  `(i · v.count + j) · 4`. This matches the existing `BSplineSurface` (`ctrl[i][j]`)
  and STEP's `control_points_list`, and the inner v loop is contiguous.
- Polynomial geometry still stores `w = 1`. That costs a third more memory and keeps
  one code path; kernels skip the weight arithmetic when `rational === false`.

### 4.3 Bases, knots and domains

**Clamped basis**, degree `p ≥ 1`, `count = n + 1` functions:

- `knots.length === count + p + 1`; the first `p + 1` knots are equal and so are the
  last `p + 1`;
- non-decreasing and finite; interior multiplicity ≤ `p` (C⁰ joins allowed,
  disconnected curves not);
- `domain = [knots[p], knots[count]]` with positive length.

An unclamped, non-periodic knot vector is rejected (`knots-not-clamped`).
`clampUnclamped` converts imports exactly (knot insertion at the domain ends).

**Periodic basis**, degree `p`, `count = n ≥ p + 1` unique control points:

- `knots` holds **one period** `t_0 ≤ … ≤ t_{n−1}` with `t_{n−1} < t_0 + T`;
- the bi-infinite sequence is `t_{i + k·n} = t_i + k·T`;
- multiplicity ≤ `p`, counting runs that wrap round the seam (a full-multiplicity
  interior knot is allowed: it gives a sharp tip on a loop, as Phase 5 notches need);
- `domain = [t_0, t_0 + T)`; basis function `i` uses control point `i mod n`.

**Near-coincident knots.** Two distinct knots closer than `knotRel × domain length`
are rejected at construction (`knots-near-coincident`); `mergeNearKnots` is the
explicit fix and reports what it moved. Knots computed inside geom (refinement,
compatibility merges, fitting) snap to an existing value within that distance.
Inserting a snapped value is exact. Unifying two curves' knots in `makeCompatible` can
move an existing knot by at most `knotRel × domain`; the result reports the largest
geometric change this caused. With near-coincident knots excluded, multiplicity is
exact equality.

**No implicit normalisation.**

- Constructors keep the caller's domain.
- Fitters and primitives produce `[0, 1]`, or `[0, 1)` with period 1.
- Operations keep the input domain: `splitCurve` keeps the sub-ranges, `reverseCurve`
  maps `t ↦ a + b − t` on `[a, b]`, insertion and elevation keep it.
- `reparameterize(x, [a, b])` is an explicit affine map; the k-th derivative scales by
  the factor to the k-th power. `normalizeDomain` maps to `[0, 1]` with the ends
  snapped to exactly 0 and 1.
- STEP writes knots as stored (OCCT keeps knots as written, so parameter-based
  checks line up).

### 4.4 Closed and periodic

- **Periodic** is a basis kind. A periodic curve is C^(p−1) at the seam unless a knot
  of higher multiplicity sits there.
- **Closed** is a query, not a form: `isClosed(c, tol)` is true for a periodic curve
  and for a clamped curve whose end points coincide within `point` (closed C⁰).
- A pcurve on a surface with a periodic direction may run past one period; evaluation
  wraps. Seam coedges use the lines `u = t_0` and `u = t_0 + T`.
- Periodic geometry leaves geom only through exact conversion: `toClamped` (inserts
  the seam to multiplicity `p` and unrolls) for STEP and B-rep edges.
- **Periodic operations** (insert, refine, elevate, sub-curves, `toClamped`): unroll to a clamped
  window covering `[t_0 − T, t_0 + 2T]` (exact, by insertion at the window ends), run
  the clamped book algorithm, and extract the middle period. With `n ≥ p + 1`, every
  basis function of the middle period has support inside the window away from the
  clamped ends, so the extracted net is the periodic result; a test checks that the
  middle period equals its neighbours shifted by `T` within `point`. **Reversal** maps
  the one-period list directly (an exact index mirror that keeps the run of `t_0` at
  the start): mirroring the window would compute `t_0` as
  `(t_0 − T) + ((t_0 + 2T) − (t_0 + T))`, which rounding can move off `t_0`.

### 4.5 Rational representation

- Weights are finite and `> 0`; zero or negative weights are a contract violation.
- `rational` is computed by the factory: `false` iff every weight is exactly 1.
- A max/min weight ratio above `weightRatioMax` is a warning issue where a `Result` is
  returned, never an error.
- Weights are never renormalised implicitly (rescaling all weights keeps the shape but
  changes STEP output and solver conditioning).
- During a solve the weights are fixed, so the geometry is linear in the Euclidean
  control points through the rational basis `R` and the problem stays quadratic.

### 4.6 Evaluation at knots and ends

- Default side at an interior knot is **right** (span `[u_k, u_{k+1})`). Every
  derivative entry point takes `side?: 'left' | 'right'`; the continuity measures use
  both.
- At the end of a clamped domain the last non-empty span is used (P&T A2.1 special
  case), so `C(b) = P_n` exactly. Only the inner side exists at a clamped end
  (`side-unavailable` if the other is asked for); periodic curves always have both.
- Allocating evaluators throw `param-out-of-domain` when a clamped parameter lies
  outside the domain by more than `paramRel × length`; within that slack it is
  clamped. Periodic parameters wrap: `u ↦ t_0 + ((u − t_0) mod T)`, with
  `u = t_0 + T` mapped exactly to `t_0`.
- `*Into` kernels and plans clamp or wrap and never throw (§8).

**Derivative layouts** (flat, for `*Into` outputs):

- curve: `[C, C′, C″, C‴]` up to `nDer`, each `dim` values;
- surface: `[S, Su, Sv, Suu, Suv, Svv]` (P&T's SKL order, flattened), 3 values each.

### 4.7 Orientation and signs

- Surface normal `n = Su × Sv / |Su × Sv|`; degenerate when
  `|Su × Sv| ≤ degenerateRel · |Su| · |Sv|`, or when a partial is at its rounding
  floor, `|Su| ≤ degenerateRel · M / L_u` (likewise v) — the curves' rule, with `M`
  the magnitude of the point's span-pair control points (largest absolute
  Euclidean coordinate, `max |x_i| / w_i`). A pole's `Su` is a sum of equal
  points times cancelling basis derivatives: rounding noise, not zero. Curves take
  `M` the same way from the `p + 1` control points of the point's span, so a
  point's degeneracy, like its value, depends only on its own control points.
- Principal curvatures `k₁ ≥ k₂` are positive where the surface bends **towards**
  `n` (`k = II / I`, `II = S″ · n`): a sphere with outward `n` has `k = −1/r`.
  `H = (k₁ + k₂)/2`, `K = k₁k₂`. They are computed from the shape operator in the
  orthonormal tangent frame `e₁ = Su/|Su|`, `e₂ = n × e₁`, a symmetric
  `[[a, b], [b, c]]`: `√(H² − K) = √(((a − c)/2)² + b²)` has no cancellation (the
  textbook form loses half the digits at an umbilic). Umbilic (directions `null`)
  when `H² − K ≤ umbilicRel · H²` or `√(H² − K) ≤ degenerateRel · M / (L_u L_v |Su| |Sv|)`
  (`II` at rounding level, as on a plane). Principal directions: `d₂ = n × d₁`.
- Primitives orient by the right-hand rule so that `n` points out of a closed
  solid: sphere, torus and cylinder have outward normals.
- Signed curvature of a 2D curve is positive when it turns counter-clockwise.
- Trim loops keep the material on the **left** in (u, v): outer loop counter-clockwise
  (positive signed area), holes clockwise.
- B-rep: `sameSense` says whether the face's outward normal is `+n`; a coedge's
  `sense` says whether it runs along its edge curve's parameter. Orientation is
  measured (signed volume), never assumed.
- `orient2d > 0` ⇔ counter-clockwise in a y-up frame (Shewchuk).

### 4.8 Immutability, validation and state

- **Copy on write.** Every operation returns new values; inputs are never written.
  Unchanged parts are shared by reference: `withControlPoints` copies `cw` (512
  points × 4 × 8 B = 16 KB) and keeps the same `Basis` objects, so 200 undo steps
  of a rail band hold about 3 MB.
- **Freezing.** Factories `Object.freeze` the records. Typed arrays cannot be frozen,
  so they are typed `ReadonlyF64` (no `set`, `fill`, `copyWithin`, `reverse`, `sort`
  or `subarray`). This is a type-level guard, not a security boundary; the
  immutability property test (checksum every input before and after every public
  operation, on random geometry) is the runtime proof.
- **Validation.** Factories (`make*`, `revive*`) validate fully, O(n). Public entry
  points run O(1) consistency checks (array lengths against counts and degree).
  Hot kernels check nothing beyond what their plans already validated.
- **Workers.** Values are plain records plus typed arrays, so they structured-clone
  cheaply and outputs are transferable. A cloned value has lost its freeze and its
  brand's guarantee, so receiving code calls `reviveCurve` / `reviveSurface` (or
  rebuilds from a known value with `withSurfaceControlNet`). `GeomError` does not
  survive cloning: worker code sends `issueOf(e)`.
- **No module state.** No registries, default scratch, or caches at module level. The
  only module-level data are constant tables computed once at module evaluation
  (Gauss–Legendre nodes and weights, n ≤ 64; zero-length typed arrays that a new
  scratch starts its growable buffers with, which nothing can write) and never
  mutated. Kernels whose working memory depends on the input size (the grid's
  bases, a dirty update's stamps) grow buffers **inside the caller's scratch** on
  first use and reuse them, so steady-state frames allocate nothing. Caches keyed by
  geometry (plans, solver factors) are objects the caller owns; consumers that keep
  them per board use bounded `WeakMap`s (`.claude/CLAUDE.md`).
- **Determinism.** Same input, same bits: no randomness (randomised insertion orders
  in the CDT use a fixed-seed generator), no time, no iteration over hash order.

### 4.9 Naming

- `make*` validates and copies; `revive*` validates an untrusted plain value.
- `*Into(…, out, offset, scratch)` writes into caller buffers and allocates nothing.
- Plain names allocate their result and are thin wrappers over the kernels; a test
  checks each wrapper against its kernel bit for bit.
- No default exports. No classes except `GeomError`. Vector helpers live under the
  `vec` namespace export to keep generic names (`add`, `dot`) out of the top level.

---

## 5. Core types (`src/types.ts`)

This module is type-only and is scaffolded with the package. Module-specific records
(projection results, plan outputs, solver reports) live with their modules (§6).

```ts
/** Compile-time mark set only by geom's factories; never present at runtime. */
export declare const geomBrand: unique symbol;
export type BrandKind = 'basis' | 'curve' | 'surface' | 'trim-loop' | 'trimmed-surface' | 'brep';
export interface Branded<K extends BrandKind> {
  readonly [geomBrand]: K;
}

// Read-only typed arrays (type-level guard; see §4.8).
type TypedArrayMutator = 'set' | 'fill' | 'copyWithin' | 'reverse' | 'sort' | 'subarray';
export type ReadonlyTypedArray<A extends Float64Array | Float32Array | Int32Array | Uint32Array | Uint8Array> =
  Omit<A, number | TypedArrayMutator> & { readonly [index: number]: number };
export type ReadonlyF64 = ReadonlyTypedArray<Float64Array>;
export type ReadonlyF32 = ReadonlyTypedArray<Float32Array>;
export type ReadonlyI32 = ReadonlyTypedArray<Int32Array>;
export type ReadonlyU32 = ReadonlyTypedArray<Uint32Array>;
export type ReadonlyU8 = ReadonlyTypedArray<Uint8Array>;
/** Output buffers: Float32 for GPU upload, Float64 for analysis. */
export type NumArray = Float32Array | Float64Array;

// Points and small records.
export type Dim = 1 | 2 | 3;
export interface Point2 { readonly x: number; readonly y: number }              // = kernel Vec2
export interface Point3 { readonly x: number; readonly y: number; readonly z: number } // = kernel Vert3
export type PointOf<D extends Dim> = D extends 1 ? number : D extends 2 ? Point2 : Point3;
export interface UV { readonly u: number; readonly v: number }
export interface Box3 { readonly min: Point3; readonly max: Point3 }
export type Interval = readonly [number, number];
export type Side = 'left' | 'right';
export type ParamDir = 'u' | 'v';
export type SurfaceEdge = 'u0' | 'u1' | 'v0' | 'v1';
/** Row-major affine maps: 2×3 and 3×4. */
export type Affine2 = readonly [number, number, number, number, number, number];
export type Affine3 = readonly [number, number, number, number, number, number,
                                number, number, number, number, number, number];

// Bases (§4.3).
export interface ClampedBasis extends Branded<'basis'> {
  readonly kind: 'clamped';
  readonly degree: number;
  readonly count: number;            // basis functions = control points along this direction
  readonly knots: ReadonlyF64;       // count + degree + 1, clamped
  readonly domain: Interval;         // [knots[degree], knots[count]]
}
export interface PeriodicBasis extends Branded<'basis'> {
  readonly kind: 'periodic';
  readonly degree: number;
  readonly count: number;            // unique control points, ≥ degree + 1
  readonly knots: ReadonlyF64;       // one period, length count
  readonly period: number;           // T > 0
  readonly domain: Interval;         // [t0, t0 + T), half-open
}
export type Basis = ClampedBasis | PeriodicBasis;

// Curves and surfaces (§4.2, §4.5).
export interface NurbsCurve<D extends Dim = Dim> extends Branded<'curve'> {
  readonly dim: D;
  readonly basis: Basis;
  readonly cw: ReadonlyF64;          // homogeneous, stride dim + 1, length basis.count·(dim + 1)
  readonly rational: boolean;        // derived: false iff every weight === 1
}
export type ClampedCurve<D extends Dim = Dim> = NurbsCurve<D> & { readonly basis: ClampedBasis };
export type PeriodicCurve<D extends Dim = Dim> = NurbsCurve<D> & { readonly basis: PeriodicBasis };

export interface NurbsSurface extends Branded<'surface'> {
  readonly u: Basis;
  readonly v: Basis;
  readonly cw: ReadonlyF64;          // homogeneous, stride 4, u-major
  readonly rational: boolean;
}
export interface SurfaceDerivs {
  readonly S: Point3; readonly Su: Point3; readonly Sv: Point3;
  readonly Suu: Point3; readonly Suv: Point3; readonly Svv: Point3;
}

// Trimming and curves on surfaces (§4.7).
export interface TrimLoop extends Branded<'trim-loop'> {
  readonly curves: readonly ClampedCurve<2>[];   // head to tail, end(i) === start(i+1) bitwise, closed
  readonly signedArea: number;                    // (u, v) area by Green's theorem; > 0 ⇔ CCW
}
export interface TrimmedSurface extends Branded<'trimmed-surface'> {
  readonly surface: NurbsSurface;
  readonly outer: TrimLoop | null;               // null = natural boundary
  readonly holes: readonly TrimLoop[];
}
export interface CurveOnSurface {
  readonly surface: NurbsSurface;
  readonly pcurve: NurbsCurve<2>;
}

// Minimal B-rep (§13): index-based, so it clones and diffs cheaply.
export interface BrepVertex { readonly point: Point3 }
export interface BrepEdge {
  readonly curve: ClampedCurve<3>;   // the whole curve is the edge
  readonly start: number;            // vertex ids; start === end for a closed edge
  readonly end: number;
}
export interface BrepCoedge {
  readonly edge: number;
  readonly sense: boolean;           // true: runs along the edge curve's parameter
  readonly pcurve: ClampedCurve<2>;  // same parameter domain as the edge curve
  readonly master: 'curve3d' | 'pcurve';  // which geometry defines the edge (STEP master_representation)
}
export interface BrepLoop { readonly coedges: readonly BrepCoedge[] }
export interface BrepFace {
  readonly surface: NurbsSurface;
  readonly sameSense: boolean;
  readonly outer: BrepLoop;
  readonly holes: readonly BrepLoop[];
  readonly label?: string;
}
export interface BrepShell { readonly faces: readonly number[]; readonly closed: boolean }
export interface BrepSolid { readonly outer: number; readonly genus?: number }
export interface BrepSpec {
  readonly vertices: readonly BrepVertex[];
  readonly edges: readonly BrepEdge[];
  readonly faces: readonly BrepFace[];
  readonly shells: readonly BrepShell[];
  readonly solids: readonly BrepSolid[];
}
export interface Brep extends BrepSpec, Branded<'brep'> {}

// Errors and results (§8).
export type GeomErrorCode = /* the union in §8 */;
export interface GeomIssue {
  readonly code: GeomErrorCode;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly at?: {
    readonly index?: number; readonly t?: number; readonly uv?: UV; readonly point?: Point3;
    readonly vertex?: number; readonly edge?: number; readonly face?: number;
    readonly coedge?: readonly [face: number, loop: number, index: number];
  };
  readonly value?: number;
}
export type Result<T> =
  | { readonly ok: true; readonly value: T; readonly issues: readonly GeomIssue[] }  // warnings only
  | { readonly ok: false; readonly issues: readonly GeomIssue[] };                   // ≥ 1 error
export interface QuadratureResult {
  readonly value: number; readonly errorEstimate: number;
  readonly evaluations: number; readonly converged: boolean;
}
```

---

## 6. Public API (Phase 1)

Every function below is exported by name from `index.ts`. `tol?: Partial<Tolerances>`
is merged over `DEFAULT_TOLERANCES`. The step in brackets is when it lands (§18).

### 6.1 Tolerances, errors, arrays, vectors [F1]

```ts
export interface Tolerances {
  /* §7 */
}
export const DEFAULT_TOLERANCES: Tolerances;
export function resolveTolerances(overrides?: Partial<Tolerances>): Tolerances; // validates finite, > 0
export function scaleTolerances(t: Tolerances, lengthFactor: number): Tolerances; // length-valued entries only

export class GeomError extends Error {
  readonly code: GeomErrorCode;
  readonly details: Readonly<Record<string, unknown>>; // indices and values that reproduce it
}
export function isGeomError(e: unknown, code?: GeomErrorCode): e is GeomError;
export function issueOf(e: GeomError): GeomIssue;

export interface Scratch {
  readonly maxDegree: number;
  readonly maxDerivs: number;
} // opaque buffers inside
export function createScratch(capacity: { maxDegree: number; maxDerivs?: number }): Scratch; // maxDerivs ≤ 3

export * as vec from './vec';
// vec: add, sub, scale, dot, cross, norm, distance, lerp,
//      normalize(v, tol?) → V | null, angleBetween(a, b) (atan2(|a×b|, a·b)),
//      applyAffine3(m, p), applyAffine2(m, p), affineDeterminant(m), composeAffine3(a, b)
```

### 6.2 Bases [F1]

```ts
export function clampedBasis(
  degree: number,
  knots: ArrayLike<number>,
  tol?: Partial<Tolerances>,
): ClampedBasis;
export function periodicBasis(
  degree: number,
  knots: ArrayLike<number>,
  period: number,
  tol?: Partial<Tolerances>,
): PeriodicBasis;
export function clampedUniformKnots(degree: number, count: number, domain?: Interval): Float64Array;
export function periodicUniformKnots(count: number, period?: number): Float64Array; // t_i = i·T/n
export function knotsFromBreaks(breaks: ArrayLike<number>, mults: ArrayLike<number>): Float64Array;
export function knotMultiplicities(b: Basis): {
  readonly values: Float64Array;
  readonly mults: Int32Array;
};
export function mergeNearKnots(
  knots: ArrayLike<number>,
  tol?: Partial<Tolerances>,
): { readonly knots: Float64Array; readonly moved: number };
export function breakpoints(b: Basis): Float64Array; // distinct knots in the domain
/** Clamped: P&T span index in [p, count−1]. Periodic: k in [0, count) with t_k ≤ t < t_{k+1}. */
export function findSpan(b: Basis, t: number, side?: Side): number; // A2.1
export function basisFunsInto(
  b: Basis,
  span: number,
  t: number,
  out: Float64Array,
  o: number,
  s: Scratch,
): void; // A2.2
export function basisDersInto(
  b: Basis,
  span: number,
  t: number,
  nDer: number,
  out: Float64Array,
  o: number,
  s: Scratch,
): void; // A2.3, out[k·(p+1)+r]
export function basisFunction(b: Basis, i: number, t: number): number; // A2.4 (oracle)
```

### 6.3 Curves [F1]

```ts
export function makeCurve<D extends Dim>(spec: {
  readonly dim: D;
  readonly basis: Basis;
  readonly points: ArrayLike<number>; // Euclidean, stride dim
  readonly weights?: ArrayLike<number>;
}): NurbsCurve<D>;
export function curveFromHomogeneous<D extends Dim>(spec: {
  readonly dim: D;
  readonly basis: Basis;
  readonly cw: ArrayLike<number>;
}): NurbsCurve<D>;
export function bezierCurve<D extends Dim>(
  dim: D,
  points: ArrayLike<number>,
  weights?: ArrayLike<number>,
): ClampedCurve<D>; // domain [0, 1]
export function clampUnclamped<D extends Dim>(spec: {
  readonly dim: D;
  readonly degree: number;
  readonly knots: ArrayLike<number>;
  readonly points: ArrayLike<number>;
  readonly weights?: ArrayLike<number>;
  readonly tol?: Partial<Tolerances>; // knotRel check of the input knots
}): ClampedCurve<D>; // exact (A5.1 at the domain ends)
export function reviveCurve(x: unknown): NurbsCurve; // clone or JSON → validated
export function curveToJSON(c: NurbsCurve): CurveJSON; // plain arrays
export interface CurveJSON {
  readonly dim: Dim;
  readonly kind: 'clamped' | 'periodic';
  readonly degree: number;
  readonly knots: readonly number[];
  readonly period?: number;
  readonly points: readonly number[];
  readonly weights?: readonly number[];
}

export function controlPoint<D extends Dim>(c: NurbsCurve<D>, i: number): PointOf<D>; // Euclidean
export function controlWeight(c: NurbsCurve, i: number): number;
export function controlPointsInto(c: NurbsCurve, out: Float64Array, o?: number): void; // Euclidean, stride dim
export function weightsInto(c: NurbsCurve, out: Float64Array, o?: number): void;
export function withControlPoints<C extends NurbsCurve>(
  c: C,
  points: ArrayLike<number>,
  indices?: ArrayLike<number>,
): C; // keeps weights and basis
export function withWeights<C extends NurbsCurve>(
  c: C,
  weights: ArrayLike<number>,
  indices?: ArrayLike<number>,
): C;
export function curveDomain(c: NurbsCurve): Interval;
export function isClosed(c: NurbsCurve, tol?: Partial<Tolerances>): boolean;

export function curvePoint<D extends Dim>(c: NurbsCurve<D>, t: number): PointOf<D>; // A3.1 / A4.1
export function curveDerivatives<D extends Dim>(
  c: NurbsCurve<D>,
  t: number,
  order: 1 | 2 | 3,
  side?: Side,
): readonly PointOf<D>[]; // [C, C′, …] A3.2 + A4.2
export function curveEvalInto(
  c: NurbsCurve,
  t: number,
  nDer: 0 | 1 | 2 | 3,
  out: Float64Array,
  o: number,
  s: Scratch,
  side?: Side,
): void;
/** ts ascending ⇒ amortised O(1) span search; output layout as curveEvalInto, consecutive. */
export function curveEvalBatchInto(
  c: NurbsCurve,
  ts: ReadonlyF64,
  nDer: 0 | 1 | 2 | 3,
  out: NumArray,
  s: Scratch,
): void;
// Generic so a clamped or periodic input keeps its type; the basis is shared.
export function transformCurve<C extends NurbsCurve<3>>(c: C, m: Affine3): C;
export function transformCurve2<C extends NurbsCurve<2>>(c: C, m: Affine2): C;
```

### 6.4 Curve measures [F1]

```ts
export function curveTangent<D extends 2 | 3>(
  c: NurbsCurve<D>,
  t: number,
  side?: Side,
): PointOf<D> | null;
export function curveCurvature(c: NurbsCurve<3>, t: number, side?: Side): number; // |C′×C″| / |C′|³
export function curveSignedCurvature(c: NurbsCurve<2>, t: number, side?: Side): number; // CCW positive
export function curveCurvatureBatchInto(
  c: NurbsCurve<2> | NurbsCurve<3>,
  ts: ReadonlyF64,
  out: Float64Array,
  s: Scratch,
): void;
/** null where the tangent is degenerate or |C′ × C″| ≤ sin(angle)·|C′|·|C″| (no normal). */
export function curveFrame(
  c: NurbsCurve<3>,
  t: number,
  tol?: Partial<Tolerances>,
): { readonly t: Point3; readonly n: Point3; readonly b: Point3 } | null;
export function curveLength(
  c: NurbsCurve,
  range?: Interval,
  tol?: Partial<Tolerances>,
): QuadratureResult;
/**
 * Belongs to the one curve object it was built from: lengthAtParam and
 * paramAtLength check `table.curve === c` (size-mismatch otherwise), since every
 * primitive shares the domain [0, 1] and a domain check cannot tell curves apart.
 * A cloned or revived curve needs its own table.
 */
export interface ArcLengthTable {
  readonly curve: NurbsCurve;
  readonly t: ReadonlyF64;
  readonly s: ReadonlyF64;
  readonly total: number;
}
/** Breakpoints of the adaptive GK 7–15 partition (every knot plus its refinements); total = curveLength. */
export function arcLengthTable(c: NurbsCurve, tol?: Partial<Tolerances>): ArcLengthTable;
export function lengthAtParam(c: NurbsCurve, table: ArcLengthTable, t: number): number;
export function paramAtLength(
  c: NurbsCurve,
  table: ArcLengthTable,
  s: number,
  tol?: Partial<Tolerances>,
): number; // Newton, bracketed
export function curveBounds(c: NurbsCurve): Box3; // control-hull bound
```

### 6.5 Curve operations [A1]

Generic signatures keep the input's kind and dimension (`C extends NurbsCurve`). Every
operation takes `tol?` last: parameters are validated with `paramRel`, a parameter that
becomes a knot snaps to an existing knot within `knotRel × domain` (§4.3), and the
result's basis is validated with the caller's `knotRel`. A polynomial input keeps its
weights exactly 1 (A5.8 and A5.9 can round them by an ulp). Per-direction kernels
(`insertDir`, `refineDir`, … in `curve-ops.ts`, internal) act on a basis and a net of
`h`-double points, so `surface-ops.ts` runs the same code on whole rows (§6.8).

```ts
export function insertKnot<C extends NurbsCurve>(
  c: C,
  t: number,
  times?: number,
  tol?: Partial<Tolerances>,
): C; // A5.1
export function refineKnots<C extends NurbsCurve>(
  c: C,
  x: ArrayLike<number>,
  tol?: Partial<Tolerances>,
): C; // A5.4
export function elevateDegree<C extends NurbsCurve>(c: C, by: number, tol?: Partial<Tolerances>): C; // A5.9
/**
 * A5.8, clamped only. Removes `t` up to `times` times while the curve moves by at most
 * `tol.point`: A5.8's homogeneous check (`point`, or P&T eq. 5.30's
 * `point · w_min / (1 + |P|_max)` when rational) proposes, a rigorous bound certifies
 * (Chebyshev nodes per span × the Lebesgue constant; rational: the eq. 5.30 quotient
 * bound), and fewer removals are tried if it fails. `removed` may be 0.
 */
export function removeKnot<D extends Dim>(
  c: ClampedCurve<D>,
  t: number,
  times?: number,
  tol?: Partial<Tolerances>,
): { readonly curve: ClampedCurve<D>; readonly removed: number; readonly maxDeviation: number };
export function splitCurve<D extends Dim>(
  c: ClampedCurve<D>,
  t: number,
  tol?: Partial<Tolerances>,
): readonly [ClampedCurve<D>, ClampedCurve<D>];
/** Periodic: t1 ≤ t0 means across the seam (domain [t0, t1 + T]); t1 = t0 is the whole loop. */
export function subCurve<D extends Dim>(
  c: NurbsCurve<D>,
  t0: number,
  t1: number,
  tol?: Partial<Tolerances>,
): ClampedCurve<D>;
export function reverseCurve<C extends NurbsCurve>(c: C, tol?: Partial<Tolerances>): C;
export function reparameterize<C extends NurbsCurve>(
  c: C,
  domain: Interval,
  tol?: Partial<Tolerances>,
): C; // affine
export function normalizeDomain<C extends NurbsCurve>(c: C, tol?: Partial<Tolerances>): C; // [0, 1] or period 1
export function toClamped<D extends Dim>(
  c: PeriodicCurve<D>,
  seam?: number,
  tol?: Partial<Tolerances>,
): ClampedCurve<D>; // exact
export function decomposeBezier<D extends Dim>(c: ClampedCurve<D>): readonly ClampedCurve<D>[]; // A5.6
/**
 * All clamped or all periodic with equal domains; common degree and knots, shapes
 * unchanged. Near-coincident knots of different curves are unified without chaining
 * (most-used values kept, others snap to the nearest kept value within knotRel × domain);
 * maxDeviation is the certified bound of removeKnot for that move, 0 when none moved.
 */
export function makeCompatible<C extends NurbsCurve>(
  cs: readonly C[],
  tol?: Partial<Tolerances>,
): { readonly curves: readonly C[]; readonly maxKnotShift: number; readonly maxDeviation: number };
```

### 6.6 Surfaces [F2]

```ts
export function makeSurface(spec: {
  readonly u: Basis;
  readonly v: Basis;
  readonly points: ArrayLike<number>; // Euclidean, u-major, stride 3
  readonly weights?: ArrayLike<number>;
}): NurbsSurface;
export function surfaceFromHomogeneous(spec: {
  readonly u: Basis;
  readonly v: Basis;
  readonly cw: ArrayLike<number>;
}): NurbsSurface;
export function reviveSurface(x: unknown): NurbsSurface; // clone or JSON → validated; bases rebuilt
export function surfaceToJSON(s: NurbsSurface): SurfaceJSON;
export interface BasisJSON {
  readonly kind: 'clamped' | 'periodic';
  readonly degree: number;
  readonly knots: readonly number[];
  readonly period?: number;
}
export interface SurfaceJSON {
  readonly u: BasisJSON;
  readonly v: BasisJSON;
  readonly points: readonly number[]; // Euclidean, u-major, stride 3
  readonly weights?: readonly number[]; // present iff rational
}

export function surfaceControlPoint(s: NurbsSurface, i: number, j: number): Point3;
export function surfaceControlWeight(s: NurbsSurface, i: number, j: number): number;
export function withSurfaceControlPoints(
  s: NurbsSurface,
  points: ArrayLike<number>,
  indices?: ArrayLike<number>,
): NurbsSurface; // flat i·v.count + j
export function withSurfaceWeights(
  s: NurbsSurface,
  weights: ArrayLike<number>,
  indices?: ArrayLike<number>,
): NurbsSurface;
export function withSurfaceControlNet(s: NurbsSurface, cw: ArrayLike<number>): NurbsSurface; // whole net (solver output)
export function surfaceDomain(s: NurbsSurface): { readonly u: Interval; readonly v: Interval };

export function surfacePoint(s: NurbsSurface, u: number, v: number): Point3; // A3.5 / A4.3
export interface SurfaceSide {
  readonly u?: Side;
  readonly v?: Side;
}
export type SurfaceDerivs1 = Pick<SurfaceDerivs, 'S' | 'Su' | 'Sv'>;
// Overloads: order 2 → SurfaceDerivs; order 1 → SurfaceDerivs1 (no fields that were not computed).
export function surfaceDerivatives(
  s: NurbsSurface,
  u: number,
  v: number,
  order: 1 | 2,
  side?: SurfaceSide,
): SurfaceDerivs | SurfaceDerivs1; // A3.6 / A4.4
export function surfaceEvalInto(
  s: NurbsSurface,
  u: number,
  v: number,
  nDer: 0 | 1 | 2,
  out: Float64Array,
  o: number,
  sc: Scratch,
  side?: SurfaceSide,
): void;
/**
 * Separable: basis once per u and per v, then combined; output row-major over (us, vs).
 * Bit for bit surfaceEvalInto. The v bases live in the scratch's growable buffer (§4.8).
 */
export function surfaceEvalGridInto(
  s: NurbsSurface,
  us: ReadonlyF64,
  vs: ReadonlyF64,
  nDer: 0 | 1 | 2,
  out: NumArray,
  sc: Scratch,
): void;
// exact: Σ N(u)·Pw with the other basis shared. fixed = 'u' reproduces S(value, v) bit for bit
// (same sums, same order); a polynomial surface gives a polynomial curve (weights exactly 1).
export function isoCurve(s: NurbsSurface, fixed: ParamDir, value: number): NurbsCurve<3>;
export function boundaryCurve(s: NurbsSurface, edge: SurfaceEdge): NurbsCurve<3>; // clamped directions only
export function transformSurface(s: NurbsSurface, m: Affine3): NurbsSurface;
export function surfaceBounds(s: NurbsSurface): Box3;
```

### 6.7 Surface measures [F2]

```ts
export type NormalResult =
  | { readonly kind: 'regular'; readonly n: Point3 }
  | { readonly kind: 'degenerate' };
export interface FundamentalForms {
  readonly E: number;
  readonly F: number;
  readonly G: number;
  readonly L: number;
  readonly M: number;
  readonly N: number;
}
export interface Curvatures {
  readonly k1: number;
  readonly k2: number;
  readonly K: number;
  readonly H: number;
  readonly n: Point3;
  readonly d1: Point3 | null;
  readonly d2: Point3 | null;
} // null at umbilics
export function surfaceNormal(
  s: NurbsSurface,
  u: number,
  v: number,
  tol?: Partial<Tolerances>,
): NormalResult;
/** Collapsed edges (poles): ±(Suv × Sv) on v0/v1, ±(Su × Suv) on u0/u1 (+ on the 0 edge); the normal elsewhere. */
export function limitNormal(
  s: NurbsSurface,
  edge: SurfaceEdge,
  t: number,
  tol?: Partial<Tolerances>,
): Point3 | null;
export function fundamentalForms(
  s: NurbsSurface,
  u: number,
  v: number,
  tol?: Partial<Tolerances>,
): FundamentalForms | null;
export function fundamentalFormsInto(
  s: NurbsSurface,
  u: number,
  v: number,
  out: Float64Array,
  o: number,
  sc: Scratch,
): number; // E,F,G,L,M,N; returns flags
export function principalCurvatures(
  s: NurbsSurface,
  u: number,
  v: number,
  tol?: Partial<Tolerances>,
): Curvatures | null;
export function normalCurvature(
  s: NurbsSurface,
  u: number,
  v: number,
  direction: Point3, // projected onto the tangent plane; null if within `angle` of n
  tol?: Partial<Tolerances>,
): number | null;
```

### 6.8 Surface operations [A1]

The curve kernels of §6.5 on rows: a u row of the u-major net is contiguous; the v
direction transposes, runs the kernel and transposes back. The other direction's basis
is kept by reference. Every function takes `tol?` last, as §6.5.

```ts
export function insertKnotSurface(
  s: NurbsSurface,
  dir: ParamDir,
  t: number,
  times?: number,
  tol?: Partial<Tolerances>,
): NurbsSurface; // A5.3
export function refineKnotsSurface(
  s: NurbsSurface,
  dir: ParamDir,
  x: ArrayLike<number>,
  tol?: Partial<Tolerances>,
): NurbsSurface; // A5.5
export function elevateDegreeSurface(
  s: NurbsSurface,
  dir: ParamDir,
  by: number,
  tol?: Partial<Tolerances>,
): NurbsSurface; // A5.9 row-wise
export function splitSurface(
  s: NurbsSurface,
  dir: ParamDir, // clamped direction only
  t: number,
  tol?: Partial<Tolerances>,
): readonly [NurbsSurface, NurbsSurface];
export function reverseSurface(
  s: NurbsSurface,
  dir: ParamDir,
  tol?: Partial<Tolerances>,
): NurbsSurface;
export function swapUV(s: NurbsSurface): NurbsSurface; // the normal flips
export function reparameterizeSurface(
  s: NurbsSurface,
  dir: ParamDir,
  domain: Interval,
  tol?: Partial<Tolerances>,
): NurbsSurface;
export function normalizeSurfaceDomain(s: NurbsSurface, tol?: Partial<Tolerances>): NurbsSurface;
export function toClampedSurface(
  s: NurbsSurface,
  dir: ParamDir,
  seam?: number,
  tol?: Partial<Tolerances>,
): NurbsSurface;
```

### 6.9 Sample plans: incremental evaluation [F2]

```ts
export interface SurfaceSamplePlan {
  readonly kind: 'surface';
  readonly count: number;
  readonly nDer: 0 | 1 | 2;
  readonly u: Basis;
  readonly v: Basis; // identity is the validity key
  readonly uv: ReadonlyF64; // stride 2, sanitized, in the caller's order
  readonly spanU: ReadonlyI32;
  readonly spanV: ReadonlyI32;
  readonly basisU: ReadonlyF64; // count × (nDer+1) × (p+1)
  readonly basisV: ReadonlyF64; // count × (nDer+1) × (q+1)
  readonly rowOff: ReadonlyI32; // count × (p+1): net offset i·v.count·4 of each row read (wrapped)
  readonly colOff: ReadonlyI32; // count × (q+1): net offset j·4 of each column read
  readonly cpStart: ReadonlyI32;
  readonly cpSamples: ReadonlyI32; // CSR: control point → samples, ascending
  readonly tol: Tolerances; // degenerate / umbilic flags
}
export interface CurveSamplePlan {
  readonly kind: 'curve';
  readonly count: number;
  readonly nDer: 0 | 1 | 2 | 3;
  readonly basis: Basis;
  readonly t: ReadonlyF64;
  readonly span: ReadonlyI32;
  readonly basisT: ReadonlyF64; // count × (nDer+1) × (p+1)
  readonly cpIndex: ReadonlyI32; // count × (p+1), wrapped
  readonly cpStart: ReadonlyI32;
  readonly cpSamples: ReadonlyI32;
  readonly tol: Tolerances;
}
export interface SampleOutputs {
  readonly position?: NumArray; // stride 3 (curves: dim)
  readonly normal?: NumArray; // surfaces, nDer ≥ 1, stride 3; (0,0,0) + DEGENERATE flag when degenerate
  readonly curvature?: NumArray; // nDer = 2. Surfaces stride 2 (k1, k2); curves stride 1 (as curveCurvatureBatchInto)
  readonly derivatives?: Float64Array; // stride 3/9/18 by the plan's nDer (surfaceEvalInto's layout); curves (nDer+1)·dim
  readonly flags?: Uint8Array; // SAMPLE_DEGENERATE = 1, SAMPLE_UMBILIC = 2 (curves: degenerate tangent)
}
export const SAMPLE_DEGENERATE: 1;
export const SAMPLE_UMBILIC: 2;
export function planSurfaceSamples(
  s: NurbsSurface,
  uv: ArrayLike<number>,
  nDer: 0 | 1 | 2,
  tol?: Partial<Tolerances>,
): SurfaceSamplePlan;
export function planCurveSamples(
  c: NurbsCurve,
  ts: ArrayLike<number>,
  nDer: 0 | 1 | 2 | 3,
  tol?: Partial<Tolerances>,
): CurveSamplePlan;
export function planMatches(
  plan: SurfaceSamplePlan | CurveSamplePlan,
  g: NurbsSurface | NurbsCurve,
): boolean;
/** Ascending flat indices; every index when `rational` differs (the evaluation path changes everywhere). */
export function changedControlPoints(
  a: NurbsSurface | NurbsCurve,
  b: NurbsSurface | NurbsCurve,
): Int32Array;
export function evalSurfacePlan(
  plan: SurfaceSamplePlan,
  s: NurbsSurface,
  out: SampleOutputs,
  sc: Scratch,
): void;
/**
 * Recomputes only samples touched by changedCps; returns their count, ids sorted into `touched` (length ≥ count).
 * A change of `rational` changes every sample (polynomial path ↔ A4.4 quotient): list every index
 * (changedControlPoints does) or evaluate in full.
 */
export function evalSurfacePlanDirty(
  plan: SurfaceSamplePlan,
  s: NurbsSurface,
  changedCps: ReadonlyI32,
  out: SampleOutputs,
  touched: Int32Array,
  sc: Scratch,
): number;
export function evalCurvePlan(
  plan: CurveSamplePlan,
  c: NurbsCurve,
  out: SampleOutputs,
  sc: Scratch,
): void;
export function evalCurvePlanDirty(
  plan: CurveSamplePlan,
  c: NurbsCurve,
  changedCps: ReadonlyI32,
  out: SampleOutputs,
  touched: Int32Array,
  sc: Scratch,
): number;
```

A plan stores polynomial basis values, so it stays valid when weights or control
points change and is invalidated only by a new `Basis` (knot insertion, elevation, a
revived copy). Samples keep the caller's order (sample `k` is the caller's vertex
`k`); a tessellation that orders vertices span-major makes the touched ids a few
contiguous runs. Plan outputs equal the direct functions bit for bit (positions and
derivatives `surfaceEvalInto` / `curveEvalInto`, normals `surfaceNormal`, curvatures
`principalCurvatures` / `curveCurvatureBatchInto`): the same kernels run in the same
order. A sample depends only on the control points it reads (its value and its
degeneracy floors, `M` taken from those points: §4.7) and on the `rational` flag. So a
dirty update equals a full evaluation bit for bit when every changed control point is
listed, and, when `rational` flips (the last non-unit weight set to 1, or the first weight
moved off 1), every control point: the evaluation path changes for every sample, and
the kernel cannot see the previous surface to detect it. Offsets are `Int32Array` in
plans and in scratch alike, so the A3.6 kernel stays monomorphic (offsets held in
doubles measured ~20% slower).

### 6.10 Quadrature [F1]

```ts
export const GL_MAX_ORDER: 64;
export function gaussLegendre(n: number): {
  readonly nodes: ReadonlyF64;
  readonly weights: ReadonlyF64;
}; // on [−1, 1]
export function integrate1d(
  f: (x: number) => number,
  a: number,
  b: number,
  opts?: {
    readonly breaks?: ArrayLike<number>;
    readonly tol?: Partial<Tolerances>;
    readonly absTol?: number; // G2: also converged when the error estimate ≤ absTol (default 0)
  },
): QuadratureResult; // adaptive GK 7–15
```

### 6.11 Primitives (exact) [F1 curves, F2 surfaces, A1 `ruled`]

```ts
export function line(a: Point3, b: Point3): ClampedCurve<3>;
export function line2(a: Point2, b: Point2): ClampedCurve<2>;
export function polyline<D extends 2 | 3>(
  points: ArrayLike<number>,
  dim: D,
  closed?: boolean,
): ClampedCurve<D>;
export function circleArc(
  center: Point3,
  xAxis: Point3,
  yAxis: Point3,
  r: number,
  a0: number,
  a1: number,
): ClampedCurve<3>; // A7.1
export function circle(center: Point3, xAxis: Point3, yAxis: Point3, r: number): ClampedCurve<3>; // 9-point quadratic
export function circle2(center: Point2, r: number, arc?: Interval): ClampedCurve<2>;
export function periodicCircle(
  center: Point3,
  xAxis: Point3,
  yAxis: Point3,
  r: number,
): PeriodicCurve<3>; // 8 unique points
/** One rational quadratic segment; w1 = rho / (1 − rho); rho = 0.5 is a parabola (D5 rail fullness). */
export function conicArc(p0: Point3, apex: Point3, p2: Point3, rho: number): ClampedCurve<3>; // A7.3 segment
export function planeSurface(
  origin: Point3,
  uAxis: Point3,
  vAxis: Point3,
  domain?: { readonly u: Interval; readonly v: Interval },
): NurbsSurface;
export function bilinearPatch(p00: Point3, p10: Point3, p01: Point3, p11: Point3): NurbsSurface;
export function bezierSurface(
  points: ArrayLike<number>,
  countU: number,
  countV: number,
  weights?: ArrayLike<number>,
): NurbsSurface;
/** A8.1. A full turn gives a periodic u direction; a periodic profile gives a periodic v. */
export function revolve(
  profile: NurbsCurve<3>,
  axisOrigin: Point3,
  axisDir: Point3,
  angle?: number,
): NurbsSurface;
// u turns about +z from +x; v clamped from the south pole (v = 0) to the north pole, exact
// two-quarter semicircle; pole rows collapsed; outward n.
export function sphere(center: Point3, r: number): NurbsSurface;
// R > r; doubly periodic (8-point periodic circles); v starts on the outer equator; outward n.
export function torus(center: Point3, axis: Point3, R: number, r: number): NurbsSurface;
// extrude(periodicCircle, h·axis): periodic u, v from base (0) to top (1); outward n.
export function cylinder(base: Point3, axis: Point3, r: number, h: number): NurbsSurface;
export function extrude(c: NurbsCurve<3>, dir: Point3): NurbsSurface;
// via makeCompatible; throws knots-near-coincident if unifying knots moves a boundary > tol.point [A1]
export function ruled(a: NurbsCurve<3>, b: NurbsCurve<3>, tol?: Partial<Tolerances>): NurbsSurface;
```

### 6.12 Fitting [A2; `fairness` options from A3]

Every fitter returns what it achieved, measured on its result (§7): interpolants
their `maxError` at the data, approximations `maxError` and `rmsError` over the data
of positive weight. Fitted domains are `[0, 1]` (period 1, decision 10).

```ts
export type Parameterization = 'uniform' | 'chord' | 'centripetal' | { readonly exponent: number };
export function parameterize(
  points: ArrayLike<number>,
  dim: Dim,
  method: Parameterization,
  closed?: boolean,
): Float64Array; // eqs. 9.3–9.6 (exponent 0, 1, ½ reproduce the named methods bit for bit)
export function averagedKnots(params: ArrayLike<number>, degree: number): Float64Array; // eq. 9.8
export function lsqKnots(params: ArrayLike<number>, degree: number, count: number): Float64Array; // eqs. 9.68–9.69, centred (below)

export interface CurveInterpolation<C extends NurbsCurve = NurbsCurve> {
  readonly curve: C;
  readonly params: ReadonlyF64; // curve parameter of each data point
  readonly maxError: number;
}
export function interpolateCurve<D extends Dim>(
  points: ArrayLike<number>,
  dim: D,
  opts?: {
    readonly degree?: number; // default 3
    readonly params?: ArrayLike<number> | Parameterization; // default 'centripetal'
    readonly endDerivatives?: readonly [PointOf<D> | null, PointOf<D> | null];
    readonly tol?: Partial<Tolerances>;
  },
): CurveInterpolation<ClampedCurve<D>>; // A9.1, §9.2.2 (eq. 9.22 knots)
export function interpolatePeriodic<D extends Dim>(
  points: ArrayLike<number>,
  dim: D,
  opts?: {
    readonly degree?: number;
    readonly params?: ArrayLike<number> | Parameterization;
    readonly tol?: Partial<Tolerances>;
  },
): CurveInterpolation<PeriodicCurve<D>>; // cyclic system; knots by periodic averaging, shifted with the params
export interface SurfaceInterpolation {
  readonly surface: NurbsSurface;
  readonly paramsU: ReadonlyF64;
  readonly paramsV: ReadonlyF64;
  readonly maxError: number;
}
export function interpolateSurface(
  grid: ArrayLike<number>,
  rows: number,
  cols: number,
  opts?: {
    readonly degreeU?: number;
    readonly degreeV?: number;
    readonly paramU?: Parameterization;
    readonly paramV?: Parameterization;
    readonly periodicU?: boolean;
    readonly periodicV?: boolean;
    readonly tol?: Partial<Tolerances>;
  },
): SurfaceInterpolation; // A9.4 with A9.3's parameters

// on the caller's own knots: values, slopes and second derivatives at given places (docs/design/core-design.md, 3.1)
export interface InterpolationSite {
  readonly t: number;
  readonly order: 0 | 1 | 2;
}
export interface Interpolator {
  readonly basis: ClampedBasis;
  readonly sites: readonly InterpolationSite[];
  solve(values: ArrayLike<number>): Float64Array; // control values
}
export function prepareInterpolation(
  basis: ClampedBasis,
  sites: readonly InterpolationSite[], // as many as control points, ascending
  tolerances?: Partial<Tolerances>,
): Interpolator; // one square system, factored once

export type CurveConstraint<D extends Dim = Dim> =
  | { readonly kind: 'point'; readonly t: number; readonly value: PointOf<D> }
  | {
      readonly kind: 'derivative';
      readonly t: number;
      readonly order: 1 | 2;
      readonly value: PointOf<D>;
    }
  | { readonly kind: 'tangentDirection'; readonly t: number; readonly direction: PointOf<D> }; // n·C′ = 0 for n ⟂ d (either sense)
export type SurfaceConstraint =
  | { readonly kind: 'point'; readonly uv: UV; readonly value: Point3; readonly axes?: number } // bitmask x=1,y=2,z=4
  | {
      readonly kind: 'derivative';
      readonly uv: UV;
      readonly du: 0 | 1 | 2;
      readonly dv: 0 | 1 | 2;
      readonly value: Point3;
      readonly axes?: number;
    };
export interface CurveFit<D extends Dim = Dim> {
  readonly curve: NurbsCurve<D>;
  readonly params: ReadonlyF64; // after parameter correction
  readonly maxError: number;
  readonly rmsError: number;
  readonly withinTolerance: boolean;
  readonly multipliers: ReadonlyF64; // one per constraint row
}
export function approximateCurve<D extends Dim>(
  points: ArrayLike<number>,
  dim: D,
  opts?: {
    readonly degree?: number;
    readonly periodic?: boolean;
    readonly knots?: ArrayLike<number>; // fixed knots, or …
    readonly count?: number; // … a fixed count (eqs. 9.68–9.69 centred; periodic: cyclic analogue, params shifted with the knots), or …
    readonly tolerance?: number;
    readonly maxCount?: number; // … adaptive insertion until maxError ≤ tolerance (default tol.fit; maxCount default: data count)
    readonly params?: ArrayLike<number> | Parameterization;
    readonly dataWeights?: ArrayLike<number>;
    readonly constraints?: readonly CurveConstraint<D>[];
    readonly parameterCorrection?: number; // passes; default 0
    readonly tol?: Partial<Tolerances>;
    readonly fairness?: FairnessWeights; // on the shape (A3); 'displacement' throws
  },
): Result<CurveFit<D>>; // §9.4.1 + A9.6, generalised
export interface SurfaceFit {
  readonly surface: NurbsSurface;
  readonly params: ReadonlyF64; // (u, v) per point, after parameter correction
  readonly maxError: number;
  readonly rmsError: number;
  readonly withinTolerance: boolean; // against tol.fit
  readonly multipliers: ReadonlyF64;
}
export function approximateSurface(
  points: ArrayLike<number>,
  layout: { readonly uv: ArrayLike<number> } | { readonly rows: number; readonly cols: number },
  opts: {
    readonly u: Basis;
    readonly v: Basis; // fixed bases (lsqKnots or caller's)
    readonly params?: Parameterization; // grid layout: A9.3 by this method (default 'centripetal')
    readonly dataWeights?: ArrayLike<number>;
    readonly constraints?: readonly SurfaceConstraint[];
    readonly parameterCorrection?: number;
    readonly tol?: Partial<Tolerances>;
    readonly fairness?: FairnessWeights; // on the shape (A3); 'displacement' throws
  },
): Result<SurfaceFit>; // A9.7 generalised: one tensor LSQ over all data
/** Sections made compatible, then interpolated across (clamped or periodic). */
export interface SkinResult {
  readonly surface: NurbsSurface;
  readonly params: ReadonlyF64; // v of each section
  readonly maxError: number; // control-point gap to each section's iso-curve + makeCompatible's maxDeviation
}
export function skinCurves(
  sections: readonly NurbsCurve<3>[],
  opts?: {
    readonly degree?: number; // default min(3, sections − 1)
    readonly params?: ArrayLike<number> | Parameterization;
    readonly periodic?: boolean;
    readonly tol?: Partial<Tolerances>;
  },
): SkinResult;
/** The least greatest error of a small dense linear model: min over x of max_k |A_k x − b_k|. */
export interface MinimaxFit {
  readonly x: Float64Array;
  readonly maxError: number;
  readonly bound: number; // no other x has a greatest error under this
}
export function minimaxFit(
  rows: ArrayLike<number>, // A, row after row
  targets: ArrayLike<number>,
  opts: {
    readonly tolerance: number; // on maxError − bound
    readonly maxPasses: number;
    readonly tol?: Partial<Tolerances>;
  },
): Result<MinimaxFit>;
```

Notes (A2, as built):

- **Solves.** Interpolation factors the square collocation system once per
  direction with a pivoted band LU (`linalg/banded.ts`; rows equilibrated, band
  measured from the entries, so a periodic wrap simply widens it). Least squares
  assembles `H = AᵀWA` as a symmetric band (one factor for every coordinate) and
  holds constraints in range space through the Schur complement with one step of
  iterative refinement (§10.4 steps 2–4, `fit/lsq.ts`); A9.6's dense inverse is not
  used. The data are centred first (§7). `H` is accepted only when its estimated
  reciprocal condition (Hager–Higham 1-norm estimate of the diagonally scaled
  matrix, `bandCholRcond`) exceeds `pivotRel`: Cholesky pivots alone pass
  matrices of condition 1e17, whose control points have no correct digit.
- **Least-squares knots** for a fixed `count` are eqs. 9.68–9.69 centred: with
  `h = m/n`, `u_{p+j} = ū(h·(j + (p − 1)/2))` (parameters joined linearly in
  index, as the book does), not the book's `ū(j·d − 1)`. The book's rule lags
  towards the start; as `count` nears the number of points its first interior
  knot closes on `ū_0` and the basis turns singular (40 centripetal points,
  cubic: collocation condition 1e7 at count 37, 1e18 at 40). The centred rule is
  mirror-symmetric, keeps every span holding a parameter (spans of at least one
  index), matches the book's conditioning below `count ≈ m/2` and stays below
  ~10 on that example up to one control point per point, where it gives the
  interpolation knots.
  The periodic analogue `τ_j = ū(h·(j + (p − 1)/2))` is shifted by `τ_0` with the
  parameters (as `interpolatePeriodic`); the `(p − 1)/2` offset is what keeps an
  even degree's knots off the data sites when `count` equals the number of points.
- **Least greatest error** (`minimaxFit`, for the bottoms of old boards) is Lawson's
  iteration on `householderLsq`: each row's weight is multiplied by its error, and
  the weighted least squares are solved again. Every pass is judged by its errors
  on the rows as given, and its own weights give the lower bound, so the result
  says how far from the best it can be. A pass that QR finds rank deficient
  (`pivotRel`) ends it: with the best so far and `not-converged`, or
  `singular-system` if it was the first.
- **End points.** §9.4.1 fixes `P_0 = Q_0` and `P_n = Q_m` and fits only the
  interior control points. `approximateCurve` fits every control point, so a
  clamped result need not pass through the first and last data points (it is the
  closer fit: a noisy sine, 50 points, 8 control points, ends off by 3e-3 to
  1.4e-2 in probes with ±0.005 noise).
  The book's curve is the fit with `point` constraints `C(0) = Q_0`, `C(1) = Q_m`
  (tested against eqs. 9.63–9.67 solved directly); callers that need the ends,
  such as an edge meeting a vertex, add them.
- **Weight 0** removes a point entirely: parameters by a method, least-squares
  knots, adaptive splits and the centring box use only the points of positive
  weight, so the result is the fit of the other points (the same numbers). A
  0-weight point's reported parameter is interpolated in index between its
  neighbours'. On a grid layout, `approximateSurface`'s A9.3 parameters use every
  grid point (whole lines are needed); pass `uv` to choose them.
- **Constraint residuals** are judged per row as `|C_r x − d_r| / max(1, ‖C_r‖₂)`
  against `constraint`. Rounding leaves `≈ ε‖C_r‖‖x‖`, and a derivative row of
  order `k` has norm `≈ (p/h)^k`: at board scale (300 cm, 300 control points) a
  C″ row has norm ~5e5 and rounding alone left raw residuals of 4e-9, which the
  absolute test called a contradiction. Point rows (norm ≤ 1, partition of unity)
  are judged on the raw residual, as before. The §7 scaling by the box extent is
  not applied: `H` does not depend on coordinates, so it would scale `x` and every
  residual alike and change nothing else; the per-row measure is what makes the
  test scale-free. Issues report the raw residual.
- **Parameter exponents** other than 0, ½ and 1 divide each chord by the longest
  before raising it to the power (same ratios), so a large exponent neither
  overflows to `NaN` nor underflows short distinct chords into "coincident".
- **Data-dependent failures** are `Result` errors: a control point the data do not
  determine (`schoenberg-whitney`, with its index, or with the condition estimate
  when the normal equations are only numerically singular), computed knots that crowd
  closer than `knotRel`, dependent constraints that disagree
  (`inconsistent-constraints`). Dependent but consistent rows
  (`dependent-constraints`) and residuals above `constraint`
  (`constraint-residual`) are warnings. Interpolation throws for coincident
  consecutive data (`schoenberg-whitney`): no valid knots exist.
- **Adaptive knots** start from `degree + 1` control points and add, per pass, one
  knot in each span whose data error exceeds the tolerance (worst first), midway
  between the span's two middle distinct parameters, so both halves keep data.
  They stop when the tolerance holds, at `maxCount`, when no span can be split, or
  when the data stop determining the control points (the last good fit is kept
  and `withinTolerance` says so).
- **Parameter correction** moves each parameter to its foot point on the current
  result by Newton's iteration (P&T §6.1, eqs. 6.3 and 6.5–6.7; `newtonMaxIter`,
  `paramRel`), keeps a move only if it brings the point closer, and refits on the
  same basis, so the weighted sum of squares never grows.
- **Rational sections** in `skinCurves` interpolate homogeneous points (P&T §10.3);
  very different weights can overshoot to a weight ≤ 0, which throws
  `weight-not-positive` from the surface factory.

### 6.13 Constrained fair solver [A3] — formulation in §10

```ts
export interface FairnessWeights {
  readonly stretch?: number; // α, membrane ∫|S′|²
  readonly bend: number; // β, thin plate ∫|S″|²
  readonly jerk?: number; // γ, curves only ∫|C‴|²
  readonly metric?: 'parametric' | 'scaled'; // default 'scaled' (§10.2)
  readonly on?: 'displacement' | 'shape'; // default: 'displacement' in FairProblem, 'shape' in fits
}
export type DofRule =
  | { readonly kind: 'fix'; readonly cp: number }
  | { readonly kind: 'fixAxes'; readonly cp: number; readonly axes: number } // bitmask
  | { readonly kind: 'slide'; readonly cp: number; readonly dirs: readonly Point3[] } // cp = ref + Σ s_k d_k
  | {
      readonly kind: 'offsetFrom';
      readonly cp: number;
      readonly master: number;
      readonly dirs: readonly Point3[];
    } // cp − master = ref offset + Σ s_k d_k
  | {
      readonly kind: 'mirror';
      readonly cp: number;
      readonly master: number;
      readonly plane: { readonly normal: Point3; readonly d: number };
    }
  | {
      readonly kind: 'copy';
      readonly cp: number;
      readonly master: number;
      readonly offset?: Point3;
    };
export interface DofMap {
  readonly cpCount: number;
  readonly dim: number; // coordinates per control point (3 for surfaces)
  readonly dofCount: number;
  readonly separable: boolean;
  readonly rowPtr: ReadonlyI32;
  readonly col: ReadonlyI32;
  readonly val: ReadonlyF64; // T, CSR, 3·cpCount rows
  readonly fixed: ReadonlyF64; // x_fixed
  readonly rules: readonly DofRule[]; // validated, frozen copies
}
export function makeDofMap(target: NurbsCurve | NurbsSurface, rules: readonly DofRule[]): DofMap; // throws conflicting-dof-rules
export type LinearConstraint =
  | CurveConstraint
  | SurfaceConstraint
  | {
      readonly kind: 'raw';
      readonly terms: readonly {
        readonly cp: number;
        readonly axis: 0 | 1 | 2;
        readonly coeff: number;
      }[];
      readonly rhs: number;
    };
export interface FairProblem {
  readonly target: NurbsCurve | NurbsSurface; // basis and weights fixed; its control points are x_ref
  readonly dof: DofMap;
  readonly fairness: FairnessWeights;
  readonly stiffness: number | ArrayLike<number>; // μ, global or per control point (the falloff)
  readonly data?: {
    readonly params: ArrayLike<number>;
    readonly points: ArrayLike<number>;
    readonly weights?: ArrayLike<number>;
  }; // soft targets
  readonly constraints: readonly LinearConstraint[]; // hard
}
export interface FairSolver {
  readonly dofCount: number;
  readonly constraintCount: number;
  readonly rank: number;
  readonly separable: boolean;
} // opaque factors inside
export interface SolveReport {
  readonly constraintResidual: number;
  readonly stationarityResidual: number;
  readonly energy: number;
  readonly dependent: ReadonlyI32; // consistent, redundant rows (dropped)
  readonly inconsistent: ReadonlyI32; // rows that could not be met (dropped; residual reported)
  readonly multipliers: ReadonlyF64; // constraint forces, one per row
  readonly residuals: ReadonlyF64; // |C_r x − d_r| per row
}
export function prepareFairSolver(p: FairProblem, tol?: Partial<Tolerances>): Result<FairSolver>; // once per drag
/** values: per constraint, stride 3 (raw constraints use the first). Allocates only the report. */
export function solveFairInto(
  s: FairSolver,
  values: ArrayLike<number>,
  outCw: Float64Array,
): SolveReport;
export function solveFair<G extends NurbsCurve | NurbsSurface>(
  s: FairSolver,
  values: ArrayLike<number>,
): { readonly result: G; readonly report: SolveReport };
/** ∂x/∂value for one constraint component: displacement per control point per unit move. */
export function fairInfluenceInto(
  s: FairSolver,
  constraint: number,
  axis: 0 | 1 | 2,
  out: Float64Array,
): void;
export function fairnessEnergy(
  g: NurbsCurve | NurbsSurface,
  w: FairnessWeights,
  reference?: NurbsCurve | NurbsSurface,
): number;
```

Notes (A3, as built):

- **Unknowns are displacements.** The solver assembles everything for
  `δ = x − x_ref = T z + (x_fixed − x_ref)`, so a zero move gives `z = 0` and returns
  the target bit for bit, and right-hand sides are small numbers with no cancellation
  against board coordinates. This replaces the centring and scaling of §7 for the
  solver (the fitters still centre their data).
- **Singular `K`.** When stiffness and data leave `K` singular (fairness alone has the
  affine motions as its null space) the factor is of `K + ρ C′ᵀC′`, which has the same
  KKT solution on the constraint set and is positive definite exactly when the
  constrained problem has a unique solution; `ρ` balances the largest diagonals. This
  is not regularisation (decision 24): the solution is unchanged, and the multipliers
  are corrected by the term it adds. A system the constraints do not determine either
  is still `not-positive-definite`; a numerically singular one (estimated reciprocal
  condition of the diagonally scaled `K` below `pivotRel`) is `singular-system`.
- **Refinement** is one step on the constraint residual (`Δλ = S⁻¹(C′z − e′)`,
  `z −= Y Δλ`), which is what keeps `‖Cx − d‖∞ ≤ constraint` at board scale; the
  stationarity residual is reported, not refined.
- **Exact rules** (`copy`, coordinate-plane `mirror`) are re-applied from their
  masters' final coordinates after the scatter, so they hold with `===` on the
  Euclidean solution for any plane offset; `fix` and `fixAxes` coordinates are never
  written. On a rational net the stored point is `w·v` and reads back as `(w·v)/w`,
  so read-back exactness needs equal weights for a copied coordinate and unit
  weights for a reflected one (§10.3).
- **Separable problems** are not split into three factorisations: their `K` is
  block-diagonal by axis, and RCM numbers the blocks one after the other, so the one
  envelope factor costs what three per-axis factors cost. Sharing one numeric factor
  between axes whose locks agree (§10.4 step 5) is not implemented; it would save at
  most 3× on the factor and the Schur columns (see the A3 measurements, §17).
- **Fairness matrices.** Polynomial surfaces assemble `F` from one-dimensional span
  Gram matrices by Kronecker products, accumulated directly into the tensor-product
  sparsity pattern. A rational span (pair) with equal weights has the polynomial basis
  there and takes the same exact rule; any other is integrated point-wise by adaptive
  bisection: a box's `p + 5`-point-per-direction Gauss–Legendre value is compared
  with the sum over its halves along each direction, accepted when every entry is
  within `quadRel` × the box's area share of its block's scale (largest diagonal),
  else split along the worse direction, with a `degenerateRel` rounding floor per
  block, and capped at `quadMaxSplits` boxes per span (pair). This replaces raising
  one rule's order (the adaptive form of §10.2's `p + 3` / `p + 4` test), which
  stopped silently at `GL_MAX_ORDER` and was 0.4 % off at a weight ratio of 100 and
  82 % at 1,000; a span that reaches the cap now sets `FairnessMatrix.converged`
  false, and `prepareFairSolver` warns `not-converged`. The scaled metric's speed of
  a span (pair) is the root-mean-square `|S_u|`, `|S_v|` over it, integrated exactly
  with the same Gram matrices; a span whose speed is at the rounding level
  (`degenerateRel` test) takes the RMS speed of the others.
- **Fits with fairness** have no reference shape, so the scaled metric uses one
  constant speed per direction: the data's bounding-box diagonal over the domain
  length. It is the parametric energy times fixed factors, which makes the weight
  independent of the domain length and comparable across data scales. A fit's
  fairness is `on: 'shape'`; `'displacement'` throws (`unsupported`).
- **`fairnessEnergy`** has no factor ½ (the solver's objective carries it) and, with a
  `reference`, measures the displacement with the reference's speeds; `w.on` is not
  read. Limit: on rational geometry whose quadrature reaches `quadMaxSplits` in a
  span (weight ratios far beyond `weightRatioMax`) it returns the best estimate
  without a flag; `prepareFairSolver` reports that case.

### 6.14 Projection [B1; `closestPointOnTrimmed` B2]

```ts
/** Global seeding density (§11.2); every query takes `seeding?: Partial<ProjectionSeeding>`. */
export interface ProjectionSeeding {
  readonly oversample: number; // samples per span and direction: oversample · degree + 1
  readonly starts: number; // Newton runs from the best cells
}
export const DEFAULT_PROJECTION_SEEDING: ProjectionSeeding; // { oversample: 2, starts: 3 }
export interface CurveProjection<D extends Dim> {
  readonly t: number;
  readonly point: PointOf<D>;
  readonly distance: number;
  readonly converged: boolean;
  readonly iterations: number;
}
export interface SurfaceProjection {
  readonly uv: UV;
  readonly point: Point3;
  readonly distance: number;
  readonly converged: boolean;
  readonly iterations: number;
  readonly onBoundary: false | SurfaceEdge | 'trim';
}
/** `seed`: a local projection (Newton from it; global seeding only if it does not converge). */
export function closestPointOnCurve<D extends 2 | 3>(
  c: NurbsCurve<D>,
  p: PointOf<D>,
  opts?: { readonly seed?: number; readonly range?: Interval; readonly tol?: Partial<Tolerances> },
): CurveProjection<D>;
export function closestPointOnSurface(
  s: NurbsSurface,
  p: Point3,
  opts?: { readonly seed?: UV; readonly tol?: Partial<Tolerances> },
): SurfaceProjection;
/** B2: needs trim-loop classification (§11.2 "Trimmed"). */
export function closestPointOnTrimmed(
  ts: TrimmedSurface,
  p: Point3,
  opts?: { readonly tol?: Partial<Tolerances> },
): SurfaceProjection;
/**
 * pts stride dim; warmStart starts each point from the previous result and keeps it within the
 * continuity bound (§11.2), `seeds` are local starts. Returns the count not converged.
 */
export function projectPointsToCurveInto(
  c: NurbsCurve<2> | NurbsCurve<3>,
  pts: ReadonlyF64,
  outT: Float64Array,
  outDist: Float64Array,
  opts?: { readonly warmStart?: boolean; readonly tol?: Partial<Tolerances> },
): number;
export function projectPointsToSurfaceInto(
  s: NurbsSurface,
  pts: ReadonlyF64,
  outUV: Float64Array,
  outDist: Float64Array,
  opts?: {
    readonly warmStart?: boolean;
    readonly seeds?: ReadonlyF64;
    readonly tol?: Partial<Tolerances>;
  },
): number;
```

### 6.15 Curves on surfaces [B1; the last two at integration, `src/edge-fit.ts`]

```ts
export function curveOnSurface(
  surface: NurbsSurface,
  pcurve: NurbsCurve<2>,
  tol?: Partial<Tolerances>,
): CurveOnSurface;
export function curveOnSurfacePoint(cs: CurveOnSurface, t: number): Point3;
export function curveOnSurfaceDerivatives(
  cs: CurveOnSurface,
  t: number,
  order: 1 | 2,
): readonly Point3[]; // chain rule
export function curveOnSurfaceEvalInto(
  cs: CurveOnSurface,
  t: number,
  nDer: 0 | 1 | 2,
  out: Float64Array,
  o: number,
  sc: Scratch,
): void;
export function isoLinePcurve(s: NurbsSurface, fixed: ParamDir, value: number): ClampedCurve<2>; // exact, degree 1
/**
 * B1: C(ts[i]) projected onto s (warm-started batch), periodic directions unwrapped so the
 * samples are continuous; the input of the pcurve fit below.
 */
export interface PcurveSamples {
  readonly t: ReadonlyF64;
  readonly uv: ReadonlyF64; // stride 2, unwrapped
  readonly distance: ReadonlyF64;
  readonly maxDistance: number;
  readonly notConverged: number;
  readonly withinTolerance: boolean; // all converged and maxDistance ≤ fit
}
export function projectCurveSamplesToSurface(
  c: NurbsCurve<3>,
  s: NurbsSurface,
  ts: ArrayLike<number>, // finite, non-decreasing
  opts?: { readonly tol?: Partial<Tolerances>; readonly seeding?: Partial<ProjectionSeeding> },
): PcurveSamples;
/** Same-parameter pcurve of a 3D curve lying on s (sample, warm-started projection, 2D LSQ, refine). */
export function projectCurveToSurface(
  c: NurbsCurve<3>,
  s: NurbsSurface,
  tol?: Partial<Tolerances>,
  sampling?: Partial<EdgeFitSampling>,
  seeding?: Partial<ProjectionSeeding>,
): Result<{
  readonly pcurve: ClampedCurve<2>;
  readonly maxDeviation: number;
  readonly withinTolerance: boolean;
}>;
/** 3D edge curve fitted to a pcurve's image, same parameter. */
export function curveOnSurfaceTo3d(
  cs: CurveOnSurface,
  tol?: Partial<Tolerances>,
  sampling?: Partial<EdgeFitSampling>,
): Result<{
  readonly curve: ClampedCurve<3>;
  readonly maxError: number;
  readonly withinTolerance: boolean;
}>;
/** The one record of sampling and refinement parameters of both fits (principle 3). */
export interface EdgeFitSampling {
  readonly degree: number; // 3: C² joins, the degree of the board's rails
  readonly samplesPerSpan: number; // 8: twice a cubic span's 4 coefficients, stays overdetermined when bisected
  readonly verifyFactor: number; // 4: deviation measured on 4× denser samples than the fit used
  readonly maxPasses: number; // 8: bisection passes after the first fit
  readonly safety: number; // 0.5: a span is bisected above this fraction of `fit`
}
export const DEFAULT_EDGE_FIT: EdgeFitSampling; // frozen
```

`curveOnSurface` validates once that the pcurve stays inside every clamped direction of the
surface's domain within `paramRel` (control hull first, exact by the convex-hull property;
a span whose hull pokes out is searched for its extreme coordinate) and throws
`param-out-of-domain` naming the parameter; periodic directions accept any value and wrap.
Derivatives are right-hand limits in `t` (left-hand at the end of a clamped pcurve, where
no right-hand side exists); at a surface knot line the surface side is the one the pcurve
moves into (left when `u′ < 0`, or `u′ = 0` and `u″ < 0`), or at that end the one it arrives
from (left when `u′ > 0`, or `u′ = 0` and `u″ < 0`).

**As built (integration).** Both functions are Track B's projection
(`projectCurveSamplesToSurface`, P&T §6.1) feeding Track A's least squares
(`approximateCurve`, P&T §9.4.1 and A9.6), sharing one refinement loop:

1. **Knots.** The source's own breakpoints, each at the multiplicity that lets the fit be
   as non-smooth there as the source is (`min(p, p − q + m)` for a fit of degree `p`,
   source degree `q`, multiplicity `m`): a rational circle is only C⁰ in its parameter at
   the quarter points, and a fit with knots elsewhere converges only quadratically across
   such a kink. The same for each place the pcurve crosses a knot line of the surface,
   where `S(P(t))` is only as smooth as `S` is across it (a plane parameterised with a
   speed change at a knot, crossed by a straight line, is smooth in space and kinked in
   `(u, v)`). Those crossings are located **on the source itself** (sign changes on
   `ts`, then bisection on the exact projections or the exact pcurve to `paramRel`), not
   on an earlier fit, which put the kink where the fit crosses the line and converged
   one digit per pass.
2. **Fit** on `samplesPerSpan` parameters per span of those knots, on `[0, 1]`, moved back
   onto the source's domain by `reparameterize` (exact). A pcurve's data are the
   projections of the curve's points; periodic surface directions are unwrapped, so the
   pcurve may run past one period.
3. **Measure** the 3D deviation on `verifyFactor ×` denser samples than the fit used;
   that number, not the fit's residual at its data, is `maxDeviation` / `maxError`
   (a fit can interpolate its data and oscillate between it).
4. **Refine**: while it exceeds `Tolerances.fit`, bisect every fit span whose measured
   deviation exceeds `safety × fit` and fit again, at most `maxPasses` times; every
   span keeps `samplesPerSpan` samples. The best pass is kept. A pass that improves by
   under 10% ends the loop: the source is off the surface, not under-resolved.

The ends of the result are exactly the first and last data points (an edge ends where its
curve does, so a closed edge's pcurve closes to the rounding of two projections), and a
pcurve's control points are clamped into the surface's domain in its clamped directions
(convex hull: the curve then stays inside, which `curveOnSurface` checks), the deviation
measured after that. A curve that does not lie on the surface within `fit` still returns
its best pcurve, `withinTolerance: false`, and a warning carrying the largest projection
distance. `withinTolerance` is `maxDeviation ≤ fit` at the verification samples, not a
bound between them; the honesty tests in `edge-fit.test.ts` compare it against seeded
random parameters that no fit or verification sample used (worst measured ratio 1.0018).
The exact rational edge (a circle) is approximated by `curveOnSurfaceTo3d`, not
reproduced: use the exact curve when one is known.

`maxPasses` is 8 and not the 5 of the first draft: on a board-size bicubic deck's
elliptic trim (V5) the default `fit` (1e-4 cm) needs 4 passes, 1e-5 needs 5 and 1e-6 and
1e-7 need 6, so 5 stopped short (`withinTolerance: false`, honestly) at a target a caller
may reasonably ask for; the loop stops at the first pass within the target, so the
headroom costs nothing when it is not needed. Oracles: §16 `curve-on-surface`; P18 in §17.

Two cost decisions, both measured on the P18 input (an edge across a 40 × 20 cubic
deck): a crossing of a surface knot line gets a fit knot **only where the fit would
otherwise be smoother than the composition** (`multiplicityFor ≥ 2`, i.e. a C⁰ or C¹
crossing; a cubic surface's simple knot lines are C², as smooth as the cubic fit's own
simple knot, and leave only a jump in the third derivative, which refinement handles like
any local feature), and the crossings that are looked for are located to the parameter
width at which a misplaced knot costs `kinkFraction` (0.1) of `fit` rather than to
`paramRel`, each bisection step seeded from its neighbour
(`curveSampleProjector` prepares the surface's cell boxes once per fit). Locating every
crossing to `paramRel` with a cold projection per step took 1.4 s for an 800-span edge
(P18's first measurement) and 0.37 s of a 0.42 s fit for a 120-span one.

### 6.16 Trimmed surfaces and integration [B2]

```ts
export function makeTrimLoop(
  curves: readonly ClampedCurve<2>[],
  opts?: { readonly snap?: boolean; readonly tol?: Partial<Tolerances> },
): Result<TrimLoop>; // snap: make joins within paramRel × loop extent ((u, v) units) bitwise
export function naturalBoundaryLoop(s: NurbsSurface): TrimLoop; // clamped surfaces only
export function makeTrimmedSurface(
  surface: NurbsSurface,
  outer: TrimLoop | null,
  holes?: readonly TrimLoop[],
  tol?: Partial<Tolerances>,
): Result<TrimmedSurface>;
export function checkTrimLoops(ts: TrimmedSurface, tol?: Partial<Tolerances>): readonly GeomIssue[];
export function classifyUV(
  ts: TrimmedSurface,
  uv: UV,
  tol?: Partial<Tolerances>,
): 'inside' | 'outside' | 'boundary';
/** f receives the SKL derivatives (layout §4.6) at (u, v); never retained after the call. */
export function integrateTrimmed(
  ts: TrimmedSurface,
  f: (u: number, v: number, skl: ReadonlyF64) => number,
  opts?: {
    readonly polynomialDegree?: readonly [number, number];
    readonly nDer?: 0 | 1 | 2; // SKL order passed to f (B2; default 1)
    readonly tol?: Partial<Tolerances>;
    readonly absTol?: number; // G2: absolute target of the adaptive rules (§11.3)
  },
): QuadratureResult;
export function surfaceArea(
  ts: TrimmedSurface | NurbsSurface,
  tol?: Partial<Tolerances>,
): QuadratureResult;
/** B2: V = ⅓ Σ σ_f ∫∫ (S − c)·(S_u × S_v) (§11.3) for a closed set the caller vouches for; B4's massProperties adds the closure check. */
export interface VolumeFace {
  readonly face: TrimmedSurface | NurbsSurface;
  readonly sameSense?: boolean; // false: outward normal is −n
}
export function enclosedVolume(
  faces: readonly VolumeFace[],
  tol?: Partial<Tolerances>,
): QuadratureResult;
```

As built (B2): trim-loop closure is a parameter-space question, so a join gap is
measured in (u, v) units against `paramRel × max(width, height)` of the loop's
control-point box (never above `uvTol`, as the loop lies in the domain), not
against the 3D `point`. `closestPointOnTrimmed` takes, when the surface's minimum
classifies outside, the nearer of the best local minimum inside the trim (seeding
and Newton results restricted to inside samples) and the trim loops' images.
Trim validation and `classifyUV` are certified by subdivision of the
loops' rational Bézier pieces (convex-hull boxes; `pieces.ts`) at the resolution
`paramRel · max(L_u, L_v)`; points within `√2` of that of a loop are `'boundary'`,
every other point is classified exactly by a certified ray-crossing winding number.
Trim curves are split for integration where they cross surface knot lines (sign
isolation on the pieces), as §11.3 specifies, without waiting for A1's
`decomposeBezier` (`pieces.ts` decomposes by A5.1 insertion).

### 6.17 Triangulation and tessellation [B2]

```ts
export function orient2d(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): number;
export function incircle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): number; // > 0 ⇔ d inside CCW abc
export interface CdtInput {
  readonly points: ArrayLike<number>;
  readonly segments: ArrayLike<number>;
} // pairs
export interface Triangulation {
  readonly points: ReadonlyF64; // may grow: points created by splitting segments
  readonly triangles: ReadonlyU32; // CCW
  readonly halfedges: ReadonlyI32; // −1 on the hull
  readonly constrained: ReadonlyU8; // per half-edge
}
export function constrainedDelaunay(
  input: CdtInput,
  opts?: {
    readonly duplicates?: 'error' | 'merge';
    readonly removeExterior?: boolean;
    readonly tol?: Partial<Tolerances>;
  },
): Result<Triangulation>;
export function checkTriangulation(
  t: Triangulation,
  segments?: ArrayLike<number>,
): readonly GeomIssue[];

export interface TessellationOptions {
  readonly chordTol: number;
  readonly angleTol: number;
  readonly maxEdge?: number;
  readonly minEdge?: number; // B2: no split for angleTol below this 3D length (default chordTol)
  readonly nDer?: 0 | 1 | 2;
}
export const DEFAULT_TESSELLATION: TessellationOptions; // chordTol 0.01 cm, angleTol 0.1 rad (provisional; Phase 3 tunes)
export interface BoundarySamples {
  readonly uv: ArrayLike<number>;
  readonly loopStarts: ArrayLike<number>;
  readonly edges?: ArrayLike<number>; // per sample: B-rep edge id (B4)
}
export interface FaceMesh {
  readonly uv: ReadonlyF64;
  readonly triangles: ReadonlyU32;
  readonly boundaryEdge: ReadonlyI32; // per vertex: B-rep edge id (or trim curve index), or −1
  readonly boundaryParam: ReadonlyF64; // B2: per vertex, parameter on that trim curve (retarget)
  readonly loopVertices: ReadonlyU32; // B2: boundary samples' vertices in loop order
  readonly loopStarts: ReadonlyU32;
  readonly boundarySource: 'trim' | 'caller';
  readonly naturalOuter: boolean; // B2: outer = null (retarget checks it)
  readonly loopCurves: ReadonlyU32; // B2: trim curves per loop (retarget checks it); empty for caller samples
  readonly plan: SurfaceSamplePlan; // all later evaluation, including drags, goes through it
  readonly position: ReadonlyF64; // B2: the plan's outputs over uv: positions,
  readonly normal: ReadonlyF64; //     exact normals (nDer ≥ 1),
  readonly curvature: ReadonlyF64; //  k1 ≥ k2 (nDer = 2),
  readonly flags: ReadonlyU8; //       SAMPLE_DEGENERATE | SAMPLE_UMBILIC
  readonly maxChordError: number; // B2: largest measured |linear − S(uv)|
}
export function tessellateTrimmedSurface(
  ts: TrimmedSurface,
  opts: TessellationOptions,
  boundary?: BoundarySamples,
): Result<FaceMesh>;
/** Keeps topology while a trim moves; null when a triangle would flip (exact orient2d) or the loop structure (naturalOuter, loopCurves) changed ⇒ re-tessellate. */
export function retargetTessellation(mesh: FaceMesh, ts: TrimmedSurface): FaceMesh | null;
```

### 6.18 Continuity [B3; `brepEdgeContinuity` B4] — definitions in §11.4

```ts
export interface EdgeSide {
  readonly surface: NurbsSurface;
  readonly pcurve: NurbsCurve<2>; // same parameter domain as the edge curve
  readonly sameSense: boolean;
  /** Side of the pcurve the face lies on; picks the one-sided limit on a surface knot line. */
  readonly interior?: Side;
}
export interface BoundarySide {
  readonly surface: NurbsSurface;
  readonly edge: SurfaceEdge;
  readonly sameSense: boolean;
}
export interface ContinuitySampling {
  readonly samplesPerSpan?: number; // default: composed degree (deg_u + deg_v)·deg p of the gap, or the edge's degree, + 1
  readonly refineMax?: boolean; // default true
  readonly refineSteps?: number; // default 40
  readonly tol?: Partial<Tolerances>;
}
export const DEFAULT_CONTINUITY_SAMPLING: { readonly refineMax: true; readonly refineSteps: 40 };
export interface ContinuityMeasures {
  readonly gap: number;
  readonly normalAngle: number;
  readonly curvatureMismatch: number;
  readonly curvature: number; // max(|κ_A|, |κ_B|): the scale of a relative threshold
}
export interface ContinuityProfile {
  readonly t: ReadonlyF64;
  readonly gap: ReadonlyF64;
  readonly normalAngle: ReadonlyF64;
  readonly curvatureMismatch: ReadonlyF64;
  readonly curvature: ReadonlyF64;
  readonly flags: ReadonlyU8; // SAMPLE_DEGENERATE: angle and curvatures undefined (read 0)
  readonly degenerate: number;
  readonly max: ContinuityMeasures;
  readonly argmax: ContinuityMeasures; // edge parameters
  readonly rms: ContinuityMeasures; // arc-length weighted
}
export function edgeContinuity(
  edge: NurbsCurve<3>,
  a: EdgeSide,
  b: EdgeSide,
  opts?: ContinuitySampling,
): ContinuityProfile;
/** Two natural boundaries; B's point is the closest point on its boundary curve. */
export function boundaryContinuity(
  a: BoundarySide,
  b: BoundarySide,
  opts?: ContinuitySampling,
): ContinuityProfile;
/** B4: the edge's two coedges (`interior` from the coedge sense, `sameSense` from the face). */
export function brepEdgeContinuity(
  b: Brep,
  edge: number,
  opts?: ContinuitySampling,
): ContinuityProfile;
export interface JoinContinuity {
  readonly gap: number;
  readonly tangentAngle: number;
  readonly curvatureMismatch: number; // |K_b − K_a| of the curvature vectors
  readonly degenerate: boolean;
}
export function curveJoinContinuity(
  a: NurbsCurve<2> | NurbsCurve<3>,
  b: NurbsCurve<2> | NurbsCurve<3>,
  tol?: Partial<Tolerances>,
): JoinContinuity;
export interface KnotContinuity {
  readonly parametric: 0 | 1 | 2 | 3; // order of matching one-sided derivatives
  readonly geometric: 0 | 1 | 2;
  readonly jumps: {
    readonly d1: number;
    readonly d2: number;
    readonly d3: number;
    readonly tangentAngle: number;
    readonly curvature: number;
  };
  readonly degenerate: boolean;
}
export function knotContinuity(
  c: NurbsCurve<2> | NurbsCurve<3>,
  t: number,
  tol?: Partial<Tolerances>,
): KnotContinuity;
export interface ContinuityThresholds {
  readonly gap: number;
  readonly angle: number;
  readonly curvatureRel: number;
  readonly curvatureAbs: number;
} // required: no defaults in geom
export function classifyContinuity(
  m: {
    readonly gap: number;
    readonly angle: number;
    readonly curvatureMismatch: number;
    readonly curvature: number;
  },
  th: ContinuityThresholds,
): 'none' | 'G0' | 'G1' | 'G2'; // G2 iff mismatch ≤ max(curvatureAbs, curvatureRel · curvature)
```

### 6.19 B-rep [B4]

```ts
export function makeBrep(spec: BrepSpec): Result<Brep>; // structural only: ids, loops, closure, use counts
export interface BrepReport {
  readonly ok: boolean;
  readonly issues: readonly GeomIssue[];
  readonly edgeGaps: ReadonlyF64; // measured per edge (same-parameter deviation)
  readonly maxEdgeGap: number;
  readonly maxVertexGap: number;
  readonly euler: {
    readonly V: number;
    readonly E: number;
    readonly F: number;
    readonly L: number;
    readonly S: number;
    readonly G: number;
    readonly holds: boolean;
  };
  readonly signedVolume: number;
}
export function checkBrep(
  b: Brep,
  tol?: Partial<Tolerances>,
  sampling?: BrepCheckSampling,
): BrepReport; // geometric, expensive
export function orientBrep(b: Brep, tol?: Partial<Tolerances>): Brep; // outward by signed volume
export function transformBrep(b: Brep, m: Affine3): Brep; // det < 0 flips senses
export function faceTrimmedSurface(b: Brep, face: number): TrimmedSurface;
export function massProperties(
  b: Brep,
  tol?: Partial<Tolerances>,
): {
  readonly volume: QuadratureResult;
  readonly area: QuadratureResult;
  readonly centroid: Point3;
  readonly centroidError: Point3; // G2 review: bound from the moments' and volume's estimates
  readonly centroidConverged: boolean; // the volume and every moment integral converged
};
export interface BrepMesh {
  readonly faces: readonly FaceMesh[];
  readonly positions: Float64Array; // per-face blocks; boundary vertices at the shared edge positions
  readonly normals: Float64Array; // render3d converts to Float32 about the centre
  readonly indices: Uint32Array;
  readonly faceRanges: Uint32Array; // faces + 1 entries: triangle ranges per face
  readonly vertexRanges: Uint32Array; // faces + 1 entries (added in B4)
  readonly weld: Uint32Array; // vertex -> welded id; the welded mesh is a closed 2-manifold (added in B4)
  readonly maxChordError: number; // added in B4
}
export function tessellateBrep(b: Brep, opts: TessellationOptions): Result<BrepMesh>; // edge-first, watertight
```

**As built (B4, 2026-10-15)** — what the code settled, with the decisions it needed:

- **Loop and pcurve conventions** (the types left them open; `brep/faces.ts` states them
  once). A loop's coedges are in _face orientation_: seen from outside, the outer loop runs
  counter-clockwise and a hole clockwise. A coedge's `pcurve` is parameterised like the
  edge curve whatever its `sense` (so reversing a loop touches no pcurve). With `sameSense`
  the loop is also counter-clockwise in (u, v); without it, clockwise: a face's (u, v)
  trim loop is its face-orientation loop traversed backwards when `sameSense` is false.
  `interior` for `brepEdgeContinuity` is `'left'` exactly when `sense === sameSense`.
- **`makeBrep`** also checks that a coedge's pcurve runs over its edge's parameter range
  (`paramRel`), that the two uses of an edge run in opposite directions, that every vertex
  belongs to an edge, and the Phase 1 scope (one solid, one closed shell, all faces in it:
  `unsupported` otherwise). It returns every problem found, located; it throws only for a
  spec that is not a B-rep spec at all.
- **`checkBrep`** takes a third argument, `BrepCheckSampling` (`samplesPerSpan`, default the
  composed degree of the gap function plus one; `refineSteps`, default
  `DEFAULT_BREP_CHECK_SAMPLING.refineSteps = 40`). A gap above `Tolerances.fit` (an edge
  against its pcurve images, a vertex against an edge or pcurve end) is an error; below it
  the number is reported in `edgeGaps` and flows into the STEP uncertainty. A wrong
  `sameSense` is caught as a trim-loop orientation error; a face flipped _with_ its loop
  by `makeBrep`'s coherence rule; the whole shell flipped by the sign of `signedVolume`.
- **`orientBrep`** flips every `sameSense` and reverses every loop when the measured volume
  is negative (same object back when outward). **`transformBrep`** with a negative
  determinant does the same flip, because the mirror image of an outward B-rep is
  inside-out under unchanged flags (the naive mirror is built in `brep.test.ts` to show it).
- **`massProperties`** integrates the volume by the divergence theorem with the bounding-box
  centre as reference, and the first moments with the bounding box's **minimum corner**: from
  the centre a symmetric face's moment integral is zero, its inner integral is rounding noise,
  and the integrators' stopping rule (relative to `∫|f|`) never converges on noise (measured:
  22 million evaluations on a cylinder band before the change, 31 ms after).
- **Periodic faces.** Untrimmed faces keep their periodic surface (decision 29: `outer =
null`). A trimmed face (and every face written to STEP) is converted to the exactly equal
  surface clamped in both directions on the same domain, `[t_0, t_0 + T]`, by
  `brep/clamp.ts` (unroll, A5.1 at the domain ends, trim). That is the surface form of
  A1's `toClamped`, written on the same book code because A1 is not on this branch yet;
  when the tracks merge it should call `toClamped` and the module shrinks to the net
  reshuffling. Pcurves are unchanged by the conversion. Pcurves must stay inside one period.
- **`tessellateBrep`** samples every edge once (3D chord, angle, `maxEdge`), meshes each
  face against pcurve images of those samples (`BoundarySamples`, edge ids = welded ids), and
  overwrites the boundary vertices with the shared 3D positions (edge curve interiors, B-rep
  vertex points at the ends), so equal welded ids have bitwise equal positions. Faces with
  `sameSense = false` have their triangles reversed and normals negated. Vertices are kept
  per face so creases keep two normals; `weld` closes the mesh topologically.

### 6.20 STEP [B4]

```ts
export interface StepWriteOptions {
  readonly fileUnit?: 'mm' | 'cm' | 'in'; // default 'mm'
  readonly modelUnit?: 'mm' | 'cm'; // default 'cm'
  readonly name?: string;
  readonly timestamp?: string;
  readonly originatingSystem?: string;
  readonly precision?: 'roundTrip' | number; // default 'roundTrip'; a number = significant digits
  readonly pcurves?: 'always' | 'trimmedOnly'; // default 'always'
  readonly tol?: Partial<Tolerances>; // for the gate's checkBrep (B4)
  // splitPeriodicFaces: deferred (see the as-built note)
}
export interface StepStats {
  readonly entities: number;
  readonly faces: number;
  readonly edges: number;
  readonly vertices: number;
  readonly uncertainty: number;
  readonly maxEdgeGap: number;
} // file units
/** Throws brep-invalid (with the report) or step-unsupported. */
export interface StepResult {
  readonly text: string;
  readonly stats: StepStats;
  readonly report: BrepReport;
}
export function writeStep(b: Brep, opts?: StepWriteOptions): StepResult;
```

**As built (B4):** `pcurves: 'trimmedOnly'` leaves a plain 3D curve on an edge that is not a
seam and whose faces are all untrimmed (natural boundary: four straight pcurves on the four
sides of the domain); a seam always carries its pcurves. A file written that way cannot be
read back by `readStepSubset`. `timestamp` defaults to a constant instant (geom has no
clock; callers pass the real one). The declared uncertainty is `max(2 × max(maxEdgeGap,
maxVertexGap), Tolerances.point)` in file units, so the floor is 10 nm in model units
(0.01 µm = `1e-5` mm), not the `1e-7` mm of §14's first draft: a declared accuracy tighter
than the tolerance the checks themselves use would be a claim nothing measured. `precision`
applies to coordinates, knots and weights alike; `formatKnots` derives multiplicities from
the formatted text and refuses (`step-unsupported`) a precision that merges knots into an
invalid multiplicity. The `tol` option and the defaults are in **model units** (the cm
defaults are scaled by `scaleTolerances` for `modelUnit: 'mm'`), so the same solid is judged
alike in either unit. With a numeric `precision` the rounding opens gaps of its own, so the
writer reads the rounded text back with the subset reader, runs `checkBrep` on it, and
declares the uncertainty (and `stats.maxEdgeGap`) from those gaps; a rounded file whose gaps
exceed `Tolerances.fit` is refused (`step-unsupported`). `splitPeriodicFaces` is **not implemented**: it needs B-rep surgery
(a new edge and two half faces per periodic face), and OCCT 5.3.5 imports the seamed faces
as valid solids (§15.5), so there is no importer to serve yet; the manual matrix
(`step-export.md`) is where a need would show up.

### 6.21 `@openshaper/geom/testing` [from F1, grows per step]

**As built (B4)** the subpath exports `mulberry32`, `checksum`, the random generators,
`boxSolid(x, y, z, { trimmed? })`, `cylinderSolid(r, h)` (plane caps trimmed by circles),
`torusSolid`, `sphericalZoneSolid(r, latitude, { split? })`, `plateWithHoleSolid`,
`ellipticPuckSolid(a, b, h, { bicubicDeck?, tilt?, tol?, sampling? })` with its closed
forms `ellipticPuckExact(a, b, h, tilt?)` (integration), `writeStepUnchecked`,
`readStepSubset` and `MUTATIONS`. **Not built:** `prismSolid`,
`lensSolid`, `sphereSolid`, `cylinderSolid`'s `trimmedCaps` option (the
cylinder always has trimmed caps) and `solveFairReference` (solver step).
`toOcctBrepText` and `toOcctBrepTextUnchecked` (`testing/occt-brep.ts`, Path A) were built
in Phase 2 step G1 (§15.6). The signatures below are the design, not the
current surface.

```ts
export function mulberry32(seed: number): () => number;
// Seeded random geometry for property tests (F1): knots at least `minSpacing × domain` apart.
export function randomClampedBasis(
  rng: () => number,
  degree: number,
  count: number,
  opts?: RandomBasisOptions,
): ClampedBasis;
export function randomPeriodicBasis(
  rng: () => number,
  degree: number,
  count: number,
  opts?: RandomBasisOptions,
): PeriodicBasis;
export function randomCurve(rng: () => number, opts: RandomCurveOptions): NurbsCurve;
export function randomSurface(rng: () => number, opts: RandomSurfaceOptions): NurbsSurface; // F2
export function checksum(value: unknown): string; // typed arrays and records, for immutability tests
export function solveFairReference(
  p: FairProblem,
  values: ArrayLike<number>,
): { cw: Float64Array; report: SolveReport }; // dense null-space QR
export function boxSolid(x: number, y: number, z: number): Brep; // V1: degree-1 faces
export function prismSolid(/* polynomial prism */): Brep;
export function cylinderSolid(r: number, h: number, opts?: { trimmedCaps?: boolean }): Brep; // V2
export function torusSolid(R: number, r: number): Brep; // V3
export function sphericalZoneSolid(r: number, latitude: number): Brep; // V4
export function lensSolid(a: number, b: number, h: number): Brep;
export function plateWithHoleSolid(x: number, y: number, z: number, r: number): Brep; // as built: box with a cylindrical through-hole, genus 1
export function ellipticPuckSolid(
  a: number,
  b: number,
  h: number,
  opts?: {
    bicubicDeck?: boolean;
    tilt?: number;
    tol?: Partial<Tolerances>;
    sampling?: Partial<EdgeFitSampling>;
  },
): Brep; // V5 (integration), as built: the deck is the plane z = h + tilt·x as a bicubic Bézier patch
// with a deliberately non-uniform parameterisation, so volume πabh stays exact while its trim is a real fit
export function ellipticPuckExact(
  a: number,
  b: number,
  h: number,
  tilt?: number,
): {
  volume: number;
  area: number;
  centroid: Point3;
}; // the independent oracle: π a b h; areas by the periodic trapezoid rule; centroid from first moments
export function sphereSolid(r: number): Brep; // NOT BUILT: in memory only; poles outside STEP scope (§15.5)
export function writeStepUnchecked(b: Brep, opts?: StepWriteOptions): string; // mutation suite only
export function readStepSubset(text: string): Brep; // reads exactly what writeStep emits; arity-checked
export function toOcctBrepText(b: Brep, opts?: OcctBrepOptions): OcctBrepResult; // OCCT native BREP (Path A); built in G1 as { text, tolerance }
export function toOcctBrepTextUnchecked(b: Brep, opts?: OcctBrepUncheckedOptions): OcctBrepResult; // negative controls only
```

---

## 7. Tolerance policy

One `Tolerances` record holds every tolerance and iteration cap. `DEFAULT_TOLERANCES`
is frozen; every public function that compares numbers takes `tol?: Partial<Tolerances>`.
Hot kernels take none because they compare nothing. `no-magic-tolerances.test.ts` (F1)
scans `src/**/*.ts` (excluding tests, `tolerance.ts` and vendored files) for literals
matching `/\b\d+(\.\d+)?e-\d+\b/i` and fails on any. Tolerances are never loosened to
make a test pass (golden-data rule 2).

| Name             | Default         | Meaning                                                                                                                                                                                                                                                                                                                                                                      | Why this value                                                                                                                      |
| ---------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ---- | ---- | ---- | -------------------------------- | ---- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `point`          | 1e-6 cm (10 nm) | Points coincide: vertex merge, loop closure, `isClosed`, vertex on curve end, edge-gap floor.                                                                                                                                                                                                                                                                                | ~10³ above accumulated rounding at board scale (300 cm × 2.2e-16 × ~10⁴ operations ≈ 7e-10 cm); ~10⁴ below a CNC finishing pass.    |
| `fit`            | 1e-4 cm (1 µm)  | Largest 3D error accepted from any approximation: fits, pcurves, projections, `curveOnSurfaceTo3d`.                                                                                                                                                                                                                                                                          | Two orders below CNC accuracy (0.1 mm) and 50× below the existing STEP fit target (0.005 cm); reachable with modest control counts. |
| `constraint`     | 1e-9 cm         | Post-solve `‖Cx − d‖∞` after iterative refinement.                                                                                                                                                                                                                                                                                                                           | Constraints must stay exact; ~10³ × rounding at condition ~10⁶.                                                                     |
| `paramRel`       | 1e-12 × domain  | Parameter equality, clamping slack, Newton parameter-step stop.                                                                                                                                                                                                                                                                                                              | Relative, so a rescaled domain behaves the same; far below any meaningful parameter difference.                                     |
| `knotRel`        | 1e-10 × domain  | Distinct knots closer than this: rejected at construction, snapped in operations.                                                                                                                                                                                                                                                                                            | Above accumulated rounding of insertion and merging; below any real knot spacing (3e-8 cm on a 300 cm curve).                       |
| `angle`          | 1e-9 rad        | Parallel and perpendicular tests in exact checks.                                                                                                                                                                                                                                                                                                                            | `atan2` angles are good to ~1e-16; not a continuity threshold (those are the caller's, §6.18).                                      |
| `cosine`         | 1e-12           | Zero-cosine stop in point inversion (P&T §6.1, ε₂).                                                                                                                                                                                                                                                                                                                          | Orthogonality to rounding at unit vectors.                                                                                          |
| `degenerateRel`  | 1e-12           | `\|Su × Sv\| ≤ degenerateRel · \|Su\| · \|Sv\|` ⇒ degenerate normal. Curves: `\|C′\| ≤ degenerateRel · M / L` ⇒ degenerate tangent (`M` largest Euclidean coordinate of the point's span's control points, `L` domain length). Surfaces apply the same floor to each partial and to `√(H² − K)` (÷ `L_u L_v \|Su\| \|Sv\|`: umbilic), `M` from the point's span pair (§4.7). | Su × Sv\                                                                                                                            | < degenerateRel · \  | Su\  | · \  | Sv\  | `⇒ degenerate normal. Curves:`\  | C′\  | ≤ degenerateRel · M / L` ⇒ degenerate tangent (`M`largest control coordinate,`L` domain length). | Scale-free; catches poles, collapsed tips and cusps from coincident control points. |
| `umbilicRel`     | 1e-10           | `H² − K ≤ umbilicRel · H²` ⇒ umbilic: principal directions are `null` (also below the `degenerateRel` floor).                                                                                                                                                                                                                                                                | Directions are noise below this.                                                                                                    |
| `pivotRel`       | 1e-12           | Rank decisions in pivoted Cholesky / LDLᵀ / QR, relative to the largest pivot after scaling; also the least estimated reciprocal condition (1-norm, diagonally scaled) accepted for least-squares normal equations.                                                                                                                                                          | Dependent constraint rows have pivots at rounding level; genuine ones are O(1) after scaling.                                       |
| `quadRel`        | 1e-10           | Adaptive quadrature relative target.                                                                                                                                                                                                                                                                                                                                         | 3e-6 cm³ on a 30 L board; cheap because polynomial cases are exact.                                                                 |
| `weightRatioMax` | 1e6             | Max/min weight ratio above which a warning is issued.                                                                                                                                                                                                                                                                                                                        | Rational evaluation loses about six digits beyond it.                                                                               |
| `newtonMaxIter`  | 32              | Cap for projection, inverse arc length and other Newton loops.                                                                                                                                                                                                                                                                                                               | Quadratic convergence needs < 8 from the sampled seed; the cap only bounds pathological cases (`converged: false`).                 |
| `quadMaxSplits`  | 4096            | Cap on adaptive subintervals per integral.                                                                                                                                                                                                                                                                                                                                   | 61k evaluations at GK15; reaching it means a singular integrand, reported as `converged: false`.                                    |

Options with domain meaning carry their own named defaults next to their functions:
`DEFAULT_TESSELLATION` (chord 0.01 cm, angle 0.1 rad, provisional until Phase 3
compares with the classic tessellator), the continuity sampling density (§11.4), the
projection seeding (§11.2). Continuity acceptance thresholds have **no** defaults in
geom (decision 31).

Before solves and integrals, geometry is centred (bounding-box centre subtracted) and,
for solves, scaled by the box extent. Relative tolerances then mean the same thing at
any position and size, and conditioning improves.

Every approximating function returns its achieved error (`maxError`, `maxDeviation`,
`edgeGaps`), so B-rep gaps and STEP uncertainty are measured, not assumed.

---

## 8. Error handling

**Throw `GeomError`** for contract violations (the caller passed something invalid or
asked for something impossible). They are checked once at factories and validating
entry points, never inside hot kernels.

**Return `Result<T>`** for data-dependent failures that valid input can produce and
that the UI must show during a drag without exceptions: fits, solver preparation,
trim-loop and trimmed-surface construction, CDT, tessellation, `makeBrep`,
pcurve fitting. `ok: true` may carry warnings.

**Always return a best result** with a flag where an iteration can fall short:
projection (`converged`), quadrature (`converged`), fits (`withinTolerance`), the
per-frame solve (`SolveReport` with `dependent`, `inconsistent`, residuals).
`solveFairInto` never throws.

**Never return NaN.** Valid input yields finite output. A degenerate normal is
`{ kind: 'degenerate' }` in the allocating API and `(0, 0, 0)` with
`SAMPLE_DEGENERATE` in plan outputs. Tests assert finiteness of every output.

Messages name the broken convention and the value, e.g. "outer trim loop must be
counter-clockwise (material on the left); signed area −0.12". `details` and
`GeomIssue.at` carry the indices and values needed to reproduce the failure.

```ts
export type GeomErrorCode =
  // construction
  | 'invalid-degree'
  | 'knot-count'
  | 'knots-decreasing'
  | 'knots-not-clamped'
  | 'knot-multiplicity'
  | 'knots-near-coincident'
  | 'non-finite'
  | 'weight-not-positive'
  | 'weight-ratio'
  | 'too-few-points'
  | 'size-mismatch'
  | 'dimension-mismatch'
  | 'empty-domain'
  | 'scratch-too-small'
  // evaluation
  | 'param-out-of-domain'
  | 'side-unavailable'
  // fitting and solving
  | 'schoenberg-whitney'
  | 'singular-system'
  | 'not-positive-definite'
  | 'conflicting-dof-rules'
  | 'dependent-constraints'
  | 'inconsistent-constraints'
  | 'constraint-residual'
  | 'not-converged'
  // trimming, triangulation, tessellation
  | 'trim-not-closed'
  | 'trim-self-intersects'
  | 'trim-orientation'
  | 'trim-outside-domain'
  | 'trim-loops-intersect'
  | 'trim-hole-outside'
  | 'trim-on-periodic'
  | 'cdt-duplicate-point'
  | 'cdt-segments-intersect'
  | 'cdt-failure'
  | 'tessellation-failure'
  // B-rep and STEP
  | 'brep-reference'
  | 'brep-invalid'
  | 'step-unsupported'
  // anything else not supported in Phase 1
  | 'unsupported';
```

---

## 9. Performance strategy and hot paths

**Budget.** A 16.7 ms frame leaves about 4 ms for geometry after React and the GPU
upload, and phones run 4–5× slower (the throttle in `browser-perf.mjs`). So per-frame
geometry work is ≤ 1 ms in desktop Node, and one-off work on pointer-down is ≤ 10 ms
(the coupled solver path may take more and then runs in the worker, cached across
drags while its structure is unchanged).

**Hot paths** (each has a benchmark in §17):

1. **Drag frame.** `solveFairInto` → `withSurfaceControlNet` → `changedControlPoints`
   → `evalSurfacePlanDirty` → partial GPU upload. Allocates only the new `cw` (16 KB)
   and the small report.
2. **Shading and analysis evaluation.** `evalSurfacePlan` over all mesh vertices.
3. **2D views.** `curveEvalBatchInto` / `curveCurvatureBatchInto` over sorted params.
4. **Projection batches.** `projectPointsTo*Into` with warm starts (converter, pcurves).

**Kernel rules.**

- Basis functions follow A2.2 / A2.3 into fixed regions of one scratch `Float64Array`
  (`ndu`, `left`, `right`, `a`); no per-call arrays (the existing `bspline-surface.ts`
  allocates five per call).
- Span search is binary for single queries and a linear walk for sorted batches and
  grids (amortised O(1)).
- Tensor grids are separable: basis per u and per v once, then
  O(Nu·Nv·(p+1)(q+1)) multiply-adds.
- Rational evaluation accumulates homogeneous SKL (6 combinations × 4 components) and
  applies the quotient rule once per sample.
- V8 hygiene: monomorphic functions, integer offsets, no `subarray` or closures in hot
  loops, `Math.sqrt` not `Math.hypot`, no `Math.pow` or array methods in loops, no
  out-of-bounds reads (they return `undefined` and deoptimise), outputs at most
  bimorphic (`Float32Array | Float64Array`). Loops are written for
  `noUncheckedIndexedAccess` (`a[i]!`), which costs nothing at runtime.

**Sample plans** (A, measured in its prototype, Node 22, 5,000 random samples on a
64 × 8 rational bicubic net: plan build 1.64 ms, full position + normal + k₁/k₂
evaluation 1.33 ms).

- Per sample: spans and separable u/v basis values up to `nDer`; per control point: a
  CSR list of the samples it influences.
- A dirty update takes the union of the changed control points' sample lists
  (deduplicated with a generation-stamped `Uint32Array`, no clearing), recomputes
  those samples and returns their sorted ids. One rail-band control point touches
  about 4/57 × 4/5 ≈ 6% of the samples.
- Tessellation orders vertices span-major, so touched ids form a few contiguous runs:
  that suits `BufferAttribute.addUpdateRange`.
- Memory: about 1.3 MB for 5,000 bicubic samples at `nDer = 2`. `nDer = 1` is the
  shading default; `nDer = 2` is built when a curvature display is selected (the
  plan's on-demand rule, §0.7).

**Workers.** geom never touches `Worker`. Values clone cheaply and buffers transfer.
Recommended Phase 3 split: prepare the solver on pointer-down, per-frame solves on the
main thread or in the worker that owns the plans; per frame post `{ cw, changedCps }`
(transferred). Solver objects are drag-session state, never stored in the store.

**Allocation check.** A bench runs 10k simulated drag frames under
`node --expose-gc` and counts V8 GCs with `PerformanceObserver('gc')`; the target is no
GC beyond the `cw` copies.

**Tier-2 options**, only if P7, P8 or P14 miss: a cubic-specialised unrolled basis;
delta updates (`ΔS = Σ N ΔPw`, positions and derivatives are linear in Pw) with a full
recompute on settle so output stays deterministic; Float32 basis storage in display
plans.

---

## 10. Constrained least squares with fairness

### 10.1 Problem

Unknowns: Euclidean control coordinates `x ∈ ℝ^{3n}` (`n` control points; dimension
`d ≤ 3` for curves). Basis and weights are fixed, so `S(u, v) = Σ R_ij(u, v) P_ij` is
linear in `x`.

```
minimise   ½ Σ_k ω_k |S(ξ_k) − q_k|²                       data / soft targets (A9.6 when alone)
         + ½ yᵀ F y                                        fairness, F = α G₁ + β G₂ (+ γ G₃ for curves)
         + ½ (x − x_ref)ᵀ D (x − x_ref)                    stiffness, D = diag(μ_i)  (the falloff)
subject to x = T z + x_fixed                               structural rules (DOF map), exact by construction
           C x = d                                         general linear constraints, exact
```

- `y = x − x_ref` when fairness is `on: 'displacement'` (edits: the drag-start shape
  `x_ref` is never flattened, only the change is kept fair); `y = x` when
  `on: 'shape'` (fits: smoothing).
- `G₁ = ∫∫ (R_u R_uᵀ + R_v R_vᵀ)` (membrane); `G₂ = ∫∫ (R_uu R_uuᵀ + 2 R_uv R_uvᵀ +
R_vv R_vvᵀ)` (thin plate); for curves `∫ R′R′ᵀ`, `∫ R″R″ᵀ`, `∫ R‴R‴ᵀ`. Each acts per
  coordinate (`⊗ I₃`).
- Equivalent quadratic form: `½ xᵀ H x − gᵀ x` with `H = AᵀWA + F + D` and
  `g = AᵀWq + D x_ref (+ F x_ref when on displacement)`. `x_ref` is fixed for a
  drag, so `g` is fixed and only `d` changes per frame.
- **No implicit regularisation.** `F` has the affine fields as its null space. `D`
  (stiffness > 0), the data term or the constraints must remove it; otherwise
  `prepareFairSolver` returns `not-positive-definite`. For a pure fit the stiffness is
  normally 0 and the data term does it.

### 10.2 Assembly

- Gram matrices are assembled per knot-span pair with Gauss–Legendre. Polynomial
  bases: `p + 1` points per direction, which is **exact**: each tensor factor is a
  product of two basis functions or their derivatives, of degree at most `2p` (the
  undifferentiated factor, e.g. `∫ N_j N_l dv` in the `S_uu` term), and `n` GL points
  integrate degree `2n − 1` exactly. Fixed-weight rational bases are not polynomial:
  `p + 3` points, with a test that `p + 4` changes nothing beyond `quadRel`.
- `metric: 'scaled'` (default) weights span pair `(a, b)` by the reference surface's
  mean speeds `λ_u`, `λ_v` on that span pair:
  `∫∫ (λ_u⁻⁴|S_uu|² + 2 λ_u⁻² λ_v⁻² |S_uv|² + λ_v⁻⁴ |S_vv|²) λ_u λ_v du dv`.
  Piecewise constant, so still exact under GL; invariant to affine
  reparameterisation; removes the bias a non-arc-length parameter would give round a
  tight tail. `'parametric'` drops the λ factors.
- Coordinates are centred and scaled first (§7).

### 10.3 Two constraint classes

| Class          | Examples (Phase 2/3 consumers)                                                                                                                                                                                       | Technique                                                        | Why                                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Structural     | Fixed boundary rows; the apex row; rows either side of the apex move only vertically relative to it (`offsetFrom`, dir ẑ); rail-frame handle axes (`slide`); symmetry (`mirror`); periodic or copied points (`copy`) | **Null space by an explicit sparse DOF map** `x = T z + x_fixed` | Exact forever, no drift, no multipliers; shrinks the system; `T` holds 0/±1 or 3×3 blocks so `TᵀHT` stays sparse; symmetric mode solves only the master half. |
| General linear | Drag handles `S(u₀, v₀) = h`; tangent-direction rows; rocker or deck-line samples that are not rows; apex height                                                                                                     | **Range-space KKT** through the Schur complement                 | m ≪ n (5–60 once structural locks are in the map); the factor stays SPD and sparse; `S` is a small dense matrix.                                              |

Bit-exactness: `fix`, `fixAxes`, `copy` and `mirror` across a coordinate plane hold
with `===`; `slide`, `offsetFrom` and general mirrors hold to rounding of `T z`.
On rational geometry the `===` of `copy` and `mirror` is on the solver's Euclidean
values; the stored net is homogeneous and a point reads back as `(w·v)/w`, which is
bitwise for a copied coordinate when the two weights are equal and for a reflected
coordinate when both are 1 (always on polynomial geometry), and otherwise within the
rounding of `w·v` and `/w` (≤ ε relative). `fix` and `fixAxes` keep the target's stored values.
Conflicting rules (one control point coordinate claimed twice) throw
`conflicting-dof-rules`.

### 10.4 Factorisation and solve

With `K = Tᵀ H T`, `g′ = Tᵀ(g − H x_fixed)`, `C′ = C T`, `d′ = d − C x_fixed`:

1. **Structure (knots, degree, DOF pattern or constraint pattern changes).** Assemble
   Gram matrices; reverse Cuthill–McKee ordering of `K`'s graph; symbolic envelope.
   RCM handles periodic wrap (it zig-zags the cyclic index) and the couplings that
   mirror and `offsetFrom` elimination create; on a plain clamped grid it reduces to
   the band.
2. **Pointer-down (weights, falloff or handle set change).** Numeric envelope
   Cholesky `K = LLᵀ`; `Y = K⁻¹ C′ᵀ` (m solves, exploiting each column's leading
   zeros); `S = C′ Y`; pivoted Cholesky of `S` — pivots below `pivotRel × max pivot`
   mark dependent rows; `z₀ = K⁻¹ g′`.
3. **Each pointer move (only `d` changes).** `λ = S⁻¹ (C′ z₀ − d′)`, `z = z₀ − Y λ`,
   scatter `x = T z + x_fixed`, one step of iterative refinement on the full KKT
   residual so `‖Cx − d‖∞ ≤ constraint`. Cost O(m² + n·m).
4. **Dependent rows.** A dependent row whose residual after the solve is within
   `constraint` is consistent and reported in `dependent`; otherwise it is reported in
   `inconsistent` with its residual. The independent rows hold exactly either way.
5. **Separable path.** If every DOF rule is axis-diagonal and every constraint row
   involves one coordinate, x, y and z are solved as three systems of size n that
   share the symbolic analysis (and the numeric factor when their locks agree). About
   25× cheaper to factor than the coupled 3n system (B's measurement). Otherwise one
   interleaved 3n system.
6. **Influence (§3.5 display).** Column k of `T Y S⁻¹` is the displacement of every
   control point per unit move of constraint value k; `fairInfluenceInto` returns it,
   and pushing it through a sample plan gives the per-vertex influence map.

**Measured** (proposal probes, Node 22, single thread, naive loops): dense Cholesky
34 ms at n = 512 and 958 ms at n = 1536; banded Cholesky 0.32 ms at n = 512 (b = 27)
and 9.9 ms at n = 1536 (b = 81); with m = 100 the Schur step adds 7.2 ms at n = 500,
and the coupled n = 1500, m = 150 case takes 155 ms naive (55 ms factor + 100 ms
Schur), which is why the Schur step must use the columns' leading zeros.

**Expected sizes.**

| Problem                                           | Control points | Scalar unknowns       | m     |
| ------------------------------------------------- | -------------- | --------------------- | ----- |
| Rail band drag, symmetric                         | 512            | ≈ 3 × 230 after locks | 5–30  |
| Rail band, rail-frame handles (coupled)           | 512            | ≤ 1,536               | 5–30  |
| Deck or bottom height field                       | ≈ 640          | 640 (z only)          | 20–60 |
| Converter LSQ (Phase 2): rail band to ~8k samples | 512            | 3 × 512               | ≈ 10  |
| Apex loop or rail-law curves                      | 60–120         | 3n or n               | ≤ 10  |

**Fitting is the same machinery**: `approximateCurve` / `approximateSurface` set
`H = AᵀWA (+ F on shape)`, constraints as `C` rows, no DOF map. Normal equations
square the condition number; B-spline collocation is well conditioned under
Schoenberg–Whitney (checked, `schoenberg-whitney` issue otherwise), and the dense
Householder-QR path cross-checks small problems in tests. Tangent-direction
constraints are linear: `C′(t) × d = 0` gives two independent rows (one in 2D).

---

## 11. Algorithms that needed a decision

### 11.1 Periodic evaluation

1. Wrap the parameter into the domain (§4.6).
2. Find the span `k` in the one-period knot list.
3. Build the local knot window `t_{k−p+1} … t_{k+p}` from the bi-infinite sequence
   into scratch (O(p)).
4. Gather control points `(k − p … k) mod n`.
5. Run A2.2 / A2.3 and A3.1 / A4.1 unchanged on the window.

`book/periodic.ts` is the only place that knows periodicity. Plans store the gathered
control indices, so per-frame evaluation has no modular arithmetic.

### 11.2 Projection (closest point)

- **Seeds:** each non-empty span sampled at `2p + 1` parameters (a `(2p + 1)²` grid per
  surface span pair); the three best start Newton. The derivative of the squared
  distance has at most `2p − 1` roots per polynomial span, so this is dense enough in
  practice; brute-force tests (§16) are the check. Cells are visited in order of the
  distance to their control-point box (a lower bound, convex hull) and the visit stops
  at the first box farther than the third-best sample, which loses nothing full sampling
  would find. The density is the option `seeding` (`DEFAULT_PROJECTION_SEEDING`,
  `{ oversample: 2, starts: 3 }`). **Measured (B1):** sampling is not a proof. On
  graph- and tube-like nets (control points at their Greville abscissae plus offsets)
  2 of 2,720 points measured landed on a near-tie, another local minimum within 1% of
  the global distance; on fully random, self-folding nets (sheets a few hundredths
  apart) ~2% of points (23 of 1,200) miss, and `{ oversample: 4 }` still misses 8. The
  brute-force tests hold the default to at most one near-tie per 40 points and
  `{ oversample: 4, starts: 10 }` to the global minimum.
- **Newton:** P&T §6.1 for curves, the 2 × 2 system for surfaces; stop on
  cosine `≤ cosine` or a parameter step `≤ paramRel` (`distance ≤ point` only decides
  `converged` at the iteration cap: stopping there would leave the parameters off by up
  to `point/|Su|`); damped (Levenberg–Marquardt, diagonal scaling `λ·diag(G)` so a
  vanishing `|Su|` at a pole does not freeze the u step) when a step increases the distance;
  clamp on clamped directions and wrap on periodic ones. A parameter on a bound whose
  gradient points out is active, and Newton continues as 1D Newton on the bounding
  iso-curve. Near a minimum the distance is flat to rounding over steps of ~√ε, so a
  step that raises the distance by at most `point` is accepted when it lowers the
  zero-cosine measure (decided by the gradient, accurate to ε); without this the
  parameters stop ~√ε short (measured 2e-9 on a cylinder). **Second order (B1
  review):** the cosine test also holds at a maximum or saddle, and trivially where a
  partial vanishes (coincident end control points: a nose or tail), so where it holds
  the Hessian of the squared distance over the directions with a negligible gradient
  is checked; a feasible direction of negative curvature `κ` is stepped by
  `√(−2κ/|S_ee|²)` (the minimum of the quartic model, exact for a zero tangent on a
  quadratic), halved until the distance drops, and Newton resumes.
- **C⁰ breaks (B1).** A knot of multiplicity `≥ p` is a crease where the derivative
  jumps and Newton oscillates. Newton runs inside one C¹ patch (the domain cut at those
  knots, repeating every period in a periodic direction), its bounds treated like domain
  bounds; a result held at a break by an outward gradient restarts in the neighbouring
  patch and moves on while that lowers the distance, so a result that stays is a kink
  minimum. A seed sampled on its cell's upper end starts in that cell's patch.
- **Trimmed:** if the unconstrained minimum classifies outside, the trimmed minimum is
  a local minimum inside the trim or on a trim loop's image: take the nearer of the
  best inside minimum (seeds from inside samples only, Newton results kept only
  inside) and the projection onto each trim loop's image as a curve on the surface
  (`onBoundary: 'trim'`). (B2.)
- **Batches:** warm start from the previous point's result, falling back to seeding
  when Newton fails: a warm result is kept if it converged within the continuity bound
  `d_i ≤ d_{i−1} + |P_i − P_{i−1}| + point`, which the global minimum always satisfies.
  A warm batch follows one branch (what a pcurve or a tracked point wants) and can keep
  it where another becomes closer without breaking the bound; a cold batch is the global
  answer. A warm result within `point` of the geometry is global, so the samples of a
  curve lying on a surface are exact. Caller seeds (`seed`, `seeds`) are local
  projections. (B1 tried using the warm result as the incumbent of a pruned global
  search instead: every near-surface point then samples all neighbouring cells, whose
  boxes contain it, and P17 cost 170× the target.)
- Always returns the best point found, with `converged` and `iterations`.

### 11.3 Integration over trimmed domains

Green's theorem in the parameter domain, boundary positively oriented (outer CCW,
holes CW):

```
∫∫_D f(u, v) du dv = ∮_∂D F(u, v) dv,    F(u, v) = ∫_{u_lo}^{u} f(s, v) ds
```

- **Intentional deviation from the plan's wording.** The plan (`geometry-overhaul.md` §6)
  says "Gauss–Legendre quadrature over trimmed domains". As built, trimmed-domain
  quadrature is Gauss–Legendre only for polynomial integrands (volume of a polynomial
  surface, exact at fixed orders) and adaptive Gauss–Kronrod 7–15 otherwise (rational
  geometry and the area integrand `|S_u × S_v|`, which are not polynomial).
- **Inner integral:** Gauss–Legendre split at the surface's u-knots.
- **Outer integral:** along each trim curve, split at the curve's own knots and at
  every `t` where `v(t)` crosses a surface v-knot (found on the Bézier pieces from
  `decomposeBezier` by sign-isolated bisection).
- **Exactness:** for polynomial `S` of bidegree `(p_u, p_v)` and polynomial pcurves of
  degree `q`, the volume integrand `(S − c)·(S_u × S_v)` has bidegree
  `(3p_u − 1, 3p_v − 1)`, and fixed GL orders chosen from these degrees make the
  result exact to rounding (cubic: 5 points per direction).
- **Otherwise** (rational geometry, the area integrand `|S_u × S_v|`): Gauss–Kronrod
  7–15 with adaptive bisection on both levels until `quadRel`, or until an optional
  absolute target `absTol` (half to the outer integrals, half to the inner ones divided
  by the outer measure). **Found by V5b (G2):** a face integral that is rounding noise
  (the z-moment of a skinned vertical wall: the skin's `S_v` has x, y components of
  order ε) has no relative accuracy to reach, and the nested adaptive rules refined to
  `quadMaxSplits` at both levels (≈ 4·10⁹ evaluations: `massProperties` hung). The
  fix: `enclosedVolume` passes `3 · quadRel · |V| / faces` to each face with an adaptive
  level, and `massProperties` `quadRel · |V| · extent_k / faces` per moment (the moment
  about the box corner is at most `|V| · extent_k`), so a face that contributes nothing
  converges at once. The volume's contract is then `quadRel · (Σ_f ∫|f_f| / 3 + |V|)`:
  at most twice the relative one for a solid star-shaped about `c`, and invariant under
  rigid motions. `|V|` comes from a scale pass over the adaptive faces at `√quadRel`
  (faces integrated by exact rules alone run once); if it cannot resolve `|V|` from zero,
  the box's volume is the scale. **G2 review:** the first version used the control box's
  volume for every solid; under a rotation the box grows, and the volume's error estimate
  grew with it (6 to 13 times on the rotated cylinder, zone and torus), although no value
  moved. With `|V|`, the rational corpus (cylinder, torus, zone, the V5 board, rotated)
  gives the pre-G2 volumes and centroids bit for bit, and the rotated board's noise face
  (its bottom through `c`) converges in 14k evaluations instead of 382k
  (`brep/mass.test.ts`). `massProperties` also returns `centroidError` (the estimates
  carried through `c + M / V`) and `centroidConverged`.
- **Strip cache** (board2 S7; fixed in the review of S7). On the exact path the inner
  integrals over whole u-spans are cached per v-span as polynomials in v of the promised
  degree `d_v`, stored at `d_v + 1` interpolation nodes, prefix-summed over the strips
  and evaluated by barycentric interpolation; an outer point then costs one
  interpolation plus the rule on its last, partial strip. The nodes are **Chebyshev
  points of the first kind**, all interior to the v-span. The first version used
  Chebyshev–Lobatto points, whose end nodes lie on the v-knots; evaluated with the
  right-hand span, the upper one took the next span's polynomial wherever the integrand
  jumps across that knot (multiplicity ≥ q for the volume integrand, ≥ q − 1 for one of
  second derivatives), and the interpolant was wrong on the whole span (2.1 % on a C0
  v-knot under a triangle trim). Regression cases in `integrate.test.ts`: C0 in v and in
  u (triangle against adaptive, natural loop against the tensor rule, a rational circle
  trim against fully adaptive) and a C1 v-knot under an integrand of `S_vv`.
- **Natural-boundary faces** use the tensor-product GL rule per span pair (exact under
  the same conditions, cheaper).
- **Volume:** `V = ⅓ Σ_f σ_f ∫∫_{D_f} (S − c)·(S_u × S_v) du dv`, `σ_f = ±1` from
  `sameSense`, `c` = bounding-box centre to minimise cancellation; a translation test
  pins that. The centroid uses the same machinery.
- A's cut-cell integrator (tensor GL on interior cells, Gauss–Green on cut cells) is
  the documented fallback if P22 misses.

### 11.4 Continuity measures

For an edge with 3D curve `C(t)` and sides `(S_A, p_A)`, `(S_B, p_B)`:

- **Gap** = max of `|S_A(p_A(t)) − S_B(p_B(t))|`, `|C(t) − S_A(p_A(t))|`,
  `|C(t) − S_B(p_B(t))|`.
- **Normal angle** between the two faces' outward normals (`sameSense` applied),
  via `atan2(|a × b|, a · b)`.
- **Curvature mismatch** = `|κ_A(b_A) − κ_B(b_B)|` where `b_X = n_X × t̂` is face X's
  cross-boundary direction and `κ(b) = σ · II(b, b) / I(b, b)` (`σ` from `sameSense`,
  so both are against outward normals). For a G1 join the tangent planes coincide
  (`b_A = ±b_B`), so G2 holds iff the normal curvatures agree across the edge (they
  already agree along it); the sign of `b` is irrelevant. Taking each face's own
  `b_X` equals `n_A × t̂` projected into B's tangent plane, and stays defined at a
  90° crease.
- **Degenerate samples** (a normal undefined, the edge tangent at its rounding
  floor, or `t̂` within `angle` of a normal) are flagged; their angle and
  curvatures read 0 and are left out of maxima and RMS values.
- **Sampling:** `samplesPerSpan` Gauss points (default the composed degree of the gap,
  `(deg_u + deg_v) · deg p`, or the edge's degree, if larger, + 1: exact for polynomial sides
  with polynomial speed, convergent otherwise) on each span of the union of the edge's and
  both pcurves' knots and of the parameters where a pcurve crosses an interior knot line of
  its surface (the gap, angle and curvature are only piecewise smooth there; found on the
  pcurve's Bézier pieces as trimming does) (for `boundaryContinuity`, A's boundary knots and
  B's mapped onto A by projection).
  The **RMS** is arc-length weighted, `√(Σ wᵢ |C′(tᵢ)| mᵢ² / Σ wᵢ |C′(tᵢ)|)`: the
  quadrature of `√(∫ m² ds / ∫ ds)`, independent of the edge's parameterisation.
  With `refineMax` (default true) the **maximum** also includes both ends (the
  vertices) and a golden-section search (`refineSteps`, default 40) between the
  neighbours of the worst sample. The full arrays are returned for the Phase 3 join
  readout.
- **Boundaries.** `boundaryContinuity` uses A's boundary curve as the edge and finds
  B's point by globally seeded projection onto B's boundary curve (a warm start's
  continuity bound does not exclude a wrong local foot at Gauss-point spacing), so
  the boundaries may run in opposite directions with different parameterisations;
  the gap is measured from A.
- **Along curves.** `knotContinuity` compares one-sided derivatives: `C^(k)` agrees
  when its jump is within `degenerateRel · M · ρ · Σⱼ |N_j^(k)(t)|` (the rounding
  scale of that derivative: span magnitude `M`, weight ratio `ρ`; for a rational span at
  least the floor propagated through the quotient rule from the homogeneous derivatives,
  since `Σ|N_j^(k)| = 0` for `k > p` while the rational `C^(k)` is not zero), so a designed
  C^k join reads C^k exactly. Geometric: G1 when the unit tangents agree within
  `angle`, G2 when the curvature vectors `K = (C″ − (C″·T)T)/|C′|²` also agree within
  the propagated floor. `curveJoinContinuity` measures gap, tangent angle and
  `|K_b − K_a|` where one curve's end meets the next one's start.

### 11.5 Tessellation

1. **Edges first.** Each B-rep edge is sampled once, adaptively, by chord and angle on
   its 3D curve and on both faces through their pcurves. Every face uses the same
   vertex indices with positions from the **edge curve**, so the mesh is bitwise
   watertight even where surfaces meet only within the edge gap.
2. **Interior seeds** on a grid aligned to knot spans, refined per span by a flatness
   bound on the control net; seeds closer than half the local spacing to the boundary
   are dropped (exact classification), which avoids slivers and collinear-with-segment
   cases.
3. **CDT in metric-scaled (u, v)** (affine map by mean `|Su|`, `|Sv|`), so a 300 cm ×
   60 cm deck gives near-Delaunay triangles in 3D, not just in (u, v); exterior and
   holes removed.
4. **Refinement:** insert at the worst triangle where the chord error (centroid and
   edge midpoints, measured by projection) or normal deviation exceeds the tolerance;
   a split of a constrained edge is placed **on the trim curve** at the mid parameter.
5. **Plan:** a `SurfaceSamplePlan` over the final uv, ordered span-major.
6. **Retarget during a drag:** boundary samples keep their trim parameters, triangles
   are checked with exact `orient2d`, and only a flip forces a re-tessellation.

As built (B2), for a single face (B4 adds the edge-first B-rep pass; until then a
caller shares an edge by passing the same `BoundarySamples` to both faces, which is
bitwise watertight only for faces on the same surface: faces on different surfaces
evaluate their own surfaces at the shared (u, v), so their shared vertices agree only
to the surfaces' gap along the edge):

- Trim curves are sampled adaptively before the CDT (chord to the curve's image and
  to the surface along the straight (u, v) chord, angle, `maxEdge`, local seed
  spacing), so constrained edges already meet the tolerances and refinement splits
  only unconstrained edges (at the knot line an edge crosses nearest its midpoint,
  else at the midpoint) and inserts centroids.
- **Normal discontinuities.** The angle test compares one-sided normals: a vertex
  on a knot line is evaluated from the side the edge leaves it, so a crease at a C0
  knot is seen only by edges that straddle it, and those are split on the line.
  Folds and singular points cannot meet any angle test, so edges shorter than
  `minEdge` (default `chordTol`) are not split for the angle; without the floor a
  random bi-quadratic grew to 1.8 × 10⁵ triangles and a C0 roof to 2.2 × 10⁴
  (now ~3 × 10³ and 96).

---

## 12. Constrained Delaunay triangulation: implement

**Decision: implement `mesh/cdt.ts` in-house on vendored exact predicates.** Licences
and versions below were checked in the package tarballs (2026-10-10).

| Package                   | Licence     | Version | Verdict                                                                                                                                                                        |
| ------------------------- | ----------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `robust-predicates`       | Unlicense   | 3.0.3   | **Vendored** (`orient2d`, `incircle` only) with attribution in `NOTICE.md`. Its `orient2d` computes `(ay − cy)(bx − cx) − (ax − cx)(by − cy)`: negative for a y-up CCW triple. |
| `delaunator`              | ISC         | 5.1.0   | **Dev-only differential oracle** (unconstrained). Silently skips near-duplicates.                                                                                              |
| `@kninnug/constrainautor` | ISC         | 4.1.0   | **Dev-only differential oracle** (constrained). Throws on a point on a constraint, crossing constraints and duplicates; no exterior or hole removal.                           |
| `earcut`                  | ISC         | —       | Rejected: ear clipping, not Delaunay, no interior points.                                                                                                                      |
| `cdt2d`, `poly2tri`       | MIT, BSD-3  | —       | Rejected: unmaintained; fragile on collinear input.                                                                                                                            |
| `libtess`                 | SGI-B-2.0   | —       | Rejected: not Delaunay; unusual licence.                                                                                                                                       |
| `triangle-wasm`           | MIT wrapper | —       | Rejected: wraps Shewchuk's _Triangle_, whose licence forbids commercial redistribution — not GPL-compatible.                                                                   |

**Why implement:** Phase 1 is dependency-free and Checkpoint A forbids new runtime
dependencies (vendored public-domain predicates satisfy both); our inputs routinely
break constrainautor's preconditions (grid points land exactly on iso-parametric
trims and the domain rectangle), so a preprocessing layer is needed anyway;
refinement needs incremental Steiner insertion that keeps constrained edges; and the
invariants are cheap and exhaustive to check, so correctness rests on checkable
properties.

**Algorithm (about 700–900 lines):**

- Data layout as Delaunator: `triangles: Uint32Array`, `halfedges: Int32Array`, a
  constrained flag per half-edge.
- Insertion in BRIO / Hilbert order with a fixed seed (deterministic), visibility-walk
  point location, Lawson flips; **ghost triangles** (an infinite vertex) instead of a
  super-triangle, so predicates only see input coordinates.
- Segments by Sloan's flip-based recovery, then a re-Delaunay pass over the new
  unconstrained edges. A point exactly on a segment (`orient2d = 0` and between the
  ends) splits the segment instead of failing.
- Inside/outside by flood fill across unconstrained edges from the ghost triangles,
  cross-checked against the winding number per region; a mismatch reveals an
  inconsistently oriented loop (`trim-orientation`).
- Steiner points by constrained Lawson insertion (never flipping constrained edges).

**Predicates.** Copied from `robust-predicates` 3.0.3 into `mesh/predicates.ts`,
wrapped so `> 0` means CCW with y up. Tested on fixed triples and against an exact
BigInt oracle (each double is an exact dyadic rational) on random, 1-ulp-perturbed,
cocircular-grid and large-offset (1e6 + ε) inputs.

**Fallback (timebox: 5 working days from the start of `cdt.ts`).** If the invariant and
differential suites are not green, vendor `delaunator` and `constrainautor` (ISC,
notices kept) under `src/mesh/vendor/` behind the same `constrainedDelaunay`
signature, keeping our own preprocessing (segment splits at points, duplicate
merging) and classification.

---

## 13. Minimal B-rep

**Scope:** manifold solids with one closed outer shell; faces with an outer loop and
holes; closed edges (start = end); seam edges (used twice by one face). **Out of
scope:** collapsed edges and poles, voids, open shells, non-manifold topology,
disconnected shells.

`makeBrep` (cheap, structural): ids in range, non-empty loops, edge endpoint
consistency, loop closure in vertex order (respecting `sense`), every edge used
exactly twice (a seam twice by one face), and the faces edge-connected (one piece).

`checkBrep` (expensive, geometric) adds:

1. pcurve end points join bitwise (across the period for seams) and map to their
   vertices within `point`;
2. same-parameter deviation `|C(t) − S(p(t))|` at Gauss points per span plus
   refinement round the maximum, per coedge; the per-edge maximum is `edgeGaps[e]`;
3. pcurves inside their surface's domain; trim loops valid per face (§6.16);
4. manifold and orientable: each edge's two uses run in opposite effective directions;
5. Euler–Poincaré `V − E + F − (L − F) = 2(S − G)`, with `G` checked against the
   declared genus or reported as derived (must be a non-negative integer);
6. outward orientation: `signedVolume` finite and `> 0` (a NaN is refused: review of
   board2 S7, once board2 stopped calling `orientBrep`, whose guard it was; for a connected, coherently oriented
   closed shell the sign decides the global orientation; `makeBrep` guarantees the
   connectivity, because a torus beside an inside-out box passes Euler–Poincaré with a
   compensating genus and its summed volume hides the flipped part).

Checks 4 and 6 catch every orientation error that OCCT's STEP reader heals (§15). A
defect-injection catalogue mutates valid B-reps (flip a face sense, flip a coedge,
reverse a loop, drop a face, move a vertex, corrupt a weight) and asserts each is
detected.

**As built (B4):** `testing/mutations.ts` holds eleven mutations (the six above plus offset
an edge curve, reverse a pcurve, declare a wrong genus, reverse a hole loop, reverse a hole
pcurve; the two hole ones are `'n/a'` on a solid without a hole), each tagged with the layer that
must reject it (`makeBrep` for the structural ones, `checkBrep` for the geometric ones;
reversing "one loop" of a one-face solid reverses the whole shell, so only the measured
volume catches it) and run against every solid of the corpus. A weight inside the net moves
no edge and cannot be seen by any edge check; the weight mutation therefore scales the last
control point in both directions, which lies on two edges whatever the bases. Check 3's
trim-loop validity reports a wrong loop orientation as `trim-orientation`; items 1 and 2 use
`Tolerances.fit` as the error limit.

---

## 14. STEP writer scope (AP214)

Header, product chain, units and contexts as in `export/src/step.ts` (copied into
`step/part21.ts`, since geom may not import `export`; Phase 4 should make `export`
import them from geom).

**Entities.**

- Units: mm and cm as `SI_UNIT`, inches as `CONVERSION_BASED_UNIT`; plane and solid
  angle units; `UNCERTAINTY_MEASURE_WITH_UNIT`; the 3D
  `GEOMETRIC_REPRESENTATION_CONTEXT` complex.
- 2D parameter context: `(GEOMETRIC_REPRESENTATION_CONTEXT(2) PARAMETRIC_REPRESENTATION_CONTEXT() REPRESENTATION_CONTEXT('2D SPACE',''))`.
- Geometry: `CARTESIAN_POINT` (2D, 3D), `DIRECTION`, `AXIS2_PLACEMENT_3D`, `PLANE`,
  `B_SPLINE_CURVE_WITH_KNOTS`, `B_SPLINE_SURFACE_WITH_KNOTS`; **rational curves and
  surfaces as complex entity instances** with partial entities in alphabetical order,
  Euclidean control points and separate weights:
  `(BOUNDED_CURVE() B_SPLINE_CURVE(…) B_SPLINE_CURVE_WITH_KNOTS(…) CURVE() GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_CURVE((w…)) REPRESENTATION_ITEM(''))`
  and the surface analogue ending `… RATIONAL_B_SPLINE_SURFACE(((w…),…)) REPRESENTATION_ITEM('') SURFACE())`;
  `PCURVE` with `DEFINITIONAL_REPRESENTATION`; `SURFACE_CURVE`; `SEAM_CURVE`.
- Topology: `VERTEX_POINT`, `EDGE_CURVE` (geometry a `SURFACE_CURVE` or `SEAM_CURVE`
  with both pcurves), `ORIENTED_EDGE`, `EDGE_LOOP`, `FACE_OUTER_BOUND`, `FACE_BOUND`,
  `ADVANCED_FACE`, `CLOSED_SHELL`, `MANIFOLD_SOLID_BREP`,
  `ADVANCED_BREP_SHAPE_REPRESENTATION`, `SHAPE_DEFINITION_REPRESENTATION`.
- These templates (rational surfaces and curves, `SURFACE_CURVE`/`SEAM_CURVE` with
  `PCURVE`s, a face trimmed by a rational pcurve loop) were accepted by OCCT 8.0.1 at
  1e-7 mm in proposal B's probe.

**Policies.**

- Periodic curves and surfaces are written clamped through the exact `toClamped` at a
  seam, closed by a `SEAM_CURVE` edge with exact degree-1 pcurves; `closed_curve`,
  `u_closed`, `v_closed` state the geometric truth. `splitPeriodicFaces: true` (two
  faces per periodic surface, for importers that dislike seams) is deferred, see §6.20.
- `master_representation` is `.CURVE_3D.` where the 3D curve defines the edge (iso
  and boundary rows) and `.PCURVE_S1.` / `.PCURVE_S2.` where a parameter-space trim
  does.
- **Uncertainty is measured:** `2 × max(maxEdgeGap, maxVertexGap)` from `checkBrep`
  (of the B-rep as written, when `precision` rounds),
  floored at `Tolerances.point` (as built, B4; the first draft said 1e-7 mm), in file units. OCCT then has no gap to heal, and the validator
  can tell real tolerance growth from declared uncertainty.
- **Refusal:** `writeStep` runs `checkBrep` and throws `brep-invalid` (carrying the
  report); `step-unsupported` for collapsed edges or open shells.
  `writeStepUnchecked` exists only in `testing` for the mutation suite.
- **Numbers:** shortest round-trip decimals by default (Part 21's `.` rule applied),
  so `readStepSubset(writeStep(b))` equals `b` bitwise; `precision: n` writes `n`
  significant digits (9 reproduces the existing writer's size), in which case knot
  multiplicities are computed from the formatted text so knots that print alike
  merge.
- Coincident points deduplicated by emitted text; shared vertices emitted once;
  output byte-identical for the same input and timestamp.
- `step/schema.ts` records every emitted entity's attribute count and kinds;
  `readStepSubset` enforces it (OCCT only warns on malformed entities).
- **Not in Phase 1:** colours and names (`STYLED_ITEM`), assemblies, AP242/PMI,
  `BREP_WITH_VOIDS`, collapsed edges, and a STEP reader as a product feature (no
  import path, no public export). **As built (B4):** `step/read.ts` is nevertheless part of
  the production bundle, because `writeStep` imports it: with a numeric `precision` the
  writer reads its own rounded text back to measure the gaps the rounding opened (§6.20).
  It is exported to callers only through `./testing`, reads exactly what `writeStep` emits,
  and is not a general STEP importer. Splitting a smaller internal parser out of it is
  possible if bundle size ever matters; nothing imports geom yet.

---

## 15. CI-only OCCT validator (`occt-wasm`)

### 15.1 What it exposes (verified)

Checked in this session by reading the `occt-wasm` 5.3.5 and 5.6.1 typings
(`dist/index.d.ts`, `dist/types.d.ts`), the JS wrapper (`dist/index.js`) and the C++
facade source (`facade/generated/kernel.cpp`) unpacked by the proposals' probes. The
methods below exist with the same signatures in both versions.

| Need            | API                                                                                                                                                                          | Implementation                                                                                                                               |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Start           | `OcctKernel.init(options?): Promise<OcctKernel>`                                                                                                                             | Loads the WASM.                                                                                                                              |
| STEP import     | `importStep(data: string \| ArrayBuffer): ShapeHandle`                                                                                                                       | `STEPControl_Reader::ReadFile` → `TransferRoots` → `OneShape`; default shape processing, no option to disable it; throws if nothing is read. |
| Validity        | `isValid(shape): boolean`                                                                                                                                                    | `BRepCheck_Analyzer(shape).IsValid()`, default (geometric controls on); boolean only.                                                        |
| Unhealed load   | `fromBREP(data: string): ShapeHandle`, `toBREP(shape): string`                                                                                                               | `BRepTools::Read` / `Write` (native format, no healing); `toBREP` text includes vertex and edge tolerances.                                  |
| Volume, area    | `getVolume(shape)`, `getSurfaceArea(shape)`                                                                                                                                  | `BRepGProp::VolumeProperties` / `SurfaceProperties` **without** an epsilon (fixed default order).                                            |
| Structure       | `getShapeType`, `subShapeCount(shape, 'vertex'\|'edge'\|'wire'\|'face'\|'shell'\|'solid')`, `getSubShapes`, `edgeToFaceMap`, `sharedEdges`, `shapeOrientation`, `queryBatch` | —                                                                                                                                            |
| Geometry probes | `pointOnSurface(face, u, v)`, `uvBounds(face)`, `surfaceType(face)`, `getNurbsCurveData(edge)` → `{ degree, rational, periodic, knots, multiplicities, poles, weights }`     | —                                                                                                                                            |
| Fine mesh       | `tessellate(shape, { linearDeflection, angularDeflection, … })`                                                                                                              | `BRepMesh`.                                                                                                                                  |
| Memory          | `checkpoint()`, `releaseSince(mark)`                                                                                                                                         | Handles are freed explicitly; one checkpoint per test file.                                                                                  |
| **Do not use**  | `surfaceCurvature(face, u, v)`                                                                                                                                               | C++ returns `[mean, gaussian, max, min]`; the JS wrapper decodes index 0–3 as `{ min, max, gaussian, mean }`. Mislabelled.                   |

Package facts (verified): repository `github.com/andymai/occt-wasm` (the plan's §9
link to `lto-dev/occt-wasm` was wrong and is corrected); wrapper licence
`MIT OR Apache-2.0`; compiled WASM LGPL-2.1-only (README) — dev-only and never
distributed, so no obligations to users arise; one runtime dependency (`comlink`);
about 22 MB unpacked (21 MB WASM); needs Node 22 (WASM tail calls, SIMD,
exceptions), which `.node-version` (22.23.3) provides.

### 15.2 What the probes measured (proposals A and B, 2026-10-10; not re-run here)

1. **The STEP reader heals silently.** A box missing one face imports as a valid
   5-face shell; a flipped `ADVANCED_FACE` sense, a flipped `ORIENTED_EDGE` and both
   hull faces inverted all import as a valid solid with unchanged volume; a cap plane
   moved 5 mm imports "valid", visible only as vertex/edge tolerance grown to 4.97 mm.
2. **The native BREP path does not heal:** a face flipped in a shell or an edge
   flipped in a wire gives `isValid = false` and a wrong volume (4000 instead of 6000).
3. **`getVolume` is coarse on B-spline solids:** −0.43% on a polynomial prism, +0.79%
   (B) and +0.30% (A) on rational cylinders; OCCT's fine mesh volume is within 5–8e-5.
4. **Dropped weights** are visible only as tolerance growth (0.59 mm).
5. **Baseline:** today's exporter's golden boards import as one valid solid at
   tolerance 1e-7 mm; OCCT's volume is 0.24–0.33% above the classic `getVolume`
   (a Phase 2 deviation-report lead, unverified cause).

### 15.3 Protocol

Each corpus solid is built in memory (`testing/solids.ts`), must pass `checkBrep`, and
then runs through two paths.

**Path B — our STEP file** (`writeStep` → `importStep`):

| #   | Check            | Pass condition                                                                                                                       | Catches                                         |
| --- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| B1  | Type             | `getShapeType` is `solid` (or a compound with exactly one solid)                                                                     | Wrong product structure                         |
| B2  | Validity         | `isValid`                                                                                                                            | Gross errors                                    |
| B3  | Counts           | solids 1, shells 1, faces / edges / vertices equal `StepStats`                                                                       | Healed or dropped topology                      |
| B4  | Tolerance growth | Max vertex and edge tolerance parsed from `toBREP` ≤ 2 × declared uncertainty, floored at 1e-6 mm                                    | Healed gaps, wrong weights                      |
| B5  | Encoding         | `getNurbsCurveData(edge)`: degree, rational flag, knots, multiplicities, weights equal ours                                          | Knot / weight encoding                          |
| B6  | Encoding         | `pointOnSurface` at sampled (u, v) equals our `surfacePoint` within 1e-6 mm                                                          | Surface encoding, parameterisation              |
| B7  | Same integrator  | `getVolume(Path B) = getVolume(Path A)` to 1e-9 relative                                                                             | Encoding fidelity, independent of GProp's error |
| B8  | Accuracy         | Our exact volume vs OCCT's mesh volume within its chord bound (≤ 5e-4 relative at 0.01 mm deflection); vs `getVolume` within 1% only | Gross geometry errors                           |

If a future OCCT reparameterises a B-spline face, B6 falls back to closest-point
distance.

**Path A — unhealed model validity** (test-only `toOcctBrepText` → `fromBREP`):
assert `isValid`; record `getVolume` (for B7) and the mesh volume. This is the only
OCCT check that sees orientation errors, and it tests `checkBrep` independently.
Path A lands after Path B is green (about two days for the BREP text writer).

**Mutation suite.** The STEP mutations of §15.2 are written with `writeStepUnchecked`.
The test pins OCCT's current verdict (orientation mutations pass B2; gap and weight
mutations fail B4) so an upstream change is noticed, and asserts that
`readStepSubset` + `checkBrep` rejects every one. Native BREP mutations must fail
Path A.

**Corpus** (each written in mm and in cm):

| Id  | Solid                                                                                                                                                            | Exercises                                                   | Exact volume |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------ |
| V1  | Box from degree-1 B-spline faces                                                                                                                                 | Tooling smoke test; B4's first deliverable                  | `abc`        |
| V2  | Cylinder: rational periodic band with a `SEAM_CURVE`, two trimmed planar caps with rational circle pcurves; with and without pcurves                             | Rational, seam, trims                                       | `πr²h`       |
| V3  | Torus: one doubly periodic face, two seams, one vertex                                                                                                           | Double periodicity                                          | `2π²Rr²`     |
| V4  | Spherical zone (±60°) and two trimmed planar caps                                                                                                                | Rational, seam, trims, no poles                             | zone formula |
| —   | Polynomial prism; lens (two trimmed polynomial faces, rational pcurves); plate with a hole (`FACE_BOUND`); mirrored and rotated copies                           | Exact polynomial volumes, holes, `det < 0` transforms       | closed forms |
| V5  | Elliptic puck: rational elliptic band, planar bottom, **trimmed bicubic deck with a fitted pcurve** (integration, built; flat and fitted variants, both `πab·h`) | The board's three-patch topology; honest uncertainty        | `πab·h`      |
| V6  | Full sphere with poles                                                                                                                                           | Stretch: documents OCCT's handling of degenerate pole edges | `4/3 πr³`    |

**Harness.** `src/**/*.occt.test.ts`, run by `vitest.occt.config.ts` (single fork,
`testTimeout: 60_000`); one kernel per file, freed with `releaseSince(checkpoint())`;
init ≈ 0.13–0.2 s, small solids import in 0.01–0.2 s. STEP files go to
`packages/geom/.occt-corpus/` and CI uploads them. The protocol itself (Path B, Path A
with B7, the orientation negative controls of §15.6, the mesh-volume oracle and their named
thresholds) is the test-only subpath `@openshaper/geom/testing/occt`
(`src/testing/occt/index.ts`, extracted in board2 step S4 so board2's `*.occt.test.ts` runs
it on whole boards): the one non-test geom file that imports `occt-wasm`, reachable from no
other entry and imported by `*.occt.test.ts` files only (`occt-isolation.test.ts`). Its
runners measure and the tests assert; `step.occt.test.ts`'s three orientation tests per
solid became one (same assertions), so geom's `test:occt` is 85 tests.

### 15.4 Fallback

1. Stay on the verified 5.3.5 pin; bump deliberately after re-running this protocol.
2. **pythonocc-core** (conda-forge, native OCCT, LGPL) in a separate CI job running the
   same protocol in Python, with per-sub-shape `BRepCheck_Analyzer` statuses,
   `ShapeAnalysis_ShapeTolerance`, and `BRepGProp` with an epsilon (adaptive).
3. Local diagnosis with headless FreeCAD: `Part.read(f).check(True)`.
4. Always on regardless: `checkBrep`, `readStepSubset`, the arity table and the
   bitwise round trip.
5. Never vendor the WASM into git. Worth upstreaming: exposing GProp's epsilon.

### 15.5 Results (B4, 2026-10-15, `occt-wasm` 5.3.5 on Node 22.22)

The WASM runs here without workaround (init 0.14 s; a corpus solid imports in 5 to 180 ms),
so the validator is real, not the stopgap of §15.4: `pnpm --filter @openshaper/geom
test:occt` is 41 tests (37 at B4, +4 for V5 at integration), all passing, in about 22 s.

**What runs** (`src/step/step.occt.test.ts`). For each of twelve corpus solids (V1 box and
trimmed box, V2 cylinder, V3 torus, V4 zone and split zone, a plate with a cylindrical hole
and its mirror, a mirrored cylinder and zone, a rotated cylinder and trimmed box) written with the file unit mm and again with cm: B1 type,
B2 `isValid`, B3 counts (1 solid, 1 shell, faces / edges / vertices = `StepStats`), B4 tolerance
growth (the largest `Ve` / `Ed` tolerance in OCCT's BREP text is at most twice the declared
uncertainty, itself at least `Tolerances.point` = 1e-5 mm), B5 edge curves (each of ours equals
an OCCT edge parameter by parameter at 9 samples, 1e-6 mm), B6 surfaces (each OCCT face equals one
of ours at a 5 × 5 grid over its `uvBounds`, 1e-6 mm), B8 volume, plus `containsPoint` inside
and outside probes. Writer options are exercised on box, cylinder and split zone
(`trimmedOnly` pcurves, inch file unit, 9 digits) with B1, B2, B3 (counts) and B4 (tolerance
growth against the uncertainty declared for _that_ write, converted from its file unit; with
`precision` it is the one measured on the rounded text, with `trimmedOnly` OCCT computes
the missing pcurves itself) as well as the volume bound. Four mutations of a good file are
pinned; each must be refused by our own pipeline for the stated reason (the subset reader's
structural validation or `checkBrep`), not by a lexical error, and a mutated file is built
with the writer's own REAL formatter so it is well formed.

**The task's "sphere from rational patches" is the zone.** A closed pole-free sphere needs
either the six-patch rational biquartic cube-sphere (Cobb) or collapsed pole edges. The
first is a derivation of its own and the second is `step-unsupported` in the writer (§14:
no collapsed edges), so a full `sphereSolid` is not built and the sphere case of the brief is
served by `sphericalZoneSolid` (V4, `|z| ≤ r sin φ`): its curved face is a patch of the sphere
of radius `r`, written as rational quadratic patches, closed by planar caps, and with
`split: true` as two patches. What remains unexercised is the pole-free closed sphere
itself (V6, with the poles, waits for its milestone). **B7** and Path A (`toOcctBrepText`, the unhealed native BREP) were **not built** at B4 (they followed in Phase 2 step G1, §15.6): B7
compares two OCCT volumes of one solid through different paths; the mesh-volume oracle
below carries the accuracy claim in the meantime. V6 (poles) waits for its milestone (V5
was built at integration, see its paragraph below); the polynomial prism and lens of the corpus table are not
built (the box covers the polynomial case). The plate with a hole (`FACE_BOUND` loops on two
planar faces, the hole wall a seamed cylinder with `sameSense = false`) is built and passes
every OCCT check, in the file and mirrored.

**V5, the elliptic puck (integration, 2026-10-21).** `ellipticPuckSolid(3, 2, 1)` (cm) in
two variants, both written in mm and in cm and passing B1 to B8 like the rest: the flat deck
(exact rational pcurve on the planar top) and the **fitted bicubic deck**, `z = h + 0.1 x` as
a bicubic Bézier patch with a deliberately non-uniform parameterisation whose trim is
`projectCurveToSurface`'s fit of the exact top ellipse (default `fit`). The fitted solid's
edge gap is real: `checkBrep` measures 3.6e-4 mm, the writer declares 2 × that
(7.2e-4 mm, against the 1e-5 mm floor of the exact one), and OCCT's own tolerance growth
(B4) lands at 3.4e-4 mm: the same number from an independent measurement, inside the
declared uncertainty. Volume: OCCT `getVolume` is +0.79 % (flat) and +0.16 % (fitted) off
the closed form, its mesh volume −0.008 % and −0.006 % (0.01 mm deflection), and our
`massProperties` is exact to 2e-16 (flat) and 2.2e-9 (volume) / 7.4e-9 (area) for the
fitted one, where the fit's gap, not the quadrature, is the error (bounded by
`gap · perimeter · reach / 3`, tested in `brep/puck.test.ts`).

**Measured** (model cm, file mm, exact volume = closed form):

| solid      | `getVolume` vs exact | OCCT mesh volume vs exact (0.01 mm deflection) | our `massProperties` |
| ---------- | -------------------- | ---------------------------------------------- | -------------------- |
| box        | 0.000 %              | 0.0000 %                                       | exact to 1e-13       |
| cylinder   | +0.792 %             | −0.0074 %                                      | 1e-9 (31 ms)         |
| zone       | +0.823 %             | −0.0483 %                                      | 1e-9 (0.5 s)         |
| split zone | +0.555 %             | −0.0418 %                                      | 1e-9 (0.4 s)         |
| torus      | +0.194 %             | −0.0257 %                                      | 1e-9 (0.17 s)        |

So §15.2's finding stands on the rational solids: GProp's default volume is 0.2 to 0.8 %
off, and the mesh volume is the usable oracle. Its bound in the test is `curved area ×
deflection` plus the Float32 rounding of the returned positions (`2⁻²³` of the extent over the
area): every point of an inscribed mesh is within the deflection of the surface, and planar
faces mesh exactly. The measured errors are well inside it.

**Observed behaviour worth knowing.**

- Every corpus solid imports as **one valid solid at the tolerance 1e-7 mm** (OCCT's
  floor), including the doubly periodic torus (one face, two seams, one vertex), the
  seamed bands with `u_closed`, and the mirrored copies with opposite `same_sense`.
- OCCT converts a closed clamped circle edge into a **periodic** B-spline (knots
  0, ¼, ½, ¾, 1, multiplicity 2) on the same parameter range `[0, 1]` and the same
  points; encodings are therefore compared by evaluation (B5), not by knot lists.
- `uvBounds` is the face's _trimmed_ extent (a cap trimmed by a circle of radius 1.5 on a
  plane with domain ±3 reports ±1.5), and parameters are not unit-scaled by the importer
  (lengths are: cm model → mm file), which is what the writer relies on.
- The mutation verdicts of §15.2 reproduce: a flipped `same_sense` or a flipped
  `ORIENTED_EDGE` imports as a valid solid with the same volume (the writer's gate and
  `readStepSubset` + `checkBrep` reject both), a vertex moved 0.5 mm off its edges and a
  rational weight changed from 0.7071 to 0.6 import valid but with the shape tolerance grown past
  the declared uncertainty (B4 sees them). Each assertion is pinned, so an `occt-wasm`
  change shows as a failing test.
- `getVolume` aside, nothing needed a workaround, and no file was rejected. The OCCT
  mutations are text edits of a good file (`writeStepUnchecked` writes the catalogue's
  Brep-level mutations in `step.test.ts`, where `readStepSubset` + `checkBrep` must reject
  each file).

---

### 15.6 Path A and B7 (Phase 2 step G1, 2026-10-21)

**Why.** OCCT's STEP reader repairs a flipped `ADVANCED_FACE` sense and a flipped
`ORIENTED_EDGE` silently (§15.2), so B2 and the volume could not see an orientation error;
only our own subset reader and `checkBrep` did. Path A gives orientation an independent judge.

**The writer** (`testing/occt-brep.ts`, test-only, exported from `./testing`):
`toOcctBrepText(b, { unit?, modelUnit?, tol? })` returns `{ text, tolerance }`, OCCT's native
"CASCADE Topology V3" text for `fromBREP` (`BRepTools::Read`, no healing). B-spline curves
(type 7) and surfaces (type 9, periodic ones through `clampSurface` as in `writeStep`), one
surface per face, pcurves per use (representation 2) or as a seam pair (representation 3:
the first for the use that runs forward in the surface-oriented wire). A face's wires are
its loops in surface orientation (reversed when `sameSense` is false) and the face enters
the shell `+` or `-` by `sameSense`, so composing the two gives each edge its face-orientation
direction. Every shape carries the uncertainty `writeStep` declares (`declaredUncertainty`,
now shared with the STEP writer). It runs `checkBrep` first and refuses an invalid B-rep;
`toOcctBrepTextUnchecked(b, { tolerance? })` writes anything, for negative controls. The
record layout copies what `toBREP` emits for our own STEP imports.

**What runs** (`step.occt.test.ts`, now 77 tests, about 50 s). The corpus gained a
board-sized three-face solid: the V5 puck at 180 × 54 × 6 cm (`ellipticPuckSolid(90, 27, 6)`)
with the fitted bicubic deck tilted 0.04 along x (not symmetric front to back; the edge gap
is a real fit residual, 6.5e-5 cm), plus its rotated and mirrored copies; all three pass
Path B (B1 to B8, mm and cm) like the rest.

- **Path A**, every corpus solid: one solid, `isValid` with nothing healed, counts equal to
  ours, every tolerance exactly the one written, B5 and B6 (edges and surfaces equal ours
  parameter by parameter), inside/outside probes, `getVolume > 0` and within 1 %, and the
  mesh-volume bound of B8.
- **B7**: GProp's volume of the Path A shape against GProp's volume of our STEP file read
  in mm and in cm, to 1e-9 relative (the design's bound). Measured: equal to the last bit
  on every solid, the boards included (GProp's own error, −0.48 % on the board, cancels).
- **Negative controls** on the board, the mirrored board, the plate with a hole and the
  torus. Each face flipped in the shell and each edge use of the first wire flipped are
  refused, by route (pinned after the G2 review, since a flip can also make GProp's volume
  negative and a sign test alone would not show `BRepCheck` ran): `isValid` false for every
  face of a multi-face shell; the torus's single face flipped is the whole shell inside
  out, a valid solid of negative volume. The solid turned inside out (`flipBrep`) is a pinned case: `BRepCheck` accepts a
  coherent inside-out shell, and only `getVolume`'s sign (exactly `−V`) refuses it, while
  the STEP reader re-orients it outward. Every `MUTATIONS` entry that `checkBrep` refuses
  (except the genus declaration, which OCCT has no notion of) is refused by Path A too,
  every one by `isValid` (pinned; none relies on the sign): the two checks agree
  independently. On the board, the STEP mutations side by side: the
  flipped face sense imports valid at the same volume (only Path A sees it); the flipped
  `ORIENTED_EDGE` on the band's closed bottom edge imports **valid with a volume 46 % off**
  (`isValid` misses it; B7 against Path A would not).
- **Test can fail** (checked by hand, then reverted): writing every loop as given instead
  of in surface orientation fails all fifteen Path A solids with a reversed face and
  eight of the negative-control tests; swapping a seam's two pcurves fails every seamed
  solid.
- A unit suite (`testing/occt-brep.test.ts`, in `pnpm test`) pins the structure without
  OCCT: section counts, shell signs, the reversed wire of a reversed face, the declared
  tolerance equal to `writeStep`'s, unit scaling, determinism, the gate.

### 15.7 V5b, the curved puck (Phase 2 step G2, 2026-10-21)

**Why.** V5's deck is a tilted plane, so its volume `π a b h` stayed exact while only the
pcurve was a real fit: the hardest Phase 2 geometry (curved trimmed deck and bottom, a
skinned band, high degree, interior knots) had no independent oracle. V5b
(`testing/curved-puck.ts`, exported from `./testing`) is the board's three-face topology
with every face curved:

- **Deck** `z = D(x, y)`, a quadratic with slope, rocker and crown, as a degree **6 × 4**
  B-spline with interior knots in both directions (3 and 2, non-uniform) and a non-affine
  parameterisation (`x` cubic in `u`, `y` quadratic in `v`), fitted by
  `approximateSurface` from an over-determined grid. **Bottom** `z = B(x, y)` (rocker, a
  rise towards +x, a curve across) as a bicubic with interior knots, the same way. The
  data lie in the spline spaces, so the fits reproduce `D` and `B` to the solve's
  rounding (3.5e-12 cm on the degree-6 deck, measured densely).
- **Band**: `skinCurves` (cubic across, one interior knot) through five closed sections
  over the plan ellipse, each an **exact** rational quartic (the 9-point circle with a
  quadratic height over the common denominator `W²`, built by the Bernstein product
  rule) scaled by `ρ(s) = 1 + 4 · bulge · s(1 − s)` at height `(1 − s) B + s D`. The
  skin's `v` parameters are the blends `s` themselves (G2 review): its homogeneous
  control points are then quadratic (`ρ`) or linear (height) in `s`, inside the cubic
  spline space, so the whole band, not only its boundary, is its definition
  `P(θ, s) = (ρ a cos θ, ρ b sin θ, (1 − s) B + s D)` with `v = s` (checked to 2.3 ε ×
  scale; the default centripetal skin is 0.09 cm off it inside). With `periodicBand` the
  sections are periodic quartics and the band is periodic in `u` (the board's rail-band
  layout, board2 decision 7).
- **Trims**: the deck's and the bottom's pcurves are both `projectCurveToSurface` fits of
  the exact edge sections (73 control points each); the band's are iso-lines, its seam an
  iso-curve edge.

**The oracle** (`curvedPuckOracle`, from the spec alone: no NURBS evaluation, no trims,
nothing of `integrate.ts`): by the divergence theorem every quantity is a flux through the
boundary; over the deck and the bottom (graphs over the exact ellipse) the fluxes are
polynomials, integrated in polar coordinates by Gauss–Legendre in the radius and the
trapezoid rule in the angle (both exact for those degrees), with the volume terms also in
closed form; over the band, through its definition `P(θ, s)` with analytic derivatives,
by the trapezoid rule in `θ` and Gauss–Legendre in `s` (exact for the polynomial fluxes;
spectral for the area). Its only link to the code under test is the construction check
that the skinned band is `P`, by point evaluation (pinned against OCCT, B6).
**Correction (G2 review):** the first version integrated the band over the skinned
surface with `surfaceDerivatives`, the evaluator `integrate.ts` uses, so the band's share
(about 11 % of the area, its fluxes and moments) agreed by construction; the definition
replaced it, and the agreement below is unchanged. The oracle is itself checked against
closed forms on a planar deck and bottom with no bulge: `π a b h`, the graph areas, and
the band's area `h ×` the ellipse's perimeter (Gauss–Kummer AGM), to 1e-13; that check's
spec had the deck below the bottom near `x = −a` (`D − B = 4 + 0.15 x`), harmless for
the signed volume but not for an area, and now has `D − B ≥ 1`. The board-size V5b
(180 × 54 cm, 7 cm thick at the centre): volume 43,594.43 cm³, area 17,211.84 cm².

**What runs.** `brep/curved-puck.test.ts` (in `pnpm test`): construction (degrees,
knots; sections, deck, bottom and the whole band reproduce their definitions at seeded
random parameters, with a centripetal skin as the band check's negative control), honest gaps (4.2e-5 cm bottom, 6.5e-5 cm deck; independent samples
within 5 %), `massProperties` against the oracle within the gap's leak (`g · L · R / 3`
for the volume, `L` a bound of the fitted edges' length from the spec, `R` the control
box's diagonal) for the board, the periodic band, a twisted shape with an 8 % bulge and
the planar case, convergence in `tol.fit`, a rigid motion, STEP declaration and round
trip, and the watertight mesh. Measured: `massProperties` is within **2.5e-10** of the
oracle's volume and area (the bound allows 2.4e-5), the centroid within 1e-7 cm (its
reported `centroidError`, 5e-6 cm, is the integrators' loose bound); the
volume error falls faster than the gap (1e-3 → 1e-5 cm fit: 9.9e-4 → 2.2e-7 cm³).
`step.occt.test.ts`: V5b, V5b with a periodic band and the mirrored V5b join the corpus
(Path B B1–B8 in mm and cm, Path A, B7, all passing; the mesh oracle at 0.03 mm, since
0.01 mm meshes the band into 391k triangles) and the orientation negative controls.
`step/curved-puck.occt.test.ts` adds the checks below; `test:occt` is now 97 tests
(77 at G1), about 144 s, of which V5b's meshes and mass properties take about 90 s.
It adds:

- **The pcurve fit, judged by OCCT.** `BRepCheck` checks each edge's same-parameter
  deviation at 23 equally spaced parameters (`BRepLib_ValidateEdge`) with its own
  evaluators. Written unhealed (Path A) with the tolerance 1e-6 relative below our own
  23-point maximum it is invalid, 1e-6 above it valid, at fits of 1e-3, 1e-4 and 1e-5 cm:
  OCCT's evaluation of our pcurves on the degree-6 and bicubic surfaces agrees with ours
  to that. The STEP healer sets the same tolerance itself (3.9224e-4 mm against our
  3.9224e-4 mm at the default fit, with OCCT's 1e-5 margin). Our own `checkBrep` gap is
  the dense maximum (6.5e-4 mm), so OCCT's 23 samples see 60 % of it here, which is why
  the declared uncertainty (twice the dense gap) is the right side to err on.
- **Volume**: OCCT's triangulation of the Path A shape against the oracle, −8.8e-4 at
  0.1 mm and −2.6e-4 at 0.03 mm (first order in the deflection, inside `area ×
deflection`); GProp's `getVolume` +0.11 %.
- **Area**: GProp per face against the oracle's faces (+2.5e-4 band, +2.9e-5 bottom,
  +2.8e-5 deck), and OCCT's triangulation area −9.4e-5 → −3.1e-5 (re-measured on the band as its definition, G2 review; the other OCCT numbers did not move at these digits).

**Bugs found.** One, in geom: `massProperties` **hung** on the planar no-bulge variant
(the oracle's own check): the skinned vertical band's z-moment integrand is rounding
noise, and nested adaptive quadrature cannot meet a relative target on noise (§11.3).
Fixed with the absolute targets of §11.3 (`absTol` on `integrate1d` and
`integrateTrimmed`); regression tests in `quadrature.test.ts` and `integrate.test.ts` fail
(rather than hang) without it. Nothing else broke: B-rep construction, `checkBrep`,
`writeStep` (incl. clamping the periodic band), `readStepSubset`, `toOcctBrepText`,
`tessellateBrep` and OCCT all took the curved faces as they are. Observed, not a bug: the
reported volume `errorEstimate` grows as the fit tightens (1.3e-4 → 4.4e-3 cm³ for fits
1e-3 → 1e-6 cm) while the real error falls to 1e-8 cm³: the Green estimate sums an inner
estimate times the trims' total v-variation, which grows with the pcurve's control points.
It is a bound, honest and loose.

**P22 on V5b** (§17, row P22b): **1,750 ms** (target 50 ms; the V5 board P22 is 220 ms in
the same run). One pass costs 70–120 ms on the deck (area), 130 ms (volume) and 250 ms per
moment: the deck's exact rules for a degree-6 × 4 surface promise bidegree 23 × 15 for the
moments, so Green's theorem takes 12 inner points per u-span at each of 60 points per piece
of a 73-control-point pcurve split at every knot line. The tier-2 options of §17 apply with
more force: one multi-integrand pass per face (the five passes share their trim samples),
and lower degree for the board's deck (board2 decides the height-field degree; bicubic
would cut the moment rule from 60 to 36 outer points).

## 16. Oracle catalogue

Every public function has an oracle better than "it ran". `ε` = `Number.EPSILON`
(2.2e-16); "scale" = the bounding-box diagonal of the control net; "rel" = relative.
Each tolerance states why it is that size. Whether a check can fail is verified by hand,
not by tooling: manual mutation spot checks (break the code, watch the test fail, restore)
are recorded in the step reports, and no mutation-testing tool is run, so "every file has
a check that fails when the code is broken" is a practice, not an enforced property. Randomised tests use the
seeded `mulberry32` and print the failing seed. Cross-cutting tests: public-API list
(`index.test.ts`), no tolerance literals, immutability (checksum of every input before
and after every public operation), finiteness of every output, `*Into` kernels equal
their wrappers bit for bit.

| Module                | Oracle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Tolerance and why                                                                                                                                                                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | --- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `basis`               | P&T Ex. 2.3 (`U = {0,0,0,1,2,3,4,4,5,5,5}`, p = 2, u = 5/2 → 1/8, 6/8, 1/8) and Ex. 2.4 derivatives; Bézier knots give Bernstein polynomials in closed form; A2.4 vs A2.2                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `4(p+1)ε` absolute: A2.2 sums p + 1 terms of O(1) relative error. Book examples exact in binary fractions: bitwise.                                                                                                                                     |
| `basis` (properties)  | Partition of unity, non-negativity, derivative sums 0; `findSpan` vs linear scan incl. `u = b` and every multiplicity, both sides                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `4(p+1)ε`; spans exact.                                                                                                                                                                                                                                 |
| `book/curve`, `curve` | Bézier vs closed-form Bernstein sum and its exact derivatives; rational circle (A7.1, 9-point and periodic 8-point): `\|C(t) − c\| = r`; ellipse as affine image; affine invariance                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Radius `64 ε r`: ~10 flops and one division per coordinate; a wrong weight errs ≥ 1e-3 r. Bernstein `64 ε · scale · p!` for derivatives.                                                                                                                |
| `curve` (derivatives) | Central differences with Richardson extrapolation inside spans; one-sided derivatives at C⁰ knots equal the split halves' end derivatives; multi-span rational: A7.1 arcs of 1–4 segments against the half-angle closed form to C‴, both sides of every knot                                                                                                                                                                                                                                                                                                                                                                                 | 1e-8 rel for C′, C″ and C‴ (truncation ~h⁴ ≈ 1e-12, cancellation ~ε/h² ≈ 2e-10 at h = 2⁻¹⁰ of the span), relative to the local `max(\|C⁽ᵏ⁾(t)\|, \|C⁽ᵏ⁻¹⁾(t)\|/span)`; one-sided: `1e-13 · scale`; closed form: `64 ε · M · ρ^(k+1) · p!/(p−k)! / h^k`. |
| `curve-measure`       | Circle curvature `1/r`, length `2πr`; parabola curvature `2/(1+4x²)^{3/2}`, length `x√(1+4x²)/2 + asinh(2x)/4`; ellipse curvature; `paramAtLength(lengthAtParam(t)) = t`                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Curvature `1e-12` rel (two derivative evaluations, one division); length `10 · quadRel` rel (GK estimate is not a bound: 10× margin); inverse `paramRel`.                                                                                               |
| `curve-ops`           | Shape invariance under insert, refine, elevate, split, reverse∘reverse, reparameterise, `toClamped`, Bézier decomposition, at 1,000 params and every knot; counts `m = n + p + 1`; P&T Ex. 5.1 (insertion) fixtures; eq. 5.36 Bézier elevation closed form; `makeCompatible` keeps shapes; periodic middle-period consistency                                                                                                                                                                                                                                                                                                                | `1e-13 · scale`: each op is convex combinations (~ε per step) chained ≤ 100 times; book fixtures bitwise where exact in binary.                                                                                                                         |
| `surface`             | Rational sphere (A8.1): radius `r`; torus: points on the torus; cylinder; plane; `z = xy` bilinear; cone from a revolved line; Bézier patches vs the closed-form Bernstein double sum with the quotient rule written out (to second order); linear precision (Greville nets reproduce `(u, v, uv)` on random knots); vs A2.4 summed over the net; partials vs Richardson differences; one-sided partials at a C⁰ knot line vs the Bézier halves; invariance under A5.1 per row/column; iso-curve equals the surface at the fixed parameter; boundary curve equals the net row                                                                | `64 ε r` for radii; Bézier `64 ε · M · ρ^(k+l+1) · (2p)^k (2q)^l`; iso (`u` fixed) bitwise, (`v` fixed) and boundary `1e-14 · scale` (same arithmetic re-associated); FD `1e-8` of the local scale; insertion `1e-13 · scale`.                          |
| `surface-measure`     | Sphere `k₁ = k₂ = −1/r`, `K = 1/r²`; torus `k = −1/r` and `−cos v/(R + r cos v)`, `K = cos v/(r(R + r cos v))`, directions along meridian and parallel; cylinder `(0, −1/r)`, zero direction along the axis; plane 0; `z = xy`: every form coefficient, `K = −1/(1+x²+y²)²`; paraboloid, saddle and elliptic paraboloid (graph formulas); Weingarten `L = −Su·n_u` … vs differences of the normal; Euler's theorem; `limitNormal` at sphere poles = ±axis                                                                                                                                                                                    | `1e-12` rel: second derivatives of rational patches lose ~3 digits to the quotient rule. Normals `1e-13`; directions `1e-10` (eigenvector error ~ rounding/gap); FD `1e-8` of the local scale, step resolving `κ·                                       | Su   | `.  |
| `plan`                | `evalSurfacePlan` = `surfaceEvalInto` bitwise; dirty update after random edits = full re-evaluation bitwise; touched set = brute-force support; `planMatches` false after insertion                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Exact: same arithmetic in the same order.                                                                                                                                                                                                               |
| `quadrature`          | GL nodes vs Abramowitz–Stegun tables; exact on monomials to degree `2n − 1`; adaptive vs closed forms (∫ rational, ∫ √, ∫ with a kink at a break)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Nodes `4ε`; monomials `4nε` rel; adaptive `10 · quadRel` rel.                                                                                                                                                                                           |
| `primitives`          | Exactness above; `conicArc` ρ = 0.5 is a parabola; ρ vs eccentricity; `revolve` of a line is a cone with the right half-angle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `64 ε · scale`.                                                                                                                                                                                                                                         |
| `fit`                 | Interpolation passes through the data; **polynomial reproduction** (data from a degree-≤ p polynomial gives that polynomial); end derivatives exact; periodic interpolation C^(p−1) at the seam; LSQ optimality (normal-equation residual) and agreement with dense QR; constraints exact; **convergence** of error ∝ h^(p+1) fitting sin and circle data                                                                                                                                                                                                                                                                                    | Data `1e-12 · scale` (collocation condition ~10–100); reproduction `1e-10 · scale` (normal equations square it); constraints `constraint`; convergence slope within ±0.3 of p + 1.                                                                      |
| `solver`              | **Holladay:** knots at the data sites, `bend` only on shape ⇒ the natural cubic spline (reference path); planar data ⇒ plane with zero energy; DOF rules bitwise (`===`) where §10.3 says so; `offsetFrom` neighbours keep the apex normal within `angle`; target = current ⇒ x unchanged; range-space vs `solveFairReference`; KKT stationarity; rigid-motion equivariance; mirror-symmetric input ⇒ symmetric output; separable and coupled paths agree; dependent and inconsistent rows reported with the right indices                                                                                                                   | Range-space vs reference `1e-9` rel (Schur path error ~cond·ε ≈ 2e-10 at cond 10⁶ after scaling); residual `constraint`; bitwise where stated.                                                                                                          |
| `project`             | Points built as `S(u*, v*) + d·n` with `\|d\| < 1/κ_max` on sphere, cylinder, torus project to `(u*, v*)` at distance `\|d\|`; circle: radial foot; random points vs dense sampling + Newton brute force; `converged` honest                                                                                                                                                                                                                                                                                                                                                                                                                 | Parameter `1e-12` rel of the domain; distance `point`; brute force agreement `1e-9 · scale`.                                                                                                                                                            |
| `curve-on-surface`    | `v = const` on a cylinder is an exact circle; chain-rule derivatives vs finite differences; `isoLinePcurve` exact; fitted pcurve and 3D edge: reported `maxDeviation` / `maxError` honest against 4× denser sampling                                                                                                                                                                                                                                                                                                                                                                                                                         | Exact cases `64 ε · scale`; FD `1e-8` rel; honesty: dense max ≤ reported × 1.01 and reported ≤ `fit` when `withinTolerance`.                                                                                                                            |
| `trim`                | Trimmed disc area `πr²`; square with circular hole `a² − πr²`; rejects CW outer (re-oriented with warning), self-intersection, open loops, holes outside; `classifyUV` vs winding number                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Areas `10 · quadRel` rel (rational pcurves) or `1e-13` rel (polynomial: exact rule); classification exact (exact predicates).                                                                                                                           |
| `predicates`          | Exact BigInt determinant sign on random, 1-ulp-perturbed, cocircular and large-offset inputs; fixed CCW triples give > 0                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Exact sign.                                                                                                                                                                                                                                             |
| `cdt`                 | Every constraint present; every triangle strictly CCW; local Delaunay on unconstrained edges (exact incircle); symmetric half-edges; Euler `T = 2V − B − 2 + 2H`; area sum = shoelace; differential vs `delaunator` (general position: same triangle sets) and `constrainautor` (unique CDT: same edge sets) on 10⁴ seeded cases; adversarial: points on segments, collinear chains, 1-ulp near-duplicates, cocircular grids, slivers                                                                                                                                                                                                        | Exact; area `1e-12` rel (summation).                                                                                                                                                                                                                    |
| `tessellate`          | Chord error ≤ `chordTol` at centroids and edge midpoints (by projection); shared edge vertices bitwise identical across faces; Euler characteristic 2 (lens, cylinder) and 0 (torus); mesh volume converges at O(h²)                                                                                                                                                                                                                                                                                                                                                                                                                         | Chord as stated; watertight exact; convergence ratio 3.5–4.5 per halving.                                                                                                                                                                               |
| `integrate`, `mass`   | Polynomial prism (exact rational volume), lens `πabh`, sphere `4/3 πr³`, torus `2π²Rr²`, cylinder with trimmed caps `πr²h`, plate with hole `(4L² − πr²)t`, spherical cap area `2πrh`; polynomial volume unchanged from n to n + 5 GL points; translation by 100 cm leaves volume unchanged; flipped orientation negates it; G2: a noise integrand converges on `absTol`, the volume's error estimate is unchanged by a rotation (target `quadRel · (Σ∫                                                                                                                                                                                      | f                                                                                                                                                                                                                                                       | /3 + | V   | )`, not the box's), the rational corpus keeps its pre-G2 values bit for bit, V5b against a spec-only oracle | Polynomial `1e-12` rel (exact rule, ~10³ summed terms); rational `10 · quadRel` rel; translation `1e-12` rel. |
| `continuity`          | Two planes hinged at θ: angle θ; plane tangent to a cylinder: G1 with mismatch exactly `1/r`; a patch split by knot insertion: zeros; a deliberate gap δ reads δ; lens rail (half-chord `c`, sagitta `h`): outward normals at the tip differ by `π − 4·atan(h/c)` (corrected: the earlier `cos φ = (4h²/a² − 1)/(4h²/a² + 1)` is not that angle, e.g. it gives 90° for two semicircles, which are smooth); a linearly growing gap on a non-uniform edge: arc-length RMS `δ/√3`; RMS convergence vs an adaptive reference; a refined interior maximum; `knotContinuity` on designed C⁰/C¹/C²/G1 joins (G1 with speed ratio ≠ 1 is G1, not C1) | Angles `1e-12` rad; gaps of exact constructions `64 ε · scale` (tighter than `point`; measured ≤ 0.75 ε · scale); mismatch `1e-12` rel (measured ≤ 2e-14).                                                                                              |
| `brep`                | Euler on the corpus; defect-injection catalogue (§13) all detected; `edgeGaps` equal independently sampled deviations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Exact; gaps `1e-12 · scale`.                                                                                                                                                                                                                            |
| `step`                | `readStepSubset(writeStep(b))` bitwise equals `b`; byte-identical output for the same timestamp; Part 21 lexical rules (reals contain `.`; strings escaped); no dangling or unused ids; complex sub-entity order; arity table; **OCCT protocol (§15) on the corpus**                                                                                                                                                                                                                                                                                                                                                                         | Bitwise; OCCT checks as in §15.3.                                                                                                                                                                                                                       |

---

## 17. Benchmark targets

`packages/geom/src/*.bench.ts`, run by `pnpm --filter @openshaper/geom bench` (not part
of `pnpm test`), printing their own table as `packages/store/src/perf.bench.ts` does.
Numbers, with machine details, go into the Phase 1 report and the branch's
`QUALITY_REPORT.md`. A missed target is reported, not failed. Regressions are guarded separately by
`bench:check` (below).

**Regression guard (`bench:check`).** `pnpm --filter @openshaper/geom bench:check` runs
the benchmarks and compares each row's mean latency with `packages/geom/bench-baseline.json`;
a row more than 2× slower (`--factor N` to change), a row missing from the run and a row
missing from the baseline all fail. Faster rows never fail. `bench:check -- --update`
rewrites the baseline (do this deliberately, on a quiet machine, after an intended change,
and say why in the commit). The baseline was recorded on the session's cloud container
(linux x64, Node 22.22.0, 2026-10-21), the same class of machine as the §17 numbers, not
on the reference desktop; compare only on comparable hardware and re-record it when the
reference-desktop re-measurement happens. It is not in the blocking CI job (shared-runner
variance is high); `.github/workflows/bench.yml` runs it on demand (`workflow_dispatch`,
non-blocking). The benchmark file writes the means to the file named by `GEOM_BENCH_JSONL`
when that variable is set; nothing else changes about `bench`.

| #   | Benchmark                                                       | Size                                                | Target (desktop Node 22)               | Grounding                          |
| --- | --------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------- | ---------------------------------- |
| P1  | `curvePoint`, cubic polynomial                                  | 50 control points                                   | ≥ 10 M/s                               | B                                  |
| P2  | `curvePoint`, rational circle                                   | —                                                   | ≥ 5 M/s                                | B                                  |
| P3  | `curveEvalBatchInto`, 2nd derivatives, rational cubic           | 10k params                                          | ≤ 1.5 ms                               | A (0.5 ms) vs B (3 M/s): between   |
| P4  | `surfacePoint`, bicubic                                         | 40 × 20                                             | ≥ 2 M/s                                | B                                  |
| P5  | Point + normal + principal curvatures                           | bicubic 40 × 20                                     | ≥ 0.5 M/s                              | B                                  |
| P6  | `planSurfaceSamples`, `nDer = 2`                                | 5k samples, 64 × 8 net                              | ≤ 2 ms                                 | measured 1.64 ms                   |
| P7  | `evalSurfacePlan`: position, normal, k₁/k₂, rational            | 5k                                                  | ≤ 2 ms                                 | measured 1.33 ms                   |
| P8  | `evalSurfacePlanDirty`, one control point                       | 5k (≈ 6% touched)                                   | ≤ 0.15 ms                              | —                                  |
| P9  | `surfaceEvalGridInto` with normals                              | 64 × 64                                             | ≤ 1.5 ms                               | —                                  |
| P10 | Refine a bicubic with 40 u-knots; elevate a curve 3 → 5         | 40 × 20; 100 points                                 | ≤ 2 ms; ≤ 1 ms                         | B                                  |
| P11 | `interpolateCurve`; `interpolateSurface`                        | 200 points; 60 × 30                                 | ≤ 2 ms; ≤ 20 ms                        | B                                  |
| P12 | Thin-plate Gram assembly                                        | 64 × 8 bicubic                                      | ≤ 2 ms                                 | —                                  |
| P13 | `prepareFairSolver`: separable; coupled; coupled, many rows     | 512 cps m = 20; 1,536 DOF m = 20; 1,500 DOF m = 150 | ≤ 3 ms; ≤ 15 ms; ≤ 100 ms              | factor measured 0.32 / 9.9 / 55 ms |
| P14 | `solveFairInto` per move                                        | m = 20; m = 150                                     | ≤ 0.1 ms; ≤ 2 ms                       | O(n·m)                             |
| P15 | `approximateCurve` with constraints and fairness                | 2k points → 80 cps                                  | ≤ 3 ms                                 | —                                  |
| P16 | `approximateSurface` with fairness, 2 correction passes         | 8k points → 64 × 8                                  | ≤ 30 ms                                | —                                  |
| P17 | `projectPointsToSurfaceInto` warm; `closestPointOnSurface` cold | 1k points; bicubic 40 × 20                          | ≤ 2 ms; ≤ 20 µs mean                   | —                                  |
| P18 | `projectCurveToSurface`                                         | 60-span curve, `fit`                                | ≤ 30 ms                                | —                                  |
| P19 | `constrainedDelaunay`                                           | 5k + 400 segments; 20k + 1k                         | ≤ 5 ms; ≤ 40 ms                        | —                                  |
| P20 | `tessellateTrimmedSurface`                                      | ≈ 3k triangles; board-size at 0.005 cm              | ≤ 15 ms; ≤ 100 ms                      | —                                  |
| P21 | `retargetTessellation`, no flip                                 | ≈ 3k triangles                                      | ≤ 0.5 ms                               | —                                  |
| P22 | `massProperties`                                                | 3 trimmed faces, `quadRel`                          | ≤ 50 ms                                | A 20 / B 100                       |
| P23 | `writeStep`                                                     | board-size 3-face B-rep                             | ≤ 100 ms, file size at both precisions | existing writer ≈ 0.5 s incl. fit  |
| P24 | Allocation                                                      | 10k simulated drag frames                           | no GC beyond `cw` copies               | —                                  |

**P17 (B1, same container, `vitest bench`):** warm batch 8.7 ms per 1k points (target
2 ms); cold `closestPointOnSurface` ~300 µs mean (target 20 µs): ~100 µs build the
40 × 20 net's 629 cell boxes on every call, and a point near the surface lies inside
the control boxes of the ~9–16 neighbouring cells, each sampled at 49 points
(separable bases). Tier-2 options if the desktop misses too: a caller-owned prepared
projector (boxes built once per surface), or a coarse first pass of fewer samples per
cell.

**P19–P21 (B2, same container, `vitest bench`):** P19 18.8 ms (5k points + 400
segments, exterior removed; target 5 ms) and 84.6 ms (20k + 1k; target 40 ms); P20
99 ms for a 300 × 60 cm bicubic 40 × 20 deck trimmed by an elliptical outline at
`chordTol` 0.005 cm (3,280 triangles: both P20 sizes; target 15 ms); P21 5.7 ms for
that mesh (target 0.5 ms). As a plain Node script: P19 22.6 ms, P20 80 ms. P20's
profile is evaluation (basis functions and derivatives ~35%, the seed grid's
second-derivative sweep and the refinement's edge-midpoint checks), not the CDT.
P21 re-plans every vertex (`planSurfaceSamples` + `evalSurfacePlan`, P6 + P7 at this
size). Tier-2 options if the desktop misses: a partial re-plan of the boundary
vertices only in `retargetTessellation`; caching edge-midpoint evaluations across
refinement passes.

**First measurements (F2, `src/eval.bench.ts`).** On the session's 4-vCPU cloud
container (Node 22.22; a plain loop runs ~1.4 ns per multiply-add and a small typed
array costs ~1.5 µs to allocate, several times a desktop) every P1–P9 target was
missed, under `vitest bench`: P1 0.31 M/s, P2 0.31 M/s, P3 9.1 ms, P4 0.27 M/s, P5
0.18 M/s, P6 8.5 ms, P7 6.5 ms, P8 0.36 ms (5.5% touched), P9 1.8 ms. The same code
run as a plain Node script: P3 5.1–6.9 ms, P7 4.4 ms, P6 4.7–5.3 ms. P1/P2/P4/P5 call
allocating wrappers, which create a scratch per call: on this machine that allocation
dominates. **Still open:** the numbers above are from a 4-vCPU cloud container; they must be
re-measured on the reference desktop before acting on tier-2 options (§9). That item is
unticked in the plan (`geometry-overhaul.md` §6) and blocks any tier-2 optimisation work.

**A1 (`src/eval.bench.ts`, same container).** P10 met: refining a rational bicubic
40 × 20 with 40 u-knots 0.105 ms (target 2 ms); elevating a rational cubic with 100
control points to degree 5 0.046 ms (target 1 ms).

**A2 (`src/eval.bench.ts`, same container).** P11 met: `interpolateCurve`, 200
points, cubic, centripetal 0.36 ms (target 2 ms); `interpolateSurface`, 60 × 30 grid,
bicubic 1.46 ms (target 20 ms).

**A3 (`src/eval.bench.ts`, same container, under `vitest bench`).** A 64 × 8
bicubic band (512 control points), fairness `bend 1, stretch 0.01`, stiffness 0.01.
P12 thin-plate + membrane Gram, scaled metric 2.49 ms (target 2 ms; 12.5 ms before
the Kronecker terms were formed on the fly and accumulated straight into the tensor
pattern). P13 `prepareFairSolver`: separable, 1,536 DOF, m = 20 13.3 ms (target 3);
coupled (every 8th point slides in a turned frame), 1,536 DOF, m = 20 34.2 ms
(target 15); coupled, 1,500 DOF, m = 150 86.1 ms (target 100, met). P14
`solveFairInto` per move: m = 20 0.30 ms (target 0.1; about half is the report's
stationarity residual, one product with `Hs` and one with `Tᵀ`); m = 150 0.98 ms
(target 2, met). P15 `approximateCurve`, 2k points → 80 control points, three
constraints and fairness 4.45 ms (target 3). P16 `approximateSurface`, 8k points →
64 × 8 with fairness and two correction passes 379 ms (target 30): as a plain Node
script 126 ms, of which the fit without correction is 21 ms and the two
parameter-correction passes (A2's Newton foot points, 16k per pass) the rest; the
fairness term adds about 13 ms. P24: 10,000 simulated drag frames on the coupled
m = 20 solver, 0.29 ms per frame; the only allocation is the frame's report (two
`Float64Array(m)`, two short `Int32Array`). Missed targets are reported (§17); the
first candidates are a shared per-axis factor on the separable path (§6.13 notes)
and a cheaper P16 correction pass.

Rational targets (A3 review; the same band and fairness, P12r / P13r, a few samples
each): the Gram assembly with weights in [0.7, 1.3] takes 1.01 s, and with weights
alternating 50 / 1 by v-row 2.19 s; `prepareFairSolver` measures the same (1.01 s,
2.12 s: the rest of it is within the noise). P12 / P13's 2 ms / 3 ms are missed by
about 500×: the adaptive quadrature (§6.13 notes) costs about 4 ms per span pair; by
operation count most of it is the `K²` Gram products at each of the 256 points a
box's two-direction error test evaluates. Against the order-raising rule it replaced
(measured on a 16 × 8 net) it is as fast on weights in [0.7, 1.3] and [0.95, 1.05],
1.9× slower on weights 1 / 1 + 10⁻⁷ (78 against 41 ms), and 20× faster at 50 / 1
(0.41 against 8.0 s); against a `quadRel = 10⁻¹²` run (6 × 8 nets) it agrees to
7e-13 relative or better. Polynomial targets are unaffected. The first candidates
are an error test on a cheaper proxy (the block diagonals) with the full products
only at accepted boxes, and reusing a box's values across the solver's
pointer-downs, since the weights do not change during an edit.

**Integration (2026-10-21; same container and procedure; `pnpm --filter @openshaper/geom
bench`, 188 to 300 s for the whole file, two runs agreeing to within a few percent, the
second recorded below).** The machine is a 4-vCPU Intel Xeon @ 2.80 GHz cloud container, Node
22.22.0, `vitest bench` (mean of the harness's samples; targets are for the reference
desktop, §9). Every F2, B1 and B2 number above reproduced to within run-to-run noise
(P1 0.34 M/s, P2 0.35 M/s, P3 8.5 ms, P4 0.24 M/s, P5 0.19 M/s, P6 8.0 ms, P7 6.7 ms, P8
0.36 ms, P9 1.8 ms; P17 8.9 ms warm and 0.25 ms per cold point; P19 20 and 84 ms; P20
100 ms; P21 5.6 ms), as did A1 to A3 (P10a 0.089, P10b 0.045, P11a 0.27, P11b 0.91; P12
2.3 ms, P12r 1.26 s, P12r50 2.63 s, P13a 11.6 ms, P13r 1.34 s, P13r50 2.81 s, P13b 33 ms,
P13c 79 ms, P14a 0.27 ms, P14b 0.84 ms, P15 4.3 ms, P16 377 ms, P24 0.28 ms per frame).
Verdicts as before: met P10, P11, P13c, P14b; the rest missed on this machine, not re-tuned
at integration.

The new group (board-size elliptic puck, 300 × 60 × 10 cm, bicubic deck tilted 0.02, whose
deck pcurve is the fit):

| #    | Benchmark                                                               | Measured | Target   |
| ---- | ----------------------------------------------------------------------- | -------- | -------- |
| P18  | `projectCurveToSurface`, 70-span edge on the 40 × 20 deck, default fit  | 23.6 ms  | ≤ 30 ms  |
| P18b | `curveOnSurfaceTo3d`, 63-control-point pcurve on the same deck, default | 21.0 ms  | ≤ 30 ms  |
| P18c | `ellipticPuckSolid` (builds the solid and fits the deck pcurve)         | 46.3 ms  | ≤ 30 ms¹ |
| P22  | `massProperties`, 3 faces                                               | 204 ms   | ≤ 50 ms  |
| P22b | `massProperties`, V5b curved puck (step G2, §15.7)                      | 1,750 ms | ≤ 50 ms  |
| P23  | `writeStep`, `roundTrip` precision (15,122 bytes, 213 entities)         | 57.9 ms  | ≤ 100 ms |
| P23  | `writeStep`, 9 digits (13,498 bytes; re-reads and re-checks the text)   | 119.7 ms | ≤ 100 ms |
| P20b | `tessellateBrep`, chord 0.05 cm                                         | 47.8 ms  | ≤ 100 ms |

¹ P18c has no design target (the build includes one P18 fit and the B-rep check); the 30 ms
is P18's. P18 met only after two changes found by its first measurement, 1,415 ms for an
817-span edge (the first input was an over-resolved fit of a wavy pcurve; the 800 spans
were the input's, so P18 is now a 70-span edge, about the design's 60): crossings of
surface knot lines were located by bisection to `paramRel` with a cold projection per step
(0.37 s of a 0.42 s fit for a 120-span edge), and the crossings that cost nothing
(a cubic surface's C² knot lines) got a fit knot anyway. Both are in §6.15. The declared
STEP uncertainty of this puck is 9.5e-4 mm (twice its 4.75e-5 cm edge gap), the floor
1e-5 mm for the exact variant.

P22 missed 4× (132 ms standalone, 204 ms under the harness): the deck's trimmed
integration is 26 of the 34 ms of one area pass (its 95-span pcurve over a bicubic), and
`massProperties` runs five such passes (area, volume, three moments) that each re-evaluate
the same trim samples. Tier-2 options: one multi-integrand pass per face (evaluate the
trim and the surface once, accumulate five integrands), and a cheaper `quadRel` for the
moments than for the volume. P23's 9-digit miss is the cost of its read-back and re-check.

---

## 18. Build order

Phase 1 can run alongside Phase 0: geom is a new package with no source coupling to
any existing one, and it touches shared files only additively (`eslint.config.mjs`,
`pnpm-lock.yaml`, `NOTICE.md`, the branch's `ci.yml`). Each step lands as its own
commit(s) with its oracles, and leaves `pnpm lint`, `pnpm typecheck` and `pnpm test`
green.

**Step 0 — scaffold (this commit).** Package skeleton, `types.ts`, `index.ts`, public
API test, ESLint layer, lockfile entry, this document.

**Foundation** (both tracks wait for it):

- **F1 Curves.** `tolerance.ts`, `errors.ts`, `array.ts`, `vec.ts`, `quadrature.ts`;
  `book/basis.ts`, `book/curve.ts`, `book/periodic.ts`; `basis.ts`; `curve.ts`;
  `curve-measure.ts` (curvature, arc length); curve primitives (line, polyline,
  circle and arc, periodic circle, conic); the `testing` subpath (`mulberry32`,
  `checksum`, random bases and curves); no-magic-tolerance and immutability tests.
  `book/refine.ts` starts here with A5.1 only, which `clampUnclamped` (§6.3) needs;
  A1 adds the rest.
- **F2 Surfaces.** `book/surface.ts`; `surface.ts` (incl. exact iso and boundary
  curves); `surface-measure.ts`; `plan.ts` (sample plans and dirty evaluation);
  surface primitives (plane, bilinear, Bézier patch, revolve, sphere, torus,
  cylinder, extrude); the `bench` script and P1–P9 (`src/eval.bench.ts`);
  `randomSurface` in `testing`.

**Track A — fitting and solving:**

- **A1 Knot operations.** `book/refine.ts`; `curve-ops.ts`, `surface-ops.ts`
  (insertion, refinement, elevation, split, sub-curve, reverse, reparameterise,
  `toClamped`, Bézier decomposition, periodic unroll/extract); `makeCompatible`;
  `ruled`; P10.
- **A2 Fitting.** `linalg/dense.ts`, `linalg/banded.ts`; `book/fit.ts`; `fit/`
  (parameterisation, knot placement, A9.1 with end derivatives, periodic
  interpolation, A9.4, constrained LSQ for curves and surfaces with adaptive knots
  and parameter correction, `skinCurves`); P11.
- **A3 Solver and fairness.** `linalg/rcm.ts`, `linalg/envelope.ts`; Gram and
  fairness matrices; DOF map; `prepareFairSolver` / `solveFairInto` /
  `fairInfluenceInto`; `solveFairReference` in `testing`; the `fairness` option of the
  A2 fitters; P12–P16, P24.

**Track B — geometry on surfaces and export:**

- **B1 Projection and curves on surfaces.** `project.ts` (curve, surface, batches with
  warm start); `curve-on-surface.ts` evaluation and chain-rule derivatives;
  `isoLinePcurve`; `projectCurveSamplesToSurface` (the fit's input); P17. Pcurve
  **fitting** is not here (see integration and the TODO in §6.15);
  `closestPointOnTrimmed` moves to B2 with trim classification.
- **B2 Trimmed surfaces, CDT and quadrature.** `mesh/predicates.ts` (vendored,
  `NOTICE.md`), `mesh/cdt.ts`, `mesh/refine.ts` (5-day timebox, §12); `trim.ts`;
  `mesh/tessellate.ts` (incl. retarget); `integrate.ts` (Green's theorem, area);
  devDependencies `delaunator` and `@kninnug/constrainautor`; P19–P21.
- **B3 Continuity.** `continuity.ts`.
- **B4 B-rep, STEP and the OCCT validator.** _Done 2026-10-15 apart from what §15.5 lists
  as not built (Path A, B7, V5, V6, prism, lens, plate with a hole)._ `brep/` (make, check, orient, transform,
  mass, watertight mesh); `step/` (writer, schema, subset reader in `testing`);
  analytic solids V1–V4 and the extra corpus in `testing/solids.ts`; devDependency
  `occt-wasm@5.3.5`, `vitest.occt.config.ts`, `test:occt`, the branch's `ci.yml` step;
  Path B, then Path A (`toOcctBrepText`), then the mutation suite; P22, P23. Its first
  deliverable is V1 (box) end to end, to de-risk the tooling early.

**Cross-track dependencies.**

- B2 needs A1's `decomposeBezier` (trim curves split where they cross surface knot
  lines). A1 is the first Track A step, so it is ready before B2 if both tracks start
  together; otherwise B2 starts with polynomial pcurves split by sampling + bisection
  and switches when A1 lands.
- B4 needs A1's `toClamped` (periodic seams in STEP and B-rep edges) and `subCurve`.
- **Fitting 3D edge curves from pcurves needs Track A and lands at integration:**
  `curveOnSurfaceTo3d` (3D edge from a pcurve's image) and `projectCurveToSurface`
  (same-parameter pcurve from a 3D curve) both need A2's LSQ fitting on top of B1's
  projection. Until then Track B builds only solids with exact edges and pcurves
  (iso-lines, rational circles), which V1–V4 are.

**Integration** (after both tracks). _Done 2026-10-21 apart from what is listed as not
done._ Both tracks were merged with merge commits (`exp/geom-a`, then `exp/geom-b`;
Track B's merge conflicted in the public-API pin, the immutability table, the testing entry
point, the benchmark file and this document, and kept both tracks' work). Built:
`projectCurveToSurface`, `curveOnSurfaceTo3d` (`edge-fit.ts`, §6.15); V5 (the elliptic
puck, flat and with a fitted bicubic deck, honest uncertainty flowing into STEP and
confirmed by OCCT's own tolerance growth, §15.5); P18, P22 and P23 and the full benchmark
table recorded (§17); the branch's `ci.yml` runs on pushes to the branch. **Not done:**
skinned and fitted _surfaces_ through the B-rep, STEP and OCCT (the puck's band is a
ruled surface and its deck a bicubic Bézier patch; a `skinCurves` or `approximateSurface`
face is the first thing Phase 2's board needs and is its test, not Phase 1's); V6 (poles),
Path A and B7 of §15, the polynomial prism and lens; every missed benchmark target
(§17) is reported, none tuned. **Deviations from this design**, each with its reason in
the section named: `maxPasses` 8 not 5, a crossing of a surface knot line gets a fit knot
only if the fit would otherwise be smoother than the composition, and crossings are
located to `kinkFraction · fit / speed` not `paramRel` (all §6.15); the V5 deck is a
tilted plane with a non-uniform bicubic parameterisation rather than a curved deck, so
its volume `π a b h` stays an exact oracle while its pcurve is a real fit (§6.21);
`curveSampleProjector` is internal, not in §6.14 (it prepares the surface once per fit).
The Phase 1 report is `docs/design/geometry-overhaul.md` §6 (Phase 1 status) and this
file; no divergences from the classic engine are expected or recorded, since geom has no
classic counterpart.

---

## 19. Exit criteria, consumers, risks

**Exit** (plan §6): every §16 oracle green at its stated tolerance; V1–V5 accepted by
the §15 protocol (V6 documented); §17 numbers recorded; `git diff` against `main`
shows no change under `packages/{kernel,io,units,store,render2d,render3d,export,ui}` and
`apps/`, and their tests and snapshots are unchanged.

**What the API is shaped for:**

| Phase | Needs                                                             | API                                                                                        |
| ----- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 2     | Rail band: periodic u, clamped v, apex row at full v-multiplicity | `makeSurface`, `knotsFromBreaks`, `offsetFrom` keeps the G1 apex                           |
| 2     | Conic rail profiles (D5)                                          | `conicArc`, rational throughout                                                            |
| 2     | Profiles blended along the rail                                   | `makeCompatible`, `skinCurves` (periodic)                                                  |
| 2     | Deck and bottom trimmed by rail rows                              | `projectCurveToSurface`, `makeTrimmedSurface`                                              |
| 2     | Specs; converter                                                  | `massProperties`; `approximateSurface` with fairness and correction                        |
| 3     | Incremental editing and analysis                                  | plans, `principalCurvatures`, `edgeContinuity`, `fairInfluenceInto`, per-point `stiffness` |
| 4     | Exports                                                           | `writeStep`, `tessellateBrep`, arc length and sampling for DXF/PDF                         |
| 5     | Concave tails                                                     | periodic loops with full-multiplicity knots; multi-lobe trim loops                         |
| 6     | Asymmetric boards                                                 | the DOF map without mirror rules                                                           |

**Risks.**

1. Trimmed joins are exact only to the pcurve fit (≈ 1 µm) unless board2 builds deck
   and bottom to contain the rail curve exactly; geom makes the gap explicit
   (`edgeGaps`, STEP uncertainty, continuity profile), and the mesh stays watertight
   (§11.5).
2. OCCT heals silently and its default volume is coarse: the protocol is built round
   both (§15).
3. `occt-wasm` is young with one maintainer: exact pin, protocol re-run before any
   bump, pythonocc fallback.
4. Parametric fairness bias: the scaled metric (§10.2).
5. CDT robustness: exact predicates, fuzzing, differential oracles, vendoring fallback.
6. Periodic seams in third-party importers: `splitPeriodicFaces` and the manual
   matrix.
7. Sphere poles in STEP: out of scope (V6 stretch).

---

## 20. References

- L. Piegl, W. Tiller, _The NURBS Book_, 2nd ed., Springer 1997 (chapters 2–9, 12).
- N. Patrikalakis, T. Maekawa, _Shape Interrogation for Computer Aided Design and
  Manufacturing_, Springer 2002, §2.3.
- W. Welch, A. Witkin, _Variational surface modeling_, SIGGRAPH '92.
- J. Nocedal, S. Wright, _Numerical Optimization_, 2nd ed., ch. 16.
- G. Golub, C. Van Loan, _Matrix Computations_, 4th ed., §4.3, §5.2.
- A. George, J. Liu, _Computer Solution of Large Sparse Positive Definite Systems_,
  1981 (RCM, envelope Cholesky).
- D. Gunderman, K. Weiss, J. Evans, "High-accuracy mesh-free quadrature for trimmed
  parametric surfaces and volumes", _Computer-Aided Design_ 141 (2021).
- R. Piessens et al., _QUADPACK_, 1983 (Gauss–Kronrod tables).
- J. R. Shewchuk, "Adaptive precision floating-point arithmetic and fast robust
  geometric predicates", _DCG_ 18 (1997).
- S. W. Sloan, "A fast algorithm for generating constrained Delaunay
  triangulations", _Computers & Structures_ 47(3) (1993).
- M. de Berg et al., _Computational Geometry_, 3rd ed., ch. 9.
- ISO 10303-21, -42, -214; CAx-IF Recommended Practices; OCCT "BRep Format".
- `occt-wasm` (`github.com/andymai/occt-wasm`), `robust-predicates`, `delaunator`,
  `@kninnug/constrainautor`.
