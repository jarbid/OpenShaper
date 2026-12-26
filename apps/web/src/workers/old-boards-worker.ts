// SPDX-License-Identifier: GPL-3.0-or-later
/** An older board's file off the page's thread: one file in, one board or refusal out (`../curves/old-files.ts`). */
import { openOldBoard } from './old-boards';

addEventListener('message', ({ data }: MessageEvent<File>) => {
  void openOldBoard(data).then((read) => postMessage(read));
});
