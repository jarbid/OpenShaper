// SPDX-License-Identifier: GPL-3.0-or-later
import { SHORTCUTS, type ShortcutGroup } from '../../shortcuts';
import { NAV_HELP } from '../../nav-help';
import { DocsPage, Section } from './DocsPage';

/**
 * Rendered directly from the SHORTCUTS table that the key handler and the
 * tooltips also read, so this page cannot describe a binding the app does not
 * have. Nothing here is transcribed by hand.
 */
const GROUPS: ShortcutGroup[] = ['File', 'Edit', 'View', '3D view', 'Cross-sections'];

export default function DocsShortcuts() {
  return (
    <DocsPage
      route="/docs/shortcuts"
      title="Keyboard shortcuts"
      lede="Every key binding in the editor, generated from the same table the app itself uses."
      toc={[
        ...GROUPS.map((g) => ({ id: g.toLowerCase().replace(/\s+/g, '-'), label: g })),
        { id: '3d-mouse-touch', label: '3D mouse and touch' },
      ]}
    >
      <p className="text-muted-foreground">
        On Windows and Linux, ⌘ means Ctrl. Bindings without a modifier are ignored while you are
        typing in a text field.
      </p>

      {GROUPS.map((group) => {
        const rows = SHORTCUTS.filter((s) => s.group === group);
        if (rows.length === 0) return null;
        return (
          <Section key={group} id={group.toLowerCase().replace(/\s+/g, '-')} title={group}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="w-32 py-2 font-medium text-foreground">
                    Key
                  </th>
                  <th scope="col" className="py-2 font-medium text-foreground">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-b border-border/60">
                    <td className="py-2">
                      <kbd className="rounded border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-xs text-foreground">
                        {s.keys}
                      </kbd>
                    </td>
                    <td className="py-2">{s.label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        );
      })}

      <Section id="3d-mouse-touch" title="3D view: mouse, touch and keyboard">
        <p className="text-muted-foreground">
          The same table the help popover (the ? button in the 3D view) shows. Board-up orbit keeps
          the board upright and never rolls; switch to free orbit to turn any way, and use Level to
          come back. Orbit turns about the pivot, which is the board centre until you double-click
          or double-tap a point on the board.
        </p>
        <table className="w-full text-left text-sm">
          <tbody>
            {NAV_HELP.map((r) => (
              <tr key={r.action} className="border-b border-border/60">
                <th scope="row" className="w-40 py-2 font-medium text-foreground">
                  {r.action}
                </th>
                <td className="py-2">{r.how}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </DocsPage>
  );
}
