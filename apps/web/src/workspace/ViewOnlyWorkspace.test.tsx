// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The view-only layout: the board under a header with its looks, the specs, and one line that says why there
 * is no more. It has none of the workspace: no design list, no drawing, no divider, no sidebar, no panel.
 */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ViewOnlyWorkspace } from './ViewOnlyWorkspace';
import { VIEW_ONLY_NOTE } from './view-only';

function setup() {
  return render(
    <ViewOnlyWorkspace
      board={<div data-testid="board" />}
      looks={<button type="button">Looks</button>}
      specs={<section aria-label="Specs">specs</section>}
    />,
  );
}

describe('the view-only layout', () => {
  it('has the board in a panel headed 3D with the look controls, then the specs, then the note', () => {
    setup();
    const heading = screen.getByRole('heading', { name: '3D' });
    const panel = heading.closest('div.rounded-lg') as HTMLElement;
    expect(within(panel).getByRole('button', { name: 'Looks' })).toBeTruthy();
    expect(within(panel).getByTestId('board')).toBeTruthy();
    const order = Array.from(
      document.querySelectorAll('[data-testid=board], [aria-label=Specs], p'),
    ).map((e) => e.getAttribute('data-testid') ?? e.getAttribute('aria-label') ?? e.tagName);
    expect(order).toEqual(['board', 'Specs', 'P']);
    expect(screen.getByText(VIEW_ONLY_NOTE)).toBeTruthy();
  });

  it('has nothing of the workspace: no design list, no divider, no sidebar, no sheet, no view tabs', () => {
    setup();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('separator')).toBeNull();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Views' })).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('fills the height it is given, and the board takes what the specs and the note leave', () => {
    setup();
    const root = screen.getByTestId('view-only-layout');
    expect(root.className).toContain('h-full');
    expect(root.className).toContain('flex-col');
    const panel = screen
      .getByRole('heading', { name: '3D' })
      .closest('div.rounded-lg') as HTMLElement;
    expect(panel.className).toContain('flex-1');
    expect(panel.className).toContain('min-h-0');
  });
});
