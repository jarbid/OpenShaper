// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The design list: the workflow, down the left of the workspace. The steps of a board in the order a shaper works, each
 * with what the board has now of it under its name ("Tail", "Squash"), and under a divider Build, which is not shaping.
 *
 * - **One mark.** The entry whose tools the editor panel shows is marked, a step with `aria-current="step"` and Build with
 *   `"true"`. The drawing stays the last step's while Build is open.
 * - **Keyboard.** One tab stop for the whole list (the roving tabindex of a toolbar). Up and Down
 *   move focus a row, Home and End to the ends, Enter chooses what has focus. The arrows are
 *   consumed (`preventDefault`) because the point editor nudges the selected point on any arrow
 *   that nobody else has used.
 * - **Sizes.** From `lg` up (`compact` false) a 168 px column. Below it (`compact`) a 56 px column of icons whose names
 *   and choices are tooltips, every button 44 px square whatever the pointer. Above `lg` the 44 px floor applies to a
 *   finger only (`pointer-coarse:`), as everywhere in the editor.
 * - **Tooltips** carry the key that chooses the step, read from the shortcut table.
 */
import { Button, cn, Tooltip } from '@openshaper/ui';
import { memo, useId, useRef, useState, type KeyboardEvent } from 'react';
import { shortcutKeys } from '../shortcuts';
import { useStepChoices } from './step-choices';
import {
  BUILD_ENTRY,
  DESIGN_STEPS,
  WORKSPACE_ENTRIES,
  stepById,
  type EntryId,
  type StepId,
  type WorkspaceEntry,
} from './steps';

export interface DesignListProps {
  /** The current design step. */
  step: StepId;
  onStep: (step: StepId) => void;
  /** Build is open in place of the step's panel. */
  build: boolean;
  onBuild: () => void;
  /** What the board is made of ("PU, 4+4 oz"), under Build's name. */
  buildChoice?: string;
  /** Below `lg`: the icon column. */
  compact?: boolean;
}

const ORDER: readonly EntryId[] = WORKSPACE_ENTRIES.map((e) => e.id);

export const DesignList = memo(function DesignList({
  step,
  onStep,
  build,
  onBuild,
  buildChoice,
  compact = false,
}: DesignListProps) {
  const choices = useStepChoices();
  const current: EntryId = build ? 'build' : step;
  // The entry that is the list's tab stop: the one last focused, the marked one to begin with and
  // whenever the mark moves (re-synced while rendering, not in an effect, which would cost a
  // second commit per change).
  const [stop, setStop] = useState<EntryId>(current);
  const [seen, setSeen] = useState(current);
  if (current !== seen) {
    setSeen(current);
    setStop(current);
  }
  const nav = useRef<HTMLElement>(null);
  const ids = useId();

  const choose = (id: EntryId) => (id === 'build' ? onBuild() : onStep(id));

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const from = (e.target as HTMLElement).closest<HTMLElement>('[data-entry]')?.dataset.entry;
    const at = ORDER.indexOf(from as EntryId);
    if (at < 0) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      choose(ORDER[at]!);
      return;
    }
    const last = ORDER.length - 1;
    const to =
      e.key === 'ArrowDown'
        ? Math.min(at + 1, last)
        : e.key === 'ArrowUp'
          ? Math.max(at - 1, 0)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : -1;
    if (to < 0) return;
    e.preventDefault();
    nav.current?.querySelector<HTMLElement>(`[data-entry="${ORDER[to]}"]`)?.focus();
  };

  const entry = (e: WorkspaceEntry) => {
    const Icon = e.icon;
    const marked = e.id === current;
    const choice = e.id === 'build' ? buildChoice : choices?.[e.id];
    const key = e.id === 'build' ? undefined : stepById(e.id).key;
    const button = (
      <Button
        key={e.id}
        type="button"
        size="sm"
        variant={marked ? 'secondary' : 'ghost'}
        data-entry={e.id}
        aria-current={marked ? (e.id === 'build' ? 'true' : 'step') : undefined}
        // the name alone: what the board has is announced after it, as the description
        aria-label={e.label}
        aria-describedby={choice && !compact ? `${ids}-${e.id}` : undefined}
        tabIndex={stop === e.id ? 0 : -1}
        onFocus={() => setStop(e.id)}
        onClick={() => choose(e.id)}
        className={cn(
          'text-sm',
          compact
            ? 'size-11 shrink-0 px-0'
            : 'h-11 w-full shrink-0 justify-start px-2 pointer-coarse:h-12',
        )}
      >
        <Icon aria-hidden />
        {!compact && (
          <span className="flex min-w-0 flex-col items-start leading-tight">
            <span className="max-w-full truncate">{e.label}</span>
            {choice ? (
              <span
                id={`${ids}-${e.id}`}
                data-choice={e.id}
                data-testid={marked ? 'step-what' : undefined}
                className="max-w-full truncate text-[11px] font-normal text-muted-foreground"
              >
                {choice}
              </span>
            ) : null}
          </span>
        )}
      </Button>
    );
    // Beside its name in full, only a key is worth a tooltip.
    if (!compact && !key) return button;
    return (
      <Tooltip
        key={e.id}
        label={e.label}
        shortcut={key && shortcutKeys(`step-${key}`)}
        description={compact ? choice : undefined}
      >
        {button}
      </Tooltip>
    );
  };

  return (
    <nav
      ref={nav}
      aria-label="Design steps"
      onKeyDown={onKeyDown}
      className={cn(
        'flex shrink-0 flex-col overflow-y-auto rounded-lg border border-border bg-card p-1.5',
        compact ? 'w-14 items-center gap-1' : 'w-[168px] gap-0.5',
      )}
    >
      {!compact && (
        <p className="px-2 pb-1 pt-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70">
          Design
        </p>
      )}
      {DESIGN_STEPS.map(entry)}
      <div aria-hidden className="my-1 h-px w-full shrink-0 bg-border" />
      {entry(BUILD_ENTRY)}
    </nav>
  );
});
