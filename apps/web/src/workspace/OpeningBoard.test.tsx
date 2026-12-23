// SPDX-License-Identifier: GPL-3.0-or-later
/** The wait for the board, and what it says when it is a long one. */
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EXPLAIN_AFTER, OpeningBoard } from './OpeningBoard';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('says the board is opening, and what a long wait is for', () => {
  const { unmount } = render(<OpeningBoard />);
  const status = screen.getByRole('status');
  expect(status.textContent).toBe('Opening the board…');
  act(() => void vi.advanceTimersByTime(EXPLAIN_AFTER - 1));
  expect(status.textContent).toBe('Opening the board…');
  act(() => void vi.advanceTimersByTime(1));
  expect(status.textContent).toMatch(/first visit also downloads the shaping engine/);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
