// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rails' pick list: a rail for the middle of the board, hard or soft in the tail, and fine at the tips, each one of the
 * app's own named rails (`library.ts`) with a blend between. What a rail is called follows the height of its widest point as a
 * share of the rail's own height, which is how shapers' 50/50, 60/40 and down rails measure
 * (`docs/design/feature-presets.md` 7).
 */
import type { RailsBoard } from '@openshaper/board2';
import { finPresetConfig } from '@openshaper/kernel';
import { BUILT_IN_RAILS } from '../library';
import type { RailKey, RailRecipe } from '../types';
import { ZONE_MIN_GAP, railAt, sidesLinked } from '../zones';
import { finsOf, tailOf } from './fins';
import { lengthOf, unlessSame, type PresetList } from './preset';

export type RailPresetId =
  | '60-40-hard'
  | '60-40-soft'
  | '50-50-hard'
  | '50-50-soft'
  | 'down-hard'
  | 'boxy-hard';

const railOf = (id: string): RailRecipe => BUILT_IN_RAILS.find((r) => r.id === id)!.rail;

/** The rail of the middle of the board, by the id of its built-in rail, and whether the tail has a hard edge. */
const RAILS: Readonly<Record<RailPresetId, readonly [middle: string, edged: boolean]>> = {
  '60-40-hard': ['soft', true],
  '60-40-soft': ['soft', false],
  '50-50-hard': ['round', true],
  '50-50-soft': ['full', false],
  'down-hard': ['down', true],
  'boxy-hard': ['boxy', true],
};

/** The rail starts and ends this far (cm) inside the board's own ends. */
const END = 1;

/** A hard edge runs from the tail to the front fins and is gone this far (cm) ahead of them. */
const FADE = 15;

/** A soft tail grows from the fine rail of its tip to the board's own over this length (cm); the nose over the second. */
const TAIL_RUN = 30;
const NOSE_RUN = 45;

/** Where the front fins begin (cm from the tail): a board with no fins is taken as the thruster it could be. */
function finFront(doc: RailsBoard): number {
  const config = finsOf(doc);
  const { fins } =
    config.fins.length > 0 ? config : finPresetConfig('thruster', tailOf(doc), config.system);
  return Math.max(...fins.map((f) => f.trailingFromTail + f.base));
}

function apply(doc: RailsBoard, id: RailPresetId): RailsBoard {
  const L = lengthOf(doc);
  const [middle, edged] = RAILS[id];
  const [body, hard, tip] = [railOf(middle), railOf('hard'), railOf('tip')];
  const tail: RailKey[] = [];
  if (edged) {
    // no further than half way up the board, so that the zones keep their order on a board of any length and fins
    const front = Math.min(Math.max(finFront(doc), END + ZONE_MIN_GAP), L / 2);
    tail.push(
      { x: END, rail: hard },
      { x: front, rail: hard },
      { x: front + Math.min(FADE, L / 10), rail: body },
    );
  } else {
    tail.push({ x: END, rail: tip }, { x: Math.min(TAIL_RUN, L / 4), rail: body });
  }
  const plus = [
    ...tail,
    { x: L - Math.min(NOSE_RUN, L / 4), rail: body },
    { x: L - END, rail: tip },
  ];
  return unlessSame(doc, { ...doc, rails: { plus } });
}

/** A widest point lower than this share of the rail's height is a down rail, lower than the second a 60/40: halfway between the rails. */
const DOWN_BELOW = 0.31;
const SOFT_BELOW = 0.45;

/** A rail as full as this or fuller (its hardness) is boxy: halfway between the 50/50 and the boxy rail. */
const BOXY_FROM = 0.6;

/** An edge of this many degrees or more is a hard one. */
const HARD_FROM = 15;

/** What the rails are by the middle of the board and by whether the tail third has a hard edge; a hard deck edge is none of them. */
function read(doc: RailsBoard): RailPresetId | null {
  if (!sidesLinked(doc.rails)) return null;
  const keys = doc.rails.plus;
  const L = lengthOf(doc);
  const { apex, hardness, deckEdge } = railAt(keys, L / 2);
  if (deckEdge >= HARD_FROM) return null;
  const hard = [0, ...keys.map((k) => k.x).filter((x) => x <= L / 3)].some(
    (x) => railAt(keys, x).bottomEdge >= HARD_FROM,
  );
  if (apex < DOWN_BELOW) return hard ? 'down-hard' : null;
  if (apex < SOFT_BELOW) return hard ? '60-40-hard' : '60-40-soft';
  if (hardness >= BOXY_FROM) return hard ? 'boxy-hard' : null;
  return hard ? '50-50-hard' : '50-50-soft';
}

export const RAIL_PRESETS: PresetList<RailPresetId> = {
  name: 'Rails',
  choices: [
    {
      id: '60-40-hard',
      label: '60/40, hard tail',
      note: 'The widest point sits a little low, with a hard edge from the fins back. The usual rail on most boards.',
    },
    {
      id: '60-40-soft',
      label: '60/40, soft',
      note: 'The same rail with no edge anywhere. Smooth and forgiving.',
    },
    {
      id: '50-50-hard',
      label: '50/50, hard tail',
      note: 'An even, rounded rail with a hard edge from the fins back. Mid-lengths and modern longboards.',
    },
    {
      id: '50-50-soft',
      label: '50/50, soft',
      note: 'Fully rounded with no edge, and the bottom rolls well in. Traditional longboards.',
    },
    {
      id: 'down-hard',
      label: 'Down, hard tail',
      note: 'The widest point is near the bottom, with a slight edge all along. Fast and lively, and less forgiving.',
    },
    {
      id: 'boxy-hard',
      label: 'Boxy, hard tail',
      note: 'A full rail with a flat side. Floats well and is stable: fish and fun boards.',
    },
  ],
  apply,
  read,
};
