// SPDX-License-Identifier: GPL-3.0-or-later
/** A label/value row used throughout the spec + weight panels. */
export function SpecRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
