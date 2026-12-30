// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The wings of a board of curves (docs/design/wings.md), as pure functions. A wing is a step of the rail: two corners of
 * the outline with a short piece between them, on a rail that is otherwise the board's own. Behind it the rail and the
 * tail are that much nearer the stringer. Taking the wings off gives the board back as it was, so one choice after
 * another is the same as the last alone.
 */
import type { CurvesBoard, OutlinePoint } from '@openshaper/board2/core';
import type { CurveReader } from './edits';
import {
  HOLD_AT,
  HOLD_CLEAR,
  HOLD_RANGE,
  LONGEST_STEP,
  SAME_WING,
  WING_DEPTH,
  WING_FARTHEST,
  WING_PLACES,
  WING_RADIUS,
  WING_RANGE,
  WING_ROOM,
  WING_STEP,
  type WingPresetId,
} from './wing-numbers';

export interface Wing {
  /** The middle of its step, cm from the tail. */
  readonly at: number;
  /** How far in the rail is cut, cm. */
  readonly depth: number;
  /** How round its two corners are, cm. */
  readonly radius: number;
}

/** A wing as the outline has it: its inner corner is point `point`, its outer the next. */
export interface FoundWing extends Wing {
  readonly point: number;
}

/** Where the rail starts: the last point of the tail's cut, or the tail itself. */
export function railStart({ outline: { points, parts } }: Pick<CurvesBoard, 'outline'>): number {
  let cuts = 0;
  while (parts[cuts] === 'tail') cuts++;
  if (cuts === 0) return 0;
  const corners = points.flatMap((p, i) => (i > 0 && p.corner !== undefined ? [i] : []));
  return corners[cuts - 1] ?? 0;
}

/** The wings, the one nearest the tail first. */
export function readWings(board: CurvesBoard): readonly FoundWing[] {
  const { length, outline } = board;
  const { points } = outline;
  const found: FoundWing[] = [];
  for (let i = railStart(board) + 1; i < points.length - 2; i++) {
    const [a, b] = [points[i]!, points[i + 1]!];
    if (a.corner === undefined || b.corner === undefined) continue;
    const run = (b.at - a.at) * length;
    if (!(run >= 0 && run <= LONGEST_STEP && b.out > a.out && a.out > 0)) continue;
    found.push({
      point: i,
      at: ((a.at + b.at) / 2) * length,
      depth: b.out - a.out,
      radius: a.corner,
    });
    i++;
  }
  return found;
}

/** The points each side of a wing that were put there to hold the rail: the same distance from it, to the last digit. */
function holdsOf(board: CurvesBoard, wing: FoundWing): readonly number[] {
  const { length, outline } = board;
  const free = (i: number): boolean =>
    i > railStart(board) && outline.points[i]!.corner === undefined;
  const off = (i: number): number => outline.points[i]!.at * length - wing.at;
  const all = outline.points.map((_, i) => i).filter(free);
  for (const i of all) {
    const far = -off(i);
    if (far < HOLD_RANGE.min || far > HOLD_RANGE.max) continue;
    const j = all.find((k) => Math.abs(off(k) - far) < 1e-6);
    if (j !== undefined) return [i, j];
  }
  return [];
}

/** The board without its wings; the board itself where it has none. */
export function withoutWings(board: CurvesBoard): CurvesBoard {
  let next = board;
  for (;;) {
    const wing = readWings(next).at(-1);
    if (!wing) return next;
    const gone = new Set([wing.point, wing.point + 1, ...holdsOf(next, wing)]);
    const { points, parts } = next.outline;
    const rail = parts.indexOf('rail');
    next = {
      ...next,
      outline: {
        points: points
          .map((p, i) => (i < wing.point && p.out > 0 ? { ...p, out: p.out + wing.depth } : p))
          .filter((_, i) => !gone.has(i)),
        parts: parts.filter((_, i) => i !== rail && i !== rail + 1),
      },
    };
  }
}

/** The board with just these wings, or null where its rail has no room for them. */
export function setWings(
  board: CurvesBoard,
  wings: readonly Wing[],
  r: CurveReader,
): CurvesBoard | null {
  const bare = withoutWings(board);
  if (wings.length === 0) return bare;
  const { length, outline } = bare;
  const { points, parts } = outline;
  const start = railStart(bare);
  const line = r.outline(outline, length);
  const sorted = [...wings].sort((a, b) => a.at - b.at);
  const outAt = (cm: number): number => line.outAt(cm / length);
  /** How far in the rail is cut at `cm`, by every wing ahead of it. */
  const cutIn = (cm: number): number =>
    sorted.reduce((sum, w) => (w.at > cm ? sum + w.depth : sum), 0);
  const fits = sorted.every((w, i) => {
    const before = i === 0 ? points[start]!.at * length : sorted[i - 1]!.at;
    return (
      w.at - before >= WING_ROOM &&
      w.at <= WING_FARTHEST * length &&
      outAt(w.at - WING_STEP / 2) - cutIn(w.at - WING_STEP) > WING_ROOM
    );
  });
  if (!fits) return null;

  const rail = points.slice(start + 1);
  const taken = (cm: number): boolean =>
    [points[start]!, ...rail].some((p) => Math.abs(p.at * length - cm) < HOLD_CLEAR) ||
    sorted.some((w) => Math.abs(w.at - cm) < HOLD_CLEAR);
  const added: OutlinePoint[] = [];
  const holds: number[] = [];
  for (const w of sorted) {
    const [a, b] = [w.at - WING_STEP / 2, w.at + WING_STEP / 2];
    const corner = w.radius;
    added.push({ at: a / length, out: outAt(b) - cutIn(a), corner });
    added.push({ at: b / length, out: outAt(b) - cutIn(b), corner });
    const far = HOLD_AT.find(
      (h) =>
        w.at - h - points[start]!.at * length >= HOLD_CLEAR &&
        [w.at - h, w.at + h].every((x) => !taken(x) && !holds.some((y) => Math.abs(x - y) < 1)),
    );
    for (const x of far === undefined ? [] : [w.at - far, w.at + far]) {
      holds.push(x);
      added.push({ at: x / length, out: outAt(x) - cutIn(x) });
    }
  }
  const drawn = (p: OutlinePoint): OutlinePoint =>
    p.out > 0 ? { ...p, out: p.out - cutIn(p.at * length) } : p;
  const ends = sorted.flatMap(() => ['rail', 'rail'] as const);
  const at = parts.indexOf('rail');
  return {
    ...bare,
    outline: {
      // the cut of a tail is behind every wing: it is drawn in by all of them
      points: [
        ...points.slice(0, start + 1).map((p) => (p.out > 0 ? { ...p, out: p.out - cutIn(0) } : p)),
        ...[...rail.map(drawn), ...added].sort((p, q) => p.at - q.at),
      ],
      parts: [...parts.slice(0, at), ...ends, ...parts.slice(at)],
    },
  };
}

/** The usual wings of a choice on this board. */
export function usualWings(board: CurvesBoard, id: WingPresetId, r: CurveReader): readonly Wing[] {
  const bare = withoutWings(board);
  const width = 2 * r.outline(bare.outline, bare.length).widest[1];
  return WING_PLACES[id].map((share) => ({
    at: share * bare.length,
    depth: WING_DEPTH * width,
    radius: WING_RADIUS,
  }));
}

const same = (a: readonly Wing[], b: readonly Wing[]): boolean =>
  a.length === b.length &&
  a.every((w, i) => {
    const u = b[i]!;
    return (
      Math.abs(w.at - u.at) <= SAME_WING.at &&
      Math.abs(w.depth - u.depth) <= SAME_WING.depth &&
      Math.abs(w.radius - u.radius) < 0.05
    );
  });

export interface WingRead {
  /** By how many there are; null where there are more than two pairs. */
  readonly id: WingPresetId | null;
  readonly usual: boolean;
}

export function readWingChoice(board: CurvesBoard, r: CurveReader): WingRead {
  const found = readWings(board);
  const id = (['none', 'one', 'two'] as const)[found.length] ?? null;
  return { id, usual: id !== null && same(found, usualWings(board, id, r)) };
}

/** The board with a usual choice of wings. The board itself where it has just that, or has no room for it. */
export function chooseWings(board: CurvesBoard, id: WingPresetId, r: CurveReader): CurvesBoard {
  const { id: now, usual } = readWingChoice(board, r);
  if (now === id && usual) return board;
  return setWings(board, usualWings(board, id, r), r) ?? board;
}

/**
 * The board with one pair more, ahead of the others: it stands between the foremost and the wide point as that one
 * stands between the pair behind it, or the tail, and the wide point, and is cut as it is. The first is the usual one.
 * The board itself where there is no room.
 */
export function addWing(board: CurvesBoard, r: CurveReader): CurvesBoard {
  const wings = readWings(board);
  const last = wings.at(-1);
  if (!last) return chooseWings(board, 'one', r);
  const bare = withoutWings(board);
  const wide = r.outline(bare.outline, bare.length).widest[0] * bare.length;
  const behind = wings.at(-2)?.at ?? 0;
  const at = wide - (wide - last.at) ** 2 / (wide - behind);
  return setWings(board, [...wings, { at, depth: last.depth, radius: last.radius }], r) ?? board;
}

/** The board without its foremost pair. The board itself where it has none. */
export function removeWing(board: CurvesBoard, r: CurveReader): CurvesBoard {
  const wings = readWings(board);
  return wings.length ? (setWings(board, wings.slice(0, -1), r) ?? board) : board;
}

const held = (v: number, { min, max }: { min: number; max: number }): number =>
  Math.min(max, Math.max(min, v));

/** The board with wing `i` changed. The board itself where there is no such wing, or no room for it there. */
export function setWing(
  board: CurvesBoard,
  i: number,
  to: Partial<Wing>,
  r: CurveReader,
): CurvesBoard {
  const wings = readWings(board);
  const was = wings[i];
  if (!was || !Object.values(to).every(Number.isFinite)) return board;
  const next: Wing = {
    at: to.at ?? was.at,
    depth: to.depth === undefined ? was.depth : held(to.depth, WING_RANGE.depth),
    radius: to.radius === undefined ? was.radius : held(to.radius, WING_RANGE.radius),
  };
  if (next.at === was.at && next.depth === was.depth && next.radius === was.radius) return board;
  return (
    setWings(
      board,
      wings.map((w, k) => (k === i ? next : w)),
      r,
    ) ?? board
  );
}
