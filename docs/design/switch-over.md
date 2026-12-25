# The switch-over (plan, 2026-12-24)

Status: a plan. The new editor is at `/app?engine=curves`; `/app` still opens today's. **Today's editor goes only when the new one does everything it does (owner)**, but for what is listed as dropped or put off. This note lists what is missing, what is taken out, and in which order. It replaces the order of `swap-inventory.md`, whose list of places that read the old engine still holds.

## 1. What today's editor does and the new one does not yet

In the order proposed for building it.

| Feature                                               | What it needs on the new engine                                                                                                                                                                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Old files (`.brd`, `.s3d`, `.s3dx`, `.srf`, `.board`) | Opened and converted once, with a report. Under way (`engine-requirements.md` 2, step 6). The boards that the browser still keeps from today's editor, the open one and the recent ones, go the same way                 |
| Sharing a board as a link                             | The board's file text in the link itself, and nothing sent to a server. The rules of `share-link.md` stay: the link is cleared before anything is counted, and its size is limited. A board from a link opens to look at |
| Resize                                                | Length, width and thickness together, or each by itself. The board is stored in shares of its length, so the shape goes with it                                                                                          |
| Life-size on screen                                   | A zoom of 1:1                                                                                                                                                                                                            |
| Settings                                              | The colours of the lines, of the board compared with, of the grid and of the fins; the grid on or off                                                                                                                    |
| Finding things                                        | The command palette; links to the docs, the shortcuts, the about page and the support page                                                                                                                               |
| Share video                                           | A rolling board as a short MP4 file, as `main` has it                                                                                                                                                                    |

Built since this list was made: tracing over a picture, rail bands, the spec sheet, comparing with a file, the volume along the board, and the studio 3D view of `main` with its light, shadows and finishes.

**Put off: the hollow wood templates.** They need a complete overhaul (owner, 2026-12-24), in a session and a branch of their own once the editor has settled. `packages/export/src/construction/` is not ported to the new engine, and nothing new is built on it.

**Dropped (owner):** `.brd` export, reference points, and editing on phones, which only show a board.

## 2. Order

1. Section 1, and steps 4 to 6 of `engine-requirements.md`.
2. Testing: the owner, then two or three invited shapers with a task list.
3. `/app` opens the new editor, and today's stays at `/classic` (4). The counted events keep their names, the offline cache holds the new editor's files, and the desktop app is built from the same page.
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
