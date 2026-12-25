// SPDX-License-Identifier: GPL-3.0-or-later
/** The command palette's commands from today's editor's menus and its help texts. */
import type { MenuItem } from '@openshaper/ui';
import type { Command } from './CommandPalette';
import { docsHref, type HelpEntry } from './help-text';

/**
 * Looks up the help for a menu item: the menu, the item's label, and the menu's
 * `label` row the item sits under (if any), for groups whose items are data. A
 * group ends at the next separator.
 */
export type HelpLookup = (menu: string, label: string, group?: string) => HelpEntry | undefined;

/**
 * Flatten the menubar's `MenuItem[]` arrays into palette commands, so the
 * palette always offers exactly what the menus do — no second registry to
 * keep in sync. Labels and separators are structure, not commands; checkbox
 * items toggle like their menu counterparts.
 *
 * `help` attaches the help-text table. A description or keywords set on the menu
 * item itself win over the table's.
 */
export const commandsFromMenus = (
  menus: readonly (readonly [string, readonly MenuItem[]])[],
  help?: HelpLookup,
): Command[] =>
  menus.flatMap(([menu, items]) => {
    let group: string | undefined;
    return items.flatMap((item): Command[] => {
      // A group runs from its label row to the next separator, so an item added
      // after it never inherits the group's shared help by accident.
      if (item.kind === 'label') group = item.label;
      if (item.kind === 'separator') group = undefined;
      if (item.kind !== 'action' && item.kind !== 'checkbox') return [];
      // the export items say " (classic projection)" with the NURBS document open; their help is the same
      const entry = help?.(menu, item.label.replace(' (classic projection)', ''), group);
      return [
        {
          id: `${menu}/${item.label}`,
          label: `${menu}: ${item.label}`,
          menu,
          name: item.label,
          shortcut: item.kind === 'action' ? item.shortcut : undefined,
          disabled: item.kind === 'action' ? item.disabled : undefined,
          description: item.description ?? entry?.description,
          keywords: item.keywords ?? entry?.keywords,
          href: entry ? docsHref(entry) : undefined,
          addedOn: entry?.addedOn,
          run: item.onSelect,
        },
      ];
    });
  });
