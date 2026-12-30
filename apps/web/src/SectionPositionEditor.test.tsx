/**
 * P14: the slice-position field shows the unit's own precision (3 places in inches)
 * instead of a fixed 2, with 2 as the floor so mm still shows sub-millimetre positions.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LENGTH_UNITS } from './format';
import { SectionPositionEditor } from './SectionPositionEditor';

const byKey = (k: string) => LENGTH_UNITS.find((u) => u.key === k)!;
const field = () => screen.getByLabelText('Selected slice position') as HTMLInputElement;

describe('<SectionPositionEditor /> precision (P14)', () => {
  it.each([
    ['mm', '1500.00'],
    ['cm', '150.00'],
    ['in', '59.055'],
  ])('shows %s to the unit precision', (key, shown) => {
    render(<SectionPositionEditor valueCm={150} units={byKey(key)} onCommit={() => {}} />);
    expect(field().value).toBe(shown);
  });

  it('steps keep the unit precision', () => {
    const onCommit = vi.fn();
    render(<SectionPositionEditor valueCm={150} units={byKey('mm')} onCommit={onCommit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Increase slice position' }));
    expect(field().value).toBe('1510.00');
    expect(onCommit).toHaveBeenCalledWith(151);
  });
});

describe('<SectionPositionEditor /> steppers', () => {
  afterEach(() => vi.useRealTimers());
  const up = () => screen.getByRole('button', { name: 'Increase slice position' });

  it('steps ten times as far with Shift held', () => {
    const onCommit = vi.fn();
    render(<SectionPositionEditor valueCm={150} units={byKey('mm')} onCommit={onCommit} />);
    fireEvent.pointerDown(up(), { button: 0, shiftKey: true });
    fireEvent.pointerUp(up());
    expect(field().value).toBe('1600.00');
    expect(onCommit).toHaveBeenCalledWith(160);
  });

  it('keeps stepping while held, and stops on release', () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();
    render(<SectionPositionEditor valueCm={150} units={byKey('mm')} onCommit={onCommit} />);
    fireEvent.pointerDown(up(), { button: 0 });
    expect(onCommit).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(400 + 70 * 3);
    });
    expect(onCommit).toHaveBeenCalledTimes(4);
    fireEvent.pointerUp(up());
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onCommit).toHaveBeenCalledTimes(4);
    expect(field().value).toBe('1540.00');
  });

  it('does not step twice for one mouse click', () => {
    const onCommit = vi.fn();
    render(<SectionPositionEditor valueCm={150} units={byKey('mm')} onCommit={onCommit} />);
    fireEvent.pointerDown(up(), { button: 0 });
    fireEvent.pointerUp(up());
    fireEvent.click(up(), { detail: 1 });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
});
