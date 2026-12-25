// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
/** Files of the older editor and of other programs on the desk. How they are read: ../workers/old-boards.test.ts. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { followFins } from '@openshaper/store/curves';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { openOldBoard } from '../workers/old-boards';
import { createDesk } from './board-desk';
import { readBoardFile, writeBoardFile } from './engine';
import type { OldFileRead } from './old-files';

const FILE = new File(
  [readFileSync(join(import.meta.dirname, '../../../../docs/specs/golden/shortboard.brd'))],
  'My old one.brd',
);
let converted: OldFileRead & { ok: true };
/** Lets the worker answer. */
let answer: () => void;

/** jsdom has no workers: this one answers when it is told to, always the same. */
class Worker {
  onmessage?: (e: { data: OldFileRead }) => void;
  postMessage() {
    answer = () => this.onmessage!({ data: { ...converted, board: { ...converted.board } } });
  }
  terminate() {}
}

beforeAll(async () => {
  converted = (await openOldBoard(FILE)) as typeof converted;
  vi.stubGlobal('Worker', Worker);
});
afterAll(() => void vi.unstubAllGlobals());
beforeEach(() => localStorage.clear());

const opening = async (desk: ReturnType<typeof createDesk>) => {
  const done = desk.openFile(FILE);
  await vi.waitFor(() => expect(desk.view().converting).toBe(true));
  return async () => {
    answer();
    await done;
  };
};
const withOldBoard = async () => {
  const desk = createDesk();
  desk.store.getState().setLength(200);
  await (
    await opening(desk)
  )();
  return desk;
};
const now = (desk: ReturnType<typeof createDesk>) => [
  desk.view().name,
  desk.store.getState().board.length,
];
const old = () => ['My old one', converted.board.length];

it('is put on the desk with what was done to it, as a board with no file yet', async () => {
  const desk = await withOldBoard();
  expect(now(desk)).toEqual(old());
  const { report, changed, converting } = desk.view();
  expect([report, changed, converting]).toEqual([converted.report, true, false]);
  // undo leaves it, and redo comes back to it
  desk.store.getState().undo();
  expect([now(desk), desk.view().report]).toEqual([['Shortboard', 200], null]);
  desk.store.getState().redo();
  expect([now(desk), desk.view().report]).toEqual([old(), converted.report]);
});

it('is one of the person’s boards, and kept without its report', async () => {
  const desk = await withOldBoard();
  desk.keepConverted();
  expect([now(desk), desk.view().report]).toEqual([old(), null]);
  const next = createDesk();
  expect([now(next), next.view().report, next.view().changed]).toEqual([old(), null, true]);
});

it('goes when it is closed, and the board that was there before is back', async () => {
  const desk = await withOldBoard();
  desk.closeConverted();
  expect([now(desk), desk.view().report]).toEqual([['Shortboard', 200], null]);
  expect(desk.view().recent).toEqual([]);
  expect(now(createDesk())).toEqual(['Shortboard', 200]);
});

it('gives way to a board opened meanwhile, and waits for the end of a drag', async () => {
  const desk = createDesk();
  const late = await opening(desk);
  desk.openNew('Fish');
  await late();
  expect([desk.view().name, desk.view().converting]).toEqual(['Fish', false]);

  const done = desk.openFile(FILE);
  await vi.waitFor(() => expect(desk.view().converting).toBe(true));
  desk.store.getState().beginEdit();
  answer();
  await Promise.resolve();
  expect(desk.view().name).toBe('Fish');
  desk.store.getState().endEdit();
  await done;
  expect(now(desk)).toEqual(old());
});

it('is a board like one made here: its file and its edge at the fins are taken as they are', () => {
  const { board } = converted;
  expect(readBoardFile(writeBoardFile('a', board))).toMatchObject({ ok: true, board });
  expect(followFins(board)).toBe(board);
});
