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
import type { RailKey, RailsBoard, StationCurves } from '../trim/board';
import { railsAlong } from '../trim/keys';
import { buildRails, meshRails } from '../trim/native';
import { FACE } from '../trim/solid';
import type { ChannelsFeature } from '../types';
import { leftHalf, mirrored } from './apart';
import type { Half } from './apart';
import { cornersOf, isSquare, piecesOf, turnsOver } from './chain-pieces';
import type { OldBoard, OldSide } from './old-board';
import { channelsFrom } from './old-channels';
import { finsFrom } from './old-fins';
import type { OldFinSet } from './old-fins';
import { contourOf, isRecord, reliefOf } from './records';
import type { Relief } from './records';

type RailsMesh = ReturnType<typeof meshRails>;

/** One side of a board on both of its sides, with the bottom's records alone. */
function mirrorOf(board: RailsBoard, side: 'plus' | 'minus'): RailsBoard {
  const { outline, corners, rails, stations, features } = board;
  const own = <T>(both: { readonly plus: T; readonly minus?: T }): T => both[side] ?? both.plus;
  return {
    ...board,
    symmetry: 'mirror',
    outline: { plus: own(outline) },
    corners: { nose: corners.nose, tail: corners.tail, plus: own<readonly number[]>(corners) },
    rails: { plus: own<readonly RailKey[]>(rails) },
    stations: stations.map((s) => ({ id: s.id, x: s.x, plus: own<StationCurves>(s) })),
    features: features.filter(isRecord),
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

/** Whether its right side may differ from its left. */
const isTwoSided = ({ symmetry, rails }: RailsBoard): boolean =>
  symmetry === 'asymmetric' || rails.minus !== undefined;

/** Half the width of a mirror board x cm from the tail, and what else the conversion reads of its one side. */
function readSide(board: RailsBoard, length: number) {
  const { corners, features, rails } = board;
  const outline = board.outline.plus;
  const section = sectionOf(board, 0, length, 'ignore');
  const along = railsAlong(rails.plus);
  // there is a radius for each knot that is said to be a corner
  const said = outline.knots.flatMap((k, i) => (k.smooth || i === 0 ? [] : [i]));
  const lifted = reliefOf(features.filter(isRecord));
  const d = new Float64Array(3);
  const side: Omit<OldSide, 'surface'> = {
    pieces: piecesOf(outline),
    corners: cornersOf(outline).map((i) => corners.plus[said.indexOf(i)] ?? TRIM.radiusTail),
    edges: edgesOf(rails.plus, length),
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
  };
  return { side, half: section.width };
}

/** What a board is read with. The first try is with all it has. */
interface Kept {
  /** Its right side, if that may differ from the left. */
  readonly right: boolean;
  /** Of its channels one set: a new board has no more. */
  readonly channels: ChannelsFeature | null;
}

export function readRails(
  board: RailsBoard,
  kept: Kept = {
    right: isTwoSided(board),
    channels: setsOf(board)[0] ?? null,
  },
): OldBoard {
  const { right, channels } = kept;
  const left = mirrorOf(board, 'plus');
  const outline = left.outline.plus;
  const length = Math.max(...outline.knots.map((k) => k.p[0]));
  const one = readSide(left, length);
  const other = right ? readSide(mirrorOf(board, 'minus'), length) : one;
  // the two run into each other over the stringer, or meet in a corner there
  const turns = turnsOver(one.side.pieces, other.side.pieces);
  const [tail, nose] = [board.corners.tail, board.corners.nose].map((radius, i) =>
    isSquare([Math.sin(turns[i]!), Math.cos(turns[i]!)]) ? null : radius,
  );

  // built once for both sides
  let mesh: RailsMesh | undefined;
  const surfaceAs = (seen: (its: RailsMesh) => RailsMesh) => (): Half => {
    if (!mesh) {
      const features = board.features.filter((f) => isRecord(f) || f === channels);
      const built = buildRails({ ...(right ? board : left), features });
      if (!built.ok) throw new Error(built.issues.map((i) => i.message).join(' '));
      mesh = meshRails(built.value);
    }
    const { face } = mesh;
    return leftHalf(seen(mesh), (p) =>
      face[p] === FACE.deck ? 'deck' : face[p] === FACE.bottom ? 'bottom' : 'rail',
    );
  };
  const whole = ({ side }: typeof one, seen: (its: RailsMesh) => RailsMesh): OldSide => ({
    ...side,
    corners: [tail!, ...side.corners, nose!],
    surface: surfaceAs(seen),
  });

  const fins =
    board.fins &&
    finsFrom(board.fins as unknown as OldFinSet, length, (x, side) =>
      (side === 'right' ? other : one).half(x),
    );
  const sets = setsOf(board);
  const without = sets.reduce((sum, f) => sum + (f === channels ? 0 : 2 * f.count), 0);
  // first without its channels, then with them and without its right side, then without both
  const less = channels
    ? { right, channels: null }
    : right && { right: false, channels: sets[0] ?? null };
  return {
    length,
    ...whole(one, (its) => its),
    ...(right && { right: whole(other, mirrored) }),
    contours: left.features.filter(isRecord).flatMap((f) => contourOf(f, length)),
    ...(channels && {
      channels: channelsFrom(channels, length, outline.knots[0]!.p[0], one.half),
    }),
    ...(fins && { fins }),
    leftOut: [
      ...(without > 0 ? [`${without} channels`] : []),
      ...(isTwoSided(board) && !right ? ['the right side’s own shape'] : []),
    ],
    ...(less && { less: () => readRails(board, less) }),
  };
}
