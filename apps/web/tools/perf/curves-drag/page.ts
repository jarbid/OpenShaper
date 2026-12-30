// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The page ../curves-drag.mjs drives: a pointer that moves once a frame drags one thing of a board, the worker
 * draws what it can, and a board that a newer one overtakes is never drawn.
 */
import type { CurvePoints, CurvesBoard } from '@openshaper/board2/core';
import { widened } from '../../../src/curves/timed-drag';
import { draw, spin } from './step';
import type { CurvesDrawn, CurvesStep } from './step';

const moved = (points: CurvePoints, i: number, by: number): CurvePoints =>
  points.map((p, k) => (k === i ? [p[0], p[1] + by] : p));
const middle = (points: CurvePoints): number => points.length >> 1;

/** What is dragged, `t` from 0 to 1. */
const EDITS: Record<string, (b: CurvesBoard, t: number) => CurvesBoard> = {
  'the deck line': (b, t) => ({ ...b, deck: moved(b.deck, middle(b.deck), 1.5 * t) }),
  'the lift of the tail': (b, t) => ({
    ...b,
    rocker: moved(b.rocker, 0, 2 * t),
    deck: moved(b.deck, 0, 2 * t),
  }),
  'a line beside the centre': (b, t) => ({
    ...b,
    deckLines: b.deckLines.map((q, i) =>
      i === 1 ? { ...q, points: moved(q.points, middle(q.points), 0.13 * t) } : q,
    ),
  }),
  'the rail’s width': (b, t) => ({
    ...b,
    rail: { ...b.rail, band: moved(b.rail.band, middle(b.rail.band), 1.5 * t) },
  }),
  'the end of a hard edge': (b, t) => ({
    ...b,
    edges: b.edges.map((e) => {
      const by = (25 * t) / b.length;
      return { ...e, places: [0, 0, e.places[2] + by, e.places[3] + by] as const };
    }),
  }),
  'the outline': (b, t) => widened(b, 2 * t),
  'the depth of the channels': (b, t) => ({
    ...b,
    contours: b.contours?.map((c) =>
      c.kind === 'channels' ? { ...c, depth: c.depth.map(([x, z]) => [x, z - 0.2 * t]) } : c,
    ),
  }),
};

/** These are made with the board cut across on screen, which each step then cuts too: here in the middle. */
const ON_A_CUT: ReadonlySet<string> = new Set([
  'a line beside the centre',
  'the rail’s width',
  'the end of a hard edge',
]);

export interface Drag {
  readonly board: CurvesBoard;
  readonly edit: string;
  readonly moves: number;
  /** `page` runs the engine on the page's own thread, which is the one a browser's slow-down reaches. */
  readonly where: 'worker' | 'page';
}

export interface DragReport {
  /** For each board drawn: from the pointer's move to its triangles on the page, and the worker's share, ms. */
  readonly shown: readonly {
    readonly age: number;
    readonly solve: number;
    readonly mesh: number;
  }[];
  readonly triangles: number;
  readonly lasted: number;
  /** From letting go to the finished board, ms. */
  readonly settled: number;
  readonly refused: readonly string[];
}

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const ask = <T>(message: unknown): Promise<T> =>
  new Promise((resolve) => {
    worker.addEventListener('message', ({ data }: MessageEvent<T>) => resolve(data), {
      once: true,
    });
    worker.postMessage(message);
  });
const frame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve));

async function drag({ board, edit, moves, where }: Drag): Promise<DragReport> {
  const change = EDITS[edit]!;
  const cut = ON_A_CUT.has(edit) ? { cut: 0.5 } : {};
  const step = async (s: CurvesStep): Promise<CurvesDrawn> =>
    where === 'page' ? draw({ ...s, ...cut }) : ask<CurvesDrawn>({ ...s, ...cut });
  await step({ board, done: true });
  const shown: { age: number; solve: number; mesh: number }[] = [];
  const refused: string[] = [];
  let triangles = 0;
  let newest: { readonly board: CurvesBoard; readonly at: number } | null = null;
  let busy: Promise<void> | null = null;
  const serve = async (): Promise<void> => {
    while (newest !== null) {
      const { board, at } = newest;
      newest = null;
      const d = await step({ board, done: false });
      if (d.mesh) triangles = d.mesh.indices.length / 3;
      else refused.push(d.refused!);
      shown.push({ age: performance.now() - at, solve: d.solveMs, mesh: d.meshMs });
    }
    busy = null;
  };
  const t0 = performance.now();
  for (let i = 1; i <= moves; i++) {
    await frame();
    newest = { board: change(board, i / moves), at: performance.now() };
    busy ??= serve();
  }
  await busy;
  const lasted = performance.now() - t0;
  const t1 = performance.now();
  const end = await step({ board: change(board, 1), done: true });
  if (end.refused !== null) refused.push(end.refused);
  return { shown, triangles, lasted, settled: performance.now() - t1, refused };
}

declare global {
  interface Window {
    curvesDrag: {
      readonly edits: readonly string[];
      readonly drag: (d: Drag) => Promise<DragReport>;
      /** The fixed piece of work once a frame, ms each. */
      readonly spin: (times: number, where: Drag['where']) => Promise<number[]>;
    };
  }
}
window.curvesDrag = {
  edits: Object.keys(EDITS),
  drag,
  spin: async (times, where) => {
    const out: number[] = [];
    for (let i = 0; i < times; i++) {
      await frame();
      out.push(where === 'page' ? spin() : await ask<number>('spin'));
    }
    return out;
  },
};
