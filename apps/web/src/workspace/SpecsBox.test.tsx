// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The specs under the editor panel: the headline, the volume and the weight always there, in the display unit; the whole
 * readout one press away, with nothing in it that is already said above it; and the distance from a ghost.
 */
import type { BoardSpecs } from '@openshaper/store';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lengthUnitByKey } from '../format';
import { longitudinalFor } from '../longitudinal';
import { DEFAULT_SIDEBAR_STATE } from '../sidebar-sections';
import { activeStore, boardStore } from '../store';
import { key, showRails } from '../test/rails-board';
import { SpecsBox, type SpecsBoxProps } from './SpecsBox';

// The workspace only shows a rails board, whose readout has no classic interpolation model to offer.
beforeEach(async () => {
  localStorage.clear();
  await showRails({ plus: [key(20, 0.5), key(100, 0.5), key(170, 0.4)] });
});
afterEach(() => {
  activeStore.use(boardStore);
});

const SPECS: BoardSpecs = {
  length: 183,
  lengthOverCurve: 184.2,
  maxWidth: 47,
  maxWidthPos: 90,
  centerWidth: 46.5,
  noseWidth: 30,
  tailWidth: 35,
  thickness: 6,
  maxThickness: 6.2,
  maxThicknessPos: 95,
  noseThickness: 2,
  tailThickness: 3,
  maxRocker: 10,
  noseRocker: 8,
  noseRocker1: 4,
  noseRocker2: 2,
  tailRocker: 5,
  tailRocker1: 2,
  tailRocker2: 1,
  volume: 30500,
  volumeLiters: 30.5,
  area: 5200,
  centerOfMass: 92,
};
const WEIGHT = { foam: 1.2, cloth: 0.2, resin: 0.5, hardware: 0.25, total: 2.15 };

function setup(props: Partial<SpecsBoxProps> = {}) {
  const calls = {
    onSidebarChange: vi.fn(),
    onUnitChange: vi.fn(),
    onMeasurementAxisChange: vi.fn(),
  };
  const all: SpecsBoxProps = {
    specs: SPECS,
    ghostSpecs: null,
    weight: WEIGHT,
    units: lengthUnitByKey('mm'),
    longitudinal: longitudinalFor(null, 'x-axis'),
    sidebar: DEFAULT_SIDEBAR_STATE,
    ...calls,
    ...props,
  };
  const view = render(<SpecsBox {...all} />);
  const box = () => screen.getByRole('region', { name: 'Specs' });
  const more = () => within(box()).getByRole('button', { name: 'All specs' });
  return { ...view, ...calls, box, more };
}

describe('the specs box', () => {
  it('says the dimensions, the volume and the weight, in the display unit', () => {
    const { box } = setup();
    expect(within(box()).getByRole('button', { name: 'Copy dimensions' }).textContent).toBe(
      '1830.0 mm × 470.0 mm × 60.0 mm',
    );
    expect(box().textContent).toContain('30.5L · 2.15 kg');
  });

  it('weighs a board shown in inches in pounds', () => {
    const { box } = setup({ units: lengthUnitByKey('ftin') });
    expect(box().textContent).toContain('30.5L · 4.7 lb');
    expect(box().textContent).not.toContain('kg');
  });

  it('copies the dimensions', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { box } = setup();
    fireEvent.click(within(box()).getByRole('button', { name: 'Copy dimensions' }));
    expect(writeText).toHaveBeenCalledWith('1830.0 mm × 470.0 mm × 60.0 mm');
    vi.unstubAllGlobals();
  });

  it('has the unit picker beside them', () => {
    const { box, onUnitChange } = setup();
    fireEvent.change(within(box()).getByRole('combobox', { name: 'Display units' }), {
      target: { value: 'cm' },
    });
    expect(onUnitChange).toHaveBeenCalledWith('cm');
  });

  it('has the nose and the tail in a table, for a window tall enough', () => {
    const { box } = setup();
    const rows = within(within(box()).getByRole('table')).getAllByRole('row');
    expect(rows.map((r) => r.textContent)).toEqual([
      'NoseTail',
      'Width at 12"300.0 mm350.0 mm',
      'Thickness at 12"20.0 mm30.0 mm',
      'Rocker80.0 mm50.0 mm',
    ]);
  });

  it('opens the whole readout in place, and remembers it', () => {
    const first = setup();
    expect(first.more().getAttribute('aria-expanded')).toBe('false');
    expect(within(first.box()).queryByText('Overall')).toBeNull();
    fireEvent.click(first.more());
    expect(first.more().getAttribute('aria-expanded')).toBe('true');
    expect(within(first.box()).getByText('Overall')).toBeTruthy();
    // the readout has the nose and the tail, so the short table goes
    expect(within(first.box()).queryByRole('table')).toBeNull();
    first.unmount();
    const second = setup();
    expect(second.more().getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(second.more());
    expect(within(second.box()).queryByText('Overall')).toBeNull();
  });

  it('says nothing in the readout that the lines above it say', () => {
    const { box, more } = setup({
      sidebar: { ...DEFAULT_SIDEBAR_STATE, specGroups: ['nose', 'center', 'tail', 'overall'] },
    });
    fireEvent.click(more());
    const count = (text: string) => box().textContent!.split(text).length - 1;
    expect(count('1830.0 mm')).toBe(1);
    expect(count('470.0 mm')).toBe(1);
    expect(count('60.0 mm')).toBe(1);
    expect(within(box()).queryByText('Thickness')).toBeNull();
    expect(within(box()).queryByText('Volume')).toBeNull();
    expect(count('30.5L')).toBe(1);
    // and the axis lengths along the board are measured on is there
    expect(within(box()).getByRole('combobox', { name: /measurement axis/ })).toBeTruthy();
  });

  it('says how far the board is from a ghost, and nothing of one without', () => {
    const none = setup();
    expect(screen.queryByTestId('against-ghost')).toBeNull();
    none.unmount();
    setup({ ghostSpecs: { ...SPECS, length: 180, maxWidth: 48, volume: 31000 } });
    const text = screen.getByTestId('against-ghost').textContent!;
    expect(text).toContain('Against the ghost');
    expect(text).toMatch(/\+30\.0 mm/);
    expect(text).toMatch(/[-−]10\.0 mm/);
    expect(text).toMatch(/[-−]0\.5/);
  });

  it('leaves the headline to the sheet’s handle when it is in one, and is open there', () => {
    const { box } = setup({ sheet: true });
    expect(box().textContent).not.toContain('1830.0 mm × ');
    expect(box().textContent).not.toContain('30.5L');
    expect(within(box()).getByRole('button', { name: 'Copy dimensions' })).toBeTruthy();
    expect(within(box()).getByText('Overall')).toBeTruthy();
    expect(within(box()).queryByRole('button', { name: 'All specs' })).toBeNull();
  });

  it('says so while the first specs are being worked out', () => {
    const { box } = setup({ specs: null, weight: null });
    expect(box().textContent).toContain('Working out the specs');
    expect(within(box()).queryByRole('button', { name: 'Copy dimensions' })).toBeNull();
  });
});
