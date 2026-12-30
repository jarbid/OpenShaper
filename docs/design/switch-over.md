# The switch-over (plan, 2026-12-24)

Status: a plan. The new editor is at `/app?engine=curves`; `/app` still opens today's. **Today's editor goes only when the new one does everything it does (owner)**, but for what is listed as dropped or put off. This note lists what is missing, what is taken out, and in which order. It replaces the order of `swap-inventory.md`, whose list of places that read the old engine still holds.

## 1. What today's editor does and the new one does not yet

| Feature                    | What it needs on the new engine                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Channels                   | The surface with its exits through the tail is built (`core-channels.md`), and so is the control in the Bottom step. They are drawn in 3D, in a drag, in the cuts, on the paper and in the DXF, they are in the STEP and the STL file, and a fin in one stands on its floor. A drag is slower with them than the owner's mark (`core-channels.md` 11). Left: a board whose sides differ, which cannot have them |
| A different left and right | Built, from the surface to the paper and the files (`core-two-sides.md`), with the switch _Both sides the same_ and _Left · Both · Right_ on the screen. A drag there is slower than the owner's mark (`core-channels.md` 11)                                                                                                                                                                                   |
| Shape3D's cut layers       | A cut through the tail becomes a swallow tail (`old-boards.md`, 2). A hollow or a channel that was cut out of a board there is left out, and the report on the board says so                                                                                                                                                                                                                                    |

Built since this list was made: opening older files and the boards that the browser still keeps, with a report (`old-boards.md`); a board as a link; resizing; life size on the screen; the colours and the grid; finding a command; the share video; tracing over a picture; rail bands; the spec sheet; comparing with a file; the volume along the board; level lines; hard lines anywhere on the rail; and the studio 3D view of `main` with its light, shadows and finishes.

**Put off: the hollow wood templates.** They need a complete overhaul (owner, 2026-12-24), in a session and a branch of their own once the editor has settled. `packages/export/src/construction/` is not ported to the new engine, and nothing new is built on it.

**Dropped (owner):** `.brd` export, reference points, and editing on phones, which only show a board.

## 2. Order

1. Section 1, and steps 4 to 6 of `engine-requirements.md`.
2. Testing: the owner, then two or three invited shapers with a task list.
3. `/app` opens the new editor, and today's stays at `/classic` (4). What `main` got in December comes with it: the support panel after an export, the event that says the editor is ready (its count from the front page to the editor needs it), and the size of the curvature comb. The counted events keep their names, the offline cache holds the new editor's files, and the desktop app is built from the same page.
4. The old engine and the old editor are taken out (3).
5. The docs pages, `apps/web/src/docs/registry.ts`, the site's texts and its pictures are written for the new editor. `README.md`, `ARCHITECTURE.md` and the project guide with them.

## 3. What is taken out

- `packages/kernel`; `packages/render2d` but for its `viewport.ts`; the older stores in `packages/store/src`; the older engines in `packages/board2/src` (`trim/` and what stands beside it, but for what `clean/` and `core/` still import); the old writers in `packages/export/src`.
- `packages/io` keeps the readers of old files, and gives them to the converter as plain data.
- `apps/web/src` outside `curves/`, but for the shared parts that `tools/curves-boundary.test.ts` lists and the site's pages.
- Tests, golden files and tools that only the old code needs. The golden files of the importers stay.

`tools/curves-boundary.test.ts` already proves that the new editor reaches nothing else, so this can be done in one go.

## 4. Today's editor stays at `/classic` (owner, 2026-12-24)

A pop-up lets people choose between the two. The hollow wood templates stay usable there until their overhaul, and the boards that a browser keeps from today's editor stay within reach: they are kept for each address, so `/classic` is on the same one.

It can be a frozen build of `main`, made with a base path of its own and served beside the new editor. The old code then still comes out of the source (3), and its own source stays public under the tag it was built from. How the frozen build is kept and put in place is settled with step 3.

## 5. To decide

- **Licence and wording** (`one-model-plan.md`, decision 3), before step 5.
- The small choices that were made on the way and that nobody has confirmed: `choices-to-confirm.md`.
