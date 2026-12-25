// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createDesk } from './board-desk';
import { readBoardFile, STARTERS, writeBoardFile } from './engine';
import type { FileHandle } from './file-access';
import { shareLink } from './share-link';

const DESK = 'bs.curves.desk';

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
});

/** A file of this computer that remembers what was written to it. */
const fileOnDisk = () => {
  const written: string[] = [];
  const handle: FileHandle = {
    getFile: () => Promise.reject(new Error('not read')),
    createWritable: async () => ({
      write: async (text) => void written.push(text),
      close: async () => {},
    }),
  };
  return { handle, written };
};
const longer = (desk: ReturnType<typeof createDesk>) => desk.store.getState().setLength(200);
const lengthOf = (desk: ReturnType<typeof createDesk>) => desk.store.getState().board.length;

it('is there again on the next visit, with its name, and nothing is written by looking', () => {
  const desk = createDesk();
  expect(localStorage.length).toBe(0);
  longer(desk);
  desk.rename('Mine');
  const next = createDesk();
  expect([next.view().name, lengthOf(next), next.view().changed]).toEqual(['Mine', 200, true]);
});

it('keeps a drag only once it is over', () => {
  const desk = createDesk();
  desk.store.getState().beginEdit();
  longer(desk);
  expect(localStorage.getItem(DESK)).toBeNull();
  desk.store.getState().endEdit();
  expect(lengthOf(createDesk())).toBe(200);
});

it('keeps the boards worked on, and not the starting boards only looked at', () => {
  const desk = createDesk();
  longer(desk);
  desk.openNew('Fish');
  desk.openNew('Longboard');
  expect(desk.view().recent.map((k) => k.name)).toEqual(['Shortboard']);
  desk.openRecent(desk.view().recent[0]!.id);
  expect([desk.view().name, lengthOf(desk)]).toEqual(['Shortboard', 200]);
  // two boards of one name are two boards
  desk.openNew('Shortboard');
  desk.store.getState().setLength(210);
  expect(desk.view().recent.map((k) => k.name)).toEqual(['Shortboard']);
  expect(lengthOf(createDesk())).toBe(210);
});

it('saves to the same file again, and never a board over another’s', async () => {
  const first = fileOnDisk();
  const picker = vi.fn(async () => first.handle);
  Object.assign(window, { showSaveFilePicker: picker });
  const desk = createDesk();
  longer(desk);
  await desk.save();
  desk.store.getState().setLength(190);
  expect(desk.view().changed).toBe(true);
  await desk.save();
  expect([picker.mock.calls.length, first.written.length, desk.view().changed]).toEqual([
    1,
    2,
    false,
  ]);

  const other = fileOnDisk();
  await desk.openFile(
    new File([writeBoardFile('Theirs', STARTERS[1]!.board)], 'theirs.board.json'),
    other.handle,
  );
  expect([desk.view().name, desk.view().changed]).toEqual(['Theirs', false]);
  // undo of the opening: the first board is back, and so is its file
  desk.store.getState().undo();
  expect([desk.view().name, desk.view().changed]).toEqual(['Shortboard', false]);
  await desk.save();
  expect([first.written.length, other.written.length]).toEqual([3, 0]);
  const saved = readBoardFile(first.written[2]!);
  expect(saved.ok && saved.board.length).toBe(190);
});

it('says why a file is not opened, and keeps the board there is', async () => {
  const desk = createDesk();
  const before = desk.store.getState().board;
  await desk.openFile(new File(['{'], 'cut.board.json'));
  expect(desk.view().notice).toBe(
    '“cut.board.json” was not opened. This file is damaged and cannot be opened.',
  );
  await desk.openFile(new File(['p32'], 'old.brd'));
  expect(desk.view().notice).toContain('older editor');
  expect(desk.store.getState().board).toBe(before);
});

it('is not locked out by a kept board it cannot read, and keeps that until another is kept', () => {
  localStorage.setItem(DESK, '{"not":"a board"}');
  const desk = createDesk();
  expect(desk.view().notice).toContain('cannot be opened');
  desk.keep();
  expect(localStorage.getItem(DESK)).toBe('{"not":"a board"}');
  longer(desk);
  expect(lengthOf(createDesk())).toBe(200);
});

it('puts a starting board in place of a kept one the engine refuses', async () => {
  longer(createDesk());
  const kept = localStorage.getItem(DESK);
  const desk = createDesk();
  desk.store.getState().refuse(desk.store.getState().board, 'The rail folds.');
  await Promise.resolve();
  expect(lengthOf(desk)).toBe(STARTERS[0]!.board.length);
  expect(desk.view().notice).toContain('cannot be built. The rail folds.');
  expect(localStorage.getItem(DESK)).toBe(kept);
});

it('says once that the browser will not keep the board, and works on', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  const desk = createDesk();
  longer(desk);
  expect(desk.view().notice).toContain('would not keep');
  desk.dismiss();
  desk.store.getState().setLength(190);
  expect([desk.view().notice, lengthOf(desk)]).toEqual([null, 190]);
});

const linked = async (name: string) => {
  const link = await shareLink(name, STARTERS[1]!.board);
  return link!.slice(link!.indexOf('#curves=') + '#curves='.length);
};

it('only looks at a shared board, and leaves the person’s own where it was', async () => {
  const desk = createDesk();
  longer(desk);
  const kept = localStorage.getItem(DESK);
  await desk.openShared(await linked('Theirs'));
  expect([desk.view().name, desk.view().visiting]).toEqual(['Theirs', true]);
  desk.keep();
  expect(localStorage.getItem(DESK)).toBe(kept);
  expect(lengthOf(createDesk())).toBe(200);

  // another board opened instead: undo goes to the person's own, not back to the visit
  desk.openNew('Fish');
  desk.store.getState().undo();
  expect([lengthOf(desk), desk.view().visiting]).toEqual([200, false]);
});

it('keeps a shared board as the person’s own, beside the one there was', async () => {
  const desk = createDesk();
  longer(desk);
  await desk.openShared(await linked('Theirs'));
  desk.keepShared();
  expect([desk.view().visiting, desk.view().changed]).toEqual([false, true]);
  expect(desk.view().recent.map((k) => k.name)).toEqual(['Shortboard']);
  expect(createDesk().view().name).toBe('Theirs');
});

it('says why a link is not opened, and starts as it would have', async () => {
  const desk = createDesk();
  await desk.openShared('v1.nothing');
  expect(desk.view().notice).toContain('damaged');
  expect([desk.view().name, desk.view().visiting]).toEqual(['Shortboard', false]);
});
