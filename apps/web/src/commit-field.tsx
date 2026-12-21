// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState } from 'react';

/** A number field that commits on Enter / blur, so half-typed text never reaches the scene. */
export function CommitField({
  value,
  decimals,
  suffix,
  label,
  onCommit,
}: {
  value: number;
  decimals: number;
  suffix: string;
  label: string;
  onCommit: (text: string) => void;
}) {
  const shown = Number(value.toFixed(decimals)).toString();
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  return (
    <label className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <span className="flex items-center gap-1">
        <input
          aria-label={label}
          className="h-6 w-16 rounded border border-border bg-background px-1 text-right"
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => onCommit(text)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setText(shown);
          }}
        />
        <span className="w-6 text-muted-foreground">{suffix}</span>
      </span>
    </label>
  );
}
