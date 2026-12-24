// SPDX-License-Identifier: GPL-3.0-or-later
/** An old board as the new stored board (docs/design/old-boards.md). */
import { CONVERSION_BUDGET } from '../clean/budget';
import { alongBoard } from '../core/curve';
import { contoursOf, liftOf } from '../core/heights';
import { lineWidthOf } from '../core/line-width';
import { planOf } from '../core/outline';
import type { CurvesBoard } from '../core/types';
import { pointsFor, readAlong, readAt } from './along';
import { contoursIn } from './bottom';
import { edgesOf } from './edges';
import { linesFor } from './lines';
import type { OldBoard } from './old-board';
import { outlineOf } from './plan';
import { railCurvesOf } from './rail';

export function boardFrom(old: OldBoard): CurvesBoard {
  const along = readAlong(old);
  const { length, sections, at } = along;
  const outline = outlineOf(old);
  const read = lineWidthOf(planOf(outline, length).rails);
  const w = new Float64Array(2);
  const width = Array.from(at, (t) => (read(t * length, w), w[0]!));
  const drawn = contoursIn(along, width);
  const lift = liftOf({ contours: drawn, length });
  // the rocker is the line that a hollow is cut above
  const low = sections.map((s, i) => s.height('bottom', 0) - lift(at[i]!));
  const top = sections.map((s) => s.height('deck', 0));
  const [rocker, deck] = pointsFor(along, [low, top], (now) =>
    Math.max(...[low, top].flatMap((v, k) => v.map((z, i) => Math.abs(z - now[k]![i]!)))),
  );
  const [lowNow, topNow] = [rocker, deck].map((points) => readAt(at, alongBoard(points!, 1)));
  const cut = contoursOf(drawn, length);
  const c = new Float64Array(3);
  const contours = [...drawn, ...old.contours];
  const { edges, sections: beside } = edgesOf(old, along);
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
      low.map((centre, i) => ({
        centre,
        scale: 1,
        besides: (g) => (cut(at[i]! * length, g, c), [c[0]!, c[2]!]),
      })),
      CONVERSION_BUDGET.bottom,
    ),
    ...(contours.length > 0 && { contours }),
    rail: railCurvesOf({ ...along, sections: beside }, edges),
    edges,
    ...(old.fins && { fins: old.fins }),
  };
}
