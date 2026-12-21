// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The NURBS viewer's state machine (docs/design/m1-model.md §3): which
 * board is converted, when, and what the 3D view may show of it. Plain TypeScript with
 * an injectable client, clock and timers, so the protocol (supersession, ladder reuse)
 * is testable without React or a worker.
 *
 * ## Rules
 *
 * - **Every edit converts at once.** The section model converts, builds and meshes in
 *   milliseconds, so there is no quiet period and no "not while dragging" gate: a change
 *   to the board's hull (outline, rocker curves, cross-sections: `sameHull`) starts a
 *   job immediately. A fin edit leaves the hull alone and costs nothing.
 * - **Newest wins.** A job is never awaited: a hull change while one runs replaces it
 *   (the client drops the stale answer). The surface on screen is the last answer, so a
 *   drag never falls back to the classic mesh between answers.
 * - **Settle.** While the store is mid-gesture (`editing`) a job reuses the last mesh's
 *   ladders (cheap) and leaves out curvature unless an exact mode shows it. When the
 *   gesture ends one more job runs: fresh ladders, curvature included.
 * - **Refusals.** A board the converter refuses leaves no model: the classic mesh is
 *   shown and the reasons are in {@link ViewerState.issues}. A refusal of an edit made
 *   mid-gesture (a drag that passes through a state the model cannot hold) keeps the last
 *   good model, marked {@link ViewerState.stale}, so the 3D view does not flash back to the
 *   classic mesh; the settled board decides.
 * - **The clean surface** (`engine: 'clean'`, docs/design/live-engine-plan.md) takes about a second, so it is
 *   built when an edit settles, not on every move: while the board is dragged the last one stays, marked
 *   {@link ViewerState.behind}. It is never mixed with another engine's: switching to it drops the model on
 *   screen, and a board it refuses keeps this board's last good clean surface (stale) or shows none.
 * - **Documents.** Every model carries the document generation it was made from
 *   ({@link ViewerInput.generation}, the store's `loadCount`). After another file is
 *   opened the old model is not the new board's, and the view stops drawing it (it falls
 *   back to `hull` tracking, which only shows a surface that fits the hull on screen)
 *   until the new answer arrives.
 * - **Test boards.** With a test board chosen the viewer ignores the classic board and
 *   shows board2's test board (a standalone surface).
 * - **Documents.** With the section store (docs/design/m2-editor.md §4) the input carries the
 *   store's `BoardDoc`, and a job is a `doc` job: no converter in the loop. `board` is then the
 *   document's classic projection (the 3D view places fins and guides by it) and a change to
 *   the hull is a change to the document's lines, stations, features or tail (`sameDocHull`).
 * - **Probes.** The input names station coordinates (the selected station, the scrub position) whose
 *   as-built sections the section pane draws as ghosts. A `doc` job carries them, so they follow every
 *   edit. When only the probes change (the pointer moves over the outline) and no job is running, a
 *   probe job asks for them alone: no mesh, so the 3D view uploads nothing for a hover. A change that
 *   arrives while a job runs waits for its answer.
 * - **Read-only.** Nothing here writes to the board or the store.
 */
import type { BoardDoc, RailsBoard } from '@openshaper/board2';
import { sameHull } from '@openshaper/render3d';
import type { BezierBoard } from '@openshaper/kernel';
import { SupersededError, type NurbsClient } from './nurbs-client';
import { sameRailsHull } from './rails-hull';
import type {
  JobOptions,
  NurbsEngine,
  NurbsIssue,
  NurbsMeshData,
  NurbsSummary,
  NurbsTimings,
  SectionProbe,
  TestBoardName,
} from './workers/nurbs-protocol';

/** A job still running after this long shows as busy in the status line (ms). */
export const BUSY_AFTER_MS = 250;

/** Whether two documents have the same hull: the same lines, stations, features, tail and settings. */
export const sameDocHull = (a: BoardDoc | RailsBoard, b: BoardDoc | RailsBoard): boolean =>
  a === b ||
  (a.model === 'rails' || b.model === 'rails'
    ? a.model === 'rails' && b.model === 'rails' && sameRailsHull(a, b)
    : sameSectionsHull(a, b));

const sameSectionsHull = (a: BoardDoc, b: BoardDoc): boolean =>
  a.outline === b.outline &&
  a.rocker === b.rocker &&
  a.deck === b.deck &&
  a.stations === b.stations &&
  a.features === b.features &&
  a.tail === b.tail &&
  a.symmetry === b.symmetry &&
  a.build === b.build;

/** The surface on screen. */
export interface NurbsModel {
  /** The classic board it was converted from (a document's projection); null for a test board. */
  readonly board: BezierBoard | null;
  /** The document generation it was made from ({@link ViewerInput.generation}). */
  readonly generation: number;
  /** The test board it shows, when it is one. */
  readonly testBoard: TestBoardName | null;
  readonly issues: readonly NurbsIssue[];
  readonly summary: NurbsSummary;
  /** The worker's timings of the job that made it. */
  readonly timings: NurbsTimings;
  /** Request to answer on this thread (clone, compute, transfer), ms. */
  readonly roundTripMs: number;
  /** Jobs completed so far (the browser measurement counts updates with it). */
  readonly sequence: number;
  readonly mesh: NurbsMeshData;
}

export type ViewerPhase = 'idle' | 'converting' | 'ready' | 'failed';

/** The as-built sections of the latest answer, by the station coordinate they were asked at. */
export interface ViewerProbes {
  readonly items: readonly SectionProbe[];
  /** The document generation ({@link ViewerInput.generation}) the sections were asked for. */
  readonly generation: number;
  /** They are the sections of a rails board (a rails store's slices), not of a section document. */
  readonly rails: boolean;
}

export interface ViewerJob {
  /** `now()` when it started, for the elapsed-time readout. */
  readonly startedAt: number;
}

/**
 * What the view needs and no more: the board itself is deliberately not published, so
 * the layer does not re-render on every drag move.
 */
export interface ViewerState {
  readonly phase: ViewerPhase;
  /** A job that has run for more than {@link BUSY_AFTER_MS}. */
  readonly job: ViewerJob | null;
  /** The latest surface; kept while the next one is computed. */
  readonly model: NurbsModel | null;
  /** Why the board was refused. */
  readonly error: string | null;
  /** The issues of the latest conversion (or of its refusal). */
  readonly issues: readonly NurbsIssue[];
  /** The latest board was refused mid-edit: `model` is the last good surface, not this board's. */
  readonly stale: boolean;
  /**
   * `model` is the board before the edit in hand ('clean' only): the edit is still being made (`'waiting'`:
   * its surface is built when it settles), or its surface is being built.
   */
  readonly behind: false | 'waiting' | 'building';
  /** The document generation of the board now in the store; a model of another generation is another file's. */
  readonly generation: number;
  /** The as-built sections last asked for (a document only); null before the first answer. */
  readonly probes: ViewerProbes | null;
}

export const VIEWER_IDLE: ViewerState = {
  phase: 'idle',
  job: null,
  model: null,
  error: null,
  issues: [],
  stale: false,
  behind: false,
  generation: 0,
  probes: null,
};

export interface ViewerInput {
  readonly enabled: boolean;
  /** The classic board shown: the classic store's, or the projection of {@link doc}. */
  readonly board: BezierBoard | null;
  /** The section or rails store's document; null when the classic store is shown. */
  readonly doc: BoardDoc | RailsBoard | null;
  /** The classic board "Deviation from classic" measures a document against. */
  readonly reference: BezierBoard | null;
  /** The store's `loadCount`: changes when another document replaces the board. */
  readonly generation: number;
  /** The store is mid-gesture (a drag). */
  readonly editing: boolean;
  /** An exact curvature mode is shown: curvature is wanted on every update. */
  readonly wantCurvature: boolean;
  /** "Deviation from classic" is shown. */
  readonly wantDeviation: boolean;
  /** Show this test board instead of the classic board. */
  readonly testBoard: TestBoardName | null;
  /** Station coordinates (cm) whose as-built sections are wanted (a document only). */
  readonly probes: readonly number[];
  /** The engine that builds the surface; 'sections' when absent. */
  readonly engine?: NurbsEngine;
}

export const VIEWER_INPUT_OFF: ViewerInput = {
  enabled: false,
  board: null,
  doc: null,
  reference: null,
  generation: 0,
  editing: false,
  wantCurvature: false,
  wantDeviation: false,
  testBoard: null,
  probes: [],
};

export interface ViewerDeps {
  readonly client: NurbsClient;
  readonly now?: () => number;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}

export interface NurbsViewer {
  getState(): ViewerState;
  subscribe(listener: () => void): () => void;
  setInput(input: ViewerInput): void;
  /**
   * The view that feeds this viewer went away (the 3D pane unmounted): nothing to do
   * for a viewer with no timers of its own beyond the busy indicator, which it drops.
   */
  pause(): void;
  /**
   * The engine was turned off: cancel the job in flight, drop the model, the worker
   * and the listeners.
   */
  dispose(): void;
}

/** What the last job was asked for, to tell a repeated input from a new one. */
interface Requested {
  readonly board: BezierBoard | null;
  readonly doc: BoardDoc | RailsBoard | null;
  readonly testBoard: TestBoardName | null;
  readonly generation: number;
  readonly curvature: boolean;
  readonly deviation: boolean;
  readonly editing: boolean;
  /** A lone change's first frame: made with the last ladders, no curvature; fresh ones follow when input is quiet. */
  readonly quick: boolean;
  readonly engine: NurbsEngine;
}

/** How long the input is quiet before a lone change gets its fresh ladders and curvature (ms). */
export const SETTLE_AFTER_MS = 300;

export function createNurbsViewer(deps: ViewerDeps): NurbsViewer {
  const { client } = deps;
  const now = deps.now ?? (() => Date.now());
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));

  let state: ViewerState = VIEWER_IDLE;
  const listeners = new Set<() => void>();
  let input: ViewerInput = VIEWER_INPUT_OFF;
  let requested: Requested | null = null;
  // The job whose answer counts; a newer one replaces it.
  let running: object | null = null;
  let busyTimer: unknown = null;
  let settleTimer: unknown = null;
  let sequence = 0;
  // The probes the newest request (a job or a probe job) was made with, and the probe job whose answer counts.
  let requestedProbes: readonly number[] = [];
  let probing: object | null = null;

  const set = (patch: Partial<ViewerState>): void => {
    const next = { ...state, ...patch };
    const same = (Object.keys(next) as (keyof ViewerState)[]).every((k) => next[k] === state[k]);
    if (same) return;
    state = next;
    for (const l of [...listeners]) l();
  };

  const clearBusy = (): void => {
    if (busyTimer !== null) {
      clearTimer(busyTimer);
      busyTimer = null;
    }
  };

  const clearSettle = (): void => {
    if (settleTimer !== null) {
      clearTimer(settleTimer);
      settleTimer = null;
    }
  };

  /**
   * Whether the input asks for something the last job did not deliver. `waiting`: the last job was a
   * lone change's first frame and the input has not been quiet long enough for the settled one.
   */
  const needsJob = (
    i: ViewerInput,
    curvature: boolean,
    deviation: boolean,
    waiting: boolean,
  ): boolean => {
    const r = requested;
    if (!r) return true;
    if (i.testBoard !== null) return r.testBoard !== i.testBoard || (curvature && !r.curvature);
    if (r.testBoard !== null || !r.board || !i.board) return true;
    if (r.generation !== i.generation) return true;
    if (r.engine !== (i.engine ?? 'sections')) return true;
    if ((r.doc === null) !== (i.doc === null)) return true;
    if (r.doc !== null && i.doc !== null) {
      if (!sameDocHull(r.doc, i.doc)) return true;
    } else if (!sameHull(r.board, i.board)) {
      return true;
    }
    // The edit settled on the same hull: derive fresh ladders and add curvature.
    if (r.editing && !i.editing) return true;
    if (r.quick && !i.editing && !waiting) return true;
    return (curvature && !r.curvature) || (deviation && !r.deviation);
  };

  const start = (i: ViewerInput, options: JobOptions, quick: boolean): void => {
    const me = {};
    clearSettle();
    running = me;
    probing = null;
    requestedProbes = i.doc ? i.probes : [];
    requested = {
      board: i.testBoard ? null : i.board,
      doc: i.testBoard ? null : i.doc,
      testBoard: i.testBoard,
      generation: i.generation,
      curvature: options.curvature,
      deviation: options.deviation,
      editing: i.editing,
      quick,
      engine: i.engine ?? 'sections',
    };
    const t0 = now();
    clearBusy();
    busyTimer = setTimer(() => {
      busyTimer = null;
      if (running === me) set({ job: { startedAt: t0 } });
    }, BUSY_AFTER_MS);
    const clean = i.engine === 'clean';
    // The clean surface replaces the others: none of theirs is shown while it is built.
    if (clean && state.model && state.model.summary.engine !== 'clean') {
      set({ model: null, probes: null });
    }
    // First surface: say so; afterwards the previous model stays until the next arrives.
    if (!state.model) set({ phase: 'converting', ...(clean ? { error: null, issues: [] } : {}) });
    else if (clean) set({ behind: 'building' });
    const board = i.board!;
    const testBoard = i.testBoard;
    const generation = i.generation;
    const editing = i.editing;
    // A refusal of an edit made mid-gesture keeps the last good surface of this document.
    const refused = (error: string | null, issues: readonly NurbsIssue[]): void => {
      const keep =
        (editing || clean) && state.model !== null && state.model.generation === generation;
      set({
        phase: 'failed',
        job: null,
        model: keep ? state.model : null,
        stale: keep,
        behind: false,
        error,
        issues,
      });
    };
    const doc = i.doc;
    const job = testBoard
      ? client.test(testBoard, options)
      : doc
        ? client.doc(doc, options.deviation ? i.reference : null, options, undefined, i.probes)
        : client.classic(board, options);
    job
      .then((answer) => {
        if (running !== me) return;
        running = null;
        clearBusy();
        if (answer.ok) {
          set({
            phase: 'ready',
            job: null,
            model: {
              board: testBoard ? null : board,
              generation,
              testBoard,
              issues: answer.issues,
              summary: answer.summary,
              timings: answer.timings,
              roundTripMs: now() - t0,
              sequence: ++sequence,
              mesh: answer.mesh,
            },
            error: null,
            issues: answer.issues,
            stale: false,
            behind: false,
            ...(doc
              ? { probes: { items: answer.probes, generation, rails: doc.model === 'rails' } }
              : {}),
          });
          // probes asked for while this job ran
          reconcile();
        } else {
          refused(answer.error, answer.issues);
        }
      })
      .catch((err: unknown) => {
        if (err instanceof SupersededError || running !== me) return;
        running = null;
        clearBusy();
        refused(err instanceof Error ? err.message : String(err), []);
      });
  };

  /** The section probes alone: no mesh, only when no job is running (it would be superseded). */
  const startProbes = (i: ViewerInput): void => {
    const doc = i.doc!;
    const me = {};
    probing = me;
    requestedProbes = i.probes;
    client
      .probe(doc, i.probes, i.engine)
      .then((answer) => {
        if (probing !== me) return;
        probing = null;
        if (answer.ok) {
          set({
            probes: {
              items: answer.probes,
              generation: i.generation,
              rails: doc.model === 'rails',
            },
          });
        }
      })
      .catch((err: unknown) => {
        if (err instanceof SupersededError || probing !== me) return;
        probing = null;
      });
  };

  const sameProbes = (a: readonly number[], b: readonly number[]): boolean =>
    a.length === b.length && a.every((x, k) => x === b[k]);

  function reconcile(settleNow = false): void {
    const i = input;
    if (!i.enabled || (!i.board && !i.testBoard)) {
      clearBusy();
      clearSettle();
      running = null;
      probing = null;
      requested = null;
      requestedProbes = [];
      client.cancel();
      set(VIEWER_IDLE);
      return;
    }
    set({ generation: i.generation });
    // A lone change of a document that has a model is a drag's frame (the last ladders, no curvature);
    // the settled job, with fresh ladders and curvature, follows once the input has been quiet.
    const clean = i.engine === 'clean';
    const quickable =
      !clean &&
      !i.editing &&
      !requested?.editing && // the end of a drag settles at once
      i.testBoard === null &&
      i.doc !== null &&
      state.model?.board != null &&
      state.model.generation === i.generation;
    const waiting = !!requested?.quick && !i.editing && !settleNow;
    // Curvature when an exact mode shows it, and on every settled board.
    const curvature = i.wantCurvature || (!i.editing && !waiting);
    const deviation =
      i.engine !== 'clean' &&
      i.wantDeviation &&
      i.testBoard === null &&
      (i.doc === null || !!i.reference);
    const wanted = needsJob(i, curvature, deviation, waiting);
    // The clean surface waits for the edit to settle; so do its sections, which need it built.
    if (
      clean &&
      wanted &&
      i.editing &&
      requested?.engine === 'clean' &&
      requested.generation === i.generation
    ) {
      set({ behind: state.model !== null && 'waiting' });
      return;
    }
    if (!wanted) {
      // an edit taken back before it settled leaves the surface the board's own
      if (clean && running === null) set({ behind: false });
      if (waiting && running === null && settleTimer === null) {
        settleTimer = setTimer(() => {
          settleTimer = null;
          reconcile(true);
        }, SETTLE_AFTER_MS);
      }
      if (
        i.doc !== null &&
        i.testBoard === null &&
        running === null &&
        !sameProbes(requestedProbes, i.probes)
      ) {
        startProbes(i);
      }
      return;
    }
    // Ladders carry over only from a job for the same kind of board, while editing.
    const quick = quickable && !settleNow;
    const reuseLadders =
      !clean && (i.editing || quick) && i.testBoard === null && state.model?.board != null;
    start(
      i,
      {
        curvature: i.wantCurvature || clean || (!i.editing && !quick),
        deviation,
        reuseLadders,
        ...(i.engine && i.engine !== 'sections' ? { engine: i.engine } : {}),
      },
      quick,
    );
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setInput(next) {
      input = next;
      clearSettle();
      reconcile();
    },
    pause: () => {
      clearBusy();
      clearSettle();
    },
    dispose() {
      clearBusy();
      clearSettle();
      running = null;
      probing = null;
      requested = null;
      input = VIEWER_INPUT_OFF;
      set(VIEWER_IDLE);
      listeners.clear();
      client.dispose();
    },
  };
}
