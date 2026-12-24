// SPDX-License-Identifier: GPL-3.0-or-later
import { alongBoard } from '../core/curve';
import { lineWidthOf } from '../core/line-width';
import { planOf } from '../core/outline';
import type { CurvesBoard } from '../core/types';
import { pointsFor, readAlong, readAt } from './along';
import { linesFor } from './lines';
import type { OldBoard } from './old-board';
import { outlineOf } from './plan';
import { railCurvesOf } from './rail';

export function boardFrom(old: OldBoard): CurvesBoard {
  const { length } = old;
  const outline = outlineOf(old);
  const along = readAlong(old);
  const { sections, at } = along;
  const read = lineWidthOf(planOf(outline, length).rails);
  const d = new Float64Array(2);
  const width = Array.from(at, (t) => (read(t * length, d), d[0]!));
  const low = sections.map((s) => s.height('bottom', 0));
  const top = sections.map((s) => s.height('deck', 0));
  const centre = pointsFor(along, [low, top], (now) =>
    Math.max(...[low, top].flatMap((v, k) => v.map((z, i) => Math.abs(z - now[k]![i]!)))),
  );
  const [rocker, deck] = centre;
  const [lowNow, topNow] = centre.map((points) => readAt(along, alongBoard(points, 1)));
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
    ),
    bottomLines: linesFor(
      along,
      'bottom',
      width,
      sections.map((_, i) => ({ centre: lowNow![i]!, scale: 1 })),
    ),
    ...(old.contours.length > 0 && { contours: old.contours }),
    rail: railCurvesOf(along, { tuck: () => 0 }),
    edges: [],
    ...(old.fins && { fins: old.fins }),
  };
}
