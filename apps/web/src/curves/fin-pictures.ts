// SPDX-License-Identifier: GPL-3.0-or-later
/** The usual fin setups as small pictures: the tail of a starting board from above, pointing up, and the fins' bases. */
import type { CurvesBoard } from '@openshaper/board2/core';
import { FIN_CHOICES, setFins, type FinPresetId } from '@openshaper/store/curves';
import type { Picture } from '../components/picture';
import { outlineOf, STARTERS } from './engine';
import { finPlans } from './fins-view';

/** The middle of the box, its top and its height, px; and how much of the board it shows, cm. */
const [MIDDLE, TOP, HIGH, SHOWN] = [20, 2, 30, 58];
const SCALE = HIGH / SHOWN;
/** The line is drawn through about so many places. */
const PLACES = 24;

const at = (x: number, y: number): string =>
  `${(MIDDLE + y * SCALE).toFixed(1)} ${(TOP + HIGH - x * SCALE).toFixed(1)}`;

function pictureOf(board: CurvesBoard, id: FinPresetId): Picture {
  const fitted = setFins(board, id);
  // from the stringer out: the engine's line goes from the nose to the tail
  const line = outlineOf(board)
    .line(SHOWN / PLACES)
    .filter(({ x }) => x <= SHOWN)
    .reverse();
  const half = line.map(({ x, y }) => at(x, y));
  const other = line.map(({ x, y }) => at(x, -y)).reverse();
  const bases = finPlans(fitted).map((f) => `M${at(...f.back)}L${at(...f.front)}`);
  return {
    faint: `M${[...other, ...half].join('L')}`,
    line: '',
    thick: bases.join(''),
    height: HIGH + 2 * TOP,
  };
}

const boardFor = (id: FinPresetId): CurvesBoard =>
  STARTERS.find((s) => s.name === (id === 'keel-twin' ? 'Fish' : 'Shortboard'))!.board;

export const FIN_PICTURES = Object.fromEntries(
  FIN_CHOICES.map(({ id }) => [id, pictureOf(boardFor(id), id)]),
) as Record<FinPresetId, Picture>;
