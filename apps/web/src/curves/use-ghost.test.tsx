// SPDX-License-Identifier: GPL-3.0-or-later
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { STARTERS, writeBoardFile } from './engine';
import { FROM_FILE, useCompare } from './use-ghost';

const boardFile = (name: string, file = `${name}.board.json`) =>
  new File([writeBoardFile(name, STARTERS[0]!.board)], file);

describe('the board to compare with, from a file', () => {
  it('is read like a board to open, and a file that is not one changes nothing', async () => {
    const { result } = renderHook(useCompare);
    act(() => result.current.open(boardFile('Old faithful')));
    await waitFor(() => expect(result.current.choice).toBe(FROM_FILE));
    expect(result.current.file?.name).toBe('Old faithful');

    act(() => result.current.open(new File(['x'], 'older.brd')));
    await waitFor(() => expect(result.current.said).toContain('older.brd'));
    expect(result.current.file?.name).toBe('Old faithful');

    // a picker that was shut
    act(() => result.current.open(Promise.resolve(undefined)));
    expect(result.current.choice).toBe(FROM_FILE);
  });

  it('gives way to a choice made while it was being read', async () => {
    const { result } = renderHook(useCompare);
    let read: (file: File) => void;
    act(() => result.current.open(new Promise<File>((done) => (read = done))));
    act(() => result.current.choose(''));
    await act(async () => read(boardFile('Late')));
    expect(result.current.choice).toBe('');
  });
});
