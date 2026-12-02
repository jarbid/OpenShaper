// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The specs in the view-only layout: the headline and the volume always in view, in the display unit, the unit
 * picker beside them, the whole readout (the sidebar's own) one tap below, and nothing in it that edits.
 */
import type { BoardSpecs } from '@openshaper/store';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lengthUnitByKey } from '../format';
import { longitudinalFor } from '../longitudinal';
import { DEFAULT_SIDEBAR_STATE } from '../sidebar-sections';
import { activeStore, boardStore } from '../store';
import { key, showRails } from '../test/rails-board';
import { ViewOnlySpecs, type ViewOnlySpecsProps } from './ViewOnlySpecs';
import { BOARD_ROOM_VAR } from './ViewOnlyWorkspace';

// The layout is only ever shown for a rails board, which is the active store: the readout then has no
// classic interpolation model to offer.
beforeEach(async () => {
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

function setup(props: Partial<ViewOnlySpecsProps> = {}) {
  const onUnitChange = vi.fn();
  const onMeasurementAxisChange = vi.fn();
  const onSidebarChange = vi.fn();
  const all: ViewOnlySpecsProps = {
    specs: SPECS,
    units: lengthUnitByKey('mm'),
    longitudinal: longitudinalFor(null, 'x-axis'),
    sidebar: DEFAULT_SIDEBAR_STATE,
    onSidebarChange,
    onUnitChange,
    onMeasurementAxisChange,
    ...props,
  };
  const view = render(<ViewOnlySpecs {...all} />);
  /** The headline: the first button in the region (the bands of the readout come after it). */
  const toggle = () =>
    within(screen.getByRole('region', { name: 'Specs' })).getAllByRole('button')[0]!;
  return { ...view, onUnitChange, onMeasurementAxisChange, onSidebarChange, toggle };
}

describe('the headline', () => {
  it('is the length, width and thickness in the display unit, and the volume, with the readout shut', () => {
    const { toggle } = setup();
    expect(toggle().textContent).toBe('1830.0 mm × 470.0 mm × 60.0 mm 30.5L');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    // the readout is not mounted until it is asked for
    expect(screen.queryByRole('button', { name: 'Copy dimensions' })).toBeNull();
    expect(screen.queryByText('Overall')).toBeNull();
  });

  it('follows the unit', () => {
    const { toggle } = setup({ units: lengthUnitByKey('ftin') });
    expect(toggle().textContent).toBe('6\'0" × 18 1/2" × 2 5/16" 30.5L');
  });

  it('says Specs, and nothing else, while the specs are being worked out', () => {
    const { toggle } = setup({ specs: null });
    expect(toggle().textContent).toBe('Specs');
  });

  it('is a region named Specs', () => {
    setup();
    expect(screen.getByRole('region', { name: 'Specs' })).toBeTruthy();
  });
});

describe('the unit picker', () => {
  it('is beside the headline, with the readout shut, and changes the unit', () => {
    const { onUnitChange } = setup();
    const picker = screen.getByLabelText('Display units') as HTMLSelectElement;
    expect(picker.value).toBe('mm');
    expect(screen.getAllByLabelText('Display units')).toHaveLength(1);
    fireEvent.change(picker, { target: { value: 'in' } });
    expect(onUnitChange).toHaveBeenCalledWith('in');
  });
});

describe('the readout', () => {
  it('opens and shuts on a tap of the headline', () => {
    const { toggle } = setup();
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    // the sidebar's own readout: the copy button, and the bands (Overall is open in the default state)
    expect(screen.getByRole('button', { name: 'Copy dimensions' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Overall' })).toBeTruthy();
    expect(screen.getByText('Volume')).toBeTruthy();
    expect(screen.getByText('Center of mass')).toBeTruthy();
    fireEvent.click(toggle());
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Copy dimensions' })).toBeNull();
  });

  it('opens over the board and does not push it: the readout is out of the flow, above the headline', () => {
    const { toggle } = setup();
    fireEvent.click(toggle());
    const body = document.getElementById(toggle().getAttribute('aria-controls')!)!;
    expect(body.className).toContain('absolute');
    expect(body.className).toContain('bottom-full');
    expect(body.className).toContain('overflow-y-auto');
    // it is at most 55% of the screen, and always inside the area the layout says the board has
    expect(body.className).toContain('55vh');
    expect(body.className).toContain(`var(${BOARD_ROOM_VAR},`);
    // the headline is the same button, in the same place, whether the readout is open or shut
    expect(toggle().textContent).toBe('1830.0 mm × 470.0 mm × 60.0 mm 30.5L');
  });

  it('is put away by Escape, which gives the focus back to the headline', () => {
    const { toggle } = setup();
    fireEvent.click(toggle());
    const copy = screen.getByRole('button', { name: 'Copy dimensions' });
    copy.focus();
    fireEvent.keyDown(copy, { key: 'Escape' });
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle());
    expect(screen.queryByRole('button', { name: 'Copy dimensions' })).toBeNull();
    // with it shut Escape is not this panel's: it goes on
    const goesOn = vi.fn();
    window.addEventListener('keydown', goesOn);
    fireEvent.keyDown(toggle(), { key: 'Escape' });
    window.removeEventListener('keydown', goesOn);
    expect(goesOn).toHaveBeenCalledTimes(1);
  });

  it('says nothing about editing panes: the footnote is the sidebar’s', () => {
    const { toggle } = setup();
    fireEvent.click(toggle());
    expect(screen.queryByText(/every pane edits/)).toBeNull();
    expect(screen.queryByText(/Live from the kernel/)).toBeNull();
  });

  it('has the measurement axis, which the wide point and the centre of mass depend on', () => {
    const { toggle, onMeasurementAxisChange } = setup();
    fireEvent.click(toggle());
    const axis = screen.getByLabelText('Longitudinal measurement axis') as HTMLSelectElement;
    expect(axis.value).toBe('x-axis');
    fireEvent.change(axis, { target: { value: 'o-curve' } });
    expect(onMeasurementAxisChange).toHaveBeenCalledWith('o-curve');
  });

  it('has no tool of the sidebar that edits: no resize, no board info, no fins', () => {
    const { toggle } = setup();
    fireEvent.click(toggle());
    const region = within(screen.getByRole('region', { name: 'Specs' }));
    for (const name of ['Resize', 'Board info', 'Fins', 'Apply', 'Interpolation']) {
      expect(region.queryByText(name), name).toBeNull();
    }
    expect(region.queryByRole('textbox')).toBeNull();
    expect(region.queryByRole('spinbutton')).toBeNull();
  });

  it('opens a band on a tap, through the sidebar’s own state', () => {
    const { toggle, onSidebarChange } = setup();
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Nose' }));
    expect(onSidebarChange).toHaveBeenCalledTimes(1);
    const next = onSidebarChange.mock.calls[0]![0] as typeof DEFAULT_SIDEBAR_STATE;
    expect(next.specGroups).toContain('nose');
  });

  it('is in the unit', () => {
    const { toggle } = setup({ units: lengthUnitByKey('cm') });
    fireEvent.click(toggle());
    // the Overall band is open: the length, in the unit
    expect(screen.getByText('Length')).toBeTruthy();
    expect(screen.getByText('183.00 cm')).toBeTruthy();
  });
});
