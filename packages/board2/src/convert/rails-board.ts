// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board of the older editor, read for the conversion (old-board.ts): its curves, rail keys and records as they are stored,
 * and the surface the older engine makes of them.
 */
import { CURVES_LIMITS } from '../clean/budget';
import { sectionOf } from '../clean/source';
import type { PanelName } from '../core/heights';
import { narrowed } from '../core/room';
import type { Places } from '../core/types';
import { RAIL_LIMITS } from '../defaults';
import { TRIM } from '../params';
import type { RailKey, RailsBoard } from '../trim/board';
import { railsAlong } from '../trim/keys';
import { buildRails, meshRails } from '../trim/native';
import { FACE } from '../trim/solid';
import type { ChannelsFeature } from '../types';
import { leftHalf } from './apart';
import { comesIn, cornersOf, isSquare, piecesOf, setsOut } from './chain-pieces';
import type { OldBoard } from './old-board';
import { channelsFrom } from './old-channels';
import { finsFrom } from './old-fins';
import type { OldFinSet } from './old-fins';
import { contourOf, isRecord, reliefOf } from './records';
import type { Relief } from './records';
import type { Part } from './report';

/** The left side of a board with this set of channels, mirrored: what is converted, and what it is measured against. */
function leftOf(board: RailsBoard, channels: ChannelsFeature | null): RailsBoard {
  const { outline, corners, rails, stations, features } = board;
  return {
    ...board,
    symmetry: 'mirror',
    outline: { plus: outline.plus },
    corners: { nose: corners.nose, tail: corners.tail, plus: corners.plus },
    rails: { plus: rails.plus },
    stations: stations.map(({ id, x, plus }) => ({ id, x, plus })),
    features: features.filter((f) => isRecord(f) || f === channels),
  };
}

/** The rail's hard edges: from the first to the last of the keys that lie together and have an angle. */
function edgesOf(keys: readonly RailKey[], length: number): OldBoard['edges'][number][] {
  const { fade } = CURVES_LIMITS;
  return (['bottom', 'deck'] as const).flatMap((seam) => {
    const runs: [first: number, last: number][] = [];
    keys.forEach((k, i) => {
      if (!(k.rail[`${seam}Edge`] > 0)) return;
      const run = runs.at(-1);
      if (run?.[1] === i - 1) run[1] = i;
      else runs.push([i, i]);
    });
    return runs.map(([first, last]) => {
      const [full, fades] = [keys[first]!.x, keys[last]!.x];
      const [before, after] = [keys[first - 1], keys[last + 1]];
      const comes = before && full > fade ? [Math.min(before.x, full - fade), full] : [0, 0];
      const goes =
        after && fades + fade < length
          ? [fades, Math.max(after.x, fades + fade)]
          : [length, length];
      return { seam, places: [...comes, ...goes].map((x) => x / length) as unknown as Places };
    });
  });
}

const setsOf = ({ features }: RailsBoard): ChannelsFeature[] =>
  features.filter(
    (f): f is ChannelsFeature =>
      f.kind === 'channels' && f.enabled && f.depth.keys.some((k) => k.value > 0),
  );

/** `channels`: the set it is read with. A new board has one. */
export function readRails(
  board: RailsBoard,
  channels: ChannelsFeature | null = setsOf(board)[0] ?? null,
): OldBoard {
  const left = leftOf(board, channels);
  const { corners, features, rails } = left;
  const outline = left.outline.plus;
  const length = Math.max(...outline.knots.map((k) => k.p[0]));
  const section = sectionOf(left, 0, length, 'ignore');
  const along = railsAlong(rails.plus);
  const pieces = piecesOf(outline);
  // there is a radius for each knot that is said to be a corner
  const said = outline.knots.flatMap((k, i) => (k.smooth || i === 0 ? [] : [i]));
  const fins = board.fins && finsFrom(board.fins as unknown as OldFinSet, length, section.width);
  const d = new Float64Array(3);
  const records = features.filter(isRecord);
  const lifted = reliefOf(records);
  const without = setsOf(board).reduce((sum, f) => sum + (f === channels ? 0 : 2 * f.count), 0);
  return {
    length,
    pieces,
    corners: [
      isSquare(setsOut(pieces[0]!)) ? null : corners.tail,
      ...cornersOf(outline).map((i) => corners.plus[said.indexOf(i)] ?? TRIM.radiusTail),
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
      const on = (which: PanelName, more: Relief): ((y: number) => number) => {
        section.panel(which, x, edge[which], d);
        const [z, slope] = [d[0]!, d[2]!];
        const [cm, steeper] = more(edge[which]);
        return (y) =>
          y <= edge[which]
            ? section.height(which, x, y) + more(y)[0]
            : z + cm + (slope + steeper) * (y - edge[which]);
      };
      const none: Relief = () => [0, 0];
      const [deck, bare] = [on('deck', none), on('bottom', none)];
      const bottom = on('bottom', lifted(x, half));
      // the records lift the bottom but not the widest line, as far as a rail can have it so low
      const [top, low, was] = [deck(half), bottom(half), bare(half)];
      const [least, most] = RAIL_LIMITS.apex;
      const apex = (was + rail.apex * (top - was) - low) / (top - low);
      const held = top > low ? Math.min(most, Math.max(least, apex)) : rail.apex;
      const widest = low + held * (top - low);
      // an edge raises the corner by its angle over the rail's width, but not past the widest line
      const by = (angle: number, which: PanelName): number =>
        Math.tan((angle * Math.PI) / 180) * (half - edge[which]);
      return {
        half,
        edge,
        height: (which, y) => (which === 'deck' ? deck : bottom)(y),
        rail: { ...rail, apex: held },
        corner: {
          deck: Math.max(top - by(along.deckEdge(x), 'deck'), widest),
          bottom: Math.min(low + by(along.bottomEdge(x), 'bottom'), widest),
        },
      };
    },
    contours: records.flatMap((f) => contourOf(f, length)),
    ...(channels && {
      channels: channelsFrom(channels, length, outline.knots[0]!.p[0], section.width),
      less: () => readRails(board, null),
    }),
    edges: edgesOf(rails.plus, length),
    ...(fins && { fins }),
    leftOut: [
      ...(without > 0 ? [`${without} channels`] : []),
      ...(board.symmetry === 'mirror' ? [] : ['the right side’s own shape']),
    ],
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
