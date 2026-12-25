// SPDX-License-Identifier: GPL-3.0-or-later
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';
import { recordRecentBoard } from '../recent-boards';
import { saveSession } from '../session-store';
import { readOlderBoards } from './older-boards';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('indexedDB', new IDBFactory());
});

it('finds the board that is open in the normal editor and its recent ones, and writes nothing', async () => {
  recordRecentBoard('Egg', '{"metadata":{"model":"Egg"}}');
  recordRecentBoard('Fish', '{"metadata":{"model":"Fish"}}');
  await saveSession({ boardJson: '{"metadata":{"model":"Gun"}}' });
  const before = localStorage.getItem('bs.recent');
  const found = await readOlderBoards();
  expect(found.map((b) => b.name)).toEqual(['Gun', 'Fish', 'Egg']);
  expect(found[1]!.file).toBe('{"metadata":{"model":"Fish"}}');
  expect(found.every((b) => Math.abs(b.at - Date.now()) < 60_000)).toBe(true);
  expect(localStorage.getItem('bs.recent')).toBe(before);

  // its second engine's document of the same board says more of it
  await saveSession({ boardJson: '{}', sectionsJson: '{"meta":{"name":"Gun 2"}}' });
  expect((await readOlderBoards())[0]).toMatchObject({
    name: 'Gun 2',
    file: '{"meta":{"name":"Gun 2"}}',
  });
});

it('finds none in a browser that never had that editor open, and leaves no trace', async () => {
  expect(await readOlderBoards()).toEqual([]);
  expect([await indexedDB.databases(), localStorage.length]).toEqual([[], 0]);
});
