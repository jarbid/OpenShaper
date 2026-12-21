import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_SAVED_VERSIONS, deleteVersion, listVersions, saveVersion } from './saved-versions';

let factory: IDBFactory;
beforeEach(() => {
  factory = new IDBFactory();
});

describe('saved versions', () => {
  it('starts empty, round-trips, lists newest first and deletes', async () => {
    expect(await listVersions(factory)).toEqual([]);
    const a = await saveVersion('first', '{"a":1}', factory);
    await new Promise((r) => setTimeout(r, 5));
    const b = await saveVersion('  ', '{"b":1}', factory);
    expect(b!.name).toBe('Version'); // a blank name still gets a label
    const list = await listVersions(factory);
    expect(list.map((v) => v.id)).toEqual([b!.id, a!.id]);
    expect(list[1]!.boardJson).toBe('{"a":1}');
    await deleteVersion(a!.id, factory);
    expect((await listVersions(factory)).map((v) => v.id)).toEqual([b!.id]);
  });

  it('keeps only the newest MAX_SAVED_VERSIONS', async () => {
    for (let i = 0; i < MAX_SAVED_VERSIONS + 3; i++) {
      await saveVersion(`v${i}`, '{}', factory);
      await new Promise((r) => setTimeout(r, 2));
    }
    const list = await listVersions(factory);
    expect(list).toHaveLength(MAX_SAVED_VERSIONS);
    expect(list.some((v) => v.name === 'v0')).toBe(false);
  });

  it('degrades to nothing without IndexedDB', async () => {
    const broken = {
      open: () => {
        throw new Error('denied');
      },
    } as unknown as IDBFactory;
    expect(await listVersions(broken)).toEqual([]);
    expect(await saveVersion('x', '{}', broken)).toBeUndefined();
  });
});
