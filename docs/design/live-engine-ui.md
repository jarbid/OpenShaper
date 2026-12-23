# The new engine in the editor: UI and UX

Status: sections 1 and 2 are built (`?engine=clean`), except the crease, which the engine does not have yet. The owner approved section 2. Section 3 is the design for the swap (P). Code: `apps/web/src/clean-layer.tsx` (what is drawn), `clean-preview.ts` (the switch and the measures), `nurbs-text.ts` (the words), `nurbs-viewer.ts` (when it builds).

## 1. The preview (built)

**It replaces, it does not layer.** With the new engine in use the 3D view, the closed sections and the volume, area and centre of mass are read off its one surface. Where it has none the app shows none. `App.clean-preview.test.tsx` fails if the old surface is read; board2's `clean-guard.test.ts` fails if the engine itself reaches for it.

| Moment                      | On the board                                       | In words                                                                            |
| --------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Opened with `?engine=clean` | Switch over the board: **Current / New (preview)** | Nothing is saved: the next visit is the current engine                              |
| First build                 | Empty, a message in the middle                     | "Building the surface…"                                                             |
| At rest                     | The surface, in any look                           | "27.4L · seam 0.030° · built in 1.4 s"; over the limit it says where, and the limit |
| Dragging a point            | The last surface stays                             | "The surface follows when you let go"                                               |
| Let go                      | The last surface stays until the new one is ready  | "Updating the surface…"                                                             |
| An edit it cannot build     | The last good surface stays                        | "This edit was refused", the reason behind Details; the volume shows a dash         |
| A board it cannot build     | Empty, a message in the middle                     | The reason, and a button: "Show it with the current engine"                         |
| Export menu                 | Items off                                          | "No exports in the new engine preview yet"                                          |

Off in the preview, because they still read the old surface: the stringer, section and apex lines in 3D, the volume distribution and apex overlays in 2D, and the ghost deviation. Each comes back read off the new surface.

## 2. Editing (built)

One rule: **the part you tap is the part you edit.** The owner likes tap-a-patch; it becomes the main way in.

| Tap              | Opens        | First sliders (simple)         | More (granular)                          |
| ---------------- | ------------ | ------------------------------ | ---------------------------------------- |
| Deck             | Deck step    | Thickness, dome                | Deck line and station curves             |
| Bottom           | Bottom step  | Rocker, add a feature          | Each feature's depth law along the board |
| Rail             | Rails step   | Fullness, tuck, edge sharpness | Laws along the board, zone by zone       |
| Tail edge, notch | Tail step    | Tail shape, width, notch depth | Wing and crotch radius, notch curve      |
| Tail corner      | Tail step    | The above, and its radius      | Every corner's radius                    |
| Nose             | Outline step | Nose radius                    | The outline's points                     |

The panel a step opens, and what is beside it, is `workspace-panels.md`.

Three depths, one stored definition: **place** (tap, pick a shape), **slide** (a few numbers), **law** (a curve along the board with its own points). The deeper view edits what the sliders set; it is never a second copy.

Fullness is the rail's Apex dial (50/50 is full, 80/20 is low). Thickness, rocker and nose radius move the control points of the outline, rocker and deck: the formulation is in `packages/store/src/rails/board-dials.ts`, the dials in `apps/web/src/workspace/BoardDials.tsx`. The Rocker and foil step has the same rocker and thickness dials.

Not built: a crease (a hard edge) is a line you place, with a sharpness and a fade-out length at each end.

Feedback while editing: zebra and curvature stay one tap away in Look. A seam over its limit is ringed on the board where it is, on both sides (`SurfaceMarks.tsx`), as well as in the readout.

## 3. At the swap (P)

The switch, the word "preview" and the readout's build time go. The seam angle and control count move behind the "i". The words for updating and for a refused edit stay as they are.
