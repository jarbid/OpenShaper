// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { buildCurves } from './build';
import type { CurvesRefusal } from './refuse';
import { plank, roundTail, shortboard, swallow } from './test-support/boards';
import type {
  Contour,
  CurvePoints,
  CurvesBoard,
  Fin,
  HardEdge,
  NotchEdge,
  OutlinePoint,
  Side,
} from './types';
import { checkBoard } from './validate';

const L = shortboard.length;
const flat = (value: number): CurvePoints => [
  [0, value],
  [1, value],
];
const outline = (
  points: readonly OutlinePoint[],
  parts = shortboard.outline.parts,
): CurvesBoard => ({
  ...shortboard,
  outline: { points, parts },
});
const P = shortboard.outline.points;
const at = (i: number, o: Partial<OutlinePoint>): CurvesBoard =>
  outline(P.map((p, k) => (k === i ? { ...p, ...o } : p)));
/** Deck lines that fall this far half way along the board and hardly at the ends. */
const drops = (...lines: readonly (readonly [share: number, most: number])[]) =>
  lines.map(([share, most]) => ({
    share,
    points: [
      [0, 0.1],
      [0.5, most],
      [1, 0.1],
    ] as CurvePoints,
  }));
const rail = (o: Partial<CurvesBoard['rail']>): CurvesBoard => ({
  ...shortboard,
  rail: { ...shortboard.rail, ...o },
});
/** Hard edges at the bottom, by their four places in cm. */
const edges = (...all: readonly HardEdge['places'][]): CurvesBoard => ({
  ...shortboard,
  edges: all.map((places) => ({
    seam: 'bottom',
    hard: 1,
    places: places.map((x) => x / L) as unknown as HardEdge['places'],
  })),
});

/** A concave with something of its own. */
const contour = (o: object): CurvesBoard => ({
  ...shortboard,
  contours: [
    { kind: 'concave', out: 0.9, depth: flat(0.4), places: [0, 0, 0.5, 0.8], ...o } as Contour,
  ],
});

const SIDE: Fin = {
  ...{ where: 'pair', at: 0.17, inset: 3, base: 11.4, depth: 11.4, sweep: 0, toe: 3, cant: 6 },
  ...{ blade: 'side', foil: '80/20' },
};
/** A pair of fins and one on the stringer, which is this. */
const fins = (centre: Partial<Fin>): CurvesBoard => ({
  ...shortboard,
  fins: {
    system: 'futures',
    fins: [SIDE, { ...SIDE, where: 'centre', at: 0.15, inset: 0, toe: 0, cant: 0, ...centre }],
  },
});

/** Two channels on each side off the tail, with something of their own. */
const channels = (o: object, ...more: readonly Contour[]): CurvesBoard => ({
  ...shortboard,
  contours: [
    {
      ...{ kind: 'channels', each: 2, front: [0.05, 0.3], back: [0.03, 0.25], land: 0.3 },
      ...{ profile: 'wedge', wall: 0.2, depth: flat(0.5), places: [0, 0, 0.2, 0.35], ...o },
    } as Contour,
    ...more,
  ],
});

/** A cut with an edge of its own, which is this. */
const notched = (edge: Partial<NotchEdge>, board = swallow): CurvesBoard => ({
  ...board,
  notch: { reach: [1, 2], hardness: 0.41, line: 0, upright: 0.15, ...edge },
});

/** The board with its right side's own outline: the left's, and these points changed. */
const beside = (o: Record<number, Partial<OutlinePoint>>, board = shortboard): CurvesBoard => {
  const { points, parts } = board.outline;
  return {
    ...board,
    right: { outline: { parts, points: points.map((p, i) => ({ ...p, ...o[i] })) } },
  };
};
/** The board with each of its hard edges on one side. */
const sided = (board: CurvesBoard, ...sides: readonly Side[]): CurvesBoard => ({
  ...board,
  edges: board.edges.map((e, i) => ({ ...e, side: sides[i]! })),
});

/** What is wrong, the board, what kind of refusal it is, words its message has, and where it points, cm. */
const BROKEN: [string, CurvesBoard, CurvesRefusal, string, number?][] = [
  ['no length', { ...shortboard, length: 0 }, 'points', 'no length'],
  ['a curve of one point', { ...shortboard, deck: [[0, 8]] }, 'points', 'deck needs at least two'],
  [
    'a point that is not a number',
    {
      ...shortboard,
      rocker: [
        [0, 5],
        [0.5, NaN],
        [1, 12],
      ],
    },
    'points',
    'rocker has a point that is not a number',
  ],
  [
    'a curve that stops short of the nose',
    {
      ...shortboard,
      rocker: [
        [0, 5],
        [0.9, 8],
      ],
    },
    'points',
    'rocker must run from the tail to the nose',
  ],
  [
    'points out of order',
    {
      ...shortboard,
      deck: [
        [0, 8],
        [0.6, 6],
        [0.4, 6],
        [1, 14],
      ],
    },
    'points',
    'out of order 75.2 cm from the tail',
    0.4 * L,
  ],
  [
    'two points on top of each other',
    {
      ...shortboard,
      deck: [
        [0, 8],
        [0.5, 6],
        [0.5002, 6],
        [1, 14],
      ],
    },
    'points',
    'too close together',
    0.5002 * L,
  ],
  ['no lines beside the centre', { ...shortboard, deckLines: [] }, 'points', 'at least one line'],
  [
    'two lines at one place',
    { ...shortboard, bottomLines: [0.5, 0.5].map((share) => ({ share, points: flat(0) })) },
    'points',
    'Line 2 of the bottom',
  ],
  ['an outline off the stringer', at(0, { out: 1 }), 'outline', 'start and end on the stringer'],
  ['an outline that stops short', at(P.length - 1, { at: 0.98 }), 'outline', 'reach from the tail'],
  ['a corner with no radius', at(1, { corner: 0 }), 'outline', 'has no radius', 0],
  ['a radius with no room', at(1, { corner: 60 }), 'outline', 'no room for a radius of 60.0', 0],
  ['a piece without a name', outline(P, ['tail']), 'outline', '2 smooth pieces'],
  ['no rail', outline(P, ['tail', 'nose']), 'outline', 'no rail'],
  ['an outline over the stringer', at(5, { out: -4 }), 'outline', 'crosses the stringer'],
  ['a hardness over its range', rail({ hardness: flat(1.2) }), 'rail', 'hardness runs over 0.95'],
  [
    'a tuck that dips between its points',
    rail({
      tuck: [
        [0, 0.2],
        [0.1, 0.05],
        [0.2, 0.2],
        [0.5, 2],
        [1, 1.4],
      ],
    }),
    'rail',
    'tuck runs under 0.05',
  ],
  [
    'a hollow under 0 deep',
    contour({ depth: flat(-0.1) }),
    'contours',
    'concave has a depth under 0',
  ],
  ['a hollow whose depth is no curve', contour({ depth: [[0, 1]] }), 'points', "concave's depth"],
  [
    'a hollow that fades within 3 cm',
    contour({ places: [0, 0, 0.5, 0.5 + 3 / L] }),
    'contours',
    'concave fades out too suddenly',
    0.5 * L,
  ],
  [
    'a hollow with its places out of order',
    contour({ places: [0.3, 0.2, 0.5, 0.8] }),
    'contours',
    'concave has its places out of order',
  ],
  ['a hollow too narrow', contour({ out: 0.2 }), 'contours', 'concave is too narrow or too wide'],
  [
    'two hollows over the stringer',
    contour({ kind: 'double', from: -0.1, to: 0.6 }),
    'contours',
    'double concave is too narrow or too wide',
  ],
  ['a hollow wider than the lines reach', contour({ out: 1.5 }), 'contours', 'too wide'],
  [
    'a vee with a keel like a knife',
    contour({ kind: 'vee', keel: 0.01 }),
    'contours',
    'vee has a keel that is not between',
  ],
  [
    'two sets of channels',
    channels({}, channels({}).contours![0]!),
    'contours',
    'has one set of channels',
  ],
  [
    'two sets of channels on the left',
    channels({}, { ...channels({ side: 'left' }).contours![0]! }),
    'contours',
    'has one set of channels',
  ],
  ['channels with no number', channels({ wall: NaN }), 'contours', 'a number that is missing'],
  ['two and a half channels', channels({ each: 2.5 }), 'contours', '1 to 4 channels on each side'],
  ['channels over each other', channels({ land: -0.1 }), 'contours', 'lie over each other'],
  [
    'a flat floor with no floor',
    channels({ profile: 'flat', wall: 0.48 }),
    'contours',
    'walls of the channels are too narrow or too wide',
  ],
  [
    'channels with their places out of order',
    channels({ places: [0, 0, 0.35, 0.2] }),
    'contours',
    'have their places out of order',
  ],
  ['channels off the nose', channels({ places: [0, 0, 1, 1] }), 'contours', 'not the nose', L],
  [
    'channels that come in within 3 cm',
    channels({ places: [0, 0, 0.35 - 3 / L, 0.35] }),
    'contours',
    'come in too suddenly 65.8 cm from the tail. Give them at least 50 mm',
    0.35 * L,
  ],
  [
    'channels that close within 3 cm',
    channels({ places: [0.05, 0.05 + 3 / L, 0.2, 0.35] }),
    'contours',
    'close too suddenly 9.4 cm from the tail',
    0.05 * L,
  ],
  [
    'channels whose depth dips under 0 between two points',
    channels({
      depth: [
        [0, 0.5],
        [0.3, 0.01],
        [0.6, 0.5],
        [1, 6],
      ],
    }),
    'contours',
    "channels' depth runs under 0",
  ],
  [
    'channels whose lines change places',
    channels({ back: [0.25, 0.03] }),
    'contours',
    'lines are out of order at the tail',
    0,
  ],
  [
    'channels on the stringer',
    channels({ front: [0, 0.3] }),
    'contours',
    'lines are out of order where they start',
    0.35 * L,
  ],
  [
    'channels that close to slits',
    channels({ back: [0.03, 0.08] }),
    'contours',
    'mm wide at the tail. They need at least 8 mm',
    0,
  ],
  [
    'flats like knives',
    channels({ land: 0.02 }),
    'contours',
    'flats between the channels are only',
  ],
  ['an edge with no number', edges([0, 0, NaN, 45]), 'edges', 'a number that is missing'],
  [
    'an edge harder than hard',
    { ...shortboard, edges: [{ seam: 'deck', hard: 1.5, places: [0, 0, 1, 1] }] },
    'edges',
    'hard edge at the deck cannot be 1.5 hard',
  ],
  ['an edge that ends before it fades', edges([0, 0, 45, 30]), 'edges', 'places out of order'],
  ['an edge past the nose', edges([0, 0, 150, 200]), 'edges', 'places out of order'],
  [
    'an edge that starts at a step',
    edges([20, 20.5, 30, 45]),
    'edges',
    'comes in too suddenly',
    20,
  ],
  ['an edge that ends at one', edges([0, 0, 30, 30]), 'edges', 'fades out too suddenly', 30],
  [
    'two edges over each other',
    edges([0, 0, 30, 45], [40, 50, 60, 70]),
    'edges',
    'lies over another one 40.0 cm from the tail',
    40,
  ],
  [
    'a deck under the bottom on the stringer',
    {
      ...shortboard,
      deck: [
        [0, 7.8],
        [0.45, -0.5],
        [1, 13.6],
      ],
    },
    'heights',
    'meets the bottom on the stringer',
  ],
  [
    'a deck that falls through the bottom at the rail',
    { ...shortboard, deckLines: drops([0.5, 0.1], [0.75, 0.5], [0.9, 1.2]) },
    'heights',
    'meet at the rail',
  ],
  [
    'a deck that falls through it beside the stringer',
    { ...shortboard, deckLines: drops([0.5, 1.1], [0.75, 0.35], [0.9, 0.25]) },
    'heights',
    'cm out from the stringer',
  ],
  ['a fin with a number missing', fins({ toe: NaN }), 'fins', 'Fin 2 has a number', 0.15 * L],
  ['a fin of no depth', fins({ depth: 0 }), 'fins', 'has no size'],
  ['a fin past the nose', fins({ at: 0.99 }), 'fins', 'not on the board', 0.99 * L],
  ['a centre fin off the stringer', fins({ inset: 3 }), 'fins', 'on the stringer'],
  ['a fin that lies down', fins({ cant: 80 }), 'fins', 'over 45 degrees'],
  ["a notch's edge on a tail straight across", notched({}, shortboard), 'notch', 'has no notch'],
  ["a notch's edge on a round tail", notched({}, roundTail), 'notch', 'has no notch'],
  ["a notch's edge of no width", notched({ reach: [0, 2] }), 'notch', 'width at the tips must be'],
  ["a notch's edge with a number missing", notched({ line: NaN }), 'notch', 'deck line must be'],
  [
    'two sides that end apart',
    beside({ 0: { at: 0.01 } }),
    'outline',
    'on the stringer at the tail',
    0,
  ],
  [
    'a corner on the right',
    beside({ 1: { corner: 0 } }),
    'outline',
    'On the right side, the corner 0.0',
  ],
  [
    'a rail on the left',
    { ...rail({ hardness: flat(1.2) }), right: { rail: shortboard.rail } },
    'rail',
    "On the left side, the rail's hardness runs over 0.95",
  ],
  [
    'two edges over each other on the right',
    sided(edges([0, 0, 30, 45], [40, 50, 60, 70]), 'right', 'right'),
    'edges',
    "The right side's hard edge at the bottom lies over another one 40.0 cm",
    40,
  ],
  ['a corner too sharp for its rail', at(1, { corner: 0.1 }), 'folded', 'deck folds over itself'],
  ['a nose too sharp for its rail', at(7, { corner: 0.1 }), 'folded', 'to a point at the nose'],
];

describe('a board that breaks a rule is refused, with the reason and the place', () => {
  it.each(BROKEN)('%s', (_, board, code, words, x) => {
    const r = buildCurves(board);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.code).toBe(code);
    expect(r.message).toContain(words);
    if (x !== undefined) expect(r.at).toBeCloseTo(x, 6);
  });
});

it('good boards pass, with and without contours, hard edges, fins and a notch’s edge', () => {
  for (const board of [
    shortboard,
    swallow,
    plank(),
    edges([0, 0, 30, 45], [45, 60, 60, 80]),
    contour({}),
    contour({ places: [0, 0, 1, 1], out: 1.4 }),
    contour({ kind: 'double', from: 0, to: 0.25 }),
    contour({ kind: 'vee', keel: 0.05 }),
    fins({}),
    notched({}),
    notched({ reach: [0.05, 0.05], hardness: 0.05, line: 1, upright: 0.98 }),
    notched({ reach: [54, 54], hardness: 0.95, line: 0, upright: 0.02 }),
  ])
    expect(buildCurves(board).ok).toBe(true);
});

it('two sides may differ in their outline, rail, hard edges and fins', () => {
  const [middle] = swallow.outline.points;
  for (const board of [
    beside({ 3: { out: 25 } }),
    // half a round tail beside half a swallow with an edge of its own: only the swallow reaches the tail
    {
      ...notched({}),
      outline: { ...roundTail.outline, points: [middle!, ...roundTail.outline.points.slice(2)] },
      right: { outline: swallow.outline },
    },
    sided(edges([0, 0, 30, 45], [40, 50, 60, 70]), 'left', 'right'),
    { ...shortboard, right: { rail: { ...shortboard.rail, band: flat(4) } } },
    fins({ where: 'left', inset: 3 }),
  ])
    expect(() => checkBoard(board)).not.toThrow();
});

it('a value resting on its limit passes, though shares of a length round', () => {
  // at every place: 30 points 1 mm apart, and one the same distance along the outline
  for (let i = 0; i < 30; i++) {
    const x = 20 + 3.7 * i;
    const near = [x, x + 0.1].map((v) => v / L);
    const curve = [[0, 6], ...near.map((a) => [a, 6]), [1, 6]] as unknown as CurvePoints;
    const on: CurvesBoard = {
      ...plank({ length: L, tuck: 0.05, tuckShape: 0.95, hardness: 0.05 }),
      deck: curve,
      edges: [{ seam: 'bottom', hard: 1, places: [x, x + 1, x + 1, x + 2].map((v) => v / L) }],
    } as unknown as CurvesBoard;
    expect(() => checkBoard(on)).not.toThrow();
  }
  // a cut of 5 mm, on boards of many lengths
  for (let length = 150; length < 300; length += 1.7) {
    const [middle, ...rest] = swallow.outline.points;
    const points = [{ ...middle!, at: 0.5 / length }, ...rest];
    const on = { ...notched({}), length, outline: { ...swallow.outline, points } };
    expect(() => checkBoard(on)).not.toThrow();
  }
  const side = [0.4, 0.4 + 0.1 / L].map((a) => ({ at: a, out: 23 }));
  const lines = [0.5, 0.52, 0.54].map((share) => ({ share, points: flat(0) }));
  expect(() =>
    checkBoard({
      ...outline([...P.slice(0, 4), ...side, ...P.slice(5)]),
      deckLines: lines,
    }),
  ).not.toThrow();
});
