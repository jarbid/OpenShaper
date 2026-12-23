// SPDX-License-Identifier: GPL-3.0-or-later
/** The new engine off the page's thread: one step in, one answer out, in order (`../curves/drawer.ts` posts one at a time). */
import { buffersOf, draw } from './nurbs-curves';
import type { CurvesStep } from './nurbs-curves';

addEventListener('message', ({ data }: MessageEvent<CurvesStep>) => {
  const out = draw(data);
  postMessage(out, { transfer: buffersOf(out) });
});
