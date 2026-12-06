# Six faces: one surface per rail, one per end, a cube

Prepared 2026-12-06 on branch `experiment/nurbs-overhaul`, from `0965d55`. A study of the clean model's layout (`docs/design/clean-patches.md`, native source `docs/design/clean-native.md`). Test-support code only: no production code, no file format and no editor step is changed.

Every number is marked **M** (measured, by the command in section 7), **D** (from a document) or **A** (argued or assumed). Lengths are cm unless stated.

> **The request (2026-12-06, from the live app's Patches look).** "Can the number of surfaces be reduced in our testing? Rails single surface. Tail rail/edge a surface. Corners are a rounded fillet surface. Nose just a small ball nose cap / radius."

> **Update (2026-12-06, later): the one-sheet end cap is rejected as the way to build the ends.** The owner, on the 3D page's fish and swallow: "the tips of the swallow and fish tail are still leading to a single point, just slightly rounded. That means the thickness tapers out way too much and is not how a board is shaped in real life." They want the parts the live app's Patches look names (a rail surface, a tail edge surface, fillet corner surfaces, a nose fillet surface) as the clean model's own faces, and that model as the engine everything downstream runs from, STEP included (no loft, no fit). This section records what was measured; the replacement (a ring of rail, corner, tail-edge and nose-fillet faces round the outline, with the deck and bottom as fills inside it) is designed in `docs/design/clean-ends.md`.
>
> **Measured (M).** Thickness is deck minus bottom by vertical ray on a 0.25 mm plan grid, today's view mesh against the six faces (a scratch test, not committed). In mm, at the plan "ridge" (the point farthest in from the outline) at distance x from the tail end:
>
> | Board                                      | x = 0.1 cm | 0.5        | 1          | 2           | 3           |
> | ------------------------------------------ | ---------- | ---------- | ---------- | ----------- | ----------- |
> | Shortboard (round tail), today / six faces | 10.2 / 3.3 | 10.6 / 6.7 | 11.2 / 9.1 | 12.3 / 12.0 | 13.5 / 13.9 |
> | Fish wing, today / six faces               | 4.2 / 0.9  | 6.7 / 2.7  | 7.5 / 4.0  | 8.9 / 6.7   | 10.3 / 9.2  |
> | Swallow wing, today / six faces            |            | 6.2 / 1.9  | 7.2 / 3.6  | 8.6 / 5.9   | 9.8 / 8.0   |
>
> Within 0.5 mm of the outline, over the last 2 cm, the mean thickness is 7.8 mm today against 0.8 mm (Shortboard), 2.9 against 0.7 (fish), 2.9 against 0.7 (swallow). So it is all three tails, not only the wings, and the edge is a wedge where today's is a thick, blunt wall. Past the cap the two agree: on the fish at 10 to 16 cm from the tail the mean thickness differs by 0.1 mm or less (M). The body (deck, rails, bottom) is right; the cap is the whole fault.
>
> **Why (A).** The cap is the smoothest sheet between the body's end loop, the outline row and three stringer stations per side (`buildCap`); nothing in it holds the rail's own section near the edge, so it decays to the tip. The authored stringer thickness at the tail end is 10.05 mm (Shortboard, M) and the cap does not reproduce it at its own tip. The live engine gets a thick edge the other way round: its deck and bottom panels run at full thickness out to a narrow rail band, whose width is held under the outline's local feature size (`trim/loop.ts`), and its rail strip only rounds the edge. The live engine's outline is a loop of smooth pieces (kind 0, an outer rail; kind 1, a tail end or a notch wall) joined by arcs of the authored corner radius, and the Patches classification is that loop's own labelling (`FACE.rail`, `FACE.tail`, `FACE.corner` in `trim/solid.ts`, mapped by `apps/web/src/workers/patch-map.ts`). Today's Patches look is a colouring of the lofted mesh, not a set of surfaces.
>
> **What stays, what goes.** Stays: the body's three faces (deck, rail +, rail -, bottom: the apex-ratio-1 rail with the knot taken out, the C2 and OpenCascade results of sections 2 and 4). Goes: the faired cap as the way to close the ends. Section 9's first question is answered (yes: tail edge, corners and nose fillet as faces of their own), the second (the Shortboard's long cap) goes with the cap, the third stands.

## Summary for the shaper (one page)

**What you get.** Six faces, down from ten: the **deck**, the **bottom**, **one surface for each rail** (deck rail and tuck are now one piece), and **one cap at each end**. The nose cap is small (the first 2 % of the outline, was 5 %). It is a topological cube: 6 faces, 12 edges, 8 corners. OpenCascade reads each of the three native boards (Shortboard, fish, swallow) as one valid closed solid with exactly those counts (M).

```
                 ten faces                                six faces
   deck | band | deck rail | apex | tuck | tuck edge | bottom      deck | band | RAIL (one surface) | tuck edge | bottom
   caps: upper face + lower face at each end                       caps: ONE face at each end
```

**It is the same surface, not a new fit.** Each of the six is the corresponding ten-face surface with a knot taken out, certified to 2e-13 cm (M); the volume agrees with the ten faces' to 2.3e-10 cm³ at worst, in 27 to 28 litres (M). One thing does change: the rail is tied across its apex at speed ratio 1 instead of the column's own ratio (that is what lets the knot go). That moves the rail by at most **0.012 mm** (fish), **0.011 mm** (swallow) and **0.036 mm** (Shortboard) along its normal (M).

**What it costs, and what is not as you asked.**

1. **The Shortboard's tail cap is longer: 22.0 cm from the tail, was 4.6 cm.** A rail can be one smooth piece only while its speed across the apex stays within a factor of 2 of even; the Shortboard's thin tail tuck (about 1 mm wide in plan near the tail, D) pushes that ratio to 4 by s 0.92 (M), where a rail forced to ratio 1 folds (313 normal flips, M). So the body ends at s 0.8556 and the cap takes the rest. The cap lets go of the contours and band inside it, so it sits up to **6.1 mm** from today's board there (was 3.2 mm at 4.6 cm; M). The fish and the swallow are unchanged in extent: their tails already ended at the notch (s 0.8827 and 0.8427). This ties to your open decision 5 (the Shortboard's tail tuck of 0.05 cm).
2. **"Tail edge" and "corners" are not separate faces.** They are stretches of the tail cap, one sheet. They can be cut out of it as faces with no loss of smoothness, but that is more faces (two more on a squash tail; more on a V or a swallow), and it needs a rule for where a fillet ends. Your call (section 9).
3. **The outline is no longer an edge of the solid.** It is an iso-curve inside each rail and each cap (still exact, still the outline). In the ten faces it was the seam between two faces.

## 1. Formulation

**The rail is one cubic piece across its apex.** The body is one net per half-board whose columns are chains over `v` in [0, 4] with triple knots at the band edge (1), the apex (2) and the tuck edge (3); at each the right piece is tied to the left by `c'(v+) = λ c'(v-)`, `c''(v+) = λ² c''(v-)` (`docs/design/clean-patches.md`, section 2). At **`λ = 1`** the ties say `c'` and `c''` are continuous, and a cubic with a triple knot whose first two derivatives are continuous is exactly the C2 spline space with a simple knot there. So the two extra copies of the knot carry no information and are removed: geom's `removeKnot` (Piegl and Tiller A5.8), which returns a certified deviation bound. It is done on each column (`removeKnotV`) and the surface's deviation is at most the largest column's, because the `u` basis is nonnegative and sums to one (A; polynomial nets only: `removeKnotV` throws on a rational one). Measured: removed twice in every column of every board, deviation at most 1.6e-13 cm (M). At the column's own `λ` the same knot is not removable: on the Shortboard's body 44 of 109 columns still refuse at a tolerance of 0.01 cm, and at 0.1 cm only one of the two copies goes (M, `patches-apex.md`).

**Each cap is one sheet across its apex, by the same argument.** A cap `C(u, w)` has a triple knot at `w = 1/2` (the outline row). It already ties its two halves at the body's own apex ratio, so with a body built at ratio 1 it is again the C2 subspace, and the same removal takes the knot out twice (deviation at most 2.2e-13 cm, M). The sheet then covers the whole end, deck end to bottom end, in one piece.

**Where the body may end: the apex-ratio rule.** `naturalApexRatios` reads, per column, the speed the rail's lines ask for just below the apex over just above it. `apexRange` finds the stretch of `s` around the middle in which that ratio stays within `CLEAN_BUDGET.apexRatio` = 2 either way (linear interpolation of `|ln r|` at the crossing). The body ends where it leaves it, or at the notch seam, whichever is first: `reducedCuts` returns `[NOSE_CUT, min(apex limit, tailSeam)]`. Measured ratios (M): Shortboard 0.96 at s 0.1, 0.86 at 0.5, 1.41 at 0.8, **2.08 at 0.86**, 3.43 at 0.9, **4.25 at 0.92** (the fold begins at 0.9203), 5.95 at 0.95, 7.40 at worst; fish and swallow never pass 1.67 and 1.66. The factor 2 is a design margin of 2 on the fold. It is a rule, not a clamp: it chooses where one piece ends, it does not bend any surface.

**The nose cap.** `NOSE_CUT` = 0.02. Smaller keeps working until the Shortboard's band-edge seam leaves the 0.05° budget: 0.0515° at s 0.01, 0.0302° at 0.012 (M); 0.02 is 1.7 times that.

**The layout.** Faces `deck`, `rail +`, `bottom`, `rail -` (the plus rail mirrored), `nose cap`, `tail cap`. Edges: band edge ± (2), tuck edge ± (2), and at each cap its deck end, bottom end and two side ends (8) = 12. Corners: the eight where three faces meet. Euler: 8 − 12 + 6 = 2. It is the same eight-corner argument as the ten faces' (`clean-patches.md`, section 1); the ten had 20 edges and 12 vertices because the outline was an edge.

## 2. Continuity class (M, three native boards)

| Where                                   | Class                                                       | Measured                                                                        |
| --------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Inside the rail, deck, bottom           | C2 (cubic, simple knots)                                    | every interior knot has multiplicity 1                                          |
| The rail across its apex (v = 2)        | G2, now inside a face                                       | angle 1.1e-10° at most, curvature jump 8e-11 /cm at most                        |
| Each cap across its tip (u = 1/2)       | G2 geometrically; the spline keeps a double knot there (C1) | angle 9e-13° (tail) to 6e-11° (nose), curvature 7e-13 to 1e-11 /cm              |
| Each cap across its apex (w = 1/2)      | C2                                                          | one multiplicity-1 knot row                                                     |
| Band edge, tuck edge (body seams)       | G1 within `g1Degrees` = 0.05°; curvature jump reported      | 0.030° / 0.036° (Shortboard), 0.040° / 0.030° (fish), 0.048° / 0.018° (swallow) |
| Cap seams, more than 1 cm from a corner | G2 by construction                                          | angle 5e-11° (nose), 2e-12° (tail) at most; curvature 1e-11 /cm at most         |
| The eight corners                       | not G1, same as the ten faces                               | below                                                                           |

The corner is the same sheets as in the ten faces, so the same finding. The normal spread over the faces that meet, at 0.01 cm from the corner (and, in brackets, the cap alone): nose band edge 0.09° (0.09) Shortboard, 0.10° (0.09) swallow; nose tuck edge 0.51° (0.43) Shortboard, 0.61° (0.42) swallow; tail band edge 1.2° (0.14) Shortboard, 2.4° (0.12) fish, 2.5° (0.15) swallow; tail tuck edge 2.8° (0.21) Shortboard, 4.0° (0.17) fish, 5.7° (0.31) swallow. What a three-sheet corner cannot do is argued in `clean-patches.md`, section 2. At 1 cm the nose's three-face spread equals the cap alone's (35.9° at the Shortboard's band-edge corner), so that part is the cap's own shape near its corner, not a mismatch with its neighbours.

## 3. Behaviour at the nose, the tail, the stringer and the apex

- **Nose.** A small cap over s < 0.02: the tip is an ordinary point of the cap's apex row. Its seams with the deck and the bottom are exact beyond 1 cm of a corner (M).
- **Tail.** The cap starts at the earlier of the apex limit and the notch seam (table in section 4). A notch's V is inside the cap and is not covered by the deck: no sample of any of the six faces is outside the authored outline (M, tolerance 0.005 cm).
- **Stringer.** Interior to the deck, the bottom and each cap: no seam, no condition (as before). The caps' middle column is the stringer profile over the tip.
- **Apex.** The outline, exactly, now an iso-curve inside the rail (`v = 2`) and each cap (`w = 1/2`). It is no longer a place where a face can be selected or a boundary followed, which is the cost of the single rail.

## 4. Per board (M)

| Board      | Nose cut |   Tail cut | Why the tail cut                       |       Tail cap length | Volume (L) |
| ---------- | -------: | ---------: | -------------------------------------- | --------------------: | ---------: |
| Shortboard |     0.02 | **0.8556** | apex limit (notch rule would say 0.95) | 22.0 cm from the tail |    27.3295 |
| Fish       |     0.02 |     0.8827 | notch seam                             |             as before |    28.0147 |
| Swallow    |     0.02 |     0.8427 | notch seam                             |             as before |    27.6652 |

Every board: 6 faces, 12 edges, 8 vertices; `checkBrep` ok with edge gaps at most 1.4e-13 cm; no normal flip or plan-Jacobian fault on the deck, rail or bottom; on a cap, a finding only within 1e-4 of a corner of its parameter square (the sheet is degenerate there, as in the ten faces); 0 of 9,600 samples per face outside the plan (tolerance 0.005 cm, from the outline's own chords). OpenCascade read-back (`clean-patches-step.occt.test.ts`): one valid closed solid, 6/12/8, a point inside is inside and one outside is outside.

## 5. Assumptions

- A mirror board; the minus rail is the plus rail reflected (tested).
- A polynomial net (the study's boards are). A rational one would need a rational removal.
- The natural ratio varies slowly along the board and crosses the limit once on the way to each end: `apexRange` takes the contiguous stretch around the middle column and throws if the middle column is already beyond the limit (a board that cannot have a one-piece rail at all: it keeps the ten faces).
- The cuts are chosen once at import and frozen, as before. An edit that raises the ratio near a cut is not re-checked here; the fold scan is the guard (the test that finds the Shortboard at 0.95).

## 6. Known failure modes

1. **A thin tail tuck makes a long tail cap** (above). The tail cap lets go of the contours, the band edge and the tuck edge inside it, so its distance from the authored board grows with its length (M, below). Relaxing the factor to 3 would end the Shortboard's body near s 0.89 (a cap of about 15 cm; A, interpolated from the ratios above) at a margin of 1.4 on the fold instead of 2; not done.
2. **The caps' tip knot stays double.** At geom's default tolerance (1e-6 cm) 9 to 13 of a sheet's `w` rows refuse its removal; on the Shortboard all accept it only at a tolerance of 0.01 cm, with a certified deviation of 0.0073 cm (nose) or 0.0010 cm (tail), and on the fish and the swallow 1 to 7 rows still refuse at 0.01 cm. That is over the 0.005 cm fit budget, so the knot is left (A: the two halves' parametrisation speeds along the outline differ at the tip). The geometry is G2 there regardless (section 2). Harmless for STEP; it is a spline-level C1.
3. **Three-sheet corners** are not G1 (section 2): unchanged by the reduction, up to 5.7° at the swallow's tail tuck corner at 0.01 cm.
4. **The ratio-1 apex is a small shape change** (0.011 to 0.036 mm along the normal): the lines the rail was fitted to are met either way, but the shape between them differs by that much from the column's-own-ratio rail. The ten-face layout, built with the column's own ratios, is untouched and bit-identical to before (M: 66 digests of every control point and knot of three boards' net and ten faces, two tie kinds, equal before and after).
5. **Nothing in the editor changes**: the six-face layout is built by `reducedOf`, in the study code. Whether the editor uses it, and how a click on the rail picks the zone, is a separate decision.

Distance of the caps from today's board (M, the paper's import of the Shortboard against the view mesh; the max also counts the mesh's own straightness between its samples):

| Tail cap, Shortboard                 | today to cap, max / p99 | cap to today, max / p99 |
| ------------------------------------ | ----------------------: | ----------------------: |
| from s 0.95 (4.6 cm), ten faces' cut |            3.2 / 3.1 mm |            2.4 / 1.8 mm |
| from s 0.8556 (22.0 cm), this layout |        **6.1 / 6.0 mm** |        **4.9 / 4.0 mm** |

| Nose cap, Shortboard   | today to cap, p99 | cap to today, max / p99 |
| ---------------------- | ----------------: | ----------------------: |
| to s 0.05              |            1.6 mm |            1.6 / 0.8 mm |
| to s 0.02, this layout |            1.2 mm |            1.0 / 0.7 mm |

(The nose's "today to cap" max at 0.02 reads 6.7 mm; its three worst samples sit within 0.003 cm of the cap's own boundary, at the seam with the body: the end-region test of the measure admits a few mesh points that belong to the body. Next worst: 1.2 mm.)

## 7. Method (rerunnable)

From `packages/board2`:

```sh
pnpm exec vitest run src/study/test-support/clean-patches.test.ts   # closed forms: apexRange, removeKnotV, the ratio-1 column
pnpm exec vitest run src/study/test-support/clean-native.test.ts    # the six faces on the three native boards (describe "the reduced layout")
COMPILE_STUDY=1 CLEAN_SOURCE=native CLEAN_BOARD=shortboard PATCH_PART=reduced COMPILE_OUT=<dir> pnpm exec vitest run src/study/clean-patches.measure.test.ts   # patches-reduced.md
COMPILE_STUDY=1 CLEAN_SOURCE=native CLEAN_BOARD=shortboard PATCH_PART=apex    COMPILE_OUT=<dir> pnpm exec vitest run src/study/clean-patches.measure.test.ts   # tied against ratio 1, the removal brackets
COMPILE_STUDY=1 PATCH_PART=import PATCH_CUTS='[0.02,0.8556]' COMPILE_OUT=<dir> pnpm exec vitest run src/study/clean-patches.measure.test.ts           # caps against today's board
COMPILE_STUDY=1 pnpm exec vitest run -c vitest.occt.config.ts src/study/clean-patches-step.occt.test.ts --disableConsoleIntercept -t "six faces"      # OpenCascade read-back, about 10 minutes
```

The tests (pointwise equality with the ten faces to 1e-9 cm, volume to 1e-12 relative, B-rep counts, G2 across each apex, the seam budget, folds, containment) pass on all three boards; a Shortboard tail cut left at 0.95 fails the fold test (310 flips on the rail, M), which is the failure the rule exists to prevent.

## 8. One tolerance budget

`clean-budget.ts`: `curveFit` 0.005 cm and `lawFit` 1e-3 for the import; `g1Degrees` 0.05 for a seam that is not a crease; **new `apexRatio` 2**. The knot removals use geom's default tolerances (1e-6 cm) and report their certified deviation. Nothing was loosened to pass.

## 9. Questions for the owner

1. **Answered, 2026-12-06: yes** (see the update at the top: the cap is rejected, the ends are to be the live engine's own parts). Asked as: **tail edge and corners as faces of their own?** Cut the tail cap along `u` into corner, edge and corner: exact continuity is kept, the cap's three pieces are the same sheet. Cost: two more faces on a squash tail, more on a V or a swallow, and a rule for where a fillet ends (the live app's Patches look lists the parts of a board as deck, bottom, rail, the tail's straight edge, and corners at the nose, tail and wings, `packages/render3d/src/patches.ts`, but it paints them by a vertex classification, not along a surface boundary, so the boundary rule would be new). Or keep the cap whole and show those zones as colour only.
2. **Superseded with the cap** (the one-sheet cap is rejected, see the update at the top). Asked as: **the Shortboard's long tail cap** (22.0 cm, up to 6.1 mm from today's board): accept it, raise `apexRatio` to 3 (16 cm, margin 1.4 on the fold), keep that board at ten faces, or change the authored tail tuck (decision 5).
3. **Does the outline need to stay an edge?** Anything that follows or trims along it (a CNC outline pass, a rail-band selection) would have to read it as the iso-curve inside the rail.
