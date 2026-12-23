// SPDX-License-Identifier: GPL-3.0-or-later
/** Build: the foam and the glass with the weight, the names saved with the board, and the steps to go back to. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BoardMeta } from '../file-io';
import { activeStore, boardStore, railsStore } from '../store';
import { key, showRails } from '../test/rails-board';
import type { FoamType } from '../weights';
import { BuildPanel } from './BuildPanel';

beforeEach(async () => {
  localStorage.clear();
  await showRails({ plus: [key(20, 0.5), key(100, 0.5), key(170, 0.4)] });
});
afterEach(() => {
  activeStore.use(boardStore);
});

const WEIGHT = { foam: 1.2, cloth: 0.2, resin: 0.5, hardware: 0.25, total: 2.15 };
let saved: BoardMeta = {};
function Build() {
  const [meta, setMeta] = useState<BoardMeta>({ model: 'Shortboard' });
  saved = meta;
  return (
    <BuildPanel
      meta={meta}
      setMeta={setMeta}
      foamType={(meta.foamType as FoamType) ?? 'PU'}
      glassSchedule="4+4"
      weight={WEIGHT}
    />
  );
}
const panel = () => screen.getByRole('region', { name: 'Build panel' });

describe('Build', () => {
  it('has the foam and the glass, with the weight they come to', () => {
    render(<Build />);
    const group = within(panel()).getByRole('region', { name: 'Foam and glass' });
    expect(group.textContent).toContain('2.15 kg');
    fireEvent.change(within(group).getAllByRole('combobox')[0]!, { target: { value: 'EPS' } });
    expect(saved.foamType).toBe('EPS');
  });

  it('has the names saved with the board', () => {
    render(<Build />);
    const info = within(panel()).getByRole('region', { name: 'Board info' });
    const model = within(info).getByDisplayValue('Shortboard');
    fireEvent.change(model, { target: { value: 'Everyday' } });
    expect(saved.model).toBe('Everyday');
  });

  it('has the history once there is an edit to go back to, shut until it is opened', () => {
    render(<Build />);
    expect(within(panel()).queryByRole('button', { name: /^History/ })).toBeNull();
    act(() => railsStore.getState().choosePreset('tail', 'swallow'));
    act(() => railsStore.getState().choosePreset('tail', 'fish'));
    const history = within(panel()).getByRole('button', { name: /^History/ });
    expect(history.textContent).toContain('2 steps');
    expect(within(panel()).queryByText('Tail: Swallow')).toBeNull();
    fireEvent.click(history);
    expect(within(panel()).getByText('Tail: Swallow')).toBeTruthy();
  });
});
