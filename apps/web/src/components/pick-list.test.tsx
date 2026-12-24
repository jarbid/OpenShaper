// SPDX-License-Identifier: GPL-3.0-or-later
/** A pick list: the choices as pressed buttons, the line that says what the chosen one is, and why it is off. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PickList } from './pick-list';

const CHOICES = [
  { id: 'squash', label: 'Squash', note: 'Wide and rounded.' },
  { id: 'pin', label: 'Pin', note: 'Narrow, for big waves.' },
] as const;
const PICTURES = { squash: { line: 'M0 0 L1 1' }, pin: { line: 'M0 0 L2 2' } };

const show = (props: Partial<Parameters<typeof PickList<'squash' | 'pin'>>[0]> = {}) => {
  const onChoose = vi.fn();
  render(
    <PickList
      label="Tail"
      testId="tail"
      choices={CHOICES}
      pictures={PICTURES}
      columns={2}
      value="squash"
      changed={false}
      none="A tail of your own."
      onChoose={onChoose}
      {...props}
    />,
  );
  return onChoose;
};
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const note = () => screen.getByTestId('tail-note').textContent;

describe('a pick list', () => {
  it('is a named group of the choices, the one the board is pressed, with what it is under them', () => {
    show();
    expect(screen.getByRole('group', { name: 'Tail' })).toBeTruthy();
    expect(button('Squash').getAttribute('aria-pressed')).toBe('true');
    expect(button('Pin').getAttribute('aria-pressed')).toBe('false');
    expect(button('Pin').title).toBe('Narrow, for big waves.');
    expect(note()).toBe('Wide and rounded.');
  });

  it('hands over the choice pressed, the one it already is too: that puts its usual numbers back', () => {
    const onChoose = show({ changed: true });
    fireEvent.click(button('Pin'));
    fireEvent.click(button('Squash'));
    expect(onChoose.mock.calls).toEqual([['pin'], ['squash']]);
    expect(note()).toBe(
      'Wide and rounded. Not at the usual numbers for this board: choose Squash again for them.',
    );
  });

  it('says what a board is that is none of them', () => {
    show({ value: null });
    expect(button('Squash').getAttribute('aria-pressed')).toBe('false');
    expect(note()).toBe('A tail of your own.');
  });

  it('is off with the reason in place of the line', () => {
    const onChoose = show({ value: null, off: 'There is no tail.' });
    expect(button('Pin').disabled).toBe(true);
    fireEvent.click(button('Pin'));
    expect(onChoose).not.toHaveBeenCalled();
    expect(note()).toBe('There is no tail.');
  });

  it('greys a choice this board cannot be, and says why', () => {
    const onChoose = show({ unfit: ['pin'], unfitNote: 'Too wide for a pin.' });
    expect([button('Squash').disabled, button('Pin').disabled]).toEqual([false, true]);
    fireEvent.click(button('Pin'));
    expect(onChoose).not.toHaveBeenCalled();
    expect(note()).toBe('Wide and rounded. Too wide for a pin.');
  });
});
