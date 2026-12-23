// SPDX-License-Identifier: GPL-3.0-or-later
/** A number the shaper can type, whatever store the number is in. */
import { cn, Input } from '@openshaper/ui';
import { useRef, useState, type KeyboardEvent } from 'react';
import { useSyncedText } from '../use-numeric-field';

/** Keep a key the field uses from also reaching the editor's own key handler. */
const consume = (e: { preventDefault(): void; stopPropagation(): void }) => {
  e.preventDefault();
  e.stopPropagation();
};

/** Makes a run of edits one undo step. Both are safe to call twice. */
export interface EditGroup {
  readonly begin: () => void;
  readonly end: () => void;
}

export interface NumFieldProps {
  /** The field's accessible name. */
  label: string;
  /** The number as the field shows it. */
  shown: string;
  /** Typed text as a number in the field's own terms, or null when it is not one. */
  parse: (text: string) => number | null;
  onCommit: (value: number) => void;
  /** A step by the arrow keys: `dir` is -1 or 1, `big` with Shift. */
  onStep?: (dir: -1 | 1, big: boolean) => void;
  suffix?: string;
  className?: string;
  /** Makes the steps of a held arrow key one undo step. */
  edit: EditGroup;
}

/**
 * A number the shaper can type. What is typed is kept until it is committed (Enter or leaving the
 * field), so the box can be empty or half typed; Escape puts the number back; the up and down arrow keys
 * step it, one undo step for a held key.
 */
export function NumField({
  label,
  shown,
  parse,
  onCommit,
  onStep,
  suffix,
  className,
  edit,
}: NumFieldProps) {
  const [nonce, setNonce] = useState(0);
  const [text, setText] = useSyncedText(shown, `${shown}|${nonce}`);
  const dirty = useRef(false);

  const commit = () => {
    if (!dirty.current) return;
    dirty.current = false;
    const value = parse(text);
    if (value === null) setText(shown);
    else onCommit(value);
    // the store may have held the number to a range: show what it is now, even if that is what it was
    setNonce((n) => n + 1);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      consume(e);
      commit();
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      consume(e);
      dirty.current = false;
      setText(shown);
      e.currentTarget.blur();
    } else if (onStep && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      consume(e);
      dirty.current = false;
      edit.begin();
      onStep(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey);
    }
  };
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <Input
        aria-label={label}
        inputMode="decimal"
        enterKeyHint="done"
        value={text}
        onChange={(e) => {
          dirty.current = true;
          setText(e.target.value);
        }}
        onBlur={() => {
          commit();
          edit.end();
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') edit.end();
        }}
        className="h-8 w-20 px-2 text-right text-xs tabular-nums"
      />
      {suffix ? <span className="w-6 text-xs text-muted-foreground">{suffix}</span> : null}
    </span>
  );
}
