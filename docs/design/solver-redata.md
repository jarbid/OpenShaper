# New data values against a kept factor (geom fair solver)

Design note for `solveFairRedataInto` (`packages/geom/src/solver/solver.ts`), written before the code (CLAUDE.md,
"Changing kernel math"). Tags: M measured, A argued, P proposal.

## Formulation (A, from the solver's own derivation)

E(x) = 1/2 sum w |S(xi) - q|^2 + 1/2 y'Fy + 1/2 sum mu |x - x_ref|^2 over x = T z + x_fixed, C x = d. With
Hs = A'WA + F + diag mu and K = T'(Hs x I)T the solve is z = z0 - Y lam, z0 = K^-1 g', Y = K^-1 C'', lam = S^-1 (C' z0 - e'),
S = C' Y. The matrix K, its factor L, Y and S read no data value.

## What may change without refactoring

- Values: q (`data.points`), x_ref (the target's control points) and with it the DOF map's `fixed` (fixAxes pins, slide,
  mirror and copy constants), and the constraint right-hand sides d (already per solve today).
- Parameters (a change means a new `prepareFairSolver`): the bases and weights, xi and w, mu, the fairness weights and, for
  metric `scaled`, its speeds, which are read from the target's control points; T (the DOF rules' structure) and the
  constraint rows (kind, location, axes, raw terms and coefficients, tangent directions).
- Value-dependent state, recomputed per redata solve: g = sum w A'(q - A x_ref) (minus F x_ref on `shape`), E0,
  g' = T'(g - Hs delta_f), z0 = K^-1 g' (one envelope solve with the kept L), C' z0, and C x_fixed / |C|.
  Kept: L, Y, S and its pivoted Cholesky, T, the rows, the data rows A.

## Class (A)

Unchanged. The kept solve returns the minimiser of the same strictly convex quadratic on the same affine set, the
net has the same basis and weights, so continuity class, nose, tail, stringer and apex behaviour are those of the
fresh problem. No approximation is added: nothing is linearised or truncated.

## fixAxes, raw rows, mirror, constraints (A)

fixAxes: a pinned coordinate is a value (`fixed`); pass `dof = makeDofMap(newTarget, sameRules)`: its T must equal
the prepared one (checked), its `fixed` and derived ops (mirror plane, copy offset) are taken. Raw rows and geometric
constraints: rows are parameters, their right-hand sides come with each solve as before.

## Assumptions

1. T and the rows are those of the prepared problem. 2. For `scaled` fairness the speeds are the prepared ones: with
   only q changed that is exactly the fresh problem (x_ref is the same); a new target is refused (below).
2. Zero-weight data stays zero.

## Failure modes (each throws a clear error, tested)

Wrong-length or non-finite `points`; `points` for a problem prepared without data; a target on other bases, weights or
kind; a DOF map with another T; a new target with `scaled` fairness, whose speeds would silently differ from a fresh
prepare (a changed value that is secretly a parameter). Aliasing: inputs are read during the call, nothing is stored,
results are new arrays, the prepared solver is not mutated. Stale caches: none exist.

## Bit-identical (A, then M by test)

The kept solve runs, for every value-dependent quantity, the same loops in the same order as `prepareFairSolver` on a
fresh problem with those values (shared helpers `dataForce`, `shapeForce`, `shiftedForce`, `startOf`) and then
the same tail as `solveFairInto`, so every output number equals the fresh one (`toBe`). It is not equal to a fresh prepare
that also changed a parameter: that is another problem.

## Limit that matters for the study (M, read in clean-ends.ts, clean-heights.ts)

The ring and fill column solvers pass no soft data: their data are constraint values, so `solveFairInto` on a kept solver
already takes them. What the ring refactors per column is `lams` (tie-row coefficients computed from the column's points)
and `ref` (the scaled metric's speeds, from the same points): parameters derived from values. This API cannot keep them.

## Global-fill size, and the two options weighed (coordinator's note of 2026-12-12)

M, plain Node, `rounds/h/bench-global.ts` (load 0.93 at start, 1.40 at the end): bicubic 123 x 35, nz 2214, m 131 (rank 127), 61,440
samples, scaled metric, mirror and fixAxes. `prepareFairSolver` 0.77 s (geom before this change 0.80 s: no cost to existing callers),
of which the samples' normal-matrix assembly 0.66 s and factor + Y + S 0.11 s: a refinement pass is paid for in the samples, not the
factorisation (it is not "tens of ms"). Kept `solveFairInto` 2.0 ms; kept `solveFairRedataInto` with every sample new 14.8 ms (the
right-hand side is 12.8 of it). Ring-column size (nz 111, m 77): prepare + solve 1.3 ms, kept solve 0.051, redata 0.061 (21 to 26 times).

- (b) subset right-hand-side update: not built. It can save at most the 12.8 ms. An exact one (bit-equal to fresh) needs the per-sample
  residuals and a control-point to sample index kept between calls (each `g_i` re-summed in sample order): state in the solver, which
  this API avoids on purpose (no cache, no aliasing). The incremental form `g += sum_S w A'(q' - q)` is stateless but not bit-identical
  and drifts; a drag preview can take that if the exact rebuild on release resets it. Decide once the drag budget is known: one fill at
  14.8 ms is half of 30 ms, deck and bottom together are all of it.
- (c) residuals at the fit's own samples: not built. A caller pays 82 to 90 ms (`surfacePoint` on 61,440 samples); with the retained rows
  it would be about 6 ms (A: the right-hand side without its scatter). About a tenth of a refinement pass; opt-in, about 30 lines.
- P, untested: a knot insertion maps the basis by a local matrix, so the refined Gram is `T' Gram T` and the refined force `T' g`: the 0.66 s of
  assembly need not be repeated per pass. Not bit-identical to a fresh prepare, so an owner call.

**Cost to existing callers (M, plain Node).** The prepared solver now keeps the factor `L` and the data state, which `prepareFairSolver` used to drop: memory of one envelope factor per solver (ring-like problem: 111 unknowns). Prepare time at ring size was about 3 % slower in two interleaved old-against-new runs (1.2195 to 1.2603 ms and 1.2155 to 1.2527 ms); the data-heavy cases were not slower (global fill 0.80 s old, 0.77 s new). Small, but not zero.
