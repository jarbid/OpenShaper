// SPDX-License-Identifier: GPL-3.0-or-later
/** The usual rockers as small pictures: the starting shortboard with each, from the side, its heights drawn larger. */
import {
  ROCKER_CHOICES,
  setEndRocker,
  usualRocker,
  type BoardEnd,
  type RockerPresetId,
} from '@openshaper/store/curves';
import type { Picture } from '../components/picture';
import { lowestOf, READER, readCurve, STARTERS } from './engine';

/** From the box's side to the board, how long the board is in it, where the ground is, and how much larger heights are. */
const [LEFT, LONG, GROUND, TALLER] = [2, 36, 23, 4];
const STEPS = 12;

const side = (end: BoardEnd, id: RockerPresetId): Picture => {
  const from = STARTERS[0]!.board;
  const board = setEndRocker(from, end, usualRocker(end, id, from.length), READER) ?? from;
  const { length, rocker, deck } = board;
  const [low, top] = [readCurve(rocker, length), readCurve(deck, length)];
  const ground = lowestOf(rocker, length);
  const at = (read: (at: number) => number, i: number): string => {
    const y = GROUND - ((read(i / STEPS) - ground) * TALLER * LONG) / length;
    return `${(LEFT + (LONG * i) / STEPS).toFixed(1)} ${y.toFixed(1)}`;
  };
  const along = Array.from({ length: STEPS + 1 }, (_, i) => i);
  const line = [...along.map((i) => at(low, i)), ...along.map((i) => at(top, STEPS - i))];
  return { line: `M${line.join('L')}Z`, faint: `M${LEFT} ${GROUND}L${LEFT + LONG} ${GROUND}` };
};

const of = (end: BoardEnd): Readonly<Record<RockerPresetId, Picture>> =>
  Object.fromEntries(ROCKER_CHOICES[end].map(({ id }) => [id, side(end, id)])) as Record<
    RockerPresetId,
    Picture
  >;

export const ROCKER_PICTURES: Readonly<
  Record<BoardEnd, Readonly<Record<RockerPresetId, Picture>>>
> = { nose: of('nose'), tail: of('tail') };
