// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A pick list: the usual choices of one feature as buttons with a small picture each, the one the board is now pressed, and
 * under them what that one is and who it is for. It is what a design step opens on, with no number to know; the numbers are
 * one step further in, under Fine tune (`fine-tune.tsx`). A choice is a starting point: pressed again it puts its usual
 * numbers back.
 */
import { cn } from '@openshaper/ui';
import { PICTURE_HEIGHT, type Picture } from './picture';

const COLUMNS = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4' } as const;

function Thumbnail({ picture }: { picture: Picture }) {
  const height = picture.height ?? PICTURE_HEIGHT;
  return (
    <svg
      viewBox={`0 0 40 ${height}`}
      width="40"
      height={height}
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeLinejoin="round"
      strokeLinecap="round"
      className="shrink-0 overflow-visible"
    >
      {picture.faint ? <path d={picture.faint} strokeOpacity="0.5" /> : null}
      {picture.line ? <path d={picture.line} strokeWidth="1.6" /> : null}
      {picture.thick ? <path d={picture.thick} strokeWidth="2.6" /> : null}
    </svg>
  );
}

/** A choice of a list: its name, and what it is and who it is for in a line. */
interface Choice<Id extends string> {
  readonly id: Id;
  readonly label: string;
  readonly note: string;
}

export function PickList<Id extends string>({
  label,
  testId,
  choices,
  pictures,
  columns,
  value,
  changed,
  none,
  off = null,
  unfit = [],
  unfitNote = '',
  onChoose,
}: {
  /** What is being chosen: the group's accessible name. */
  label: string;
  /** Each button's test id is this and the choice's id: `preset-tail-squash`. */
  testId: string;
  choices: readonly Choice<Id>[];
  pictures: Readonly<Record<Id, Picture>>;
  columns: keyof typeof COLUMNS;
  /** The choice the board is, or null when it is none of them. */
  value: Id | null;
  /** The board is the choice and not at its usual numbers: one was set by hand, or what they go by has changed since. */
  changed: boolean;
  /** What to say of a board that is none of the choices. */
  none: string;
  /** Why nothing can be chosen, or null. */
  off?: string | null;
  /** The choices this board cannot be, and what to say of them. */
  unfit?: readonly Id[];
  unfitNote?: string;
  onChoose: (id: Id) => void;
}) {
  const chosen = choices.find((c) => c.id === value);
  return (
    <div className="flex flex-col gap-1.5">
      <div role="group" aria-label={label} className={cn('grid gap-1.5', COLUMNS[columns])}>
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === value}
            title={c.note}
            data-testid={`${testId}-${c.id}`}
            disabled={off !== null || unfit.includes(c.id)}
            onClick={() => onChoose(c.id)}
            className={cn(
              'flex min-w-0 flex-col items-center gap-0.5 rounded-md border px-1 py-1.5 text-xs leading-tight transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 pointer-coarse:min-h-11',
              c.id === value
                ? 'border-primary bg-primary/10 text-foreground'
                : 'border-input text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <Thumbnail picture={pictures[c.id]} />
            <span className="text-center font-medium">{c.label}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground" data-testid={`${testId}-note`}>
        {off ?? (chosen ? chosen.note : none)}
        {chosen && changed
          ? ` Not at the usual numbers for this board: choose ${chosen.label} again for them.`
          : ''}
        {off === null && unfit.length ? ` ${unfitNote}` : ''}
      </p>
    </div>
  );
}
