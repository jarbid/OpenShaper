// SPDX-License-Identifier: GPL-3.0-or-later
/** A file of a board off the page's thread: one job in, one file or refusal out. And what a dialog shows of it. */
import { lookAtBands, makeExport, type ExportJob, type LookJob } from './nurbs-curves-export';

addEventListener('message', ({ data }: MessageEvent<ExportJob | LookJob>) => {
  postMessage(data.kind === 'bands-look' ? lookAtBands(data) : makeExport(data));
});
