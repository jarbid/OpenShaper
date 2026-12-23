// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board's own dials against the real rails store: where each is met, that typing, sliding and a key set the
 * number, in the display unit and as one undo step, that a number held says so until the next edit, and the rocker's two
 * pick lists.
 */
import type { RailsBoard } from '@openshaper/board2';
import { boardRocker, boardThickness, noseRadius } from '@openshaper/store/rails';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../format';
import { activeStore, boardStore, railsStore } from '../store';
import { key, showRails } from '../test/rails-board';
import { resetBottomChoice } from './bottom-choice';
import { resetDeckChoice } from './deck-choice';
import { StepPanelSlot } from './StepPanelSlot';
import type { StepId } from './steps';
import { resetWorkspaceStep, setWorkspaceStep } from './use-step';

const CM = lengthUnitByKey('cm');
const MM = lengthUnitByKey('mm');
const doc = () => railsStore.getState().doc as RailsBoard;
const labels = () => railsStore.getState().past.map((p) => p.label);

const open = (step: StepId, units = CM) => {
  act(() => setWorkspaceStep(step));
  return render(<StepPanelSlot units={units} slice={3} />);
};
const fineTune = () => fireEvent.click(screen.getByRole('button', { name: 'Fine tune' }));
const field = (name: string) =>
  screen.getByRole('textbox', { name: `${name} number` }) as HTMLInputElement;
const slider = (name: string) => screen.getByRole('slider', { name }) as HTMLInputElement;
const type = (name: string, value: string) => {
  fireEvent.change(field(name), { target: { value } });
  fireEvent.keyDown(field(name), { key: 'Enter' });
};

beforeEach(async () => {
  localStorage.clear();
  resetWorkspaceStep();
  resetDeckChoice();
  resetBottomChoice();
  await showRails({ plus: [key(20, 0.5), key(100, 0.5), key(170, 0.4)] });
});
afterEach(() => {
  resetWorkspaceStep();
  activeStore.use(boardStore);
});

describe('where each dial is', () => {
  const names = (panel: string) =>
    within(screen.getByRole('region', { name: panel }))
      .queryAllByRole('slider')
      .map((s) => s.getAttribute('aria-label'));

  it.each<[StepId, string, readonly string[]]>([
    ['outline', 'Outline panel', ['Nose radius']],
    ['rocker', 'Rocker and foil panel', ['Thickness']],
    ['deck', 'Deck panel', ['Thickness']],
    ['bottom', 'Bottom panel', []],
  ])('%s', (step, panel, dials) => {
    open(step);
    expect(names(panel)).toEqual(dials);
  });

  it('has the exact rocker heights under Fine tune', () => {
    open('rocker');
    fineTune();
    expect(names('Rocker and foil panel')).toEqual(['Thickness', 'Nose rocker', 'Tail rocker']);
  });
});

describe('the rocker’s pick lists', () => {
  it('set each end by name, one undo step each, with the height it came to beside the name', () => {
    open('rocker');
    fireEvent.click(screen.getByTestId('preset-noseRocker-high'));
    fireEvent.click(screen.getByTestId('preset-tailRocker-low'));
    expect(labels()).toEqual(['Nose rocker: High', 'Tail rocker: Low']);
    const nose = boardRocker(doc(), 'nose')!.value;
    // 5 1/2 inches, in whole millimetres
    expect(nose).toBeCloseTo(14, 6);
    expect(screen.getByRole('region', { name: 'Nose rocker' }).textContent).toContain(
      `${nose.toFixed(2)} cm`,
    );
    expect(screen.getByTestId('preset-tailRocker-low').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('setting one', () => {
  it('types the thickness in the display unit', () => {
    open('deck', MM);
    type('Thickness', '55');
    expect(boardThickness(doc()).value).toBeCloseTo(5.5, 9);
    expect(labels()).toEqual(['Set thickness']);
  });
  it('sets each end’s rocker', () => {
    open('rocker');
    fineTune();
    type('Nose rocker', '11');
    type('Tail rocker', '4');
    expect(boardRocker(doc(), 'nose')!.value).toBeCloseTo(11, 9);
    expect(boardRocker(doc(), 'tail')!.value).toBeCloseTo(4, 9);
    expect(labels()).toEqual(['Set nose rocker', 'Set tail rocker']);
  });
  it('slides the nose’s radius as one undo step', () => {
    open('outline');
    const was = doc();
    const s = slider('Nose radius');
    fireEvent.pointerDown(s);
    for (const value of ['20', '180', '60']) fireEvent.change(s, { target: { value } });
    fireEvent.pointerUp(s);
    const { min, max } = noseRadius(was)!;
    expect(noseRadius(doc())!.value).toBeCloseTo(min + 0.3 * (max - min), 9);
    expect(labels()).toEqual(['Set nose radius']);
    act(() => railsStore.getState().undo());
    expect(doc()).toBe(was);
  });
  it('says so when a number is held, until the next edit', () => {
    open('deck');
    type('Thickness', '90');
    expect(screen.getByText(/Thickness held at the most this board can have/)).toBeTruthy();
    type('Thickness', '6');
    expect(screen.queryByText(/held at the most/)).toBeNull();
  });
});
