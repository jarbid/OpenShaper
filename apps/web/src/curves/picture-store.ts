// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The pictures to trace over: one under the outline and one under the side view. They are kept in this browser, in a
 * database of their own, never in a board's file and never sent anywhere. They stay when another board is opened.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import { createStore, type StoreApi } from 'zustand/vanilla';
import { objectStore, openSingleStoreDb, promisify } from '../idb';
import { readRaw, writeRaw } from '../persisted';
import { lowestOf, readCurve } from './engine';
import { frameOf, type Mark, type Marks, type PictureView, type Turned } from './picture-placing';

export interface Look extends Turned {
  readonly marks: Marks;
  /** Placed by the board's two ends: `marks.to` follows the length of the board that is open. */
  readonly byEnds: boolean;
  /** How strongly it shows, 0 to 1. */
  readonly strength: number;
  readonly shown: boolean;
}

export interface Picture extends Look {
  readonly image: ImageBitmap;
  readonly file: Blob;
}

export interface Placing {
  /** Another for each placing, so that the picture's view starts fitted. */
  readonly id: number;
  readonly view: PictureView;
  readonly image: ImageBitmap;
  readonly file: Blob;
  readonly taps: readonly Mark[];
  /** By the board's two ends, or by two places a known way apart, the first that far from the tail, cm. */
  readonly by: 'ends' | { readonly from: number; readonly distance: number };
}

export interface PicturesState {
  readonly pictures: Partial<Record<PictureView, Picture>>;
  readonly placing: Placing | null;
  /** What could not be done, in plain words. */
  readonly said: string | null;
  load(): Promise<void>;
  choose(view: PictureView, file: Blob): Promise<void>;
  /** Marks the picture anew, by the ends or by a distance. */
  placeAgain(view: PictureView, by?: Placing['by']): void;
  tap(mark: Mark, board: CurvesBoard): void;
  cancel(): void;
  /** Changes how it is shown; `keep` false while a slider is still held. */
  change(view: PictureView, to: Partial<Look>, keep?: boolean): void;
  takeAway(view: PictureView): void;
}

export type Pictures = StoreApi<PicturesState>;

export const PICTURES_DB = 'bs.curves.pictures';
const TABLE = 'pictures';
/** Set once a picture has been kept: until then there is no database, and none is made to look. */
const KEPT = 'bs.curves.pictures';
export const UNREADABLE = 'That file could not be read as a picture.';
const NOT_KEPT = 'This browser would not keep the picture: it is here until the page is closed.';
const VIEWS: readonly PictureView[] = ['outline', 'side'];
/** A picture's longer side is held to this, px: a camera's whole photo would slow every drag over it. */
const LARGEST = 2048;

export async function decodePicture(file: Blob): Promise<ImageBitmap> {
  const image = await createImageBitmap(file);
  const by = LARGEST / Math.max(image.width, image.height);
  if (by >= 1) return image;
  const small = await createImageBitmap(image, {
    resizeWidth: Math.round(image.width * by),
    resizeHeight: Math.round(image.height * by),
    resizeQuality: 'high',
  });
  image.close();
  return small;
}

/** How many marks a placing takes. */
export const marksWanted = ({ view, by }: Placing): number =>
  view === 'side' && by === 'ends' ? 3 : 2;

function marksOf(placing: Placing, board: CurvesBoard): Marks {
  const [a, b, low] = placing.taps;
  const { by, view } = placing;
  if (by === 'ends') {
    const ground = view === 'side' ? lowestOf(board.rocker, board.length) : 0;
    return { a: a!, b: b!, low: low ?? a!, from: 0, to: board.length, ground };
  }
  // the first place is taken to be on the board's bottom there
  const from = Math.max(0, Math.min(board.length, by.from));
  const ground = view === 'side' ? readCurve(board.rocker, board.length)(from / board.length) : 0;
  return { a: a!, b: b!, low: a!, from, to: from + by.distance, ground };
}

const isLook = (v: unknown): v is Look => {
  const look = v as Partial<Look> | null;
  const m = look?.marks;
  const numbers = [look?.strength, look?.turn, m?.from, m?.to, m?.ground];
  for (const mark of [m?.a, m?.b, m?.low]) numbers.push(mark?.u, mark?.v);
  return typeof look?.byEnds === 'boolean' && numbers.every((n) => Number.isFinite(n));
};

export function createPictures(
  factory: IDBFactory | undefined = globalThis.indexedDB,
  decode: (file: Blob) => Promise<ImageBitmap> = decodePicture,
): Pictures {
  /** Counts what was done to a view, so that a slow reading does not undo something newer. */
  const done: Record<PictureView, number> = { outline: 0, side: 0 };

  const inDb = async <T>(
    mode: IDBTransactionMode,
    act: (table: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> => {
    const db = await openSingleStoreDb(factory!, PICTURES_DB, 1, TABLE, 'key');
    try {
      return await promisify(act(objectStore(db, TABLE, mode)));
    } finally {
      db.close();
    }
  };

  return createStore<PicturesState>((set, get) => {
    /** The file is written once; how it is shown, at every change. */
    const keep = (view: PictureView, withFile: boolean): void => {
      writeRaw(KEPT, 'yes');
      const picture = get().pictures[view]!;
      const { image: _, file, ...look } = picture;
      const writes = [inDb('readwrite', (t) => t.put({ key: `${view}.look`, look }))];
      if (withFile) writes.push(inDb('readwrite', (t) => t.put({ key: `${view}.file`, file })));
      Promise.all(writes).catch(() => set({ said: NOT_KEPT }));
    };
    const put = (view: PictureView, picture: Picture | undefined): void => {
      const was = get().pictures[view];
      set({ pictures: { ...get().pictures, [view]: picture } });
      if (was && was.image !== picture?.image) was.image.close();
    };

    return {
      pictures: {},
      placing: null,
      said: null,
      async load() {
        if (!readRaw(KEPT)) return;
        await Promise.all(
          VIEWS.map(async (view) => {
            const before = done[view];
            try {
              const file = await inDb('readonly', (t) => t.get(`${view}.file`));
              const look = await inDb('readonly', (t) => t.get(`${view}.look`));
              const blob = (file as { file?: Blob } | undefined)?.file;
              const kept = (look as { look?: unknown } | undefined)?.look;
              if (!blob || !isLook(kept)) return;
              const image = await decode(blob);
              if (done[view] === before) put(view, { ...kept, image, file: blob });
              else image.close();
            } catch {
              // nothing to trace over is a fine way to start
            }
          }),
        );
      },
      async choose(view, file) {
        const mine = ++done[view];
        set({ said: null });
        let image: ImageBitmap;
        try {
          image = await decode(file);
        } catch {
          set({ said: UNREADABLE });
          return;
        }
        if (done[view] !== mine) {
          image.close();
          return;
        }
        // one that was still being placed is given up
        get().cancel();
        set({ placing: { id: mine, view, image, file, taps: [], by: 'ends' } });
      },
      placeAgain(view, by = 'ends') {
        const { placing, pictures } = get();
        const of = placing?.view === view ? placing : pictures[view];
        if (!of) return;
        const id = ++done[view];
        set({ placing: { id, view, image: of.image, file: of.file, taps: [], by }, said: null });
      },
      tap(mark, board) {
        const { placing, pictures } = get();
        if (!placing) return;
        const next = { ...placing, taps: [...placing.taps, mark] };
        if (next.taps.length < marksWanted(next)) {
          set({ placing: next, said: null });
          return;
        }
        const { view, image, file } = next;
        const was = pictures[view];
        const look: Look = {
          marks: marksOf(next, board),
          byEnds: next.by === 'ends',
          // a turn put right one placing; mirrored belongs to the photo
          mirrored: was?.file === file && was.mirrored,
          turn: 0,
          strength: was?.strength ?? 0.5,
          shown: true,
        };
        // the marks of both ends in one place: start again
        if (!frameOf(view, look.marks, look)) {
          set({ placing: { ...placing, taps: [] } });
          return;
        }
        done[view]++;
        put(view, { ...look, image, file });
        set({ placing: null, said: null });
        keep(view, file !== was?.file);
      },
      cancel() {
        const { placing, pictures } = get();
        if (placing && placing.image !== pictures[placing.view]?.image) placing.image.close();
        set({ placing: null, said: null });
      },
      change(view, to, kept = true) {
        const picture = get().pictures[view];
        if (!picture) return;
        put(view, { ...picture, ...to });
        if (kept) keep(view, false);
      },
      takeAway(view) {
        done[view]++;
        get().cancel();
        put(view, undefined);
        for (const key of [`${view}.look`, `${view}.file`])
          inDb('readwrite', (t) => t.delete(key)).catch(() => {});
      },
    };
  });
}
