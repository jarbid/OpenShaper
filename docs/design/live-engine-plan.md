# Plan: the clean engine, live in the editor first (2026-12-21)

Status: a plan. It sets the **order of work** and replaces section 3 of `one-time-conversion-plan.md` and sections 3 to 5 of `fast-track.md`. Owner decisions recorded in those and in the convert notes all stand, except where section 4 asks for one. Tags: M measured, A argued, P proposal.

Goal, unchanged: the faces in the Patches view (deck, bottom, rail, tail edge, corner fillets, nose fillet) are the board. Everything reads them: 3D, 2D, specs, STEP. They are clean, few, untrimmed and G2 except at designed creases.

**Replacement, not a layer (owner, 2026-12-21).** The new engine takes only the shaper's own curves. It is not fitted to the old loft or to its mesh, and nothing of the old engine stands in where it has no surface. Two tests hold this: `packages/board2/src/clean/clean-guard.test.ts` (the engine) and `apps/web/src/App.clean-preview.test.tsx` (the app). The old engine is deleted at the swap (L7).

**Where it stands**

| Slice  | State                                                                                                                                                                                                                                                                                                                              |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1, L2 | Done. `packages/board2/src/clean/`, hash unchanged. Builds take 1.1 to 1.7 s, after a faster outline reading                                                                                                                                                                                                                       |
| L3     | Done: `/app?engine=clean`. UI in `live-engine-ui.md`                                                                                                                                                                                                                                                                               |
| L5     | Done, before L4 (owner, 2026-12-21): swallow, fish and crescent tails build in the preview. Method and results in `clean-notch.md`. A bat tail is not in it                                                                                                                                                                        |
| L4     | Done but for the time target. Every gallery kind builds at its least and greatest size with no fold, and every seam reads under 0.05 degrees. Release to new surface is 1.1 s in a browser on the test machine, against the 0.5 s target: what is left is the fits that L6 removes. Method, results and limits in `clean-speed.md` |

## 1. Review

**What the plan does well**

- One untrimmed surface per element, with the rail as one ring round the outline. This is how a hull or fuselage is built: primary surfaces first, blends second, details last.
- The rail is a conic swept along a spine with laws for width, tuck, apex and hardness. That is conic lofting, long proven in aircraft work, and it gives a shaper few, meaningful controls.
- Continuity is measured at every join, tolerances live in one file, and STEP writes the same surface, not a copy.

**Where it misses**

1. **The editor comes last.** The order was: convert nine boards perfectly, then specify editing, then swap. No one can feel the engine until everything is finished.
2. **Details hold up the primary surfaces.** Channels and their exits are detail features. In aerospace and naval practice they wait until the primary surfaces are signed off. Ours were being solved first.
3. **Behaviour under edits had never been measured.** Every gate was read on nine fixed boards. An engine for an editor has to be judged on edited boards. Section 2 is the first such reading.
4. **The editable form of the clean board is not specified** (step 5 of the old plan). It is the most important open design item. L6 below.
5. **The eye was not in the loop.** Professional surfaces are judged with zebra stripes and curvature by the designer. The app already has both views; the clean surface has never been shown in them.

## 2. What was measured for this plan (M, 2026-12-21)

A throwaway script (not committed) bundled the study build at `7dedfe9` and ran it in plain Node, on fixtures and on edited copies: rocker, thickness, width, length, band, tuck, hardness, apex, corner radius, a station removed. Bottom features were removed from every board first.

**Standard tails (Shortboard, Funboard, Longboard): 16 cases each, 48 builds, none refused.**

| What                                 | Result                                                                                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clean surface to today's surface     | at most 0.090 cm, p95 at most 0.011 cm (budget 0.3 and 0.1), all 48                                                                                                                        |
| Today's surface to the clean surface | at most 0.074 cm, p95 at most 0.006 cm (the three unedited boards only)                                                                                                                    |
| Gap at the fill/ring seams           | at most 2.3e-13 cm                                                                                                                                                                         |
| Folds                                | 46 of 48 have none. The two that fold are both the Shortboard: corner radius halved (about 2,200 each on deck and bottom) and width +5% (118 and 112)                                      |
| G1 at the seams, off the corners     | budget 0.05 deg. **Missed on the unedited Funboard (0.067) and Longboard (0.075)**, met on the Shortboard (0.034). Edits reach 0.17 deg, apart from the halved corner, which reads 180 deg |
| Build time                           | 1.7 to 3.7 s (one process). Outline reading and authored samples are 65 to 87% of it                                                                                                       |

**Reading the outline more coarsely**, unedited Shortboard and Funboard, warm:

| Spacing / step (cm) | Build          | Worst deviation  | Note                                             |
| ------------------- | -------------- | ---------------- | ------------------------------------------------ |
| 0.05 / 0.1 (today)  | 1.7 to 2.2 s   | 0.043 / 0.061 cm |                                                  |
| 0.1 / 0.2           | 0.6 to 0.8 s   | 0.043 / 0.059 cm | about 30 normal flips inside a Shortboard corner |
| 0.2 / 0.4           | 0.32 to 0.63 s | 0.043 / 0.053 cm | no flips; not tried on edited boards             |

**Notched tails**, on the branch's own-corner notch route (`notch-own-bisect.ts`), 8 cases per board:

| Board                             | Result                                                                                                                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shortboard with a fish or swallow | 14 of 16 build with no folds. Both failures are the halved corner radius. The seam outside the notch reads 0.03 to 0.16 deg against 0.05                                                                                  |
| Swallow                           | 2 of 8 build with no folds. The other 6 are refused: `footCorner` finds no point where the foot turns through the heading                                                                                                 |
| Fish                              | 0 of 8, the same refusal                                                                                                                                                                                                  |
| Time                              | 5.7 to 10.6 s with four runs sharing the machine, so only a rough figure. It uses the slower report-making ring route. The deviation of these edited boards was not measured; the unedited two met the budget in round S4 |

Not measured: a browser, a phone, edits combined, station curve edits, asymmetric boards (the build refuses them), the fold check's own coverage of the ring beyond a coarse grid (no flips found on the standard tails).

**What follows (A).** Conversion of all nine boards is not needed before a live test. The build already takes the document the live editors write, and the app already has the worker, the Patches view, tap-a-patch, zebra and curvature.

## 3. The order of work

Each slice ends in something the owner can open. **L1 to L3 are the live test.**

**L1. The clean build as production code.** Move the build out of `study/test-support` into `packages/board2/src/clean/`: no Node modules, no environment switches, no study report. Constants and budgets go in one named file. The study tests import it from there.
Done when: the flag-off hash is bit-identical (`9da3f921…ce93`), the full board2 suite passes, and it bundles for the browser.

**L2. One drawable surface.** `buildClean(board)` returns the named faces and a report. A mesher samples every shared edge once for both faces, with exact normals and curvature, and gives each face its Patches id (nose and corner fillets to corner, rail to rail, tail edge and notch walls to tail edge). The fold check runs on every build (about 0.4 s for both fills, M; it can use a coarser scan while testing) and refuses a folded surface by name.
Done when: the mesh is watertight by edge count on the three boards; volume from the mesh converges to the exact surface integral; an analytic test board matches its closed-form volume.

**L3. Live test 1: standard tails.** A third engine choice in the existing workspace, off by default, opened with `?engine=clean` for the session. All of today's editors work: outline, rocker, deck, stations, rail zones, tail corners.

- One surface on screen. During a drag the last clean surface stays, marked as following; the new one arrives after release. Today's surface is never mixed in.
- A board it cannot build says why, by name: notched, asymmetric, bottom features, a fold. A refused edit keeps the board's last good surface; a refused board shows none.
- A small readout: build time, worst seam angle, volume.
- Marked as a preview. No export and no saved file comes from it.

Done when: the owner can open Shortboard, Funboard and Longboard, edit them, and judge them in Patches, zebra and curvature. Vitest and Playwright cover the switch, a settle and a refusal.

**L4. Fast enough to feel live.** Cache what an edit does not touch (the outline reading for rocker, thickness and rail edits), then choose the spacing by measurement on edited boards. Target (P): 0.5 s after release on a desktop, and a refresh during the drag if the coarse setting holds up. Fix the two defects seen above: the fold at a tight corner and the seam angle at the nose.

**L5. Live test 2: fish and swallow tails.** The notch route joins the build. First the `footCorner` refusal on the real Fish and Swallow, which needs a short Opus design note. The tips keep today's thickness; they do not taper to a point.

**From here the order and the owner's requirements are in `engine-requirements.md` (2026-12-23): the old engine goes only after the new one does everything the app does today.** L6 to L8 below are kept as the record.

**L6. The clean board becomes the document.** The stored board is the clean model's own controls: the outline and each rail law on one shared knot vector, the rocker and deck lines, the panel rows. An edit moves those controls, and the surface is constructed from them with nothing fitted. Old and template boards are converted once, to 0.3 cm at most and 0.1 cm typical. The design note is written while the owner uses L3, so it is informed by how the editing feels.

**L7. The swap.** Specs, 2D sections, STL, DXF, PDF and exact STEP read the clean surface (`swap-inventory.md`). The old engine goes. The P0 digests show exactly what changes.

**L8. Details on good primary surfaces.** In this order: concave and vee (F0 and F1 passed), asymmetric boards, channels (P1 to P5), channel exits (E0 to E7), the importer for old files, user docs.

**Paused, not dropped, until live test 1 is in the owner's hands:** the channel P1 re-run, the oblique exit fold, exit rungs E0 to E7 and their nine decisions, and conversion rungs R4 to R7. Their notes and results stand.

## 4. The one owner decision

**Answered 2026-12-21: allowed for the preview.** "Implement the new geometry engine now."

On 2026-12-16 the owner decided: fit once, no run-time fit. **Live test 1 bends that rule, temporarily.** On each settle it reads the edited outline, rocker, stations and rail zones, and fits the clean model's curves to them again. Nothing is fitted to the old lofted surface, but it is still a fit at run time.

- **Recommended: allow it for the preview only (L3 to L5).** It is off by default, exports nothing, and L6 removes it. It reaches a live test in three slices and shows how the surface behaves under real edits before the stored form is fixed.
- The alternative is to do L6 first. That keeps the rule intact, and the live test waits for the design note, a new document type and new edit code for every editor.

## 5. Risks

- **The preview becomes permanent.** Guard: no export or save from it, and L7 cannot start before L6.
- **Moving the build changes it.** Guard: the hash is compared bit for bit, not to a tolerance.
- **A live board folds in a way the scan misses.** The scan covers the fills; L2 adds the ring.
- **Fish and Swallow need more than a corner rule.** L5 is separate from L3 so it cannot delay it.
