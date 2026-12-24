// SPDX-License-Identifier: GPL-3.0-or-later
/** A file of a board off the page's thread: one job in, one file or refusal out. */
import { makeExport, type ExportJob } from './nurbs-curves-export';

addEventListener('message', ({ data }: MessageEvent<ExportJob>) => {
  postMessage(makeExport(data));
});
