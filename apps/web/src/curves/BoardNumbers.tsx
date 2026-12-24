// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board's numbers on the new screen: one line over the 3D view, the way a board is spoken of (length, width,
 * thickness, litres), and behind it a card with all of them that stays open while the board is shaped.
 */
import type { MeasuredNumbers, ShapeNumbers } from '@openshaper/board2/clean';
import { cn, Select } from '@openshaper/ui';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import {
  cmToUnitNumber,
  fmtLen,
  fmtVol,
  NO_VALUE,
  unitDecimals,
  unitSuffix,
  type LengthUnit,
} from '../lengths';
import { isTextEntry } from '../shortcut-keys';
import { pickFile } from './file-access';
import { FROM_FILE, type Compare } from './use-ghost';

/** What is known of a board: the measured part comes once it is let go of. */
export type Numbers = ShapeNumbers & Partial<MeasuredNumbers>;

export interface BoardNumbersProps {
  /** Of the board on screen. */
  numbers: Numbers | null;
  /** Of the board as it was opened. */
  opened: Numbers | null;
  /** A hand is on the board: what is measured is that of the board as it was. */
  editing: boolean;
  units: LengthUnit;
  /** The board to compare with: the choice, the names to choose from, what it is called and its numbers. */
  compare: Compare;
  choices: readonly string[];
  otherName: string;
  other: Numbers | null;
}

/** "6' 2" × 19 1/4" × 2 7/16"", and in metric the unit once. */
export function sizeText({ length, width, middleThickness }: Numbers, units: LengthUnit): string {
  const sizes = [length, width, middleThickness];
  if (units.key === 'in' || units.key === 'ftin')
    return sizes.map((v) => fmtLen(v, units)).join(' × ');
  const figure = (v: number) => cmToUnitNumber(v, units).toFixed(unitDecimals(units));
  return `${sizes.map(figure).join(' × ')} ${unitSuffix(units)}`;
}

const SQUARE_FOOT = 30.48 ** 2;
const areaText = (cm2: number, units: LengthUnit): string =>
  units.key === 'in' || units.key === 'ftin'
    ? `${(cm2 / SQUARE_FOOT).toFixed(2)} sq ft`
    : `${(cm2 / 1e4).toFixed(2)} m²`;

/** Where along the board, said from its middle. */
function fromMiddle(cm: number, units: LengthUnit): string {
  // nearer than half a centimetre is the middle to anybody with a tape
  if (Math.abs(cm) < 0.5) return 'in the middle';
  return `${fmtLen(Math.abs(cm), units)} ${cm > 0 ? 'ahead of' : 'behind'} the middle`;
}

interface Row {
  readonly label: string;
  readonly of: (n: Numbers) => number | undefined;
  readonly text: (value: number, units: LengthUnit) => string;
  /** It is measured off a board that was let go of: a drag leaves it as it was. */
  readonly measured?: boolean;
  /** It is a size, so what an edit did to it is said too. */
  readonly sized?: boolean;
  /** Left out where it says nothing more than this row. */
  readonly unless?: (n: Numbers) => number | undefined;
}

const length = (label: string, of: Row['of'], unless?: Row['unless']): Row => ({
  label,
  of,
  text: fmtLen,
  sized: true,
  ...(unless && { unless }),
});
/** A row of what only a board let go of has. */
const measured = (row: Row): Row => ({ ...row, measured: true });
const place = (label: string, of: (n: Numbers) => number | undefined): Row => ({
  label,
  of: (n) => {
    const at = of(n);
    return at === undefined ? undefined : at - n.length / 2;
  },
  text: fromMiddle,
});

const GROUPS: readonly { readonly title: string; readonly rows: readonly Row[] }[] = [
  {
    title: 'Size',
    rows: [
      length('Length', (n) => n.length),
      length('Width', (n) => n.width),
      place('Widest', (n) => n.widestAt),
      length('Thickness in the middle', (n) => n.middleThickness),
      measured({ label: 'Volume', of: (n) => n.volume, text: (v) => fmtVol(v), sized: true }),
      length(
        'Thickest',
        (n) => n.thickness,
        (n) => n.middleThickness,
      ),
      place('Thickest at', (n) => n.thickestAt),
    ],
  },
  {
    title: 'Ends',
    rows: [
      length('Nose width, a foot in', (n) => n.noseWidth),
      length('Tail width, a foot in', (n) => n.tailWidth),
      measured(length('Nose rocker', (n) => n.noseRocker)),
      measured(length('Tail rocker', (n) => n.tailRocker)),
      measured(
        length(
          'Nose, lying on a table',
          (n) => n.noseOnTable,
          (n) => n.noseRocker,
        ),
      ),
      measured(
        length(
          'Tail, lying on a table',
          (n) => n.tailOnTable,
          (n) => n.tailRocker,
        ),
      ),
    ],
  },
  {
    title: 'Balance and area',
    rows: [
      measured(place('Centre of volume', (n) => n.centreAt)),
      measured({ label: 'Outline area', of: (n) => n.planArea, text: areaText, sized: true }),
      measured({
        label: 'Glass and paint area',
        of: (n) => n.surfaceArea,
        text: areaText,
        sized: true,
      }),
    ],
  },
];

/** "+0.4L": what `value` has over `was`, or nothing where both read the same. */
function changeText(row: Row, value: number, was: number | undefined, units: LengthUnit) {
  if (!row.sized || was === undefined || row.text(value, units) === row.text(was, units))
    return null;
  const by = row.text(Math.abs(value - was), units);
  if (by === row.text(0, units)) return null;
  return `${value > was ? '+' : '−'}${by}`;
}

/** The option that asks for a file: never the choice itself. */
const PICK = 'pick';

/** The numbers of the board as it was opened, kept from when it was the one on screen. */
export function useOpenedNumbers<Board extends object>(
  opened: Board,
  numbers: Numbers | null,
  numbersOf: Board | null,
): Numbers | null {
  const [kept] = useState(() => new WeakMap<Board, Numbers>());
  if (numbers && numbersOf === opened) kept.set(opened, numbers);
  return kept.get(opened) ?? null;
}

export function BoardNumbers({
  numbers,
  opened,
  editing,
  units,
  compare,
  choices,
  otherName,
  other,
}: BoardNumbersProps) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { choice, file, said } = compare;
  const fromFile = () => {
    const picked = pickFile();
    if (!picked) return input.current?.click();
    compare.open(picked.then((got) => got?.file));
  };
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // a field being typed in and an open menu have their own Escape
      if (e.key === 'Escape' && !e.defaultPrevented && !isTextEntry(e.target as HTMLElement | null))
        setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const volume = numbers?.volume;
  const saysMore = (row: Row, n: Numbers): boolean => {
    const value = row.of(n);
    const already = row.unless?.(n);
    return (
      value === undefined ||
      already === undefined ||
      row.text(value, units) !== row.text(already, units)
    );
  };
  const shown = (row: Row): boolean =>
    !numbers || saysMore(row, numbers) || (other !== null && saysMore(row, other));
  return (
    <div className="pointer-events-none absolute inset-2 z-[3] flex flex-col items-start gap-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title="All the numbers of the board"
        data-testid="board-line"
        onClick={() => setOpen(!open)}
        className="pointer-events-auto max-w-full shrink-0 rounded-md border border-border bg-card/90 px-2.5 py-1 text-left text-sm font-medium tabular-nums text-card-foreground shadow-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
      >
        {numbers ? sizeText(numbers, units) : NO_VALUE}
        {' · '}
        <span className={cn(editing && 'opacity-50')}>
          {volume === undefined ? NO_VALUE : fmtVol(volume)}
        </span>
      </button>
      {open && (
        <section
          id={id}
          role="dialog"
          aria-label="Board numbers"
          className={cn(
            'pointer-events-auto relative min-h-0 max-w-full overflow-y-auto rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-card-foreground shadow-sm',
            choice ? 'w-96' : 'w-72',
          )}
        >
          <button
            type="button"
            aria-label="Close the numbers"
            onClick={() => setOpen(false)}
            className="absolute right-1 top-1 grid size-7 place-items-center rounded-sm text-muted-foreground hover:text-foreground pointer-coarse:size-11"
          >
            <X aria-hidden className="size-4" />
          </button>
          <label className="flex items-center gap-2 pr-8 text-muted-foreground pointer-coarse:pr-11">
            Compare with
            <Select
              value={choice}
              onChange={(e) =>
                e.target.value === PICK ? fromFile() : compare.choose(e.target.value)
              }
              className="min-w-0 flex-1 bg-card text-xs text-card-foreground [&>option]:bg-card [&>option]:text-card-foreground"
            >
              <option value="">Nothing</option>
              {choices.map((name) => (
                <option key={name}>{name}</option>
              ))}
              {file && <option value={FROM_FILE}>{file.name} (from a file)</option>}
              <option value={PICK}>A board from a file…</option>
            </Select>
          </label>
          <input
            ref={input}
            type="file"
            accept=".json,.brd,.s3d,.s3dx,.srf"
            className="hidden"
            data-testid="compare-file"
            onChange={(e) => {
              const got = e.target.files?.[0];
              e.target.value = '';
              if (got) compare.open(got);
            }}
          />
          {said && (
            <p role="status" data-testid="compare-said" className="pt-1">
              {said}
            </p>
          )}
          <table className="w-full border-collapse tabular-nums">
            {choice && (
              <thead>
                <tr className="text-muted-foreground">
                  <td />
                  <th scope="col" className="pt-1 text-right font-normal">
                    This board
                  </th>
                  {/* the colour of its line on the drawing */}
                  <th scope="col" className="pl-2 pt-1 text-right font-normal text-[#c4a7ff]">
                    {otherName}
                  </th>
                </tr>
              </thead>
            )}
            {GROUPS.map((g) => (
              <tbody key={g.title}>
                <tr>
                  <th
                    colSpan={choice ? 3 : 2}
                    className="pb-0.5 pt-1.5 text-left text-sm font-medium"
                  >
                    {g.title}
                  </th>
                </tr>
                {g.rows.map(
                  (row) =>
                    shown(row) && (
                      <tr key={row.label}>
                        <th
                          scope="row"
                          className="py-px pr-2 text-left align-top font-normal text-muted-foreground"
                        >
                          {row.label}
                        </th>
                        <Cell
                          row={row}
                          numbers={numbers}
                          opened={opened}
                          stale={editing}
                          units={units}
                        />
                        {choice && (
                          <Cell
                            row={row}
                            numbers={other}
                            opened={null}
                            stale={false}
                            units={units}
                          />
                        )}
                      </tr>
                    ),
                )}
              </tbody>
            ))}
          </table>
        </section>
      )}
    </div>
  );
}

function Cell({
  row,
  numbers,
  opened,
  stale,
  units,
}: {
  row: Row;
  numbers: Numbers | null;
  opened: Numbers | null;
  stale: boolean;
  units: LengthUnit;
}) {
  const value = numbers ? row.of(numbers) : undefined;
  const change =
    value === undefined || !opened ? null : changeText(row, value, row.of(opened), units);
  return (
    <td className={cn('py-px pl-2 text-right align-top', stale && row.measured && 'opacity-50')}>
      {value === undefined ? NO_VALUE : row.text(value, units)}
      {change && <span className="ml-1 text-primary">({change})</span>}
    </td>
  );
}
