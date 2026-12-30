/**
 * Per-session usage counters, emitted as a single `session_summary` event when
 * the tab goes away.
 *
 * Why a summary instead of tracking each action: the interesting editor work
 * (dragging control points, orbiting the 3D view, scrubbing cross-sections)
 * happens at frame rate, so capturing it per-action would be millions of
 * events carrying the same information. One event per session answers "how far
 * did they actually get" at a fraction of the volume.
 *
 * Why it matters more here than in a typical app: `persistence: 'memory'`
 * (see analytics.ts) makes one page load one anonymous person, so cross-visit
 * depth is unmeasurable by construction. Within-session depth is the only
 * depth there is, and this is where it comes from.
 *
 * Nothing here records board content or file names — only counts, booleans,
 * and a fixed set of view names.
 */
import { track } from './analytics';
import { noteExport } from './support-prompt';

let startedAt = 0;
let installed = false;
let flushed = false;
let exported = false;
let saved = false;
let imported = false;
let templateUsed = false;
let firstEditSent = false;
const viewsUsed = new Set<string>();

export function markView(view: string): void {
  viewsUsed.add(view);
}

/**
 * Every export path calls this right after its download has started, which also
 * makes it the one place the post-export support panel hears about exports.
 */
export function markExport(): void {
  exported = true;
  noteExport();
}

export function markSave(): void {
  saved = true;
}

export function markImport(): void {
  imported = true;
}

export function markTemplate(): void {
  templateUsed = true;
}

/** Test seam: clear all counters and allow a fresh install. */
export function resetSessionMetrics(): void {
  startedAt = 0;
  installed = false;
  flushed = false;
  exported = false;
  saved = false;
  imported = false;
  templateUsed = false;
  firstEditSent = false;
  viewsUsed.clear();
}

/**
 * Emit the summary. Guarded so a `pagehide` → restore-from-bfcache → `pagehide`
 * cycle can't double-count the same session.
 */
export function flushSessionSummary(getEditCount: () => number): void {
  if (flushed) return;
  flushed = true;
  track('session_summary', {
    // Undoable steps taken this session. Read from the history stack at flush
    // time rather than incremented per edit, so the edit path stays untouched.
    edits: getEditCount(),
    views_used: [...viewsUsed].sort(),
    view_count: viewsUsed.size,
    exported,
    saved,
    imported,
    template_used: templateUsed,
    duration_s: startedAt === 0 ? 0 : Math.round((Date.now() - startedAt) / 1000),
  });
}

/**
 * Start the session clock and arrange for the summary to be sent on `pagehide`
 * (rather than `beforeunload`, which is unreliable on mobile). Returns a
 * cleanup function.
 */
export function installSessionSummary(getEditCount: () => number): () => void {
  if (installed) return () => {};
  installed = true;
  startedAt = Date.now();
  const onHide = () => flushSessionSummary(getEditCount);
  window.addEventListener('pagehide', onHide);
  return () => {
    window.removeEventListener('pagehide', onHide);
    installed = false;
  };
}

/**
 * Send `first_edit` once per page load, the moment the undo history first holds a step.
 *
 * Exists because `session_summary` only leaves on `pagehide`, which browsers often skip
 * for a tab that was backgrounded and then closed: in the first 60 days of data it
 * reached about 5-8% of the sessions that demonstrably loaded a template or saved. A
 * signal sent at the moment of the action does not depend on the page surviving, so
 * "this visitor edited" and its retention are measurable from this event instead.
 *
 * Carries no properties. The listener unsubscribes itself on the first edit, so the drag
 * path pays one cheap length check per store change until then and nothing after.
 */
export function watchFirstEdit(
  subscribe: (listener: () => void) => () => void,
  getEditCount: () => number,
): () => void {
  if (firstEditSent) return () => {};
  // Assigned after the call because a store may notify before `subscribe` returns.
  let unsubscribe: (() => void) | undefined = undefined;
  const check = () => {
    if (firstEditSent || getEditCount() === 0) return;
    firstEditSent = true;
    track('first_edit');
    unsubscribe?.();
  };
  unsubscribe = subscribe(check);
  return () => unsubscribe?.();
}
