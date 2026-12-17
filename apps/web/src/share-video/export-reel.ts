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
import {
  REEL,
  REEL_FRAMES,
  REEL_PREVIEW_SCALE,
  REEL_SETTLED_AT,
  reelAngle,
  type ReelSpecRow,
} from './reel-content';
import { isTauri } from '../share-url';
import { drawReelBackground, drawReelText, loadReelFonts, planReelText } from './reel-draw';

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

const isCoarsePointer = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/**
 * Mesh density (cm per face). The preview matches the live view's own density, so its mesh is
 * already cached and the preview is near-instant. The export is finer, except on touch
 * devices, where meshing at 0.5 cm is the slowest step.
 */
const PREVIEW_FACE_SIZE = 0.9;
const exportFaceSize = (): number => (isCoarsePointer() ? 0.8 : 0.5);

const createBoardRenderer = (
  board: BezierBoard,
  finColor: string | undefined,
  scale: number,
  targetFaceSize: number,
) =>
  createReelRenderer({
    board,
    width: Math.round(REEL.width * scale),
    height: Math.round(REEL.height * scale),
    boardPx: REEL.board.boardPx * scale,
    centre: { x: REEL.board.centreX * scale, y: REEL.board.centreY * scale },
    finColor,
    targetFaceSize,
  });

/**
 * One frame of just the board (transparent elsewhere), for the dialog's preview, at
 * `REEL_PREVIEW_SCALE` of the real size. Kept apart from the text layer so editing the name
 * redraws text only, not the 3D scene.
 */
export async function renderReelStill(
  board: BezierBoard,
  finColor: string | undefined,
): Promise<HTMLCanvasElement> {
  const renderer = await createBoardRenderer(
    board,
    finColor,
    REEL_PREVIEW_SCALE,
    PREVIEW_FACE_SIZE,
  );
  try {
    renderer.renderFrame(0.6);
    const out = document.createElement('canvas');
    out.width = renderer.canvas.width;
    out.height = renderer.canvas.height;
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
  /** `preparing` covers fonts, meshing and the first frame — the part with no progress to show. */
  onStage?: (stage: 'preparing' | 'rendering' | 'finishing') => void;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

const nextTask = () => new Promise<void>((r) => setTimeout(r, 0));

/** Resolves with the MP4, or rejects with an `AbortError` if `signal` fires. */
export async function exportReel(opts: ExportReelOptions): Promise<Blob> {
  const { board, name, rows, finColor, frames = REEL_FRAMES, onStage, onProgress, signal } = opts;
  const aborted = () => {
    if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
  };

  onStage?.('preparing');
  await loadReelFonts();
  aborted();

  // Two cached layers: the background alone (the text is still staggering in), and the
  // background with the settled text, which is every frame from the end of the intro on.
  const makeCanvas = () => {
    const c = document.createElement('canvas');
    c.width = REEL.width;
    c.height = REEL.height;
    return c;
  };
  const background = makeCanvas();
  drawReelBackground(background.getContext('2d')!);
  const settled = makeCanvas();
  const settledCtx = settled.getContext('2d')!;
  settledCtx.drawImage(background, 0, 0);
  const plan = planReelText(settledCtx, name, rows);
  drawReelText(settledCtx, plan, REEL_SETTLED_AT);

  const renderer = await createBoardRenderer(board, finColor, 1, exportFaceSize());
  aborted();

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
    onStage?.('rendering');
    for (let i = 0; i < frames; i++) {
      aborted();
      if (encodeError) throw encodeError;
      renderer.renderFrame(reelAngle(i, frames));
      const t = i / REEL.fps;
      if (t >= REEL_SETTLED_AT) {
        ctx.drawImage(settled, 0, 0);
      } else {
        ctx.drawImage(background, 0, 0);
        drawReelText(ctx, plan, t);
      }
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
    onStage?.('finishing');
    await encoder.flush();
    if (encodeError) throw encodeError;
    muxer.finalize();
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    if (encoder.state !== 'closed') encoder.close();
    await renderer.dispose();
  }
}
