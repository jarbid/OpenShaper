// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The comb size slider: shown under the Curvature comb checkbox only while the comb is
 * on, moving in √2 steps from ¼× to 4×, remembered with the editor settings, and reset
 * by a double-click.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { pinClassicEditor } from './test/classic-editor';
import { openSection } from './test/sidebar';

vi.mock('@openshaper/render3d', () => ({ Board3DView: () => null }));

beforeEach(() => {
  localStorage.clear();
  // The slider is in the sidebar, which only the classic editor's tabbed layout has.
  pinClassicEditor();
});

const stored = () => JSON.parse(localStorage.getItem('bs.settings') ?? '{}').combScale;
const slider = () => screen.getByRole('slider', { name: 'Comb size' });

describe('comb size', () => {
  it('appears with the comb, scales by √2 steps and is remembered', async () => {
    render(<App />);
    await screen.findAllByText(/\d+\.\dL/);
    openSection('analysis');
    expect(screen.queryByRole('slider', { name: 'Comb size' })).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: /curvature comb/i }));
    expect(slider().getAttribute('aria-valuetext')).toBe('1×');

    fireEvent.change(slider(), { target: { value: '2' } });
    expect(slider().getAttribute('aria-valuetext')).toBe('2×');
    expect(stored()).toBe(2);
    fireEvent.change(slider(), { target: { value: '-4' } });
    expect(slider().getAttribute('aria-valuetext')).toBe('0.25×');
    fireEvent.change(slider(), { target: { value: '1' } });
    expect(slider().getAttribute('aria-valuetext')).toBe('1.41×');

    // Remembered across a reload.
    cleanup();
    render(<App />);
    await screen.findAllByText(/\d+\.\dL/);
    openSection('analysis');
    fireEvent.click(screen.getByRole('checkbox', { name: /curvature comb/i }));
    expect(slider().getAttribute('aria-valuetext')).toBe('1.41×');

    fireEvent.doubleClick(slider());
    expect(slider().getAttribute('aria-valuetext')).toBe('1×');
    expect(stored()).toBe(1);
  });
});
