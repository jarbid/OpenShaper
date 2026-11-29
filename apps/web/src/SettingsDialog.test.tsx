import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { DEFAULT_SETTINGS } from './settings';
import { SettingsDialog } from './SettingsDialog';

beforeEach(() => {
  localStorage.clear();
});

// SettingsDialog links to /privacy via react-router's Link, so it needs a
// Router context — mirrors how it's actually mounted in the app (under
// RootLayout's router), same as production.
function renderDialog(props: React.ComponentProps<typeof SettingsDialog>) {
  return render(
    <MemoryRouter>
      <SettingsDialog {...props} />
    </MemoryRouter>,
  );
}

describe('<SettingsDialog />', () => {
  it('renders without crashing and shows the title', () => {
    renderDialog({ settings: DEFAULT_SETTINGS, onSave: vi.fn(), onClose: vi.fn() });
    expect(screen.getByText(/settings/i)).toBeTruthy();
  });

  it('shows color inputs for all curve / overlay fields', () => {
    renderDialog({ settings: DEFAULT_SETTINGS, onSave: vi.fn(), onClose: vi.fn() });
    // There should be 6 color inputs (outline, deck, bottom, cross-section, ghost, grid).
    const colorInputs = document.querySelectorAll('input[type="color"]');
    expect(colorInputs.length).toBeGreaterThanOrEqual(6);
  });

  it('calls onClose when the close button is clicked', () => {
    const onClose = vi.fn();
    renderDialog({ settings: DEFAULT_SETTINGS, onSave: vi.fn(), onClose });
    const closeBtn = screen.getByTitle(/close/i);
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('calls onSave with updated settings when Apply is clicked', () => {
    const onSave = vi.fn();
    renderDialog({ settings: DEFAULT_SETTINGS, onSave, onClose: vi.fn() });
    // Change the outline color.
    const outlineInput = screen.getByLabelText(/outline/i) as HTMLInputElement;
    fireEvent.change(outlineInput, { target: { value: '#ff0000' } });
    // Apply.
    fireEvent.click(screen.getByText(/apply/i));
    expect(onSave).toHaveBeenCalledOnce();
    const saved = onSave.mock.calls[0]![0];
    expect(saved.outlineColor).toBe('#ff0000');
  });

  it('resets to defaults when "Reset to defaults" is clicked', () => {
    const onSave = vi.fn();
    const modified = { ...DEFAULT_SETTINGS, outlineColor: '#ff0000' };
    renderDialog({ settings: modified, onSave, onClose: vi.fn() });
    fireEvent.click(screen.getByText(/reset to defaults/i));
    fireEvent.click(screen.getByText(/apply/i));
    const saved = onSave.mock.calls[0]![0];
    expect(saved.outlineColor).toBe(DEFAULT_SETTINGS.outlineColor);
  });

  it('names the NURBS engine as the editor, on until it is turned off for the classic editor', () => {
    const onSave = vi.fn();
    renderDialog({ settings: DEFAULT_SETTINGS, onSave, onClose: vi.fn() });
    const box = screen.getByLabelText('NURBS engine') as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(screen.getByText(/^The editor\./).textContent).toMatch(
      /Turn it off for the classic editor, which edits the classic board in the tabbed layout/,
    );
    fireEvent.click(box);
    fireEvent.click(screen.getByText(/apply/i));
    expect(onSave.mock.calls[0]![0]).toMatchObject({ nurbsEngine: false });
  });

  it('puts both engine switches back on with Reset to defaults, for a person who chose the classic editor', () => {
    const onSave = vi.fn();
    renderDialog({
      settings: { ...DEFAULT_SETTINGS, nurbsEngine: false, surfaceEngine: 'sections' },
      onSave,
      onClose: vi.fn(),
    });
    expect((screen.getByLabelText('NURBS engine') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByText(/reset to defaults/i));
    fireEvent.click(screen.getByText(/apply/i));
    expect(onSave.mock.calls[0]![0]).toMatchObject({ nurbsEngine: true, surfaceEngine: 'rails' });
  });

  it('closes when the backdrop is clicked', () => {
    const onClose = vi.fn();
    const { container } = renderDialog({
      settings: DEFAULT_SETTINGS,
      onSave: vi.fn(),
      onClose,
    });
    // The outermost div is the backdrop.
    const backdrop = container.firstChild as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
