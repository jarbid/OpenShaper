// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board of the older editor, read for the conversion (old-board.ts): its curves, rail keys and records as they are stored,
 * and the surface the older engine makes of them.
 */
import { CONVERSION } from '../clean/budget';
import { sectionOf } from '../clean/source';
import type { PanelName } from '../core/heights';
import { narrowed } from '../core/room';
import type { Contour, Places } from '../core/types';
import { TRIM } from '../params';
import type { RailKey, RailsBoard } from '../trim/board';
import { railsAlong } from '../trim/keys';
import { buildRails, meshRails } from '../trim/native';
import { FACE } from '../trim/solid';
import type { BottomFeature } from '../types';
import { leftHalf } from './apart';
import type { Part } from './apart';
import { comesIn, cornersOf, isSquare, piecesOf, setsOut } from './chain-pieces';
import type { OldBoard } from './old-board';
import { finsFrom } from './old-fins';
import type { OldFinSet } from './old-fins';

/** The left side of a board without its channels, mirrored: what is converted, and what it is measured against. */
function leftOf(board: RailsBoard): RailsBoard {
  const { outline, corners, rails, stations, features } = board;
  return {
    ...board,
    symmetry: 'mirror',
    outline: { plus: outline.plus },
    corners: { nose: corners.nose, tail: corners.tail, plus: corners.plus },
    rails: { plus: rails.plus },
    stations: stations.map(({ id, x, plus }) => ({ id, x, plus })),
    features: features.filter((f) => f.enabled && f.kind !== 'channels'),
  };
}

/**
 * A record of the bottom as a contour. The older shapes across are other formulas, nearly the new ones at these widths. The
 * depth is the deepest of its keys', from the first that has it to the last.
 */
function contourOf(f: BottomFeature, length: number): Contour[] {
  if (f.kind === 'channels') return [];
  const keys = f.depth.keys;
  const deepest = Math.max(...keys.map((k) => k.value));
  if (!(deepest > 0)) return [];
  const full = keys.filter((k) => k.value === deepest);
  const [start, from, to, end] = [keys[0]!, full[0]!, full.at(-1)!, keys.at(-1)!];
  const places: Places = [start.s / length, from.s / length, to.s / length, end.s / length];
  const common = {
    depth: [
      [0, deepest],
      [1, deepest],
    ],
    places,
  } as const;
  const { keel, wide } = CONVERSION.records;
  if (f.kind === 'vee') return [{ kind: 'vee', keel: keel * f.stringerRadius, ...common }];
  if (f.layout === 'single') return [{ kind: 'concave', out: wide * f.width, ...common }];
  const middle = Math.max(f.centre, wide * f.width);
  return [
    { kind: 'double', from: middle - wide * f.width, to: middle + wide * f.width, ...common },
  ];
}

/** The rail's hard edges: from the first to the last of the keys that lie together and have an angle. */
function edgesOf(keys: readonly RailKey[], length: number): OldBoard['edges'][number][] {
  return (['bottom', 'deck'] as const).flatMap((seam) => {
    const angle = (k: RailKey): number => k.rail[`${seam}Edge`];
    const runs: [first: number, last: number][] = [];
    keys.forEach((k, i) => {
      if (!(angle(k) > 0)) return;
      const run = runs.at(-1);
      if (run?.[1] === i - 1) run[1] = i;
      else runs.push([i, i]);
    });
    return runs.map(([first, last]) => {
      const at = (i: number, end: 0 | 1): number => (keys[i] ? keys[i].x / length : end);
      return {
        seam,
        places: [
          first === 0 ? 0 : at(first - 1, 0),
          first === 0 ? 0 : at(first, 0),
          last === keys.length - 1 ? 1 : at(last, 1),
          last === keys.length - 1 ? 1 : at(last + 1, 1),
        ],
      };
    });
  });
}

/** What of a board the new engine has no place for. */
function leftOutOf({ symmetry, features }: RailsBoard): string[] {
  const channels = features.reduce(
    (sum, f) => sum + (f.enabled && f.kind === 'channels' ? 2 * f.count : 0),
    0,
  );
  return [
    ...(channels > 0 ? [`${channels} channels`] : []),
    ...(symmetry === 'mirror' ? [] : ['the shape of the right side, which was its own']),
  ];
}

export function readRails(board: RailsBoard): OldBoard {
  const left = leftOf(board);
  const { corners, features, rails } = left;
  const outline = left.outline.plus;
  const length = Math.max(...outline.knots.map((k) => k.p[0]));
  const section = sectionOf(left, 0, length, 'ignore');
  const along = railsAlong(rails.plus);
  const pieces = piecesOf(outline);
  const fins = board.fins
    ? finsFrom(board.fins as unknown as OldFinSet, length, section.width)
    : { leftOut: [] };
  const d = new Float64Array(3);
  return {
    length,
    pieces,
    corners: [
      isSquare(setsOut(pieces[0]!)) ? null : corners.tail,
      ...cornersOf(outline).map((_, i) => corners.plus[i] ?? TRIM.radiusTail),
      isSquare(comesIn(pieces.at(-1)!)) ? null : corners.nose,
    ],
    at(x) {
      const half = section.width(x);
      const rail = {
        band: along.band(x),
        hardness: along.hardness(x),
        tuck: along.tuck(x),
        tuckShape: along.tuckShape(x),
        apex: along.apex(x),
      };
      // what the older engine makes of a rail that is wider than its board is there
      const edge = {
        deck: half - narrowed(rail.band, half),
        bottom: half - narrowed(rail.tuck, half),
      };
      const on = (which: PanelName): ((y: number) => number) => {
        section.panel(which, x, edge[which], d);
        const [z, slope] = [d[0]!, d[2]!];
        return (y) =>
          y <= edge[which] ? section.height(which, x, y) : z + slope * (y - edge[which]);
      };
      const heights = { deck: on('deck'), bottom: on('bottom') };
      const [low, top] = [heights.bottom(half), heights.deck(half)];
      const widest = low + rail.apex * (top - low);
      // an edge raises the corner by its angle over the rail's width, but not past the widest line
      const by = (angle: number, which: PanelName): number =>
        Math.tan((angle * Math.PI) / 180) * (half - edge[which]);
      const corner = {
        deck: Math.max(top - by(along.deckEdge(x), 'deck'), widest),
        bottom: Math.min(low + by(along.bottomEdge(x), 'bottom'), widest),
      };
      return {
        half,
        edge,
        rail,
        corner,
        height: (which, y) => heights[which](y),
      };
    },
    contours: features.flatMap((f) => contourOf(f, length)),
    edges: edgesOf(rails.plus, length),
    ...(fins.set && { fins: fins.set }),
    leftOut: [...leftOutOf(board), ...fins.leftOut],
    surface() {
      const built = buildRails(left);
      if (!built.ok) throw new Error(built.issues.map((i) => i.message).join(' '));
      const mesh = meshRails(built.value);
      const part = (p: number): Part =>
        mesh.face[p] === FACE.deck ? 'deck' : mesh.face[p] === FACE.bottom ? 'bottom' : 'rail';
      return leftHalf(mesh, part);
    },
  };
}
