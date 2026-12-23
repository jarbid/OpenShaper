// SPDX-License-Identifier: GPL-3.0-or-later
/** The panel slot: each step's own panel, in the step's place, and at a sheet's width when it is in one. */
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../format';
import { activeStore, boardStore } from '../store';
import { key, showRails } from '../test/rails-board';
import { resetBottomChoice } from './bottom-choice';
import { resetDeckChoice } from './deck-choice';
import { StepPanelSlot } from './StepPanelSlot';
import { resetWorkspaceStep, setWorkspaceStep } from './use-step';
import { DESIGN_STEPS, type StepId } from './steps';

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

describe('StepPanelSlot', () => {
  it('has a panel for every step', () => {
    expect(PANELS.map(([step]) => step)).toEqual(DESIGN_STEPS.map((s) => s.id));
  });

  it('shows the panel of the step that is open, and follows the step when it changes', () => {
    render(<StepPanelSlot units={CM} slice={3} />);
    for (const [step, name] of PANELS) {
      act(() => setWorkspaceStep(step));
      expect(screen.getByRole('region', { name }), step).toBeTruthy();
      expect(screen.getAllByTestId('step-panel'), step).toHaveLength(1);
    }
  });

  it('fills the width of a sheet, whichever the step', () => {
    render(<StepPanelSlot units={CM} slice={3} fluid />);
    for (const [step] of PANELS) {
      act(() => setWorkspaceStep(step));
      expect(screen.getByTestId('step-panel').className, step).toContain('w-full');
    }
  });
});
