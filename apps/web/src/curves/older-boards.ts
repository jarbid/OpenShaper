// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The boards that the normal editor keeps in this browser: the one it has open, and its recent ones. They are only read
 * here, and a database that is not there is not made. One that is opened goes the way of any older file (old-files.ts).
 */
import { objectStore, promisify } from '../idb';
import { readStored } from '../persisted';

export interface OlderBoard {
  readonly name: string;
  /** The board as its file's text. */
  readonly file: string;
  /** When it was last kept, ms since 1970. */
  readonly at: number;
}

/** What that editor writes, as far as it can be relied on (`../recent-boards.ts`, `../session-store.ts`). */
interface Written {
  readonly name?: unknown;
  readonly savedAt?: unknown;
  readonly boardJson?: unknown;
  /** The same board as its second engine has it. */
  readonly sectionsJson?: unknown;
}

const boardIn = (record: Written | undefined): OlderBoard[] => {
  const { name, savedAt, boardJson, sectionsJson = boardJson } = record ?? {};
  if (typeof sectionsJson !== 'string') return [];
  const at = new Date(savedAt as string | number).getTime();
  return [{ name: typeof name === 'string' ? name : nameIn(sectionsJson), file: sectionsJson, at }];
};

function nameIn(file: string): string {
  try {
    const { meta, metadata } = JSON.parse(file);
    return String(meta?.name || metadata?.model || UNNAMED);
  } catch {
    return UNNAMED;
  }
}
const UNNAMED = 'Board without a name';

/** The database with the board that is open there, or null: there is none. */
const openSession = (): Promise<IDBDatabase | null> =>
  new Promise((resolve) => {
    const request = indexedDB.open('bs.session');
    request.onupgradeneeded = () => request.transaction!.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });

async function openThere(): Promise<OlderBoard[]> {
  const db = await openSession();
  if (!db) return [];
  try {
    return boardIn(
      await promisify<Written | undefined>(objectStore(db, 'session', 'readonly').get('current')),
    );
  } finally {
    db.close();
  }
}

/** Newest first, and each board once. */
export async function readOlderBoards(): Promise<readonly OlderBoard[]> {
  const recent = readStored<OlderBoard[]>('bs.recent', [], (list) =>
    Array.isArray(list) ? list.flatMap(boardIn) : [],
  );
  const open = await openThere().catch(() => []);
  return [...open, ...recent.filter((r) => r.file !== open[0]?.file)];
}
