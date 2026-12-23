// SPDX-License-Identifier: GPL-3.0-or-later
/** The image to trace on the step whose drawing it lies behind: its own view's controls, and a calibration that ends with the step. */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lengthUnitByKey } from '../format';
import type { TraceImage, TraceView, UseTrace } from '../use-trace';
import { StepTrace } from './StepTrace';

const IMAGE = {
  opacity: 0.5,
  naturalWidth: 100,
  naturalHeight: 50,
  transform: { scale: 1, rotation: 0, tx: 0, ty: 0 },
} as unknown as TraceImage;

const traceOf = (images: Partial<Record<TraceView, TraceImage>>, more: Partial<UseTrace> = {}) =>
  ({
    traces: { outline: null, rocker: null, ...images },
    visible: { outline: true, rocker: true },
    activeView: 'outline',
    calibration: null,
    lengthPending: false,
    beginAlign: vi.fn(),
    beginLength: vi.fn(),
    cancelCalibration: vi.fn(),
    ...more,
  }) as unknown as UseTrace;

const show = (view: TraceView, trace: UseTrace, onLoadTrace = vi.fn()) =>
  render(
    <StepTrace view={view} trace={trace} onLoadTrace={onLoadTrace} units={lengthUnitByKey('cm')} />,
  );
const section = () => screen.getByRole('button', { name: /^Trace image/ });

beforeEach(() => localStorage.clear());

describe('the image to trace', () => {
  it('is shut until it is asked for, and has no picker of a view: the step is the view', () => {
    const load = vi.fn();
    show('rocker', traceOf({}), load);
    expect(section().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(section());
    expect(screen.queryByRole('button', { name: 'Outline' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Rocker' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Load image…' }));
    expect(load).toHaveBeenCalledWith('rocker');
  });

  it('has the controls of the view’s own image, and none of the other’s', () => {
    const trace = traceOf({ rocker: IMAGE });
    const { unmount } = show('rocker', trace);
    fireEvent.click(section());
    fireEvent.click(screen.getByRole('button', { name: 'Align (4-click)' }));
    expect(trace.beginAlign).toHaveBeenCalledWith('rocker');
    unmount();
    show('outline', trace);
    expect(section().getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Align (4-click)' })).toBeNull();
  });

  it('asks for a calibration’s clicks only on the view that is being calibrated', () => {
    const busy = { calibration: { kind: 'align' } as never, activeView: 'outline' as const };
    localStorage.setItem('bs.panelSection.trace', 'true');
    const { unmount } = show('outline', traceOf({ outline: IMAGE, rocker: IMAGE }, busy));
    expect(screen.getByText(/Follow the prompts on the outline view/)).toBeTruthy();
    unmount();
    show('rocker', traceOf({ outline: IMAGE, rocker: IMAGE }, busy));
    expect(screen.queryByText(/Follow the prompts/)).toBeNull();
  });

  it('ends a calibration when the step is left or the section is shut, and not before', () => {
    localStorage.setItem('bs.panelSection.trace', 'true');
    const trace = traceOf({ outline: IMAGE });
    const { rerender, unmount } = show('outline', trace);
    rerender(
      <StepTrace
        view="outline"
        trace={{ ...trace, lengthPending: true }}
        onLoadTrace={vi.fn()}
        units={lengthUnitByKey('mm')}
      />,
    );
    expect(trace.cancelCalibration).not.toHaveBeenCalled();
    fireEvent.click(section());
    expect(trace.cancelCalibration).toHaveBeenCalledTimes(1);
    fireEvent.click(section());
    unmount();
    expect(trace.cancelCalibration).toHaveBeenCalledTimes(2);
  });
});
