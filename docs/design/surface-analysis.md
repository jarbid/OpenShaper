# Surface analysis (curvature, slope, concave depth, validity)

Status: implemented in `packages/kernel/src/surface-analysis.ts`. All tolerances live in
`packages/kernel/src/analysis-tolerances.ts`.

## What it is

A derived, per-vertex **view** of the render triangle mesh. It is never used to rebuild
geometry and never read by any export, so it is not a second surface definition
(CLAUDE.md principle 2). `analyseMesh(mesh)` reads positions + indices (plus the optional
tuck classification below). Units: curvature 1/cm, slope degrees, depth cm; the app formats
them through `packages/units`.

## Formulation (CLAUDE.md "Changing kernel math")

- **Welding.** Vertices are welded by position quantised to `WELD_EPS` (1 µm). A cutout
  board is two half-shells with duplicate vertices on the stringer; without welding every
  swallow/fish tail would show a fake open seam and a one-ring cut in half.
- **Normal.** Angle-weighted face normals at the welded vertex from positions (not the
  stored render normals). The mesh is oriented outward by the tessellator.
- **Mean curvature.** Cotangent Laplace–Beltrami of the position over the mixed Voronoi
  area (Meyer et al. 2003): `H·n = −Δp/2`, signed against the outward normal. Convex ⇒
  positive (sphere = +1/R), concave ⇒ negative.
- **Gaussian curvature.** Angle deficit `K = (2π − Σθ) / A_mixed`.
- **Principal.** `k1,2 = H ± √(H² − K)`; the field is `max(|k1|,|k2|) = |H| + √max(0,H²−K)`.
- **Slope.** `acos(|n_z|)` in degrees: 0 flat, 90 vertical.
- **Concave depth.** The tessellator (option `classify`) emits per vertex the height of the
  _rail tuck_ at its station and a bottom weight. Sections are symmetric, so the chord
  between the two tucks is horizontal and `depth = (z − tuckZ) · weight`. **Positive =
  hollow (concave bottom), negative = belly/vee.** The tuck is where the section profile
  has turned `TUCK_ANGLE_DEG` (45°) up from horizontal, interpolated between segment
  midpoints (secant slope is the slope at the midpoint) so it is continuous across rings.
  Weight is 1 on the bottom and fades to 0 over `TUCK_FADE_CM` of profile arc past the tuck.
  This definition is the one owner item to confirm (spec §provenance).
- **Continuity class.** Fields are per-vertex, C⁰-interpolated by the GPU. Across stations
  they are as continuous as the surface itself; a genuine tangent break at a station shows
  as a jump in H, which is the intended diagnostic. No filtering or smoothing is applied.

## Masking (NaN, drawn neutral)

Open (boundary/non-manifold) vertices; vertices touching a zero-area triangle; the cap-fan
hubs and the ring next to a cap fan; the deck↔bottom wall of a cutout notch. Slope is
still defined where curvature is masked.

## Known failure modes

- Cotangent curvature does not converge pointwise on arbitrary irregular triangulations.
  The board mesh is irregular (curvature-biased ring ladder, cosine-clustered stations), so
  the oracles run on a mesh with that kind of spacing, not only a uniform grid. Measured on
  a cylinder (R = 10): relative error of H ≤ 4e-4, |K·R²| ≤ 1e-4 at 60×48 … 240×192;
  sphere stays inside `ORACLE_CURVATURE_REL` (5 %). Coarse meshes under-resolve tight rail
  radii; the legend warns when the median edge is large, and analysis never uses a coarser
  mesh than `MIN_ANALYSIS_FACE_CM`.
- Near a sharp section corner the tuck is located to within one ring step; the flat-bottom
  and parabolic-section oracles hold to `CONCAVE_ORACLE_CM` (0.1 mm).
- **Fixed afterwards (cutout tips):** the cutout loft used to report non-manifold and
  mis-wound edges within ~1 cm of the tail-notch corners and the nose. Two causes, both
  in `tessellateCutout`: (1) an end cap was wound against the strip beside it (a cap must
  walk each ring edge opposite to its strip: first row `a[j1]→a[j]`, last row
  `b[j]→b[j1]`); (2) where a section's width falls below `CUTOUT_EPS` the ring is a
  line, so rows there coincide, a cap fan on it is a doubled zero-area sheet, and both
  half-shells emit the same sliver in the centre plane. Now: collapsed rows are trimmed to
  the one extreme row; a collapsed end row gets no cap; the wall of a notch fans onto the
  collapsed chain (`pinchWall`) instead of one quad spanning it, so every chain edge has
  one rail triangle and one wall triangle; and a triangle wholly in y = 0 is not emitted.
  Continuity class is unchanged (the surface is the same; only its closure at the tips).
  `tessellate.cutout.test.ts` pins boundary = non-manifold = mis-wound = 0 and positive
  signed volume, for a pointed and a blunt nose at three face sizes.
- **Fixed while building this:** the end caps of a normal board were wound opposite to the
  body (the validity check found 220–270 inconsistent edges on every golden board). The
  winding is now consistent; only the cap normals (and so `normalSum` in the
  characterization snapshots) changed, no position moved.

## Validity

Edge map keyed by welded vertex pair: one use = boundary; more than two = non-manifold; two
uses in the same direction = inconsistent winding; area below `ZERO_AREA_REL · edge²` =
zero-area triangle (such triangles own no edge).

## Cost (NFR-1)

Warm, Standard quality (0.9 cm, ~23 k vertices): analysis ≈ 7.5 ms against ≈ 32 ms to
tessellate (≈ 23 %, budget 25 %). A cold first call in a fresh worker is slower, as is the
tessellation it follows. Both run in the tessellation worker, never on the main thread.
Open-vertex detection uses hashed one-ring sums rather than an edge table.

## Rendering

Fields ride with the mesh (`BoardMesh.analysis`, requested with an `extras` bit; a cache
entry that carries fields serves plain asks too). On the main thread they are attached as
vertex attributes to the _existing_ hull geometry, so switching mode never rebuilds
geometry or recompiles the program: one `ShaderMaterial`, channel and scale are uniforms.
Analysis blends over the lit surface (opacity 0–100 %); at 100 % the lit hull is hidden.
Analysis never reads a mesh coarser than Standard: Draft is refined (and everything on the
hull follows, so fins and guides stay aligned).
