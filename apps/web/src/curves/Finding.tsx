// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Finding things on the new screen: the command palette on Ctrl/Cmd+K, with the steps, the starting boards, the files,
 * the exports and the looks, and the Help menu. The menus say themselves what they offer.
 */
import { useEffect, useState, type RefObject } from 'react';
import { CommandPalette, type Command } from '../CommandPalette';
import { lookPatch, type LOOK_GROUPS } from '../look';
import type { LookSettings } from '../look-settings';
import { MenuButton, MenuItemRow, MenuSeparator } from '../menu-button';
import { matches, PALETTE_SHORTCUT } from '../shortcut-keys';
import { SUPPORT_URL } from '../support';

/** Today's editor's words and places. Leaving the page keeps the board: the File menu sees to it. */
const go = (path: string) => () => {
  window.location.href = path;
};
const PAGES = [
  { name: 'Documentation', run: go('/docs') },
  { name: 'Keyboard shortcuts', run: go('/docs/shortcuts') },
  { name: 'About & guides', run: go('/about') },
  ...(SUPPORT_URL
    ? [
        {
          name: 'Buy me a coffee',
          run: () => void window.open(SUPPORT_URL, '_blank', 'noopener'),
        },
      ]
    : []),
];

const command = (menu: string, name: string, run: () => void): Command => ({
  id: `${menu}/${name}`,
  label: `${menu}: ${name}`,
  menu,
  name,
  run,
});

export function Finding<Step extends string>({
  steps,
  onStep,
  looks,
  onLook,
  menus,
}: {
  steps: readonly { readonly id: Step; readonly label: string }[];
  onStep: (id: Step) => void;
  looks: typeof LOOK_GROUPS;
  onLook: (patch: Partial<LookSettings>) => void;
  /** What the File and the Export menu offer, asked for as the palette opens. */
  menus: readonly RefObject<(() => Command[]) | null>[];
}) {
  const [commands, setCommands] = useState<readonly Command[] | null>(null);
  const all = (): Command[] => [
    ...steps.map(({ id, label }) => command('Steps', label, () => onStep(id))),
    ...menus.flatMap((m) => m.current?.() ?? []),
    ...looks.flatMap((g) =>
      g.looks.map((l) => command('Look', l.label, () => onLook(lookPatch(l)))),
    ),
    ...PAGES.map((p) => command('Help', p.name, p.run)),
  ];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!matches(PALETTE_SHORTCUT, e, false)) return;
      e.preventDefault();
      setCommands((open) => (open ? null : all()));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <MenuButton label="Help" align="end" trigger="Help">
        <MenuItemRow
          role="menuitem"
          hint={PALETTE_SHORTCUT.keys}
          onSelect={() => setCommands(all())}
        >
          Find a command…
        </MenuItemRow>
        <MenuSeparator />
        {PAGES.map((p) => (
          <MenuItemRow key={p.name} role="menuitem" onSelect={p.run}>
            {p.name}
          </MenuItemRow>
        ))}
      </MenuButton>
      {commands && (
        // keys stay in the palette: the screen behind nudges points with them
        <div
          onKeyDown={(e) => {
            if (matches(PALETTE_SHORTCUT, e.nativeEvent, false)) {
              e.preventDefault();
              setCommands(null);
            }
            if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation();
          }}
        >
          <CommandPalette commands={commands} onClose={() => setCommands(null)} />
        </div>
      )}
    </>
  );
}
