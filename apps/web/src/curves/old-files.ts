// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Boards of the older editor and of other programs, as boards of the new engine (docs/design/old-boards.md). They are read
 * and converted in a worker of their own, which is loaded with the first of them: no other part of the new screen knows
 * the older engine.
 */
import type { ConversionReport } from '@openshaper/board2/convert/report';
import type { CurvesBoard } from '@openshaper/board2/core';

export interface ConvertedBoard {
  /** The name written in the file; blank where there is none. */
  readonly name: string;
  readonly board: CurvesBoard;
  readonly report: ConversionReport;
}

export type OldFileRead =
  | ({ readonly ok: true } & ConvertedBoard)
  | { readonly ok: false; readonly why: string };

const NOT_LOADED =
  'The part that reads boards of the older editor and of other programs did not load. Reload the page and try again.';

export async function readOldFile(file: File): Promise<OldFileRead> {
  let worker: Worker | undefined;
  try {
    return await new Promise<OldFileRead>((resolve, reject) => {
      worker = new Worker(new URL('../workers/old-boards-worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = ({ data }: MessageEvent<OldFileRead>) => resolve(data);
      worker.onerror = reject;
      worker.postMessage(file);
    });
  } catch {
    return { ok: false, why: NOT_LOADED };
  } finally {
    worker?.terminate();
  }
}
