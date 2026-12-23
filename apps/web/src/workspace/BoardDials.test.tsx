// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board's own dials against the real rails store: where each is met, that typing, sliding and a key set the
 * number, in the display unit and as one undo step, that a number held says so until the next edit, and the rocker's two
 * pick lists.
 */
import type { RailsBoard } from '@openshaper/board2';
import {
  boardLength,
  boardRocker,
  boardThickness,
  boardWidth,
  noseRadius,
  presetsOf,
} from '@openshaper/store/rails';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../format';
import { activeStore, boardStore, railsStore } from '../store';
import { key, showRails } from '../test/rails-board';
import { PanelUnderTest } from '../test/step-panel';
import { resetBottomChoice } from './bottom-choice';
import { resetDeckChoice } from './deck-choice';
import type { StepId } from './steps';
import { resetWorkspaceStep, setWorkspaceStep } from './use-step';

const CM = lengthUnitByKey('cm');
const MM = lengthUnitByKey('mm');
const FT = lengthUnitByKey('ftin');
const doc = () => railsStore.getState().doc as RailsBoard;
const labels = () => railsStore.getState().past.map((p) => p.label);

const open = (step: StepId, units = CM) => {
  act(() => setWorkspaceStep(step));
  return render(<PanelUnderTest units={units} />);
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
    ['outline', 'Outline panel', ['Length', 'Width', 'Nose radius']],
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
  it('set each end by name, one undo step each', () => {
    open('rocker');
    fireEvent.click(screen.getByTestId('preset-noseRocker-high'));
    fireEvent.click(screen.getByTestId('preset-tailRocker-low'));
    expect(labels()).toEqual(['Nose rocker: High', 'Tail rocker: Low']);
    const nose = boardRocker(doc(), 'nose')!.value;
    // 5 1/2 inches, in whole millimetres
    expect(nose).toBeCloseTo(14, 6);
    // the height is in the specs, which are always on screen, and not said again here
    expect(screen.getByRole('region', { name: 'Nose rocker' }).textContent).not.toContain('cm');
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

describe('the size', () => {
  const INCH = 2.54;
  const inches = (cm: number) => cm / INCH;

  it('is typed as boards are ordered, in feet and inches, or in any unit that is named', () => {
    open('outline', FT);
    type('Length', `6'4`);
    expect(inches(boardLength(doc()).value)).toBeCloseTo(76, 6);
    expect(field('Length').value).toBe(`6' 4"`);
    type('Width', '19 1/4');
    expect(inches(boardWidth(doc()).value)).toBeCloseTo(19.25, 6);
    expect(field('Width').value).toBe(`19 1/4"`);
    type('Length', '190cm');
    expect(boardLength(doc()).value).toBeCloseTo(190, 6);
    expect(labels()).toEqual(['Set length', 'Set width', 'Set length']);
  });

  it('is typed in the display unit where that is not feet', () => {
    open('outline', MM);
    type('Length', '1900');
    expect(boardLength(doc()).value).toBeCloseTo(190, 6);
    expect(field('Length').value).toBe('1900.0');
  });

  it('goes in round stops with the slider and the arrow keys, as one undo step', () => {
    open('outline', FT);
    const s = slider('Length');
    fireEvent.pointerDown(s);
    for (const value of ['40', '47', '63']) fireEvent.change(s, { target: { value } });
    fireEvent.pointerUp(s);
    const slid = inches(boardLength(doc()).value);
    expect(slid * 2).toBeCloseTo(Math.round(slid * 2), 6);
    expect(labels()).toEqual(['Set length']);
    // a length between two stops goes to the next one
    type('Length', `6' 1/8"`);
    fireEvent.keyDown(field('Length'), { key: 'ArrowUp' });
    fireEvent.keyUp(field('Length'), { key: 'ArrowUp' });
    expect(inches(boardLength(doc()).value) * 2).toBeCloseTo(
      Math.round(inches(boardLength(doc()).value) * 2),
      6,
    );
    expect(inches(boardLength(doc()).value)).toBeGreaterThan(72.125);
  });

  it('is held to a board that can be ridden, and says so', () => {
    open('outline', FT);
    type('Length', `3'`);
    expect(inches(boardLength(doc()).value)).toBeCloseTo(48, 6);
    expect(screen.getByText(/Length held at the least/)).toBeTruthy();
  });

  it('leaves a usual choice the usual one of the new size', () => {
    act(() => railsStore.getState().choosePreset('fins', 'thruster'));
    act(() => railsStore.getState().choosePreset('tail', 'squash'));
    open('outline', FT);
    type('Length', `7'2`);
    for (const [feature, id] of [
      ['fins', 'thruster'],
      ['tail', 'squash'],
    ] as const) {
      expect(presetsOf(feature).read(doc()), feature).toBe(id);
      // choosing it again changes nothing: it is at its own numbers
      expect(presetsOf(feature).apply(doc(), id as never), feature).toBe(doc());
    }
  });
});

describe('the thickness', () => {
  it('is in sixteenths of an inch where inches are, as the specs say it', () => {
    open('rocker', FT);
    type('Thickness', '2 3/8');
    expect(boardThickness(doc()).value).toBeCloseTo(2.375 * 2.54, 6);
    expect(field('Thickness').value).toBe(`2 3/8"`);
  });
});

describe('the image to trace', () => {
  it('is the view’s that the step draws, shut until it is opened, and asked for by view', () => {
    const asked: string[] = [];
    act(() => setWorkspaceStep('outline'));
    render(<PanelUnderTest units={CM} onLoadTrace={(view) => asked.push(view)} />);
    const section = () => screen.getByRole('button', { name: /^Trace image/ });
    expect(section().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(section());
    fireEvent.click(screen.getByRole('button', { name: /Load image/ }));
    act(() => setWorkspaceStep('rocker'));
    // left open on one step, it is open on the other
    fireEvent.click(screen.getByRole('button', { name: /Load image/ }));
    expect(asked).toEqual(['outline', 'rocker']);
  });
});
