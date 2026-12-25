# The board file of the new engine

How a board of the new engine (`/app?engine=curves`) is saved, opened and kept. What is in a board is
`core-design.md`, section 2.

## Files

Code: `packages/board2/src/core/board-file.ts` (text to board and back), `apps/web/src/curves/board-desk.ts`
(which board is on screen), `kept-boards.ts` (the browser) and `file-access.ts` (the computer).

### The format

A `.board.json` file. Indented JSON, numbers in the shortest form that reads back
to the same number:

```json
{
  "format": "openshaper-curves",
  "version": 1,
  "name": "My board",
  "board": { "model": "curves", "...": "..." }
}
```

`board` is the stored board. Reading it, every object's fields are checked against a table with one line for each
field of its type (a field without a line does not compile), then the board's own rules (`core/validate.ts`). What a
file may hold is capped (`BOARD_FILE_LIMITS`): its size, the length of its lists and the size of its numbers.

A file is never read in part. It is refused with one sentence when it is damaged, is not a board, or breaks a rule of the
board. A file of the older editor (`.board.json` of the other format) or of another program (`.brd`, `.s3d`, `.s3dx`,
`.srf`) is converted instead (`old-boards.md`).

### The version rule

`version` goes up when a file means something it did not, or holds something it could not. A reader refuses a higher
version, a field it has no line for, and a word or a `kind` it does not know, and says that the board was made with a
newer OpenShaper. **Nothing unknown is ever dropped**, because saving again would lose it. So a new optional field
needs no new version: an older app refuses the files that have it and still reads those that do not.

### Saving and opening

- Save writes the board's own file again where the browser can write to a chosen file (the File System Access API);
  elsewhere it downloads. A new name makes the next save ask again, so the file of the old name is left as it was.
- "Save a copy as" writes a copy; the board's own file stays the one it was.
- Opening is one step of undo. Undoing it brings back the earlier board with its name and its file.
- Ctrl/Cmd+S, Ctrl/Cmd+O, or a file dropped on the window. Phones open boards and do not save them.

### A board as a link

`/app#curves=v1.<payload>`: the board file's text, gzipped and in base64url (`apps/web/src/curves/share-link.ts`,
`shareLink` gives a board's). It is in the fragment, which a browser never sends to a server. `share-bootstrap.ts`
takes it out of the address before React and analytics start, and puts `engine=curves` in its place. Pasted into a tab
that already shows the app it leaves the address first, waits in the tab's `sessionStorage`, and the page loads anew:
analytics notes the address of a page that is left. The key is `curves=`; today's editor has `board=`, so neither is
taken for the other.

A link is at most 50,000 characters (the six starting boards give about 1,200). What it unpacks to is held to the
file's limits and checked like a file. The board it holds is **only looked at** until "Keep as my own board": until
then nothing is written to the browser, so the person's own board is there on the next visit.

### Kept in the browser

In `localStorage`, under names of this screen's own. The older editor's records are never written. The boards in them
are offered beside the recent ones, and one that is chosen is converted like any older file.

| Name               | What                                                                           |
| ------------------ | ------------------------------------------------------------------------------ |
| `bs.curves.desk`   | The board on screen                                                            |
| `bs.curves.recent` | The last eight boards worked on, newest first. An untouched starting board not |

Each record is `{ id, name, file, changed, at }`, `file` being the board file's text, so what comes back is checked
like any file. A board is kept after each finished edit, never in the middle of a drag. A kept board that is refused is
not deleted: a starting board is shown with the reason, and the record stays until another board is kept in its place.

Known limits: two tabs that show the same board overwrite each other's record; after a reload the first save asks for
the file again, because the file's handle is not kept.
