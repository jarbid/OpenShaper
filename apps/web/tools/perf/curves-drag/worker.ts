// SPDX-License-Identifier: GPL-3.0-or-later
import { buffersOf, draw, spin } from './step';
import type { CurvesStep } from './step';

addEventListener('message', ({ data }: MessageEvent<CurvesStep | 'spin'>) => {
  if (data === 'spin') return postMessage(spin());
  const out = draw(data);
  postMessage(out, { transfer: buffersOf(out) });
});
