// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The pick lists against the real rails store: each list shows its choices and the one the board is, a choice is one undo
 * step, and what is said when it replaced the shaper's own or could only come near what was asked. The fins panel is one of
 * them with the fins' own controls under it.
 */
import type { RailsBoard } from '@openshaper/board2';
import { PRESETS, choiceOf, presetsOf, type PresetFeature } from '@openshaper/store/rails';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../format';
import { PICTURES } from '../preset-pictures';
import { activeStore, boardStore, railsStore } from '../store';
import { sampleRailsBoard, showRails } from '../test/rails-board';
import { FinsPanel } from './FinsPanel';
import { PresetPicker } from './PresetPicker';

const CM = lengthUnitByKey('cm');
const FEATURES = Object.keys(PRESETS) as PresetFeature[];
const doc = () => railsStore.getState().doc as RailsBoard;
const labels = () => railsStore.getState().past.map((p) => p.label);
const note = (feature: PresetFeature) => screen.getByTestId(`preset-${feature}-note`).textContent;

beforeEach(async () => {
  localStorage.clear();
  await showRails((await sampleRailsBoard()).rails);
});
afterEach(() => {
  activeStore.use(boardStore);
});

describe('a pick list on the board', () => {
  it.each(FEATURES)(
    '%s: every choice has a picture, and chosen it is what the list reads, one step named for it',
    (feature) => {
      const list = presetsOf(feature);
      render(<PresetPicker feature={feature} columns={3} />);
      for (const c of list.choices) {
        const button = screen.getByTestId(`preset-${feature}-${c.id}`);
        expect(PICTURES[feature], c.id).toHaveProperty(c.id);
        const before = doc();
        const steps = labels().length;
        fireEvent.click(button);
        expect(button.getAttribute('aria-pressed'), c.id).toBe('true');
        expect(note(feature), c.id).toBe(c.note);
        if (doc() !== before)
          expect(labels().slice(steps), c.id).toEqual([`${list.name}: ${c.label}`]);
        else expect(labels(), c.id).toHaveLength(steps);
      }
    },
  );

  it('says it replaced the shaper’s own, until the next edit', () => {
    render(<PresetPicker feature="tail" columns={4} />);
    expect(note('tail')).toMatch(/^A tail of your own/);
    fireEvent.click(screen.getByTestId('preset-tail-pin'));
    expect(screen.getByRole('status').textContent).toBe(
      `Replaced your own with ${choiceOf(PRESETS.tail, 'pin').label}. Undo brings it back.`,
    );
    fireEvent.click(screen.getByTestId('preset-tail-round'));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('is off at an end with no curve to lift, and says why', () => {
    const flat = {
      ...doc(),
      rocker: {
        ...doc().rocker,
        knots: doc().rocker.knots.map((k) => ({
          ...k,
          p: [k.p[0], 0] as [number, number],
          in: [k.in[0], 0] as [number, number],
          out: [k.out[0], 0] as [number, number],
        })),
      },
    } as RailsBoard;
    act(() => railsStore.getState().loadDoc(flat));
    render(<PresetPicker feature="noseRocker" columns={3} />);
    expect((screen.getByTestId('preset-noseRocker-high') as HTMLButtonElement).disabled).toBe(true);
    expect(note('noseRocker')).toMatch(/^The nose is flat/);
  });

  it('draws nothing without a rails board', () => {
    act(() => railsStore.setState({ doc: null }));
    const { container } = render(<PresetPicker feature="deck" columns={3} />);
    expect(container.firstChild).toBeNull();
  });
});

describe('the fins panel', () => {
  const panel = () => screen.getByRole('region', { name: 'Fins panel' });

  it('opens on the usual setups, with the fins themselves under Fine tune', () => {
    render(<FinsPanel fluid units={CM} />);
    expect(screen.getByTestId('step-what').textContent).toBe('No fins');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Thruster' }));
    expect(screen.getByTestId('step-what').textContent).toBe('Thruster');
    expect(labels()).toEqual(['Fins: Thruster']);
    expect(railsStore.getState().board!.fins.setup).toBe('thruster');
    expect(within(panel()).queryByTitle('Center fin')).toBeNull();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Fine tune' }));
    fireEvent.click(within(panel()).getByTitle('Center fin'));
    expect(within(panel()).getAllByRole('textbox').length).toBeGreaterThan(0);
  });

  it('keeps the setup’s name when a fin is moved, says so, and gives the usual places back', () => {
    act(() => railsStore.getState().choosePreset('fins', 'thruster'));
    render(<FinsPanel fluid units={CM} />);
    const usual = railsStore.getState().board!.fins;
    act(() => railsStore.getState().updateFin(0, { cant: usual.fins[0]!.cant + 2 }));
    expect(screen.getByTestId('step-what').textContent).toBe('Thruster');
    expect(note('fins')).toContain('choose Thruster again for them');
    fireEvent.click(within(panel()).getByRole('button', { name: 'Thruster' }));
    expect(railsStore.getState().board!.fins).toEqual(usual);
  });
});
