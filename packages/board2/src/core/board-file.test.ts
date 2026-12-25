// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { STARTERS } from '../starters';
import { BOARD_FILE_LIMITS, readBoardFile, writeBoardFile } from './board-file';
import type { CurvesBoard, Fin } from './types';

const plain = STARTERS[0]!.board;

const deep = [
  [0, 0.2],
  [0.5, 0.1 + 0.2],
  [1, 0.25],
] as const;
/** A swallow's outline, whose tips are this far out. */
const cut = (tip: number): CurvesBoard['outline'] => ({
  ...plain.outline,
  points: [
    { at: 0.02, out: 0, corner: 0.5 },
    { at: 0, out: tip, corner: 0.7 },
    ...plain.outline.points.slice(2),
  ],
});
/**
 * Every field a file can hold: contours of each kind, hard edges on both seams, one going with the fins, the fins, corners,
 * a swallow's notch with its own edge, and what is on one side only.
 */
const full: CurvesBoard = {
  ...plain,
  outline: cut(7.33),
  right: { outline: cut(8.1), rail: { ...plain.rail, band: deep.map(([at, v]) => [at, 9 * v]) } },
  notch: { reach: [1, 0.1 + 0.2], hardness: 0.41, line: 0.5, upright: 0.15 },
  contours: [
    { kind: 'concave', out: 0.95, depth: deep, places: [0, 0, 0.5, 0.8] },
    { kind: 'double', from: 0.05, to: 0.75, depth: deep, places: [0, 0, 0.25, 0.45] },
    { kind: 'double', from: 0.4, to: 0.8, depth: deep, places: [0, 0, 0.25, 0.45], side: 'left' },
    { kind: 'vee', keel: 0.3, depth: deep, places: [0.03, 0.12, 0.2, 0.4] },
    {
      ...{ kind: 'channels', each: 2, front: [0.05, 0.1 + 0.2], back: [0.03, 0.4], land: 1 / 3 },
      ...{ profile: 'wedge', wall: 0.2, depth: deep, places: [0, 0, 0.2, 0.35], side: 'right' },
    },
  ],
  edges: [
    ...plain.edges,
    { seam: 'deck', hard: 1 / 3, places: [0.4, 0.45, 0.6, 0.7], follows: 'fins' },
    { seam: 'deck', hard: 1, places: [0.8, 0.85, 1, 1], side: 'right' },
  ],
  fins: {
    system: 'futures',
    fins: [
      {
        where: 'pair',
        at: 0.13,
        inset: 3.2,
        base: 11.4,
        depth: 11.7,
        sweep: 0.1 + 0.2,
        toe: 3,
        cant: 6,
        blade: 'side',
        foil: '80/20',
      },
      {
        where: 'centre',
        at: 0.05,
        inset: 0,
        base: 11,
        depth: 11.4,
        sweep: -2,
        toe: 0,
        cant: 0,
        blade: 'side',
        foil: '50/50',
      },
      ...(['left', 'right'] as const).map(
        (where, i): Fin => ({
          ...{ where, at: 0.07 + 0.01 * i, inset: 3.5, base: 9.8, depth: 9.7, sweep: 0 },
          ...{ toe: 2, cant: 4, blade: 'side', foil: 'flat' },
        }),
      ),
    ],
  },
};

const why = (text: string): string => {
  const read = readBoardFile(text);
  return read.ok ? '' : read.why;
};
/** A file's contents, to be spoilt in any way at all. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
/** The full board's file, with one thing about it changed. */
const changed = (change: (file: Loose) => void): string => {
  const file = JSON.parse(writeBoardFile('Mine', full));
  change(file);
  return JSON.stringify(file);
};
const NEWER = /newer OpenShaper/;
const DAMAGED = /damaged/;

describe('a board as a file', () => {
  it('comes back as it was, to the last digit', () => {
    for (const [name, board] of [
      ...STARTERS.map((s) => [s.name, s.board] as const),
      ['Mine', full] as const,
    ]) {
      const text = writeBoardFile(name, board);
      expect(readBoardFile(text)).toEqual({ ok: true, name, board });
      const read = readBoardFile(text);
      expect(read.ok && writeBoardFile(read.name, read.board)).toBe(text);
    }
    expect(readBoardFile(`\uFEFF${writeBoardFile('Mine', full)}`).ok).toBe(true);
  });

  it('refuses what it does not know, and drops nothing', () => {
    expect(why(changed((f) => (f.version = 2)))).toMatch(NEWER);
    expect(why(changed((f) => (f.notes = 'x')))).toMatch(NEWER);
    expect(why(changed((f) => (f.board.features = [])))).toMatch(NEWER);
    expect(why(changed((f) => (f.board.outline.points[1].round = 1)))).toMatch(NEWER);
    expect(why(changed((f) => (f.board.fins.system = 'lokbox')))).toMatch(NEWER);
    expect(why(changed((f) => (f.board.notch.slant = 1)))).toMatch(NEWER);
    expect(why(changed((f) => (f.board.right.rocker = f.board.rocker)))).toMatch(NEWER);
    expect(why(changed((f) => (f.board.edges[0].side = 'both')))).toMatch(NEWER);
    const proto = writeBoardFile('Mine', full).replace('"rail": {', '"rail": {"__proto__": {},');
    expect(why(proto)).toMatch(NEWER);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('refuses a damaged file with a sentence', () => {
    const text = writeBoardFile('Mine', full);
    expect(why(text.slice(0, text.length / 2))).toMatch(DAMAGED);
    for (const change of [
      (f: Loose) => delete f.board.deck,
      (f: Loose) => (f.version = '1'),
      (f: Loose) => (f.name = 7),
      (f: Loose) => (f.board.length = '180'),
      (f: Loose) => (f.board.length = 1e9),
      // what JSON writes for a number that is none
      (f: Loose) => (f.board.rocker[1][1] = NaN),
      (f: Loose) => (f.board.rocker[1] = [0.5]),
      (f: Loose) => (f.board.outline.points = {}),
      (f: Loose) => (f.board.notch.reach = [1]),
      (f: Loose) => delete f.board.notch.upright,
      (f: Loose) => (f.board.outline.points[2] = null),
      (f: Loose) => (f.board.deck = new Array(BOARD_FILE_LIMITS.points + 1).fill([0, 1])),
    ])
      expect(why(changed(change))).toMatch(DAMAGED);
    const nested = `${'['.repeat(100_000)}${']'.repeat(100_000)}`;
    expect(why(text.replace('"rocker": [', `"rocker": [${nested},`))).toMatch(DAMAGED);
    expect(why(' '.repeat(BOARD_FILE_LIMITS.characters + 1))).toMatch(/too big/);
  });

  it('reads a contour by its kind, and takes another kind for a newer one', () => {
    for (const [change, says] of [
      [(f: Loose) => (f.board.contours[0].kind = 'channel'), NEWER],
      [(f: Loose) => (f.board.contours[0].kind = '__proto__'), NEWER],
      // a field of another kind
      [(f: Loose) => (f.board.contours[0].keel = 0.3), NEWER],
      [(f: Loose) => delete f.board.contours[1].to, DAMAGED],
      [(f: Loose) => (f.board.contours[2].places = [0, 0, 1]), DAMAGED],
      [(f: Loose) => (f.board.contours[2] = []), DAMAGED],
      [(f: Loose) => (f.board.contours[2] = { keel: 0.3 }), DAMAGED],
    ] as const)
      expect(why(changed(change))).toMatch(says);
  });

  it('holds a board to the engine’s own rules', () => {
    expect(why(changed((f) => (f.board.rocker[0][0] = 0.1)))).toBe(
      'The rocker must run from the tail to the nose.',
    );
    expect(why(changed((f) => (f.board.edges[0].hard = 2)))).toMatch(/hard edge/);
  });

  it('tells what is not a board from a board of the older editor', () => {
    for (const text of ['', 'p32\t1', '[1]', '{"a":1}'])
      expect(why(text)).toBe('This is not an OpenShaper board file.');
    for (const format of ['openshaper', 'board-studio'])
      expect(why(JSON.stringify({ format, version: 2, outline: [] }))).toMatch(/older editor/);
  });
});
