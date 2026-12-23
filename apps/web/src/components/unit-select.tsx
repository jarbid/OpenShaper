// SPDX-License-Identifier: GPL-3.0-or-later
import { cn, Select } from '@openshaper/ui';
import { LENGTH_UNITS } from '../lengths';

/**
 * The display-unit picker.
 *
 * Lives in the toolbar on wide layouts and in the bottom sheet on the phone tier,
 * where the toolbar row has no room for it — at 360px the four view tabs plus this
 * plus the panels button come to ~411px, and because this is `shrink-0` the tab
 * strip absorbed the overflow and pushed a whole view off-screen. One component
 * either way, so a phone does not silently get a smaller control.
 */
export function UnitSelect({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (key: string) => void;
  className?: string;
}) {
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      title="Display units"
      aria-label="Display units"
      // The raised-panel palette rather than the primitive's `bg-background`: this
      // one sits on the toolbar, where the page colour would make it disappear.
      className={cn(
        'shrink-0 bg-card text-card-foreground [&>option]:bg-card [&>option]:text-card-foreground',
        className,
      )}
    >
      {LENGTH_UNITS.map((u) => (
        <option key={u.key} value={u.key}>
          {u.label}
        </option>
      ))}
    </Select>
  );
}
