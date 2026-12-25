// SPDX-License-Identifier: GPL-3.0-or-later
/** The share video of a board of the kernel: its renderer at the two mesh densities, for `reel-video.ts`. */
import type { BezierBoard } from '@openshaper/kernel';
import { createReelRenderer } from '@openshaper/render3d';
import { encodeReel, reelStill, type EncodeReelOptions, type OpenReel } from './reel-video';

export { reelEncoderSupport, type ReelSupport } from './reel-video';

const isCoarsePointer = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/**
 * Mesh density (cm per face). The preview matches the live view's own density, so its mesh is
 * already cached and the preview is near-instant. The export is finer, except on touch
 * devices, where meshing at 0.5 cm is the slowest step.
 */
const PREVIEW_FACE_SIZE = 0.9;
const exportFaceSize = (): number => (isCoarsePointer() ? 0.8 : 0.5);

const ofBoard =
  (board: BezierBoard, finColor: string | undefined, targetFaceSize: number): OpenReel =>
  (frame) =>
    createReelRenderer({ ...frame, board, finColor, targetFaceSize });

export const renderReelStill = (
  board: BezierBoard,
  finColor: string | undefined,
): Promise<HTMLCanvasElement> => reelStill(ofBoard(board, finColor, PREVIEW_FACE_SIZE));

export interface ExportReelOptions extends EncodeReelOptions {
  /** The board to show, already carrying the fin setup the user chose. */
  board: BezierBoard;
  finColor?: string;
}

export const exportReel = ({ board, finColor, ...opts }: ExportReelOptions): Promise<Blob> =>
  encodeReel(ofBoard(board, finColor, exportFaceSize()), opts);
