// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Saved versions — named snapshots of the working board, kept in IndexedDB so a design
 * can be compared against an earlier state of itself (the comparison ghost).
 *
 * Same shape and failure policy as session-store.ts: injectable factory, and every
 * function swallows storage failures (private browsing, quota, no IndexedDB) so
 * persistence degrades to "no versions", never to a crash.
 */
import { objectStore, openSingleStoreDb, promisify } from './idb';

export const VERSIONS_DB_VERSION = 1;
/** Most versions kept; saving past it drops the oldest. */
export const MAX_SAVED_VERSIONS = 20;

const DB_NAME = 'bs.versions';
const STORE_NAME = 'versions';

export interface SavedVersion {
  id: string;
  name: string;
  savedAt: number;
  /** Full `.board.json` text (writeBoardJson). */
  boardJson: string;
}

const openDb = (factory: IDBFactory): Promise<IDBDatabase> =>
  openSingleStoreDb(factory, DB_NAME, VERSIONS_DB_VERSION, STORE_NAME, 'id');

const globalFactory = (): IDBFactory | undefined =>
  typeof indexedDB === 'undefined' ? undefined : indexedDB;

const newId = (): string => `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** All saved versions, newest first. Empty when storage is unavailable. */
export async function listVersions(factory?: IDBFactory): Promise<SavedVersion[]> {
  const f = factory ?? globalFactory();
  if (!f) return [];
  try {
    const db = await openDb(f);
    try {
      const all = (await promisify(
        objectStore(db, STORE_NAME, 'readonly').getAll(),
      )) as SavedVersion[];
      return all.sort((a, b) => b.savedAt - a.savedAt);
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

/** Save a version; returns it, or undefined if storage failed. Trims to the newest `MAX_SAVED_VERSIONS`. */
export async function saveVersion(
  name: string,
  boardJson: string,
  factory?: IDBFactory,
): Promise<SavedVersion | undefined> {
  const f = factory ?? globalFactory();
  if (!f) return undefined;
  try {
    const db = await openDb(f);
    try {
      const v: SavedVersion = {
        id: newId(),
        name: name.trim() || 'Version',
        savedAt: Date.now(),
        boardJson,
      };
      await promisify(objectStore(db, STORE_NAME, 'readwrite').put(v));
      const all = (
        (await promisify(objectStore(db, STORE_NAME, 'readonly').getAll())) as SavedVersion[]
      ).sort((a, b) => b.savedAt - a.savedAt);
      for (const old of all.slice(MAX_SAVED_VERSIONS)) {
        await promisify(objectStore(db, STORE_NAME, 'readwrite').delete(old.id));
      }
      return v;
    } finally {
      db.close();
    }
  } catch {
    return undefined;
  }
}

export async function deleteVersion(id: string, factory?: IDBFactory): Promise<void> {
  const f = factory ?? globalFactory();
  if (!f) return;
  try {
    const db = await openDb(f);
    try {
      await promisify(objectStore(db, STORE_NAME, 'readwrite').delete(id));
    } finally {
      db.close();
    }
  } catch {
    /* swallowed by design */
  }
}
