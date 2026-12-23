// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The tail's pick list: the usual tails, each a shape of `tail-shapes.ts` written afresh with the radius its corners have.
 * The numbers are those of `docs/design/feature-presets.md` 4.
 */
import type { RailsBoard } from '@openshaper/board2';
import { halfWidthFn } from '../measure';
import {
  TAIL_ZONE_SHARE,
  applyTailShape,
  setCornerRadius,
  tailCorners,
  tailShapeOf,
  type TailShapeRequest,
  type TailSide,
} from '../tail-shapes';
import { lengthOf, unlessSame, widthOf, type PresetList } from './preset';

export type TailPresetId =
  | 'squash'
  | 'square'
  | 'round'
  | 'rounded-pin'
  | 'pin'
  | 'diamond'
  | 'swallow'
  | 'fish';

/** The radius (cm) of a squash's corners: real ones are rounded by 1 to 1½ in. */
const SQUASH_RADIUS = 3;

/** A squash whose corners are rounded by less than this (cm) is a square tail: halfway between the two choices, near enough. */
const SQUARE_RADIUS_MAX = 1.5;

/**
 * The width of a pin or a rounded pin at the end of the tail zone, as a share of the board's: a gun, a mini gun and a pin
 * tailed twin measure 0.51, 0.54 and 0.49.
 */
const PIN_WIDTH = 0.5;

/** The least width a round tail is given there, the middle of eight measured (0.53 to 0.63); a wider board keeps its own. */
const ROUND_WIDTH_MIN = 0.56;

/** A round tail narrower than this there reads as a rounded pin: halfway between the two. */
const ROUNDED_PIN_BELOW = 0.53;

/** The board's width (cm, whole) at the end of its tail zone. */
const zoneWidth = (doc: RailsBoard): number =>
  2 * halfWidthFn(doc.outline)(TAIL_ZONE_SHARE * lengthOf(doc));

/** The shape a choice writes on a board. */
function requestOf(doc: RailsBoard, id: TailPresetId): TailShapeRequest {
  switch (id) {
    case 'squash':
    case 'square':
      return { shape: 'squash', fresh: true };
    case 'round': {
      const width = Math.max(zoneWidth(doc), ROUND_WIDTH_MIN * widthOf(doc));
      return { shape: 'round', width, fresh: true };
    }
    case 'rounded-pin':
      return { shape: 'round', width: PIN_WIDTH * widthOf(doc), fresh: true };
    case 'pin':
      return { shape: 'pin', width: PIN_WIDTH * widthOf(doc), fresh: true };
    default:
      return { shape: id, fresh: true };
  }
}

function apply(doc: RailsBoard, id: TailPresetId): RailsBoard {
  let next = applyTailShape(doc, requestOf(doc, id));
  if (id === 'squash') {
    for (const c of tailCorners(next)) {
      if (c.role === 'corner' && c.side !== 'tail')
        next = setCornerRadius(next, c.index, SQUASH_RADIUS, c.side);
    }
  }
  return unlessSame(doc, next);
}

/** What one side's tail is, as the list names it. */
function readSide(doc: RailsBoard, side: TailSide): TailPresetId | null {
  const { shape, width } = tailShapeOf(doc, side);
  if (shape === 'custom') return null;
  if (shape === 'squash') {
    const corner = tailCorners(doc).find((c) => c.side === side && c.role === 'corner');
    return corner === undefined || corner.radius < SQUARE_RADIUS_MAX ? 'square' : 'squash';
  }
  if (shape === 'round') return width! < ROUNDED_PIN_BELOW * widthOf(doc) ? 'rounded-pin' : 'round';
  return shape;
}

function read(doc: RailsBoard): TailPresetId | null {
  const plus = readSide(doc, 'plus');
  return doc.outline.minus === undefined || readSide(doc, 'minus') === plus ? plus : null;
}

export const TAIL_PRESETS: PresetList<TailPresetId> = {
  name: 'Tail',
  choices: [
    {
      id: 'squash',
      label: 'Squash',
      note: 'Straight across, with rounded corners. The usual shortboard tail: loose, with plenty of drive.',
    },
    {
      id: 'square',
      label: 'Square',
      note: 'Straight across, with sharp corners. Holds a rail a little longer than a squash.',
    },
    {
      id: 'round',
      label: 'Round',
      note: 'One smooth curve with no corners. Turns smoothly and holds well.',
    },
    {
      id: 'rounded-pin',
      label: 'Rounded pin',
      note: 'Narrower than a round tail and still smooth at the end. More hold, for bigger waves.',
    },
    {
      id: 'pin',
      label: 'Pin',
      note: 'The two sides run in to a point. The most hold: guns and step-ups.',
    },
    {
      id: 'diamond',
      label: 'Diamond',
      note: 'A square tail with its corners cut off, leaving a point in the middle.',
    },
    {
      id: 'swallow',
      label: 'Swallow',
      note: 'A shallow V cut between two tips. Lively in small waves, and it still holds.',
    },
    {
      id: 'fish',
      label: 'Fish',
      note: 'Wide tips and a deep notch with a rounded wall. Fast in small waves, usually with keels.',
    },
  ],
  apply,
  read,
};
