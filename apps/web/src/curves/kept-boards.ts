// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The boards the new screen keeps in this browser (docs/design/board-file.md): the one on the desk, and the last few
 * worked on. Each is kept as the text of its file, so what comes back is checked like any file. The names are this
 * screen's own: nothing of the older editor's is read or written here.
 */
import { readRaw, readStored, writeStored } from '../persisted';

const DESK = 'bs.curves.desk';
const RECENT = 'bs.curves.recent';
const MOST = 8;

export interface Kept {
  readonly id: string;
  readonly name: string;
  /** The board as its file's text. */
  readonly file: string;
  /** It has changed since it was last saved to a file. */
  readonly changed: boolean;
  /** When it was last kept, ms since 1970. */
  readonly at: number;
}

const isKept = (v: unknown): v is Kept => {
  const k = v as Partial<Kept> | null;
  return (
    typeof k?.id === 'string' &&
    typeof k.name === 'string' &&
    typeof k.file === 'string' &&
    typeof k.changed === 'boolean' &&
    typeof k.at === 'number'
  );
};

/** The board that was on the desk, or null: none was. A record that cannot be read comes back with no file. */
export function readDesk(): Kept | null {
  const raw = readRaw(DESK);
  if (raw === null) return null;
  return readStored(DESK, null, (v) => (isKept(v) ? v : null)) ?? unreadable(raw);
}
const unreadable = (file: string): Kept => ({ id: '', name: '', file, changed: true, at: 0 });

/** The last boards worked on, newest first. */
export const readRecent = (): readonly Kept[] =>
  readStored<readonly Kept[]>(RECENT, [], (v) => (Array.isArray(v) ? v.filter(isKept) : []));

/** Keeps the board on the desk, and among the recent ones if `listed`. False: the browser would not. */
export function keepBoard(board: Kept, listed: boolean): boolean {
  const desk = writeStored(DESK, board);
  if (!listed) return desk;
  const others = readRecent().filter((k) => k.id !== board.id && k.file !== board.file);
  return writeStored(RECENT, [board, ...others].slice(0, MOST)) && desk;
}

export function forgetBoard(id: string): void {
  writeStored(
    RECENT,
    readRecent().filter((k) => k.id !== id),
  );
}
