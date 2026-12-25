// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The desk of the new screen: the store of the board on it, which file that board is, and keeping it in the browser.
 *
 * A board is known by the objects the store holds of it, so that an undo past the opening of another board brings back
 * the first one's name and file too, and a save then never writes a board over another's file.
 */
import type { ConversionReport } from '@openshaper/board2/convert/report';
import type { CurvesBoard } from '@openshaper/board2/core';
import { createCurvesStore, type CurvesStore } from '@openshaper/store/curves';
import {
  BOARD_FILE_LIMITS,
  OLDER_EDITOR,
  readBoardFile,
  READER,
  STARTERS,
  TOO_BIG,
  writeBoardFile,
} from './engine';
import { fileNameOf, saveText, type FileHandle } from './file-access';
import { forgetBoard, keepBoard, readDesk, readRecent, type Kept } from './kept-boards';
import { readOldFile } from './old-files';
import { openLink } from './share-link';

interface Doc {
  readonly id: string;
  name: string;
  /** The text as last saved or opened; null: changed since, by what is not known any more. */
  saved: string | null;
  /** The file it is saved to again without asking. */
  file: FileHandle | null;
  /** A starting board's own text: while it is still that, it takes no place among the recent ones. */
  readonly untouched: string | null;
  /** It came from a file of this computer. */
  readonly fromFile: boolean;
  /** It came by a link and is only looked at: it is not kept in the browser, where the person's own board stays. */
  visiting: boolean;
  /**
   * It was an older board: how far opening it moved it, and the board that was on the desk before. Until the shaper has
   * said to keep it.
   */
  converted: { readonly report: ConversionReport; readonly before: CurvesBoard } | null;
}

export interface DeskView {
  readonly name: string;
  /** The board on the desk as it was opened. */
  readonly opened: CurvesBoard;
  readonly changed: boolean;
  readonly visiting: boolean;
  /** An older board is being converted. The one on the desk stays in use until then. */
  readonly converting: boolean;
  /** What the conversion of this board did to it, until the shaper has said to keep it. */
  readonly report: ConversionReport | null;
  /** Something the shaper should know, in full sentences. */
  readonly notice: string | null;
  /** The other boards worked on lately, newest first. */
  readonly recent: readonly Kept[];
}

export interface Desk {
  readonly store: CurvesStore;
  subscribe(listener: () => void): () => void;
  view(): DeskView;
  dismiss(): void;
  rename(name: string): void;
  openNew(name: string): void;
  openRecent(id: string): void;
  openFile(file: File, handle?: FileHandle): Promise<void>;
  /** The board of a share link's payload, to look at. */
  openShared(payload: string): Promise<void>;
  /** The board that is looked at becomes one of the person's own. */
  keepShared(): void;
  keepConverted(): void;
  /** Lets go of the converted board: the one that was there before is on the desk again. */
  closeConverted(): void;
  /** A picker or the reading of a file went wrong. */
  openFailed(): void;
  /** To the board's own file; a copy goes where the person says and leaves the board's own file as it was. */
  save(copy?: boolean): Promise<void>;
  /** Keeps the board in the browser, if it is not kept as it is. */
  keep(): void;
}

const newDoc = (name: string, rest: Partial<Doc> = {}): Doc => ({
  // not `randomUUID`, which needs a secure context
  id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
  name,
  saved: null,
  file: null,
  untouched: null,
  fromFile: false,
  visiting: false,
  converted: null,
  ...rest,
});

/** A starting board as a board of its own. */
const starter = (name: string): { board: CurvesBoard; doc: Doc } => {
  const found = STARTERS.find((s) => s.name === name) ?? STARTERS[0]!;
  const board = { ...found.board };
  const text = writeBoardFile(found.name, board);
  return { board, doc: newDoc(found.name, { saved: text, untouched: text }) };
};

type BoardRead =
  | {
      readonly ok: true;
      readonly name: string;
      readonly board: CurvesBoard;
      /** An older board's: what its conversion did to it. */
      readonly report?: ConversionReport;
    }
  | { readonly ok: false; readonly why: string };

const OTHER_PROGRAMS = /\.(brd|s3dx?|srf)$/i;

/**
 * A board's file as a board, or why not, in words for the shaper. A board of the older editor or of another program is
 * converted, which takes a second or two: `converting` is told when that begins.
 */
export async function readBoardFrom(file: File, converting: () => void): Promise<BoardRead> {
  const no = (why: string) =>
    ({ ok: false, why: `“${file.name}” was not opened. ${why}` }) as const;
  if (file.size > BOARD_FILE_LIMITS.characters) return no(TOO_BIG);
  let got: BoardRead | null = OTHER_PROGRAMS.test(file.name)
    ? null
    : readBoardFile(await file.text());
  if (!got || (!got.ok && got.why === OLDER_EDITOR)) {
    converting();
    got = await readOldFile(file);
  }
  if (!got.ok) return no(got.why);
  const name =
    got.name.trim() || file.name.replace(/(\.board)?(\.json)?$/i, '').replace(OTHER_PROGRAMS, '');
  return { ...got, name: name.slice(0, BOARD_FILE_LIMITS.name) };
}

const NOT_KEPT = 'This browser would not keep the board. Save it to a file to keep it.';

export function createDesk(): Desk {
  const docs = new Map<string, Doc>();
  const docOf = new WeakMap<CurvesBoard, Doc>();
  const openedAs = new WeakMap<Doc, CurvesBoard>();
  let notice: string | null = null;
  /** That the browser will not keep the board is said once. */
  let warned = false;
  /** Counts the openings, so that a slow one does not undo a newer one. */
  let openings = 0;
  let converting = false;

  const kept = readDesk();
  const read = kept && readBoardFile(kept.file);
  let first: { name: string; board: CurvesBoard };
  let current: Doc;
  if (kept && read?.ok) {
    const text = writeBoardFile(read.name, read.board);
    const listed = readRecent().some((k) => k.id === kept.id);
    current = {
      ...newDoc(read.name, { saved: kept.changed ? null : text, untouched: listed ? null : text }),
      id: kept.id,
    };
    first = { name: read.name, board: read.board };
  } else {
    const fresh = starter(STARTERS[0]!.name);
    current = fresh.doc;
    first = { name: current.name, board: fresh.board };
    if (read && !read.ok)
      notice = `The board kept in this browser cannot be opened. ${read.why} Here is a ${current.name} to go on with.`;
  }
  docs.set(current.id, current);
  docOf.set(first.board, current);
  openedAs.set(current, first.board);
  const store = createCurvesStore(first, READER);
  /** The board the engine may yet refuse, with nothing to go back to. */
  const restored = read?.ok ? first.board : null;

  const textNow = (): string => writeBoardFile(current.name, store.getState().board);
  const entry = (text: string) => ({
    id: current.id,
    name: current.name,
    file: text,
    changed: text !== current.saved,
  });
  // what the browser has: a board that is only looked at is not written again, nor one that stands in for a bad one
  let inBrowser = JSON.stringify(entry(textNow()));

  const listeners = new Set<() => void>();
  let view: DeskView;
  const emit = (): void => {
    view = {
      name: current.name,
      opened: openedAs.get(current)!,
      changed: textNow() !== current.saved,
      visiting: current.visiting,
      converting,
      report: current.converted?.report ?? null,
      notice,
      recent: readRecent().filter((k) => k.id !== current.id),
    };
    listeners.forEach((l) => l());
  };
  const say = (what: string | null): void => {
    notice = what;
    emit();
  };

  const keep = (): void => {
    if (current.visiting) return;
    const next = entry(textNow());
    const key = JSON.stringify(next);
    if (key === inBrowser) return;
    const listed = next.file !== current.untouched || readRecent().some((k) => k.id === next.id);
    if (keepBoard({ ...next, at: Date.now() }, listed)) inBrowser = key;
    else if (!warned) {
      warned = true;
      notice = NOT_KEPT;
    }
  };

  const fallBack = (why: string): void => {
    const fresh = starter(STARTERS[0]!.name);
    current = fresh.doc;
    docs.set(current.id, current);
    docOf.set(fresh.board, current);
    openedAs.set(current, fresh.board);
    last = fresh.board;
    inBrowser = JSON.stringify(entry(writeBoardFile(current.name, fresh.board)));
    store.setState({ name: current.name, board: fresh.board, refusal: null });
    say(
      `The board kept in this browser cannot be built. ${why} Here is a ${current.name} to go on with.`,
    );
  };

  let last = first.board;
  store.subscribe(({ board, editing, refusal, past }) => {
    // the engine says no to the kept board itself. Later, so that all who listen have this answer first
    if (refusal !== null && board === restored && board === last && !past.length && !editing)
      queueMicrotask(() => store.getState().board === restored && fallBack(refusal));
    // a drag is kept when it is over
    if (editing || board === last) return;
    const doc = docOf.get(board) ?? current;
    // a file the engine would not have: it is not one of the boards worked on
    if (refusal !== null && doc !== current && current.fromFile) forgetBoard(current.id);
    // nothing of the person's was changed, so the store's own words for it do not fit
    if (refusal !== null && doc !== current && current.visiting)
      queueMicrotask(() => {
        store.setState({ refusal: null });
        say(`That shared board cannot be built. ${refusal}`);
      });
    docOf.set(board, doc);
    current = doc;
    last = board;
    keep();
    emit();
  });

  const open = (doc: Doc, board: CurvesBoard): void => {
    const { endEdit, open: put } = store.getState();
    // a held arrow key
    endEdit();
    // a board that was only looked at leaves no step behind: undo goes to the person's own
    const visited = current.visiting;
    openings++;
    converting = false;
    notice = null;
    docs.set(doc.id, doc);
    docOf.set(board, doc);
    openedAs.set(doc, board);
    put(doc.name, board);
    if (visited) store.setState(({ past }) => ({ past: past.slice(0, -1) }));
  };

  /** After the drag that is going on, if any: a board that was waited for does not come in the middle of it. */
  const letGo = (): Promise<void> =>
    new Promise((done) => {
      if (!store.getState().editing) return done();
      const stop = store.subscribe(({ editing }) => {
        if (editing) return;
        stop();
        done();
      });
    });

  emit();
  return {
    store,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    view: () => view,
    dismiss: () => say(null),
    rename: (to) => {
      const name = to.trim().slice(0, BOARD_FILE_LIMITS.name);
      if (!name || name === current.name) return;
      current.name = name;
      // the next save asks where, under the new name, and the old file is left as it was
      current.file = null;
      keep();
      emit();
    },
    openNew: (name) => {
      const { doc, board } = starter(name);
      open(doc, board);
    },
    openRecent: (id) => {
      const found = readRecent().find((k) => k.id === id);
      if (!found) return;
      const got = readBoardFile(found.file);
      if (!got.ok) return say(`“${found.name}” was not opened. ${got.why}`);
      const doc = docs.get(id) ?? { ...newDoc(got.name), id };
      doc.name = got.name;
      doc.saved = found.changed ? null : writeBoardFile(got.name, got.board);
      open(doc, got.board);
    },
    openFile: async (file, handle) => {
      const mine = ++openings;
      const got = await readBoardFrom(file, () => {
        converting = true;
        emit();
      });
      if (got.ok && got.report) await letGo();
      if (mine !== openings) return;
      converting = false;
      if (!got.ok) return say(got.why);
      const { name, board, report } = got;
      // a converted board has no file yet: the older one is never written over
      const its: Partial<Doc> = report
        ? { converted: { report, before: store.getState().board } }
        : { saved: writeBoardFile(name, board), file: handle ?? null };
      open(newDoc(name, { ...its, fromFile: true }), board);
    },
    openShared: async (payload) => {
      const got = await openLink(payload);
      if (!got.ok) return say(got.why);
      open(newDoc(got.name, { visiting: true }), got.board);
    },
    keepShared: () => {
      if (!current.visiting) return;
      current.visiting = false;
      keep();
      emit();
    },
    keepConverted: () => {
      current.converted = null;
      emit();
    },
    closeConverted: () => {
      const { id, converted } = current;
      if (!converted) return;
      const { endEdit, open: put } = store.getState();
      endEdit();
      put(docOf.get(converted.before)!.name, converted.before);
      forgetBoard(id);
      emit();
    },
    openFailed: () => {
      converting = false;
      say('The file could not be read.');
    },
    save: async (copy = false) => {
      const { board, editing } = store.getState();
      if (editing) return;
      const doc = current;
      const text = writeBoardFile(doc.name, board);
      try {
        const file = await saveText(text, fileNameOf(doc.name), copy ? null : doc.file);
        if (file === undefined || copy) return;
        doc.file = file;
        doc.saved = text;
        // before keeping, which may have something to say
        notice = null;
        keep();
        emit();
      } catch {
        doc.file = null;
        say('The board could not be saved to that file. Choose Save to try again.');
      }
    },
    keep: () => {
      if (store.getState().editing) return;
      keep();
      emit();
    },
  };
}
