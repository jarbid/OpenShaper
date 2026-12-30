// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The boards whose solid and files are looked at: the starting ones, every kind of tail, hard edge and contour, and some
 * whose sides differ.
 */
import { buildCurves } from '../../core/build';
import type { CurvesSurface } from '../../core/build';
import {
  halfSwallow,
  oneWing,
  roundTail,
  shortboard,
  slanted,
  swallow,
  winger,
} from '../../core/test-support/boards';
import type { ChannelSet } from '../../core/channels';
import type { CurvesBoard, HardEdge, Places } from '../../core/types';
import { STARTERS } from '../../starters';

export function built(board: CurvesBoard): CurvesSurface {
  const r = buildCurves(board);
  if (!r.ok) throw new Error(r.message);
  return r.value;
}

export const withEdge = (board: CurvesBoard, edge: HardEdge): CurvesBoard => ({
  ...board,
  edges: [edge],
});
/** Hard from the tail to 16 % of the board, gone at 24 %. */
export const fading: HardEdge = { seam: 'bottom', hard: 1, places: [0, 0, 0.16, 0.24] };

const pin = (nose: number): CurvesBoard => ({
  ...shortboard,
  outline: {
    points: [
      { at: 0, out: 0, corner: 0.6 },
      ...shortboard.outline.points.slice(2, -1),
      { at: 1, out: 0, corner: nose },
    ],
    parts: ['rail'],
  },
});

const offTheTail = (depth: number, fade: number, end: number) => ({
  depth: [
    [0, depth],
    [1, depth],
  ] as const,
  places: [0, 0, fade, end] as Places,
});

const grooves: ChannelSet = {
  ...{ kind: 'channels', each: 2, front: [0.05, 0.6], back: [0.05, 0.5], land: 0.25 },
  ...{ profile: 'wedge', wall: 0.2, ...offTheTail(0.5, 0.2, 0.35) },
};

/** The tail ends as an edge on the left and in the rail on the right. */
export const halfSquash: CurvesBoard = { ...shortboard, right: { outline: roundTail.outline } };

export const BOARDS: readonly (readonly [string, CurvesBoard])[] = [
  ...STARTERS.map(({ name, board }) => [name, board] as const),
  ['a squash with no hard edge', shortboard],
  ['a round tail', roundTail],
  ['a pin', pin(0.8)],
  // about as small as the engine takes one
  ['a pin with a nose of 2.1 mm', pin(0.21)],
  ['a swallow with a hard edge round its notch', withEdge(swallow, fading)],
  ['wings with a hard edge that fades past them', withEdge(winger, fading)],
  ['hard all round', withEdge(shortboard, { ...fading, places: [0, 0, 1, 1] })],
  [
    'an edge on the deck',
    withEdge(shortboard, { seam: 'deck', hard: 0.6, places: [0, 0.03, 0.1, 0.3] }),
  ],
  [
    'hollows and a vee that run off a swallow tail',
    {
      ...swallow,
      contours: [
        { kind: 'concave', out: 0.9, ...offTheTail(0.4, 0.55, 0.8) },
        { kind: 'double', from: 0.05, to: 0.75, ...offTheTail(0.3, 0.25, 0.45) },
        { kind: 'vee', keel: 0.3, ...offTheTail(0.5, 0.2, 0.4) },
      ],
    },
  ],
  [
    'two wedges on each side that run off the tail and the sides',
    { ...withEdge(shortboard, fading), contours: [grooves] },
  ],
  [
    'round grooves that run off the walls of a swallow tail',
    { ...withEdge(swallow, fading), contours: [{ ...grooves, profile: 'round' }] },
  ],
  [
    'flat grooves that share their lips and end before the tail',
    {
      ...shortboard,
      contours: [
        {
          ...{ ...grooves, profile: 'flat', each: 3, land: 0 },
          ...{ front: [0.05, 0.5], back: [0.05, 0.4], places: [0.12, 0.17, 0.3, 0.4] },
        },
      ],
    },
  ],
  ['half a swallow beside half a round tail', halfSwallow],
  ['half a squash beside half a round tail', halfSquash],
  ['a tail edge at a slant', slanted],
  [
    'a wing and a hard edge on the right side alone',
    withEdge(oneWing, { ...fading, side: 'right' }),
  ],
];
