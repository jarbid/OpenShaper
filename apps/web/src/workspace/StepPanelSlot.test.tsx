// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The editor panel shows one thing at a time: the step's own tools, or Build, or the point that is chosen on the
 * step's drawing. It fills a sheet's width when it is in one.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { SplineTarget } from '@openshaper/store';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../format';
import { activeStore, boardStore } from '../store';
import { key, showRails } from '../test/rails-board';
import { PanelUnderTest } from '../test/step-panel';
import { resetBottomChoice } from './bottom-choice';
import { resetDeckChoice } from './deck-choice';
import { DESIGN_STEPS, type StepId } from './steps';
import { openBuild, resetWorkspaceStep, setWorkspaceStep } from './use-step';

const CM = lengthUnitByKey('cm');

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

const PANELS: readonly [StepId, string][] = [
  ['outline', 'Outline panel'],
  ['tail', 'Tail panel'],
  ['rocker', 'Rocker and foil panel'],
  ['deck', 'Deck panel'],
  ['bottom', 'Bottom panel'],
  ['rails', 'Rail panel'],
  ['fins', 'Fins panel'],
];

const only = () => {
  const all = screen.getAllByTestId('step-panel');
  expect(all).toHaveLength(1);
  return all[0]!.getAttribute('aria-label');
};
const choosePoint = (target: SplineTarget, index = 1) =>
  act(() => activeStore.getState().select({ target, index }));

describe('the step’s tools', () => {
  it('are there for every step', () => {
    expect(PANELS.map(([step]) => step)).toEqual(DESIGN_STEPS.map((s) => s.id));
  });

  it('are the open step’s, and follow the step when it changes', () => {
    render(<PanelUnderTest units={CM} />);
    for (const [step, name] of PANELS) {
      act(() => setWorkspaceStep(step));
      expect(only(), step).toBe(name);
    }
  });

  it('fill the width of a sheet, whichever the step, with what the board has beside the name', () => {
    render(<PanelUnderTest units={CM} fluid />);
    for (const [step] of PANELS) {
      act(() => setWorkspaceStep(step));
      expect(screen.getByTestId('step-panel').className, step).toContain('w-full');
    }
    act(() => setWorkspaceStep('tail'));
    expect(screen.getByRole('heading', { level: 2 }).textContent).toMatch(/^Tail›\S/);
  });

  it('do not say what the board has beside the drawing, where the design list says it', () => {
    render(<PanelUnderTest units={CM} />);
    for (const [step] of PANELS) {
      act(() => setWorkspaceStep(step));
      expect(screen.queryByTestId('step-what'), step).toBeNull();
    }
  });
});

describe('Build', () => {
  it('takes the step’s place, and gives it back when a step is chosen', () => {
    render(<PanelUnderTest units={CM} />);
    act(() => setWorkspaceStep('tail'));
    act(() => openBuild());
    expect(only()).toBe('Build panel');
    act(() => setWorkspaceStep('tail'));
    expect(only()).toBe('Tail panel');
  });
});

describe('a chosen point', () => {
  it('takes the step’s place with where it is, and the way back lets go of it', () => {
    render(<PanelUnderTest units={CM} />);
    choosePoint({ kind: 'outline' });
    expect(only()).toBe('Point panel');
    const panel = screen.getByRole('region', { name: 'Point panel' });
    expect(panel.textContent).toContain('Outline · point 2');
    fireEvent.click(within(panel).getByRole('button', { name: '‹ Outline' }));
    expect(activeStore.getState().selection).toBeNull();
    expect(only()).toBe('Outline panel');
  });

  it('is shown for the curves of the step’s own drawing only', () => {
    render(<PanelUnderTest units={CM} />);
    const deck: SplineTarget = { kind: 'deck' };
    const station: SplineTarget = { kind: 'stationDeck', index: 2 };
    const cases: readonly [StepId, SplineTarget, string][] = [
      ['tail', { kind: 'outline' }, 'Point panel'],
      ['fins', { kind: 'outline' }, 'Point panel'],
      ['rocker', deck, 'Point panel'],
      ['deck', station, 'Point panel'],
      ['outline', deck, 'Outline panel'],
      ['rocker', { kind: 'outline' }, 'Rocker and foil panel'],
      ['rails', { kind: 'outline' }, 'Rail panel'],
    ];
    for (const [step, target, name] of cases) {
      act(() => setWorkspaceStep(step));
      choosePoint(target);
      expect(only(), `${step} with a point of ${target.kind}`).toBe(name);
    }
  });

  it('is let go when a step or Build is chosen: that asks for its tools', () => {
    render(<PanelUnderTest units={CM} />);
    choosePoint({ kind: 'outline' });
    act(() => setWorkspaceStep('outline'));
    expect(only()).toBe('Outline panel');
    choosePoint({ kind: 'outline' });
    act(() => openBuild());
    expect(activeStore.getState().selection).toBeNull();
    expect(only()).toBe('Build panel');
  });

  it('leads back to Build when it was chosen from there', () => {
    render(<PanelUnderTest units={CM} />);
    act(() => openBuild());
    choosePoint({ kind: 'outline' });
    fireEvent.click(screen.getByRole('button', { name: '‹ Build' }));
    expect(only()).toBe('Build panel');
  });
});
