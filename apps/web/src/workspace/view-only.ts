// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the view-only layout says and how it trims the menus: the one place for both, so the words and
 * the rule are easy to find and to change. Which screens get the layout is `useViewOnlyLayout`
 * (`../useMediaQuery.ts`); what it looks like is `ViewOnlyWorkspace.tsx`.
 */
import type { MenuItem } from '@openshaper/ui';

/** The line under the board that says why nothing can be changed here. */
export const VIEW_ONLY_NOTE = 'Editing needs a larger screen.';

/**
 * The keyboard chords (ids in `shortcuts.ts`) that stay live where nothing is edited: Save and the
 * command palette. The rest edit the board, or choose a view or a step the layout does not have.
 */
export const VIEW_ONLY_SHORTCUTS: ReadonlySet<string> = new Set(['save', 'command-palette']);

const isRow = (item: MenuItem): boolean => item.kind !== 'label' && item.kind !== 'separator';

/**
 * A menu with what is left of it tidy, for a menu some of whose items were withheld: no separator at
 * either end or twice in a row, and no label with no row under it. A well-formed menu comes back as it
 * was.
 */
export function tidyMenu(items: readonly MenuItem[]): MenuItem[] {
  const out: MenuItem[] = [];
  items.forEach((item, i) => {
    const next = items[i + 1];
    // a label stands over the rows after it: with none, it goes
    if (item.kind === 'label' && !(next && isRow(next))) return;
    if (
      item.kind === 'separator' &&
      (out.length === 0 || out[out.length - 1]!.kind === 'separator')
    ) {
      return;
    }
    out.push(item);
  });
  while (out.length > 0 && out[out.length - 1]!.kind === 'separator') out.pop();
  return out;
}
