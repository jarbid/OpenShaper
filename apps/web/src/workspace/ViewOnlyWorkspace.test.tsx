// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The view-only layout: the board under a header with its looks, the specs, and one line that says why there
 * is no more. It has none of the workspace: no design list, no drawing, no divider, no sidebar, no panel.
 */
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOARD_ROOM_VAR, ViewOnlyWorkspace } from './ViewOnlyWorkspace';
import { VIEW_ONLY_NOTE } from './view-only';

function setup(compact?: boolean) {
  return render(
    <ViewOnlyWorkspace
      board={<div data-testid="board" />}
      looks={<button type="button">Looks</button>}
      specs={<section aria-label="Specs">specs</section>}
      compact={compact}
    />,
  );
}

/** What sits where, top to bottom: the board, the specs and the note (a paragraph). */
const order = () =>
  Array.from(document.querySelectorAll('[data-testid=board], [aria-label=Specs], p')).map(
    (e) => e.getAttribute('data-testid') ?? e.getAttribute('aria-label') ?? e.tagName,
  );

describe('the view-only layout', () => {
  it('has the board in a panel headed 3D with the look controls, then the specs, then the note', () => {
    setup();
    const heading = screen.getByRole('heading', { name: '3D' });
    const panel = heading.closest('div.rounded-lg') as HTMLElement;
    expect(within(panel).getByRole('button', { name: 'Looks' })).toBeTruthy();
    expect(within(panel).getByTestId('board')).toBeTruthy();
    expect(order()).toEqual(['board', 'Specs', 'P']);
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

describe('the view-only layout on a short screen', () => {
  it('has the note beside the title, in the panel header, and none under the specs', () => {
    setup(true);
    const panel = screen
      .getByRole('heading', { name: '3D' })
      .closest('div.rounded-lg') as HTMLElement;
    expect(within(panel).getByText(VIEW_ONLY_NOTE)).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'Looks' })).toBeTruthy();
    // the note is said once, and the specs are the last thing in the layout
    expect(screen.getAllByText(VIEW_ONLY_NOTE)).toHaveLength(1);
    expect(order()).toEqual(['P', 'board', 'Specs']);
  });

  it('has the rows closer together, and otherwise the same layout', () => {
    setup(true);
    const root = screen.getByTestId('view-only-layout');
    expect(root.className).toContain('gap-2');
    expect(root.className).not.toContain('gap-3');
    expect(root.className).toContain('h-full');
    expect(root.className).toContain('flex-col');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('has the note under the specs, and the usual gap, when the screen is not short', () => {
    setup(false);
    expect(order()).toEqual(['board', 'Specs', 'P']);
    expect(screen.getByTestId('view-only-layout').className).toContain('gap-3');
  });
});

describe('the room the board has', () => {
  const watchers: { callback: () => void; target: Element | null; disconnected: boolean }[] = [];
  beforeEach(() => {
    watchers.length = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly watcher: (typeof watchers)[number];
        constructor(callback: () => void) {
          this.watcher = { callback, target: null, disconnected: false };
          watchers.push(this.watcher);
        }
        observe(target: Element) {
          this.watcher.target = target;
        }
        unobserve() {}
        disconnect() {
          this.watcher.disconnected = true;
        }
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is published on the root in px, follows the area the board is in, and is let go with the layout', () => {
    const height = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(212);
    const { unmount } = setup();
    const root = screen.getByTestId('view-only-layout');
    expect(root.style.getPropertyValue(BOARD_ROOM_VAR)).toBe('212px');
    // it watches the area the board is drawn in, and nothing else
    expect(watchers).toHaveLength(1);
    expect(watchers[0]!.target).toBe(screen.getByTestId('board').parentElement);
    // the window is dragged, or the phone is turned
    height.mockReturnValue(142);
    watchers[0]!.callback();
    expect(root.style.getPropertyValue(BOARD_ROOM_VAR)).toBe('142px');
    unmount();
    expect(watchers[0]!.disconnected).toBe(true);
  });

  it('publishes nothing while the area has no height, so the readout keeps its own bound', () => {
    const height = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(0);
    setup();
    const root = screen.getByTestId('view-only-layout');
    expect(root.style.getPropertyValue(BOARD_ROOM_VAR)).toBe('');
    height.mockReturnValue(180);
    watchers[0]!.callback();
    expect(root.style.getPropertyValue(BOARD_ROOM_VAR)).toBe('180px');
    height.mockReturnValue(0);
    watchers[0]!.callback();
    expect(root.style.getPropertyValue(BOARD_ROOM_VAR)).toBe('');
  });
});
