// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The design list: every entry is there with what the board has of it, one is marked, the keyboard moves
 * through them, and below `lg` it is a column of icons that still has a name for every button.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { railsStore } from '../store';
import { key, showNothing, showRails } from '../test/rails-board';
import { DesignList, type DesignListProps } from './DesignList';
import { DESIGN_STEPS, WORKSPACE_ENTRIES } from './steps';

const NAMES = WORKSPACE_ENTRIES.map((e) => e.label);
const showBoard = () => showRails({ plus: [key(20, 0.5), key(100, 0.5), key(170, 0.4)] });

function setup(props: Partial<DesignListProps> = {}) {
  const onStep = vi.fn();
  const onBuild = vi.fn();
  const all: DesignListProps = {
    step: 'outline',
    onStep,
    build: false,
    onBuild,
    buildChoice: 'PU, 4+4 oz',
    ...props,
  };
  const view = render(<DesignList {...all} />);
  const again = (more: Partial<DesignListProps>) =>
    view.rerender(<DesignList {...all} {...more} />);
  const nav = screen.getByRole('navigation', { name: 'Design steps' });
  const buttons = () => within(nav).getAllByRole('button');
  const button = (name: string) => within(nav).getByRole('button', { name });
  const names = (of = buttons()) => of.map((b) => b.getAttribute('aria-label'));
  const marked = () => names(buttons().filter((b) => b.hasAttribute('aria-current')));
  return { ...view, again, nav, buttons, button, names, marked, onStep, onBuild };
}

beforeEach(showNothing);

describe('the list', () => {
  it('is a navigation named Design steps, with a button for each step and Build, in order', () => {
    const { names } = setup();
    expect(names()).toEqual(NAMES);
  });

  it('marks one entry: the step, or Build while it is open', () => {
    const { button, marked, again } = setup({ step: 'deck' });
    expect(marked()).toEqual(['Deck']);
    expect(button('Deck').getAttribute('aria-current')).toBe('step');
    again({ step: 'fins' });
    expect(marked()).toEqual(['Fins']);
    again({ step: 'fins', build: true });
    expect(marked()).toEqual(['Build']);
    expect(button('Build').getAttribute('aria-current')).toBe('true');
  });

  it('chooses a step on a click, and Build on a click on it', () => {
    const { button, onStep, onBuild } = setup();
    fireEvent.click(button('Bottom'));
    expect(onStep).toHaveBeenCalledWith('bottom');
    expect(onBuild).not.toHaveBeenCalled();
    fireEvent.click(button('Build'));
    expect(onBuild).toHaveBeenCalledTimes(1);
    expect(onStep).toHaveBeenCalledTimes(1);
  });

  it('has one divider between the steps and Build, hidden from assistive technology', () => {
    const { nav } = setup();
    expect(nav.querySelectorAll('[aria-hidden="true"].h-px')).toHaveLength(1);
    expect(within(nav).queryByRole('separator')).toBeNull();
  });
});

describe('what the board has', () => {
  const choice = (nav: HTMLElement, id: string) =>
    nav.querySelector(`[data-choice="${id}"]`)?.textContent;

  it('is under each name and announced after it, not as part of it', async () => {
    await showBoard();
    railsStore.getState().choosePreset('tail', 'swallow');
    const { nav, button } = setup({ step: 'tail' });
    expect(choice(nav, 'outline')).toBe('Mirrored');
    expect(choice(nav, 'tail')).toBe('Swallow');
    expect(choice(nav, 'build')).toBe('PU, 4+4 oz');
    expect(button('Tail').getAttribute('aria-label')).toBe('Tail');
    const told = document.getElementById(button('Tail').getAttribute('aria-describedby')!);
    expect(told!.textContent).toBe('Swallow');
    expect(screen.getByTestId('step-what').textContent).toBe('Swallow');
  });

  it('is said for every step', async () => {
    await showBoard();
    const { nav } = setup();
    for (const s of DESIGN_STEPS) expect(choice(nav, s.id), s.id).toBeTruthy();
  });

  it('is in the tooltip where there is no room for it', async () => {
    await showBoard();
    railsStore.getState().choosePreset('tail', 'swallow');
    const { nav, button } = setup({ compact: true });
    expect(choice(nav, 'tail')).toBeUndefined();
    fireEvent.focus(button('Tail'));
    expect(document.querySelector('[role="presentation"][aria-hidden="true"]')!.textContent).toBe(
      'Tail2Swallow',
    );
  });

  it('is left out while there is no board', () => {
    const { nav } = setup();
    for (const s of DESIGN_STEPS) expect(choice(nav, s.id), s.id).toBeUndefined();
  });
});

describe('the keyboard', () => {
  it('has one tab stop: the marked entry', () => {
    const { buttons, names, again } = setup({ step: 'rocker' });
    const stops = () => names(buttons().filter((b) => b.tabIndex === 0));
    expect(stops()).toEqual(['Rocker and foil']);
    again({ step: 'rocker', build: true });
    expect(stops()).toEqual(['Build']);
  });

  it('moves focus down and up, one entry a press, across the divider', () => {
    const { button } = setup();
    button('Outline').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(button('Tail'));
    for (let i = 0; i < 5; i++) fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(button('Fins'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(button('Build'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(button('Fins'));
  });

  it('stops at the ends rather than wrapping, and Home and End go to them', () => {
    const { button } = setup();
    button('Outline').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(button('Outline'));
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement).toBe(button('Build'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(button('Build'));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(button('Outline'));
  });

  it('does not choose anything by moving; Enter chooses what has focus', () => {
    const { button, onStep, onBuild } = setup();
    button('Outline').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(onStep).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(onStep).toHaveBeenCalledWith('rocker');
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(onBuild).not.toHaveBeenCalled();
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(onBuild).toHaveBeenCalledTimes(1);
  });

  it('moves the tab stop with focus, and puts it back on the step when the step changes', () => {
    const { button, buttons, again } = setup();
    button('Outline').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(buttons().filter((b) => b.tabIndex === 0)).toEqual([button('Tail')]);
    again({ step: 'rails' });
    expect(buttons().filter((b) => b.tabIndex === 0)).toEqual([button('Rails')]);
  });

  it('consumes the keys it uses, so the point editor does not nudge on them', () => {
    // The nudge listens on window and skips an event someone has already used.
    const seen: boolean[] = [];
    const onWindow = (e: KeyboardEvent) => seen.push(e.defaultPrevented);
    window.addEventListener('keydown', onWindow);
    const { button } = setup();
    button('Deck').focus();
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter']) {
      fireEvent.keyDown(document.activeElement!, { key });
    }
    window.removeEventListener('keydown', onWindow);
    expect(seen).toEqual([true, true, true, true, true]);
  });

  it('leaves keys it does not use alone', () => {
    const seen: boolean[] = [];
    const onWindow = (e: KeyboardEvent) => seen.push(e.defaultPrevented);
    window.addEventListener('keydown', onWindow);
    const { button } = setup();
    button('Deck').focus();
    for (const key of ['ArrowLeft', 'ArrowRight', '3', 'Escape']) {
      fireEvent.keyDown(document.activeElement!, { key });
    }
    window.removeEventListener('keydown', onWindow);
    expect(seen).toEqual([false, false, false, false]);
  });
});

describe('the sizes', () => {
  it('is a 168 px column of icons and names from lg up', () => {
    const { nav, buttons } = setup();
    expect(nav.className).toContain('w-[168px]');
    for (const [i, b] of buttons().entries()) {
      expect(b.querySelector('svg'), NAMES[i]).not.toBeNull();
      expect(b.textContent).toContain(NAMES[i]);
    }
    expect(within(nav).getByText('Design')).toBeTruthy();
  });

  it('gives every row 44 px there, and a finger 48', () => {
    const { buttons } = setup();
    for (const b of buttons()) {
      expect(b.className).toMatch(/(^| )h-11( |$)/);
      expect(b.className).toContain('pointer-coarse:h-12');
    }
  });

  it('is a 56 px column of icons below lg, 44 px square whatever the pointer', () => {
    const { nav, buttons } = setup({ compact: true });
    expect(nav.className).toContain('w-14');
    expect(buttons()).toHaveLength(NAMES.length);
    for (const b of buttons()) {
      expect(b.className).toContain('size-11');
      expect(b.querySelector('svg')).not.toBeNull();
      expect(b.textContent).toBe('');
    }
    expect(within(nav).queryByText('Design')).toBeNull();
  });

  it('names every icon-only button for assistive technology', () => {
    const { names } = setup({ compact: true });
    expect(names()).toEqual(NAMES);
  });

  it('keeps the mark and the keyboard in the icon column', () => {
    const { button, marked, onStep } = setup({ compact: true, step: 'bottom' });
    expect(marked()).toEqual(['Bottom']);
    button('Bottom').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(button('Deck'));
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(onStep).toHaveBeenCalledWith('deck');
  });
});

describe('the tooltips', () => {
  const tip = () => document.querySelector('[role="presentation"][aria-hidden="true"]');

  it('exist for every design step, with the key that step has, read from the shortcut table', () => {
    const { button } = setup({ compact: true });
    for (const s of DESIGN_STEPS) {
      fireEvent.focus(button(s.label));
      expect(tip()?.textContent, s.id).toBe(`${s.label}${s.key}`);
      fireEvent.blur(button(s.label));
    }
  });

  it('are there on the wide list too, for the key', () => {
    const { button } = setup();
    fireEvent.focus(button('Fins'));
    expect(tip()?.textContent).toBe('Fins7');
  });

  it('give Build its name where it shows none, and say nothing where they would only repeat it', () => {
    const narrow = setup({ compact: true });
    fireEvent.focus(narrow.button('Build'));
    expect(tip()?.textContent).toBe('BuildPU, 4+4 oz');
    narrow.unmount();
    const wide = setup();
    fireEvent.focus(wide.button('Build'));
    expect(tip()).toBeNull();
  });
});
