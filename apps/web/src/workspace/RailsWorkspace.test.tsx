// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The workspace's layout and what follows from the step: the list on the left, the board over the drawing, and on
 * the right the editor panel over the specs, which fold away (below lg: not there). A step changes the drawing and
 * not the board.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setPatchPick } from '../patch-look';
import { activeStore, boardStore, railsStore } from '../store';
import { key, showRails } from '../test/rails-board';
import { RailsWorkspace, type RailsWorkspaceProps } from './RailsWorkspace';
import { StepPanel } from './StepPanel';
import { resetWorkspaceStep, setWorkspaceStep, STEP_STORAGE_KEY } from './use-step';

let boardMounts = 0;
const Board = () => {
  useEffect(() => {
    boardMounts++;
  }, []);
  return <div data-testid="board" />;
};
const board = <Board />;

function setup(props: Partial<RailsWorkspaceProps> = {}) {
  const onFold = vi.fn();
  const onShowPanel = vi.fn();
  const drawingFor = vi.fn((step: string) => <div data-testid="drawing">{step}</div>);
  const all: RailsWorkspaceProps = {
    board,
    looks: <button type="button">Looks</button>,
    drawingFor,
    panel: <StepPanel name="Outline">tools</StepPanel>,
    specs: <section aria-label="Specs">numbers</section>,
    headline: '1879.6 mm × 469.9 mm × 59.6 mm · 27.8L',
    folded: false,
    onFold,
    buildChoice: 'PU, 4+4 oz',
    compact: false,
    onShowPanel,
    ...props,
  };
  const view = render(<RailsWorkspace {...all} />);
  const again = (more: Partial<RailsWorkspaceProps>) =>
    view.rerender(<RailsWorkspace {...all} {...more} />);
  const nav = () => screen.getByRole('navigation', { name: 'Design steps' });
  const step = (name: string) => within(nav()).getByRole('button', { name });
  const drawing = () => screen.getByTestId('drawing').textContent;
  const column = () => screen.queryByRole('complementary', { name: 'Board panels' });
  return { ...view, again, onFold, onShowPanel, drawingFor, nav, step, drawing, column };
}

beforeEach(() => {
  localStorage.clear();
  resetWorkspaceStep();
  act(() => setPatchPick(null));
  boardMounts = 0;
});

describe('the layout', () => {
  it('has the design list, the board in a panel headed 3D with the look controls, the divider, the drawing and the right column', () => {
    const { column } = setup();
    expect(screen.getByRole('navigation', { name: 'Design steps' })).toBeTruthy();
    const heading = screen.getByRole('heading', { name: '3D' });
    const panel = heading.closest('div.rounded-lg')!;
    expect(within(panel as HTMLElement).getByRole('button', { name: 'Looks' })).toBeTruthy();
    expect(within(panel as HTMLElement).getByTestId('board')).toBeTruthy();
    expect(screen.getByRole('separator')).toBeTruthy();
    expect(screen.getByTestId('drawing')).toBeTruthy();
    expect(within(column()!).getByRole('region', { name: 'Outline panel' })).toBeTruthy();
    expect(within(column()!).getByRole('region', { name: 'Specs' })).toBeTruthy();
  });

  it('puts the board above the drawing, and the panel over the specs last', () => {
    setup();
    const order = Array.from(
      document.querySelectorAll(
        '[data-testid=board], [role=separator], [data-testid=drawing], [aria-label="Outline panel"], [aria-label=Specs]',
      ),
    );
    expect(
      order.map(
        (e) =>
          e.getAttribute('data-testid') ?? e.getAttribute('role') ?? e.getAttribute('aria-label'),
      ),
    ).toEqual(['board', 'separator', 'drawing', 'step-panel', 'Specs']);
  });

  it('scrolls the panel’s controls and nothing else, so the specs stay where they are', () => {
    const { column } = setup();
    const scrollers = column()!.querySelectorAll('.overflow-y-auto');
    expect(scrollers).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Outline panel' }).contains(scrollers[0]!)).toBe(
      true,
    );
    expect(column()!.className).toContain('overflow-hidden');
  });

  it('has no right column below lg, where the shell’s sheet holds it', () => {
    const { column } = setup({ panel: undefined, specs: undefined, compact: true });
    expect(column()).toBeNull();
  });

  it('is an icon column below lg and a column of names from lg up', () => {
    const wide = setup();
    expect(wide.nav().className).toContain('w-[168px]');
    wide.unmount();
    const narrow = setup({ compact: true });
    expect(narrow.nav().className).toContain('w-14');
  });
});

describe('the drawing', () => {
  it('is the drawing for the step the last visit ended on', () => {
    localStorage.setItem(STEP_STORAGE_KEY, JSON.stringify('bottom'));
    resetWorkspaceStep();
    const { drawing } = setup();
    expect(drawing()).toBe('bottom');
  });

  it('is the outline’s to begin with, and follows a step chosen in the list', () => {
    const { drawing, step, drawingFor } = setup();
    expect(drawing()).toBe('outline');
    fireEvent.click(step('Deck'));
    expect(drawing()).toBe('deck');
    expect(drawingFor).toHaveBeenLastCalledWith('deck');
    fireEvent.click(step('Fins'));
    expect(drawing()).toBe('fins');
  });

  it('follows a step chosen by a key (the shell sets it) and marks it in the list', () => {
    const { drawing, step } = setup();
    act(() => setWorkspaceStep('rocker'));
    expect(drawing()).toBe('rocker');
    expect(step('Rocker and foil').getAttribute('aria-current')).toBe('step');
  });

  it('stays the step’s while Build is open', () => {
    const { drawing, step } = setup();
    fireEvent.click(step('Deck'));
    fireEvent.click(step('Build'));
    expect(drawing()).toBe('deck');
    expect(step('Build').getAttribute('aria-current')).toBe('true');
    expect(step('Deck').hasAttribute('aria-current')).toBe(false);
    // and the step it was opened from puts it away
    fireEvent.click(step('Deck'));
    expect(step('Build').hasAttribute('aria-current')).toBe(false);
    expect(step('Deck').getAttribute('aria-current')).toBe('step');
  });
});

describe('the board', () => {
  it('is mounted once, and stays mounted through steps, a tier change and the column coming, going and folding', () => {
    const { step, again } = setup();
    expect(boardMounts).toBe(1);
    for (const name of ['Deck', 'Rocker and foil', 'Rails', 'Outline', 'Build'])
      fireEvent.click(step(name));
    again({ folded: true });
    again({ compact: true, panel: undefined, specs: undefined });
    again({});
    act(() => setPatchPick({ patch: 'bottom', side: 'plus', x: 3, y: 1 }));
    expect(boardMounts).toBe(1);
  });
});

describe('the right column', () => {
  it('folds away from the panel’s heading, leaving the headline and the way back', () => {
    const { onFold, again, column } = setup();
    fireEvent.click(within(column()!).getByRole('button', { name: 'Hide the panel' }));
    expect(onFold).toHaveBeenLastCalledWith(true);
    again({ folded: true });
    expect(screen.queryByRole('region', { name: 'Outline panel' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Specs' })).toBeNull();
    expect(column()!.textContent).toBe('1879.6 mm × 469.9 mm × 59.6 mm · 27.8L');
    fireEvent.click(within(column()!).getByRole('button', { name: 'Show the panel' }));
    expect(onFold).toHaveBeenLastCalledWith(false);
  });

  it('stays folded for a step, and is brought back by Build, which is only a panel', () => {
    const { onFold, step } = setup({ folded: true });
    fireEvent.click(step('Tail'));
    expect(onFold).not.toHaveBeenCalled();
    fireEvent.click(step('Build'));
    expect(onFold).toHaveBeenCalledWith(false);
  });

  it('raises the sheet for Build, and leaves it where it is for a step', () => {
    const { onShowPanel, step } = setup({ compact: true, panel: undefined, specs: undefined });
    fireEvent.click(step('Tail'));
    expect(onShowPanel).not.toHaveBeenCalled();
    fireEvent.click(step('Build'));
    expect(onShowPanel).toHaveBeenCalledTimes(1);
  });

  it('does not need to raise a sheet where there is none', () => {
    const { step } = setup({ onShowPanel: undefined });
    expect(() => fireEvent.click(step('Build'))).not.toThrow();
  });
});

describe('a tap on the board', () => {
  it('chooses the step it names, and puts Build away', () => {
    const { drawing, step } = setup();
    fireEvent.click(step('Build'));
    act(() => setPatchPick({ patch: 'rail', side: 'minus', x: 30, y: -5, zone: 0 }));
    expect(drawing()).toBe('rails');
    expect(step('Rails').getAttribute('aria-current')).toBe('step');
    expect(step('Build').hasAttribute('aria-current')).toBe(false);
  });

  it('chooses the station nearest a tap on the deck or the bottom, by its slice index', async () => {
    await showRails({ plus: [key(20, 0.5)] });
    const onTapStation = vi.fn();
    const { drawing } = setup({ onTapStation });
    const x = railsStore.getState().doc!.stations[3]!.x;
    act(() => setPatchPick({ patch: 'deck', side: 'plus', x: x + 0.2, y: 2 }));
    expect(drawing()).toBe('deck');
    expect(onTapStation).toHaveBeenCalledWith(4);
    // a tap on the bottom chooses the station nearest too, and a tap on a rail chooses none
    act(() => setPatchPick({ patch: 'bottom', side: 'plus', x, y: 2 }));
    expect(drawing()).toBe('bottom');
    expect(onTapStation).toHaveBeenCalledTimes(2);
    expect(onTapStation).toHaveBeenLastCalledWith(4);
    act(() => setPatchPick({ patch: 'rail', side: 'plus', x, y: 2, zone: 0 }));
    expect(onTapStation).toHaveBeenCalledTimes(2);
    activeStore.use(boardStore);
  });

  it('changes no step when it lands on nothing', () => {
    const { drawing } = setup();
    act(() => setPatchPick({ patch: 'bottom', side: 'plus', x: 30, y: 5 }));
    expect(drawing()).toBe('bottom');
    act(() => setPatchPick(null));
    expect(drawing()).toBe('bottom');
  });
});
