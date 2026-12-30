// SPDX-License-Identifier: GPL-3.0-or-later
/** The engine's reader for the tests of the edits, as the app hands it in (`apps/web/src/curves/engine.ts`). */
import { alongBoard, rangeOf, readerOf } from '@openshaper/board2/core/curve';
import { liftOf } from '@openshaper/board2/core/heights';
import { CURVES_LIMITS } from '@openshaper/board2/clean/budget';
import { channelsOf, outAt } from '@openshaper/board2/core/channels';
import { planFins } from '@openshaper/board2/core/fin-plan';
import { lineWidthOf } from '@openshaper/board2/core/line-width';
import { planOf } from '@openshaper/board2/core/outline';
import { readOutline } from '@openshaper/board2/core/outline-reader';
import { sideOf } from '@openshaper/board2/core/sides';
import type { CurveReader } from '../edits';

export const reader: CurveReader = {
  read: (points, length) => {
    const at = readerOf(alongBoard(points, length));
    const d = new Float64Array(3);
    return (t) => (at(t * length, d), d[0]!);
  },
  lowest: (points, length) => {
    const { least } = rangeOf(alongBoard(points, length));
    return [least[0] / length, least[1]];
  },
  lift: liftOf,
  outline: readOutline,
  sideOf,
  outAt,
  channelLimits: CURVES_LIMITS.channels,
  planFins,
  channels: (set, outline, length) =>
    channelsOf({ contours: [set], length }, lineWidthOf(planOf(outline, length).rails))!,
  width: (outline, length) => {
    const at = lineWidthOf(planOf(outline, length).rails);
    const out = new Float64Array(3);
    return (x) => (at(x, out), out[0]!);
  },
};
