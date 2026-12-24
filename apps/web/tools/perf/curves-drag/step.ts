// SPDX-License-Identifier: GPL-3.0-or-later
/** A step of a drag is the app's own (`src/workers/nurbs-curves.ts`); this adds a yardstick to time it against. */
import { createDraw } from '../../../src/workers/nurbs-curves';

export const draw = createDraw();
export { buffersOf } from '../../../src/workers/nurbs-curves';
export type { CurvesDrawn, CurvesStep } from '../../../src/workers/nurbs-curves';

/** A fixed piece of work, about 10 ms of it, and how long it took: how fast and how even the thread it runs on is. */
export function spin(): number {
  const t = performance.now();
  let x = 0;
  for (let i = 0; i < 2e6; i++) x = (x * 31 + i) % 1000003;
  return performance.now() - t + (x < 0 ? 1 : 0);
}
