// SPDX-License-Identifier: GPL-3.0-or-later
/** An old board as the new stored board, and how far that moved it (docs/design/old-boards.md). */
import { CONVERSION, CONVERSION_BUDGET } from '../clean/budget';
import { CLEAN_FACE, measureClean, meshClean } from '../clean';
import { buildCurves } from '../core/build';
import { alongBoard, readerOf } from '../core/curve';
import { contoursOf, heightsOf, liftOf } from '../core/heights';
import type { PanelName } from '../core/heights';
import { lineWidthOf } from '../core/line-width';
import { isCut } from '../core/notch';
import { planOf } from '../core/outline';
import { Refused } from '../core/refuse';
import { narrowed } from '../core/room';
import type { CurvesBoard } from '../core/types';
import { pointsFor, readAlong, readAt } from './along';
import type { Along } from './along';
import { apart, leftHalf, volumeOf } from './apart';
import { contoursIn } from './bottom';
import { edgesOf } from './edges';
import { linesFor } from './lines';
import type { OldBoard } from './old-board';
import { outlineOf } from './plan';
import { railCurvesOf } from './rail';
import type { ConversionReport, Part } from './report';

/** `more`: the panels that get one more line than usual. */
function boardFrom(old: OldBoard, along: Along, more: readonly PanelName[]): CurvesBoard {
  const { length, sections, at } = along;
  const outline = outlineOf(old);
  const read = lineWidthOf(planOf(outline, length).rails);
  const w = new Float64Array(2);
  const width = Array.from(at, (t) => (read(t * length, w), w[0]!));
  // those that were drawn into its sections, and then its records
  const contours = [...contoursIn(along, width, old.contours), ...old.contours];
  const lift = liftOf({ contours, length });
  // the rocker is the line that a hollow is cut above
  const low = sections.map((s, i) => s.height('bottom', 0) - lift(at[i]!));
  const top = sections.map((s) => s.height('deck', 0));
  const [rocker, deck] = pointsFor(along, [low, top], (now) =>
    Math.max(...[low, top].flatMap((v, k) => v.map((z, i) => Math.abs(z - now[k]![i]!)))),
  );
  const [lowNow, topNow] = [rocker, deck].map((points) => readAt(at, alongBoard(points!, 1)));
  const cut = contoursOf(contours, length);
  const c = new Float64Array(3);
  const { edges, sections: beside } = edgesOf(old, along);
  const channels = old.channels?.on((x) => (read(x, w), w[0]!));
  const all = [...contours, ...(channels ? [channels] : [])];
  return {
    model: 'curves',
    length,
    outline,
    rocker: rocker!,
    deck: deck!,
    deckLines: linesFor(
      along,
      'deck',
      width,
      sections.map((_, i) => ({ centre: topNow![i]!, scale: lowNow![i]! - topNow![i]! })),
      { more: more.includes('deck') },
    ),
    bottomLines: linesFor(
      along,
      'bottom',
      width,
      low.map((centre, i) => ({
        centre,
        scale: 1,
        besides: (g) => (cut(at[i]! * length, g, c), [c[0]!, c[2]!]),
      })),
      { kept: CONVERSION.bottom.lines, more: more.includes('bottom') },
    ),
    ...(all.length > 0 && { contours: all }),
    rail: railCurvesOf({ ...along, sections: beside }, edges),
    edges,
    ...(old.notch && isCut(outline, length) && { notch: old.notch }),
    ...(old.fins && { fins: old.fins }),
  };
}

/** Places across the bottom at which its shape is compared: closer than those its lines were found at, and not the same. */
const ACROSS = 50;

/**
 * The most the bottom's own shape is off, as far out as neither of the two has its rail, and how thick they are, over their
 * hollows.
 */
function shapesOf(
  { at, sections, length }: Along,
  board: CurvesBoard,
): Pick<ConversionReport, 'bottom' | 'thickness'> {
  const width = lineWidthOf(planOf(board.outline, length).rails);
  const heights = heightsOf(board, width);
  const tuck = readerOf(alongBoard(board.rail.tuck, length));
  const d = new Float64Array(3);
  const now = (which: PanelName, x: number, y: number): number => (heights[which](x, y, d), d[0]!);
  let [bottom, before, after] = [{ cm: 0, x: 0 }, 0, 0];
  sections.forEach(({ half, edge, height }, i) => {
    const x = at[i]! * length;
    // how far each place of the bottom is over the stringer, on the one and on the other
    const [was, is] = [height('bottom', 0), now('bottom', x, 0)];
    before = Math.max(before, height('deck', 0) - was);
    after = Math.max(after, now('deck', x, 0) - is);
    // a tip this narrow has no bottom to speak of
    if (half < CONVERSION.room) return;
    const wide = (width(x, d), d[0]!);
    const rail = narrowed((tuck(x, d), d[0]!), wide);
    const out = Math.min(edge.bottom, wide - rail);
    for (let k = 1; k <= ACROSS; k++) {
      const y = (k / ACROSS) * out;
      const cm = Math.abs(now('bottom', x, y) - is - (height('bottom', y) - was));
      if (cm > bottom.cm) bottom = { cm, x };
    }
  });
  return { bottom, thickness: { before, after } };
}

/** All the points of a board's curves; those of the lines and of the rail are one for each of their places. */
const pointsOf = ({
  outline,
  rocker,
  deckLines,
  bottomLines,
  rail,
  contours,
}: CurvesBoard): number =>
  outline.points.length +
  rocker.length +
  deckLines[0]!.points.length +
  bottomLines[0]!.points.length +
  rail.band.length +
  (contours ?? []).reduce((sum, c) => sum + c.depth.length, 0);

export type Converted =
  | { readonly ok: true; readonly board: CurvesBoard; readonly report: ConversionReport }
  | { readonly ok: false; readonly message: string };

export function convert(old: OldBoard): Converted {
  const made = asIs(old);
  return !made.ok && old.less ? convert(old.less()) : made;
}

function asIs(old: OldBoard, along = readAlong(old), more: readonly PanelName[] = []): Converted {
  /** The board with one more line on this panel, unless it has it, or no board can be made with it. */
  const withOneMore = (which: PanelName) => {
    const again = more.includes(which) ? undefined : asIs(old, along, [...more, which]);
    return again?.ok ? again : undefined;
  };
  let board: CurvesBoard;
  try {
    board = boardFrom(old, along, more);
  } catch (e) {
    if (e instanceof Refused) return { ok: false, message: e.message };
    throw e;
  }
  const { bottom, thickness } = shapesOf(along, board);
  const fitted = bottom.cm > CONVERSION_BUDGET.bottom && withOneMore('bottom');
  if (fitted && fitted.report.bottom.cm < bottom.cm) return fitted;
  const built = buildCurves(board);
  if (!built.ok) {
    if (built.code !== 'fins') return { ok: false, message: built.message };
    // a fin that no board can have is no reason to keep a board shut
    const { fins: _, ...bare } = old;
    return convert({ ...bare, leftOut: [...old.leftOut, 'the fins'] });
  }
  const mesh = meshClean(built.value, {});
  const part = (p: number): Part =>
    mesh.face[p] === CLEAN_FACE.deck
      ? 'deck'
      : mesh.face[p] === CLEAN_FACE.bottom
        ? 'bottom'
        : 'rail';
  const was = old.surface();
  const { most, typical, deck } = apart(leftHalf(mesh, part), was);
  const { maxDeviation, typicalDeviation } = CONVERSION_BUDGET;
  const nearer = deck > typicalDeviation && withOneMore('deck');
  if (nearer) return nearer;
  const records = old.contours.length + (old.channels ? 1 : 0);
  const drawn = (board.contours ?? []).slice(0, (board.contours?.length ?? 0) - records);
  return {
    ok: true,
    board,
    report: {
      most,
      typical,
      bottom,
      thickness,
      litres: { before: volumeOf(was) / 1000, after: measureClean(built.value).volume / 1000 },
      found: [
        ...new Set(drawn.map((c) => c.kind)),
        ...(board.edges.length > old.edges.length ? (['edge'] as const) : []),
        ...(board.notch ? (['notch'] as const) : []),
      ],
      ...(old.channels && { channels: old.channels.aside }),
      leftOut: old.leftOut,
      flagged: [
        ...(most.cm > maxDeviation || typical > typicalDeviation ? ['board' as const] : []),
        ...(bottom.cm > CONVERSION_BUDGET.bottom ? ['bottom' as const] : []),
      ],
      points: pointsOf(board),
    },
  };
}
