// SPDX-License-Identifier: GPL-3.0-or-later
/** The view-only layout's words and its menu tidy: what is left of a menu when some of its items are withheld. */
import type { MenuItem } from '@openshaper/ui';
import { describe, expect, it } from 'vitest';
import { tidyMenu, VIEW_ONLY_NOTE } from './view-only';

const action = (label: string): MenuItem => ({ kind: 'action', label, onSelect: () => {} });
const check = (label: string): MenuItem => ({
  kind: 'checkbox',
  label,
  checked: false,
  onSelect: () => {},
});
const sep: MenuItem = { kind: 'separator' };
const label = (text: string): MenuItem => ({ kind: 'label', label: text });
const shape = (items: MenuItem[]) =>
  items.map((i) => (i.kind === 'separator' ? '---' : `${i.kind === 'label' ? '#' : ''}${i.label}`));

describe('the note', () => {
  it('is one short plain line that says editing needs a larger screen', () => {
    expect(VIEW_ONLY_NOTE).toBe('Editing needs a larger screen.');
    expect(VIEW_ONLY_NOTE.length).toBeLessThan(50);
    expect(VIEW_ONLY_NOTE).not.toMatch(/sorry|unfortunately|cannot|can't/i);
  });
});

describe('tidyMenu', () => {
  it('gives a well-formed menu back as it was', () => {
    const menu = [
      label('New'),
      action('A'),
      sep,
      action('B'),
      action('C'),
      sep,
      label('Units'),
      check('mm'),
    ];
    expect(tidyMenu(menu)).toEqual(menu);
  });

  it('drops a separator at the start, at the end, and one that follows another', () => {
    expect(shape(tidyMenu([sep, action('A'), sep, sep, action('B'), sep]))).toEqual([
      'A',
      '---',
      'B',
    ]);
  });

  it('drops a label with no row under it, wherever the rows went', () => {
    expect(shape(tidyMenu([label('Overlays'), sep, label('Units'), check('mm')]))).toEqual([
      '#Units',
      'mm',
    ]);
    expect(shape(tidyMenu([action('A'), sep, label('Zoom')]))).toEqual(['A']);
    expect(shape(tidyMenu([label('Zoom'), label('Units'), check('mm')]))).toEqual(['#Units', 'mm']);
  });

  it('leaves a menu with nothing in it', () => {
    expect(tidyMenu([sep, label('Overlays'), sep])).toEqual([]);
    expect(tidyMenu([])).toEqual([]);
  });

  it('does not change the items it keeps', () => {
    const a = action('A');
    expect(tidyMenu([sep, a])[0]).toBe(a);
  });
});
