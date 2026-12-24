// SPDX-License-Identifier: GPL-3.0-or-later
import { IDBFactory } from 'fake-indexeddb';
import { Blob as NodeBlob } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import { createPictures, UNREADABLE, type Pictures } from './picture-store';
import { STARTERS } from './engine';

const decode = async (file: Blob) => {
  if ((await file.text()) === 'broken') throw new Error('not a picture');
  return { width: 400, height: 200, close: vi.fn() } as unknown as ImageBitmap;
};

const open = (db = new IDBFactory()): Pictures => createPictures(db, decode);
// the page’s own Blob cannot be copied into the test’s database
const blob = (text: string) => new NodeBlob([text]) as unknown as Blob;
const file = () => blob('a picture');

async function placed(pictures: Pictures) {
  const board = STARTERS[0]!.board;
  await pictures.getState().choose('outline', file());
  pictures.getState().tap({ u: 0.1, v: 0.25 }, board);
  pictures.getState().tap({ u: 0.9, v: 0.25 }, board);
  return board;
}

describe('the pictures to trace over', () => {
  it('lies under the drawing once both ends are tapped, and is there again next time', async () => {
    const db = new IDBFactory();
    const pictures = open(db);
    const board = await placed(pictures);
    expect(pictures.getState().placing).toBeNull();
    expect(pictures.getState().pictures.outline).toMatchObject({
      shown: true,
      marks: { from: 0, to: board.length },
    });

    pictures.getState().change('outline', { mirrored: true });
    await vi.waitFor(async () => {
      const again = open(db);
      await again.getState().load();
      expect(again.getState().pictures.outline?.mirrored).toBe(true);
      expect(again.getState().pictures.side).toBeUndefined();
    });
  });

  it('takes three marks under the side view', async () => {
    const pictures = open();
    const board = STARTERS[0]!.board;
    await pictures.getState().choose('side', file());
    pictures.getState().tap({ u: 0.1, v: 0.2 }, board);
    pictures.getState().tap({ u: 0.9, v: 0.1 }, board);
    expect(pictures.getState().pictures.side).toBeUndefined();
    pictures.getState().tap({ u: 0.5, v: 0.3 }, board);
    expect(pictures.getState().pictures.side?.marks.low).toEqual({ u: 0.5, v: 0.3 });
  });

  it('starts a new placing straight, whatever was turned or mirrored before', async () => {
    const pictures = open();
    await placed(pictures);
    pictures.getState().change('outline', { turn: 3, mirrored: true });
    await placed(pictures);
    expect(pictures.getState().pictures.outline).toMatchObject({ turn: 0, mirrored: false });
  });

  it('says so of a file that is no picture, and keeps the one there', async () => {
    const pictures = open();
    await placed(pictures);
    const was = pictures.getState().pictures.outline;
    await pictures.getState().choose('outline', blob('broken'));
    expect(pictures.getState().said).toBe(UNREADABLE);
    expect(pictures.getState().pictures.outline).toBe(was);
  });

  it('keeps the old picture until a new one is placed, and drops it when taken away', async () => {
    const db = new IDBFactory();
    const pictures = open(db);
    await placed(pictures);
    const was = pictures.getState().pictures.outline!;
    await pictures.getState().choose('outline', file());
    expect(pictures.getState().pictures.outline).toBe(was);
    pictures.getState().cancel();
    expect(was.image.close).not.toHaveBeenCalled();

    pictures.getState().takeAway('outline');
    expect(pictures.getState().pictures.outline).toBeUndefined();
    await vi.waitFor(async () => {
      const again = open(db);
      await again.getState().load();
      expect(again.getState().pictures.outline).toBeUndefined();
    });
  });
});
