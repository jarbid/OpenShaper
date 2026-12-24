// SPDX-License-Identifier: GPL-3.0-or-later
/** Fine tune: shut until it is opened, one choice for every step, and open for what was just chosen on the board. */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { FINE_TUNE_KEY, FineTune } from './fine-tune';

const toggle = () => screen.getByRole('button', { name: 'Fine tune' });
const isOpen = () => toggle().getAttribute('aria-expanded') === 'true';

beforeEach(() => localStorage.clear());

describe('Fine tune', () => {
  it('is shut to begin with, and what it holds is not there', () => {
    render(<FineTune>numbers</FineTune>);
    expect(isOpen()).toBe(false);
    expect(screen.queryByText('numbers')).toBeNull();
  });

  it('is open in the next step too once it has been opened, and shut again once it has been shut', () => {
    const first = render(<FineTune>numbers</FineTune>);
    fireEvent.click(toggle());
    expect(screen.getByText('numbers')).toBeTruthy();
    first.unmount();
    const second = render(<FineTune>others</FineTune>);
    expect(isOpen()).toBe(true);
    fireEvent.click(toggle());
    second.unmount();
    render(<FineTune>numbers</FineTune>);
    expect(isOpen()).toBe(false);
  });

  it('says whether it is open, at first and whenever that changes', () => {
    const said: boolean[] = [];
    const onOpen = (open: boolean) => said.push(open);
    const { rerender } = render(<FineTune onOpen={onOpen}>numbers</FineTune>);
    rerender(<FineTune onOpen={onOpen}>others</FineTune>);
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(said).toEqual([false, true, false]);
  });

  it('opens for what is chosen on the board, without that being remembered', () => {
    const { rerender, unmount } = render(<FineTune reveal={null}>numbers</FineTune>);
    rerender(<FineTune reveal="corner 1">numbers</FineTune>);
    expect(isOpen()).toBe(true);
    expect(localStorage.getItem(FINE_TUNE_KEY)).toBeNull();
    // shut by hand it stays shut, until something else is chosen
    fireEvent.click(toggle());
    rerender(<FineTune reveal="corner 1">numbers</FineTune>);
    expect(isOpen()).toBe(false);
    rerender(<FineTune reveal="corner 2">numbers</FineTune>);
    expect(isOpen()).toBe(true);
    unmount();
    render(<FineTune>numbers</FineTune>);
    expect(isOpen()).toBe(false);
  });
});
