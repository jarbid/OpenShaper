// SPDX-License-Identifier: GPL-3.0-or-later
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, INK, lookStore } from './paper';

/** The module as a page opened afresh has it. */
const anew = async () => {
  vi.resetModules();
  return import('./paper');
};

beforeEach(() => {
  lookStore.reset();
  localStorage.clear();
});

describe('the colours and the grid', () => {
  it('are the drawings’ at once, and still there on the next visit', async () => {
    const watcher = vi.fn();
    const stop = lookStore.subscribe(watcher);
    lookStore.set({ line: '#ff0000' });
    lookStore.set({ gridOn: false });
    stop();
    expect(watcher).toHaveBeenCalledTimes(2);
    expect(INK.line).toBe('#ff0000');
    expect(INK.fill).toBe('#ff000014');

    const next = await anew();
    expect(next.lookStore.get()).toEqual({ ...DEFAULT_LOOK, line: '#ff0000', gridOn: false });
    expect(next.INK.line).toBe('#ff0000');
  });

  it('are all put back at once', async () => {
    lookStore.set({ fins: '#00ff00', grid: '#000000' });
    lookStore.reset();
    expect(lookStore.get()).toEqual(DEFAULT_LOOK);
    expect((await anew()).lookStore.get()).toEqual(DEFAULT_LOOK);
  });

  it('take nothing from the browser that cannot be used', async () => {
    localStorage.setItem('bs.curves.look', '{"line":"red","fins":"#123456","gridOn":"no"}');
    expect((await anew()).lookStore.get()).toEqual({ ...DEFAULT_LOOK, fins: '#123456' });
    localStorage.setItem('bs.curves.look', 'not json');
    expect((await anew()).lookStore.get()).toEqual(DEFAULT_LOOK);
  });
});
