// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The words of the NURBS viewer's badge and popover, as pure functions so they are
 * testable and every length goes through `format.ts` in the editor's display unit
 * (apps/web/CLAUDE.md).
 */
import { fmtLen, fmtSmallLen, fmtVol, type LengthUnit } from './format';
import type { ViewerState } from './nurbs-viewer';
import type { CleanReadout, NurbsSummary } from './workers/nurbs-protocol';

/**
 * Rewrite the lengths in a converter message ("error 0.0675 cm above the target
 * 0.005 cm") into the display unit. Only a number directly followed by the word `cm`
 * is a length: areas and volumes (`cm²`, `cm³`) and any other text are left alone.
 */
export const localizeLengths = (message: string, units: LengthUnit): string =>
  message.replace(/(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?) cm(?![\w²³])/gi, (_m, value: string) =>
    fmtSmallLen(Number(value), units),
  );

/** "12 s", "1 min 5 s": elapsed time as a person reads it. */
export const elapsedText = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};

/**
 * Why the converter refuses a board, in the words of someone editing it. The raw message
 * (with its numbers) follows in the popover; this is the part that says what to do.
 * Null for a code with nothing to add.
 */
export const refusalHint = (code: string): string | null => {
  switch (code) {
    case 'thickness':
      return 'The deck is not above the rocker somewhere along the board. Give it some thickness (zero is fine at the tail and the nose only).';
    case 'tail-start':
    case 'outline-endpoints':
      return 'The outline has to start at the tail on x = 0 and end at the nose, with no point on the far side of the stringer (y below 0).';
    case 'convert-slice':
      return 'A cross-section cannot be converted to the NURBS model.';
    case 'convert-plan':
      return 'The outline, rocker or deck is not a function of x (it folds back on itself).';
    case 'too-few-sections':
      return 'The board needs at least one cross-section between the tail and the nose.';
    default:
      return null;
  }
};

/**
 * The status line under the badge. `elapsedMs` is how long the busy job has run (the
 * caller ticks it); `showing` says which surface is on screen; `testBoard` names the
 * test board when one is shown.
 */
export const statusText = (
  state: ViewerState,
  showing: 'nurbs' | 'classic',
  elapsedMs: number,
  testBoard: string | null = null,
): string => {
  const { phase, job } = state;
  if (job) return `Updating the NURBS surface… ${elapsedText(elapsedMs)}`;
  switch (phase) {
    case 'converting':
      return 'Converting to NURBS… · classic shown meanwhile';
    case 'failed':
      if (state.stale) return 'NURBS refused this edit · last good surface shown (see details)';
      return 'NURBS refused this board · classic shown (see details)';
    case 'ready':
      if (showing === 'classic') return 'Showing classic';
      return testBoard ? `Showing the ${testBoard} test board` : 'Showing the NURBS surface';
    default:
      return '';
  }
};

/** How long a build runs before the workspace says so: a drag's updates come and go without a word. */
export const WORKSPACE_BUSY_MS = 1000;

/**
 * What the new engine's preview says about the board on screen, in one line: that an edit is waiting or being
 * built, or that it was refused. Empty when the surface is the board's. With no surface to show the line is
 * {@link cleanEmptyText}'s, in the middle of the view.
 */
export const cleanStatusText = (state: ViewerState, elapsedMs: number): string => {
  if (!state.model) return '';
  if (state.behind === 'waiting') return 'The surface follows when you let go';
  if (state.behind) {
    return state.job && elapsedMs >= WORKSPACE_BUSY_MS
      ? `Updating the surface… ${elapsedText(elapsedMs)}`
      : 'Updating the surface…';
  }
  return state.stale ? 'This edit was refused · the last good shape stays' : '';
};

/** What stands in the view while the new engine has no surface of the board: it is being built, or why there is none. */
export const cleanEmptyText = (
  state: ViewerState,
  units: LengthUnit,
): { readonly title: string; readonly reason: string } | null => {
  if (state.model && state.model.generation === state.generation) return null;
  if (state.phase === 'failed') {
    return {
      title: 'No surface for this board yet',
      reason: localizeLengths(state.error ?? '', units),
    };
  }
  return { title: 'Building the surface…', reason: '' };
};

/** Whether the worst panel seam is past what it should be: the readout says so, and the board is marked there. */
export const seamOver = (c: Pick<CleanReadout, 'seamDegrees' | 'seamBudget'>): boolean =>
  c.seamDegrees > c.seamBudget;

/** The new engine's readout: volume, the worst panel angle against what it should be, and the build's time. */
export const cleanReadout = (summary: NurbsSummary, units: LengthUnit): readonly string[] => {
  const c = summary.clean;
  if (!c) return [];
  const over = seamOver(c);
  return [
    fmtVol(summary.volume),
    over
      ? `seam ${c.seamDegrees.toFixed(3)}° at ${fmtLen(c.seamAt[0], units)} (limit ${c.seamBudget}°)`
      : `seam ${c.seamDegrees.toFixed(3)}°`,
    `built in ${(c.builtMs / 1000).toFixed(1)} s`,
  ];
};

/**
 * The workspace's one line about the build, in a shaper's words, for what the board is doing when it
 * is not simply showing. Empty when there is nothing to say: the engine is the only one there, so
 * "showing the surface" is no news, and a build that finishes within a moment is not announced.
 */
export const workspaceStatusText = (state: ViewerState, elapsedMs: number): string => {
  if (state.job) {
    if (elapsedMs >= WORKSPACE_BUSY_MS) return `Building the board… ${elapsedText(elapsedMs)}`;
    return state.phase === 'converting' ? 'Building the board…' : '';
  }
  switch (state.phase) {
    case 'converting':
      return 'Building the board…';
    case 'failed':
      return state.stale
        ? 'This edit was refused · the last good shape stays (see details)'
        : 'This board was refused · the classic mesh is shown (see details)';
    default:
      return '';
  }
};
