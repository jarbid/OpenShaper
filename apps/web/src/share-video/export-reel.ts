// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Render the rolling board and encode it to a silent H.264 MP4, entirely in the browser:
 * WebCodecs `VideoEncoder` for the frames, `mp4-muxer` for the container.
 *
 * Frames are produced and encoded one at a time and the encoder's queue is bounded, so
 * memory stays flat however long the clip is, and the page keeps painting (the UI never
 * blocks — progress and Cancel stay live). Cancelling closes the renderer and encoder.
 */
import type { BezierBoard } from '@openshaper/kernel';
import { createReelRenderer } from '@openshaper/render3d';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { REEL, REEL_FRAMES, reelAngle, type ReelSpecRow } from './reel-content';
import { isTauri } from '../share-url';
import { drawReelBackground, loadReelFonts } from './reel-draw';

/** H.264 High profile, level 4.0 — the lowest level that admits 1080×1920 at 30 fps. */
const CODEC = 'avc1.640028';
const BITRATE = 8_000_000;
const KEYFRAME_EVERY = REEL.fps * 2;
/** Frames waiting in the encoder before we pause to let it drain. */
const MAX_QUEUE = 6;

export type ReelSupport = { ok: true } | { ok: false; reason: string };

/** Whether this browser can encode the reel, and a plain-language reason when it cannot. */
export async function reelEncoderSupport(): Promise<ReelSupport> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return {
      ok: false,
      reason: isTauri()
        ? 'The desktop app’s built-in browser cannot encode video. Open OpenShaper in Chrome, Edge or Safari to make a share video.'
        : 'This browser cannot encode video (no WebCodecs). Try a current Chrome, Edge or Safari.',
    };
  }
  try {
    const s = await VideoEncoder.isConfigSupported(encoderConfig());
    if (!s.supported) {
      return {
        ok: false,
        reason:
          'This browser has no H.264 video encoder for 1080×1920. Try Chrome, Edge or Safari.',
      };
    }
  } catch {
    return { ok: false, reason: 'Could not check this browser’s video encoder.' };
  }
  return { ok: true };
}

function encoderConfig(): VideoEncoderConfig {
  return {
    codec: CODEC,
    width: REEL.width,
    height: REEL.height,
    bitrate: BITRATE,
    framerate: REEL.fps,
    latencyMode: 'quality',
    avc: { format: 'avc' },
  };
}

const createBoardRenderer = (board: BezierBoard, finColor: string | undefined) =>
  createReelRenderer({
    board,
    width: REEL.width,
    height: REEL.height,
    boardPx: REEL.board.boardPx,
    centre: { x: REEL.board.centreX, y: (REEL.safe.top + REEL.safe.bottom) / 2 },
    finColor,
  });

/**
 * One frame of just the board (transparent elsewhere), for the dialog's preview. Kept apart
 * from the text layer so editing the name redraws text only, not the 3D scene.
 */
export async function renderReelStill(
  board: BezierBoard,
  finColor: string | undefined,
): Promise<HTMLCanvasElement> {
  const renderer = await createBoardRenderer(board, finColor);
  try {
    renderer.renderFrame(0.6);
    const out = document.createElement('canvas');
    out.width = REEL.width;
    out.height = REEL.height;
    out.getContext('2d')!.drawImage(renderer.canvas, 0, 0);
    return out;
  } finally {
    await renderer.dispose();
  }
}

export interface ExportReelOptions {
  /** The board to show, already carrying the fin setup the user chose. */
  board: BezierBoard;
  name: string;
  rows: readonly ReelSpecRow[];
  finColor?: string;
  /** Frames to render; defaults to the full 12 s reel. One full turn always fits it. */
  frames?: number;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

const nextTask = () => new Promise<void>((r) => setTimeout(r, 0));

/** Resolves with the MP4, or rejects with an `AbortError` if `signal` fires. */
export async function exportReel(opts: ExportReelOptions): Promise<Blob> {
  const { board, name, rows, finColor, frames = REEL_FRAMES, onProgress, signal } = opts;
  const aborted = () => {
    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
  };

  await loadReelFonts();
  aborted();

  // The static layer, drawn once.
  const layer = document.createElement('canvas');
  layer.width = REEL.width;
  layer.height = REEL.height;
  const layerCtx = layer.getContext('2d')!;
  drawReelBackground(layerCtx, name, rows);

  const renderer = await createBoardRenderer(board, finColor);

  const frame = document.createElement('canvas');
  frame.width = REEL.width;
  frame.height = REEL.height;
  const ctx = frame.getContext('2d')!;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: REEL.width, height: REEL.height, frameRate: REEL.fps },
    fastStart: 'in-memory',
  });
  let encodeError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encodeError = e;
    },
  });
  encoder.configure(encoderConfig());

  try {
    for (let i = 0; i < frames; i++) {
      aborted();
      if (encodeError) throw encodeError;
      renderer.renderFrame(reelAngle(i, frames));
      ctx.drawImage(layer, 0, 0);
      ctx.drawImage(renderer.canvas, 0, 0);
      const vf = new VideoFrame(frame, {
        timestamp: Math.round((i * 1_000_000) / REEL.fps),
        duration: Math.round(1_000_000 / REEL.fps),
      });
      encoder.encode(vf, { keyFrame: i % KEYFRAME_EVERY === 0 });
      vf.close();
      while (encoder.encodeQueueSize > MAX_QUEUE) {
        await nextTask();
        aborted();
      }
      onProgress?.((i + 1) / frames);
      // Let the page paint progress and handle Cancel between frames.
      await nextTask();
    }
    await encoder.flush();
    if (encodeError) throw encodeError;
    muxer.finalize();
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    await renderer.dispose();
  }
}
