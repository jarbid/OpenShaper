// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The page's end of the new engine's worker. It has one board at a time to draw; of the boards that come in meanwhile
 * only the newest is drawn next, so a drag never queues up behind the hand.
 */
import type { CurvesDrawn, CurvesStep } from '../workers/nurbs-curves';

/** What a worker looks like from here; a test gives its own. */
export interface CurvesWorker {
  post(step: CurvesStep): void;
  close(): void;
}

export interface CurvesWorkerHandlers {
  onDrawn(drawn: CurvesDrawn): void;
  onFailed(message: string): void;
}

export type SpawnCurvesWorker = (handlers: CurvesWorkerHandlers) => CurvesWorker;

export const spawnCurvesWorker: SpawnCurvesWorker = ({ onDrawn, onFailed }) => {
  const worker = new Worker(new URL('../workers/nurbs-curves-worker.ts', import.meta.url), {
    type: 'module',
  });
  worker.onmessage = (e: MessageEvent<CurvesDrawn>) => onDrawn(e.data);
  worker.onerror = (e) => {
    e.preventDefault();
    onFailed(e.message || 'The new engine did not load.');
  };
  return { post: (step) => worker.postMessage(step), close: () => worker.terminate() };
};

export interface CurvesAnswer extends CurvesDrawn {
  readonly step: CurvesStep;
  /** When the board came in, on `performance.now`'s clock. */
  readonly since: number;
}

export interface CurvesDrawer {
  draw(step: CurvesStep): void;
  close(): void;
}

export function createCurvesDrawer(
  spawn: SpawnCurvesWorker,
  onAnswer: (answer: CurvesAnswer) => void,
  onFailed: (message: string) => void,
): CurvesDrawer {
  interface Asked {
    readonly step: CurvesStep;
    readonly since: number;
  }
  let drawing: Asked | null = null;
  let next: Asked | null = null;
  const start = (): void => {
    if (drawing || !next) return;
    [drawing, next] = [next, null];
    worker.post(drawing.step);
  };
  const worker = spawn({
    onDrawn: (drawn) => {
      const asked = drawing;
      drawing = null;
      start();
      if (asked) onAnswer({ ...drawn, ...asked });
    },
    onFailed,
  });
  return {
    draw: (step) => {
      next = { step, since: performance.now() };
      start();
    },
    close: () => worker.close(),
  };
}
