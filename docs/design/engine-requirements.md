# What the new engine must do: the owner's answers and the work left

Status: current, 2026-12-30. It lists the work left and the order, which replaces L6 to L8 of `live-engine-plan.md`. "Owner" marks an answer given on 2026-12-23. Earlier answers stand: `bottom-features-authoring.md` 7 and 9, `convert-channel-patch.md` 9, `one-time-conversion-plan.md` 2.

## 1. Answers

**Hard edges**

- The sharpest edge is a true sharp line. A radius is a finish added later, not geometry (owner; settles decision 5b of `one-model-plan.md`).
- The Shortboard's 1 mm tail tuck is a hard edge (owner; settles decision 5a).
- The Longboard starts with the hard tail edge too (owner).
- Default: fully hard from the tail to the front fins, then faded to a soft tucked rail over 15 cm. The owner chose "to the front fins, short fade" subject to what shapers do. There is no standard; forum shapers describe hard behind the front fins and soft 3 to 6 inches ahead of them (<https://forum.swaylocks.com/t/tail-rail-hard-v-soft/34201>), or sharp to 16 inches from the tail (<https://forum.swaylocks.com/t/hard-rails/12613>). The start follows the fins until the shaper drags an end (proposed).

**Editing**

- **Fewest points.** A curve the app makes, from a preset, a new board or an old file, has the fewest points that keep it within its tolerance: 0.5 mm for the app's own shapes (owner). They stand as wide apart as that allows, so each can be taken hold of. The shaper may add more.
- Handles are points on the curve (owner). The surface's controls are solved from them exactly, by interpolation, not by a fit.
- The side view edits the rocker and the centre (stringer) curves only. The dome or flatness of the deck, and the base shape of the bottom, are edited in the cross-section (owner, second answer the same day; it replaces "sections are a live view"). What is stored stays curves along the board.
- Every feature opens on common presets, simple to pick; power users go deeper and edit at a fine level. Presets and defaults come from research into real surfboard design (owner; now a rule in `.claude/CLAUDE.md`). Built on the current boards: `feature-presets.md`.
- A new board opens on the usual fins and shape for its kind straight away (owner, "Fins and shape now"), although the new engine's preview refuses it until hard edges and bottom features are built.
- The Fish starter board is a real fish, 5'8 by 21 in (owner). Built.
- The 3D board follows a drag, drawn more coarsely, and sharpens on release (owner). It is the same surface at a coarser mesh, never a second one.

**Old boards**

- Converted once on opening, with a report of how far the board moved. No copy of the original is kept in the file (owner). The file on disk changes only when the shaper saves.
- `.brd` export is dropped; opening `.brd` stays (owner; settles decision 2).

**Asymmetric boards**

- These may differ by side: outline and tail, rails, bottom features and fins. Deck and rocker are shared (owner; settles D11 for the bottom).
- The two sides are called left and right, as seen standing on the board and facing the nose (owner, 2026-12-24).

**Bottom**

- Each concave or vee either runs off the tail or fades before it. The shaper controls which, and the control and its effect are easy to see (owner). This replaces "zero at both ends, 10 cm from the tips" in `bottom-features-authoring.md` 2 for the tail end, so the term must be carried through the tail edge.
- A channel leaves as a crisp cut on a straight path (owner; exit decisions 1, 3 and 9 of `convert-channel-exit.md`). Its decisions 2 and 4 to 8 need no answer any more: a channel is now cut out of the board, and nothing has to move to make it fit. What the board gets in each case is in `core-channels.md` 15.
- The steep side of a wedge channel is toward the rail (owner, 2026-12-24).
- Thin foam: warn and show where, and stop at a minimum (owner: 3 mm). The warning starts at 12 mm. Both numbers can be changed.

**Tail**

- Wings: one pair, two or more pairs, one side only. Bat tail is its own shape in the picker (owner).
- A notch has its own edge, which the shaper can edit. The deck runs down into the cut-out by a large fillet or chamfer, from about 10 mm to 100 mm or more; the bottom keeps a crisp edge. The size varies from the tips to the centre (owner). It must be limited by the width of the tips, where there is less room.
- A new fish or swallow starts with that edge: 10 mm at the tips, and in the middle 40 mm on a fish and 20 mm on a swallow (owner, 2026-12-24).

**Exports**

- STEP, STL, and PDF or DXF templates all matter (owner).
- STEP is one closed solid with a named face for each element, plus the fin boxes as extra shapes (owner).

**Testing**

- The owner first, then two or three invited shapers with a private link and a task list (owner).

## 2. Work left, in order

The old engine goes only after the new one does everything the app does today.

1. **Before others test.** Done.
   - One rail along the whole board. Every usual tail on every starting board builds, 72 boards, and nothing that should be smooth turns by more than 0.05 degrees (the worst is 0.049, measured on 2026-12-25).
   - The seven Shape3D test files open, and so do five real Shape3D boards and one real BoardCAD board (`old-boards.md` 7).
   - The tester's guide with its task list and a report to copy ("Try this version", open at once with `?try=1`).
2. **Core.** Done, as `core-design.md` has it (approved on 2026-12-23): the stored board, its surface, hard edges, and direct editing with no fit. Its screen (`/app?engine=curves`) shapes the outline and tail, the rocker, the deck, the bottom, the rails and the fins.
3. **Concave and vee.** Done, with the run-off or fade control. The vee and the hollows drawn into an old board are taken out of it at import (step 6).
4. **Exports and readers.** Done: the numbers and the comparison with another board, saving and opening, fins, PDF and DXF, STEP with the fin boxes and STL (`step-export.md`), the share video, a link to a board (`board-file.md`). Left: a check in a CAD program, a slicer and on paper, which is the owner's.
5. **Notch edge** with its deck fillet or chamfer: done (`core-notch-edges.md`). Left of **channels** with their exits (`core-channels.md`) and of **asymmetric boards** with a rail for each side (`core-two-sides.md`): what `switch-over.md` 1 says; the surfaces of both are built.
6. **Conversion of old boards.** Done, with the report on the screen (`old-boards.md`). A cut through the tail of a Shape3D file becomes a swallow tail; its other cut layers are left out and named. The bottoms of seven of the nine real boards are within the 0.5 mm that is wanted. Two are not and the report says so: one is 0.71 mm off 2 mm from its tail, one 0.83 mm. Its channels, a fin on one side only and a right side of its own are kept. Left: channels on a board whose two sides differ, which the engine does not build yet.
7. **Remove the old engine**, then the user docs. What has to be there first, and what is taken out: `switch-over.md`.
8. **The hollow wood templates**: a complete overhaul (owner, 2026-12-24), in a session and a branch of their own once the editor has settled. Not part of step 7.
9. **New tools.** Done: wings, one or two pairs, and the bat tail (`wings.md`); rail copy and paste; a curve for each rail number; resizing the whole board; life size on the screen; finding a command; the drawings' colours and grid; hard lines anywhere on the rail, also where it meets the deck; a tail cut of the shaper's own; handles on the 3D board; level lines. One more pair of wings, or a wing on one side only. Shape3D cut layers: step 6.
10. **After the owner's test: the newer 3D viewer work** (owner, 2026-12-25). Main's studio view is in. The branch `claude/funny-hawking-pot8b9` (`8b17b88`, 2026-12-21) never reached main and is written for the old engine, so what is wanted of it is rebuilt on the new screen, not merged. Keep that branch until then. It has:
    - moving about: an orbit that keeps the board upright beside the free one, level, fit the board or the chosen section, turn about a point that was double-clicked, back and forward through views, zoom in percent, glide after a flick, keys;
    - a picture of the deck, the bottom, the side or an angled view as a PNG with a clear background;
    - colours for slope and for concave depth, a mesh check, and the shaping lines (widest line, deck edge, tuck) in 3D and on the drawings;
    - the graphics designer: colours for deck, bottom and rails, stripes, borders, pinlines, logos and pictures in a stack of layers, kept in the board's file (`docs/design/graphics-designer.md` there);
    - kept versions of a board to compare with, and which layers a drawing shows.
11. **After the owner's test: one check of the finished rail** in place of two (`core-design.md`, "Where the ring's limit is not kept"). It also lets the 11 sets of channels build that are refused beside a bevelled notch (`core-channels.md` 8).

## 3. Still open

- Licence and wording (`one-model-plan.md` decision 3), before the user docs.
