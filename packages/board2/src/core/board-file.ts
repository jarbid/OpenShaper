// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A stored board as the text of a file, and back (docs/design/board-file.md). A file can come from anywhere, so
 * everything in it is checked before it is believed: each object holds the fields of its table below and no others,
 * and the board then keeps to its own rules (validate.ts). What is not known is refused, never dropped.
 */
import { Refused } from './refuse';
import type {
  Contour,
  CrossLine,
  CurvePoint,
  CurvePoints,
  CurvesBoard,
  Fin,
  FinSet,
  HardEdge,
  NotchEdge,
  OtherSide,
  OutlineCurve,
  OutlinePoint,
  Places,
  RailCurves,
  Side,
} from './types';
import { checkBoard } from './validate';

/** Goes up when a file means something it did not, or holds something it could not (core-design.md, 2.1). */
export const BOARD_FILE_VERSION = 1;
const FORMAT = 'openshaper-curves';

/** The most a file may hold. Far past any real board: they only keep a made-up one from tying up the computer. */
export const BOARD_FILE_LIMITS = {
  characters: 2_000_000,
  /** Any length or height, cm. */
  cm: 1000,
  name: 100,
  points: 500,
  lines: 20,
  contours: 40,
  edges: 40,
  fins: 20,
} as const;

const NOT_A_BOARD = 'This is not an OpenShaper board file.';
export const TOO_BIG = 'This file is too big to be a board.';
/** Such a file is not read here: it is converted (docs/design/old-boards.md). */
export const OLDER_EDITOR = 'This board was made with the older editor.';
const NEWER = 'This board was made with a newer OpenShaper. Reload the page to get it.';
const DAMAGED = 'This file is damaged and cannot be opened.';

export type BoardFileRead =
  | { readonly ok: true; readonly name: string; readonly board: CurvesBoard }
  | { readonly ok: false; readonly why: string };

export const writeBoardFile = (name: string, board: CurvesBoard): string =>
  `${JSON.stringify({ format: FORMAT, version: BOARD_FILE_VERSION, name, board }, null, 2)}\n`;

class Wrong extends Error {}

/** A value as it was read, or {@link Wrong} thrown. */
type Check<T> = (value: unknown) => T;
interface Optional<T> {
  readonly optional: Check<T>;
}
/** A line for every field of `T`, so that a field added to the stored board does not compile without one. */
type Table<T> = {
  readonly [K in keyof T]-?: Record<never, never> extends Pick<T, K>
    ? Optional<NonNullable<T[K]>>
    : Check<T[K]>;
};

const damaged = (): never => {
  throw new Wrong(DAMAGED);
};
const isObject = (v: unknown): v is Readonly<Record<string, unknown>> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const object =
  <T>(table: Table<T>): Check<T> =>
  (value) => {
    if (!isObject(value)) return damaged();
    const lines = table as Record<string, Check<unknown> | Optional<unknown>>;
    for (const [key, line] of Object.entries(lines))
      if (typeof line === 'function' && !Object.hasOwn(value, key)) damaged();
    // in the file's own order, so that it is written again as it was
    const read = Object.entries(value).map(([key, v]) => {
      if (!Object.hasOwn(lines, key)) throw new Wrong(NEWER);
      const line = lines[key]!;
      return [key, (typeof line === 'function' ? line : line.optional)(v)];
    });
    return Object.fromEntries(read) as T;
  };

/** A record whose fields depend on its `kind`: a table for each. A kind not listed is taken to be a newer one. */
const byKind =
  <T extends { readonly kind: string }>(kinds: {
    readonly [K in T['kind']]: Check<Extract<T, { readonly kind: K }>>;
  }): Check<T> =>
  (value) => {
    if (!isObject(value) || typeof value.kind !== 'string') return damaged();
    if (!Object.hasOwn(kinds, value.kind)) throw new Wrong(NEWER);
    return (kinds as Record<string, Check<T>>)[value.kind]!(value);
  };

const number: Check<number> = (v) =>
  typeof v === 'number' && Math.abs(v) <= BOARD_FILE_LIMITS.cm ? v : damaged();

/** One of the words a field may say. A word not listed is taken to be a newer one. */
const word =
  <T extends string>(words: Readonly<Record<T, true>>): Check<T> =>
  (v) => {
    if (typeof v !== 'string') return damaged();
    if (!Object.hasOwn(words, v)) throw new Wrong(NEWER);
    return v as T;
  };

const list =
  <T>(item: Check<T>, most: number): Check<readonly T[]> =>
  (v) =>
    Array.isArray(v) && v.length <= most ? v.map(item) : damaged();

const numbers =
  <T extends readonly number[]>(count: T['length']): Check<T> =>
  (v) =>
    Array.isArray(v) && v.length === count ? (v.map(number) as unknown as T) : damaged();

const curve: Check<CurvePoints> = list(numbers<CurvePoint>(2), BOARD_FILE_LIMITS.points);
const lines = list(object<CrossLine>({ share: number, points: curve }), BOARD_FILE_LIMITS.lines);
const outline = object<OutlineCurve>({
  points: list(
    object<OutlinePoint>({ at: number, out: number, corner: { optional: number } }),
    BOARD_FILE_LIMITS.points,
  ),
  parts: list(word({ tail: true, rail: true, nose: true }), BOARD_FILE_LIMITS.points),
});
const rail = object<RailCurves>({
  band: curve,
  hardness: curve,
  tuck: curve,
  tuckShape: curve,
  apex: curve,
});
const places = numbers<Places>(4);
const side = word<Side>({ left: true, right: true });
type Kind<K extends Contour['kind']> = Extract<Contour, { readonly kind: K }>;
const contour = byKind<Contour>({
  concave: object<Kind<'concave'>>({
    kind: word({ concave: true }),
    out: number,
    depth: curve,
    places,
  }),
  double: object<Kind<'double'>>({
    kind: word({ double: true }),
    from: number,
    to: number,
    depth: curve,
    places,
    side: { optional: side },
  }),
  vee: object<Kind<'vee'>>({ kind: word({ vee: true }), keel: number, depth: curve, places }),
  channels: object<Kind<'channels'>>({
    kind: word({ channels: true }),
    each: number,
    front: numbers<Kind<'channels'>['front']>(2),
    back: numbers<Kind<'channels'>['back']>(2),
    land: number,
    profile: word({ wedge: true, round: true, flat: true }),
    wall: number,
    depth: curve,
    places,
    side: { optional: side },
  }),
});
const edge = object<HardEdge>({
  seam: word({ deck: true, bottom: true }),
  hard: number,
  places,
  follows: { optional: word({ fins: true }) },
  side: { optional: side },
});
const fin = object<Fin>({
  where: word({ centre: true, pair: true, left: true, right: true }),
  at: number,
  inset: number,
  base: number,
  depth: number,
  sweep: number,
  toe: number,
  cant: number,
  blade: word({ side: true, single: true, noserider: true, keel: true }),
  foil: word({ flat: true, '80/20': true, '50/50': true }),
});
const board = object<CurvesBoard>({
  model: word({ curves: true }),
  length: number,
  outline,
  rocker: curve,
  deck: curve,
  deckLines: lines,
  bottomLines: lines,
  contours: { optional: list(contour, BOARD_FILE_LIMITS.contours) },
  rail,
  edges: list(edge, BOARD_FILE_LIMITS.edges),
  notch: {
    optional: object<NotchEdge>({
      reach: numbers<NotchEdge['reach']>(2),
      hardness: number,
      line: number,
      upright: number,
    }),
  },
  fins: {
    optional: object<FinSet>({
      system: word({
        'glass-on': true,
        'fcs-ii': true,
        'fcs-fusion': true,
        'fcs-x2': true,
        futures: true,
      }),
      fins: list(fin, BOARD_FILE_LIMITS.fins),
      longBox: {
        optional: word({
          'us-8.5': true,
          'fcs-10': true,
          'futures-10.75': true,
          'futures-8': true,
        }),
      },
    }),
  },
  right: {
    optional: object<OtherSide>({ outline: { optional: outline }, rail: { optional: rail } }),
  },
});

const name: Check<string> = (v) =>
  typeof v === 'string' && v.length <= BOARD_FILE_LIMITS.name ? v : damaged();

function read(text: string): { name: string; board: CurvesBoard } {
  if (text.length > BOARD_FILE_LIMITS.characters) throw new Wrong(TOO_BIG);
  let file: unknown;
  try {
    // some editors put a byte order mark in front
    file = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Wrong(text.trimStart().startsWith('{') ? DAMAGED : NOT_A_BOARD);
  }
  if (!isObject(file)) throw new Wrong(NOT_A_BOARD);
  const { format, version } = file;
  if (format === 'openshaper' || format === 'board-studio') throw new Wrong(OLDER_EDITOR);
  if (format !== FORMAT) throw new Wrong(NOT_A_BOARD);
  // the version before anything else: a newer file may be made any way at all
  if (typeof version === 'number' && version > BOARD_FILE_VERSION) throw new Wrong(NEWER);
  return object<{ format: string; version: number; name: string; board: CurvesBoard }>({
    format: word({ [FORMAT]: true }),
    version: (v) => (v === BOARD_FILE_VERSION ? BOARD_FILE_VERSION : damaged()),
    name,
    board,
  })(file);
}

/** The name and the board of a file's text, or one sentence that says why it has none. */
export function readBoardFile(text: string): BoardFileRead {
  try {
    const { name, board } = read(text);
    checkBoard(board);
    return { ok: true, name, board };
  } catch (e) {
    return { ok: false, why: e instanceof Wrong || e instanceof Refused ? e.message : DAMAGED };
  }
}
