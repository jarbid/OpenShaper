// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The fins of a board of curves, as pure functions like those of `edits.ts`. A pair is one record, so what is done to one
 * side is done to the other; split, it is a fin of its own on each side. Each edit takes the hard edge along where it follows the fins (`followFins`).
 */
import type { CurvesBoard, Fin, FinSet, OutlineCurve, Side } from '@openshaper/board2/core';
import { hold, type CurveReader } from './edits';
import { usualFins, type FinPresetId } from './fin-numbers';
import { followFins } from './edge-edits';

export type FinSystem = FinSet['system'];
/** A long box that is not the usual one. */
export type LongBox = NonNullable<FinSet['longBox']>;
/** What a fin's numbers are called: `fromTail` is where the back of its base is, cm. */
export type FinNumber = 'fromTail' | 'inset' | 'base' | 'depth' | 'sweep' | 'toe' | 'cant';

/** The system of a board that has none yet. */
export const FIRST_SYSTEM: FinSystem = 'fcs-ii';

/** How far a swallow's or a fish's notch is cut in from the tail tips, cm: where the outline leaves the stringer. */
const notchOf = ({ outline, length }: CurvesBoard): number => outline.points[0]!.at * length;

export const finsOf = (board: CurvesBoard): readonly Fin[] => board.fins?.fins ?? [];

const withFins = (board: CurvesBoard, fins: readonly Fin[]): CurvesBoard =>
  followFins({
    ...board,
    fins: { ...board.fins, system: board.fins?.system ?? FIRST_SYSTEM, fins },
  });

const same = (a: Fin, b: Fin, length: number): boolean =>
  (Object.keys(a) as (keyof Fin)[]).every((key) => {
    const [u, v] = [a[key], b[key]];
    if (typeof u !== 'number' || typeof v !== 'number') return u === v;
    // half a millimetre, or a twentieth of a degree
    return Math.abs(u - v) * (key === 'at' ? length : 1) <= 0.05;
  });

/** The outline a fin of that side stands by. */
export const outlineOn = (board: CurvesBoard, side: Side): OutlineCurve =>
  (side === 'right' ? board.right?.outline : undefined) ?? board.outline;

/**
 * The fins with every left one and the right one that goes with it, the first with the first and so on, as the pair they
 * would be. Null where one side has a fin the other has not.
 */
function together(fins: readonly Fin[]): { fins: Fin[]; split: boolean } | null {
  const [left, right] = (['left', 'right'] as const).map((s) => fins.filter((f) => f.where === s));
  if (left!.length !== right!.length) return null;
  const others = fins.filter((f) => f.where === 'pair' || f.where === 'centre');
  return {
    fins: [...others, ...left!.map((f): Fin => ({ ...f, where: 'pair' }))],
    split: left!.length > 0,
  };
}

export interface FinRead {
  /** The setup the board has, by how many fins and what kind, or null: one of the shaper's own. */
  readonly id: FinPresetId | null;
  /** They are at that setup's usual numbers for this board. */
  readonly usual: boolean;
}

export function readFins(board: CurvesBoard): FinRead {
  const joined = together(finsOf(board));
  if (!joined) return { id: null, usual: false };
  const { fins, split } = joined;
  const pairs = fins.filter((f) => f.where === 'pair');
  const centres = fins.filter((f) => f.where === 'centre');
  const long = centres.some((f) => f.blade === 'single' || f.blade === 'noserider');
  const byCount: Readonly<Record<string, FinPresetId>> = {
    '0 0': 'none',
    '0 1': 'single',
    '1 0': pairs.every((f) => f.blade === 'keel') ? 'keel-twin' : 'twin',
    '1 1': long ? '2+1' : 'thruster',
    '2 0': 'quad',
    '2 1': '5-fin',
  };
  const id = byCount[`${pairs.length} ${centres.length}`] ?? null;
  if (id === null) return { id, usual: false };
  const usual = [...usualFins(id, board.length, notchOf(board))];
  // in any order: each of the board's has one of the setup's that is its own
  const found = fins.every((f) => {
    const k = usual.findIndex((u) => same(f, u, board.length));
    if (k >= 0) usual.splice(k, 1);
    return k >= 0;
  });
  // split, they are the setup still, and no longer as it comes
  return { id, usual: !split && found && usual.length === 0 };
}

/** The same fins to the last digit: an edit, however small, is one. */
const unchanged = (a: readonly Fin[], b: readonly Fin[]): boolean =>
  a.length === b.length && a.every((f, i) => JSON.stringify(f) === JSON.stringify(b[i]));

/** The board with a usual setup, placed for its length and tail, in the fin system it has. */
export function setFins(board: CurvesBoard, id: FinPresetId): CurvesBoard {
  const fins = usualFins(id, board.length, notchOf(board));
  return unchanged(fins, finsOf(board)) ? board : withFins(board, fins);
}

export function setFinSystem(board: CurvesBoard, system: FinSystem): CurvesBoard {
  return board.fins?.system === system
    ? board
    : { ...board, fins: { ...board.fins, system, fins: finsOf(board) } };
}

/** Which long box a single fin or a noserider takes; without one, the usual, of which nothing is kept. */
export function setLongBox(board: CurvesBoard, longBox?: LongBox): CurvesBoard {
  if (!board.fins || board.fins.longBox === longBox) return board;
  const { system, fins } = board.fins;
  return { ...board, fins: { system, fins, ...(longBox && { longBox }) } };
}

/** The pair `i` as a fin on the left and one on the right, with the same numbers. */
export function splitFin(board: CurvesBoard, i: number): CurvesBoard {
  const f = finsOf(board)[i];
  if (f?.where !== 'pair') return board;
  const each: Fin[] = [
    { ...f, where: 'left' },
    { ...f, where: 'right' },
  ];
  return withFins(
    board,
    finsOf(board).flatMap((q, k) => (k === i ? each : [q])),
  );
}

/** Where the fin that goes with the lone fin `i` is in the list, or -1: the same one of its kind on the other side. */
export function partnerOf(board: CurvesBoard, i: number): number {
  const fins = finsOf(board);
  const where = fins[i]?.where;
  if (where !== 'left' && where !== 'right') return -1;
  const of = (side: Side): number[] => fins.flatMap((f, k) => (f.where === side ? [k] : []));
  return of(where === 'left' ? 'right' : 'left')[of(where).indexOf(i)] ?? -1;
}

/** The lone fin `i` and its partner as a pair again, with the numbers of the one on the side kept. */
export function joinFin(board: CurvesBoard, i: number, keep: Side): CurvesBoard {
  const fins = finsOf(board);
  const f = fins[i];
  if (f?.where !== 'left' && f?.where !== 'right') return board;
  const j = partnerOf(board, i);
  const other = fins[j];
  const kept: Fin = { ...(other?.where === keep ? other : f), where: 'pair' };
  const first = j < 0 ? i : Math.min(i, j);
  return withFins(
    board,
    fins.flatMap((q, k) => (k === first ? [kept] : k === i || k === j ? [] : [q])),
  );
}

/** What a number of a fin may be: a size a fin can have, and the angles the board's rules allow. */
const RANGE = {
  base: { min: 2, max: 40 },
  depth: { min: 2, max: 40 },
  sweep: { min: -45, max: 45 },
  toe: { min: -45, max: 45 },
  cant: { min: -45, max: 45 },
} as const;

/** The board with fin `i` changed, held to where a fin can be: on the board, and inside the outline. */
function changed(board: CurvesBoard, i: number, to: Partial<Fin>, r: CurveReader): CurvesBoard {
  const was = finsOf(board)[i];
  if (!was) return board;
  const { length } = board;
  const next = { ...was, ...to };
  const at = hold(next.at, { min: 0, max: 1 - next.base / length });
  const out =
    to.inset === undefined && to.at === undefined
      ? Infinity
      : r.outline(outlineOn(board, next.where === 'right' ? 'right' : 'left'), length).outAt(at);
  const inset = next.where === 'centre' ? 0 : hold(next.inset, { min: 0, max: Math.max(0, out) });
  const fin: Fin = { ...next, at, inset };
  const fins = finsOf(board).map((f, k) => (k === i ? fin : f));
  return unchanged(fins, finsOf(board)) ? board : withFins(board, fins);
}

/** One number of fin `i`. */
export function setFinNumber(
  board: CurvesBoard,
  i: number,
  name: FinNumber,
  value: number,
  r: CurveReader,
): CurvesBoard {
  if (!Number.isFinite(value)) return board;
  if (name === 'fromTail') return changed(board, i, { at: value / board.length }, r);
  if (name === 'inset') return changed(board, i, { inset: value }, r);
  return changed(board, i, { [name]: hold(value, RANGE[name]) }, r);
}

/** Fin `i` with another blade or foil. */
export const setFinBlade = (
  board: CurvesBoard,
  i: number,
  to: Partial<Pick<Fin, 'blade' | 'foil'>>,
  r: CurveReader,
): CurvesBoard => changed(board, i, to, r);

/** Fin `i`, both of a pair, with the back of its base `x` cm from the tail and `inset` cm in from the rail. */
export function moveFin(
  board: CurvesBoard,
  i: number,
  x: number,
  inset: number,
  r: CurveReader,
): CurvesBoard {
  if (!Number.isFinite(x) || !Number.isFinite(inset)) return board;
  return changed(board, i, { at: x / board.length, inset }, r);
}
