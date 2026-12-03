# Fit to reference points

Formulation, continuity, ends and failure modes of `packages/kernel/src/fit-to-points.ts`
(the module comment is the full statement; this is the summary).

- **Scope:** outline half-width, bottom and deck rocker. Cross-sections are not fitted.
- **Unknowns:** heights of interior knots and handle _slopes_; every x is fixed. With x
  fixed, y(x) is linear in the unknowns, so the fit is one linear least-squares solve
  (`numerics.ts`, Householder QR; no normal equations).
- **Strength s in [0, 1]:** minimise Σ r² + μ·Σ(y − y₀)², μ = (1 − s)/s. 0 leaves the
  curve alone; 1 is least squares (interpolation when the points do not outnumber the
  free heights).
- **Continuity:** that of the input. Continuous knots share one slope (C1 kept), locked
  handles keep their direction, vertical handles ride with their knot.
- **Ends:** first and last knot heights are pinned (shared with the other curves).
- **Failure modes:** not single-valued in x (concave tail) is refused; points outside
  the x range are skipped and counted; sparse inconsistent points can make a cubic
  overshoot between them, so the report is residuals at the points only.
- **Oracle tests:** a quadratic sampled onto a thirds-handle curve is recovered to 1e-8.
