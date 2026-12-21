// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The NURBS viewer's layer over the 3D pane (docs/design/m1-model.md §3): it
 * feeds the live board to the viewer, hands the 3D view the NURBS surface when there is
 * one, and draws the badge, the Classic / NURBS toggle, the test-board picker, the
 * status line and the "i" popover.
 *
 * In the workspace (`workspace`) the engine is the only one, so the chips give way to one quiet
 * line over the board: what a tap does, the build status when there is one, and the "i" button
 * when the build has something to flag. The badge stays in the page, visually hidden, for the
 * scripts that read its attributes; a Classic choice or a test board kept from the tabbed layout
 * is ignored there, not erased.
 *
 * Loaded lazily (`ThreeDPane` in App.tsx) and only with the engine on (it is on by default), so none
 * of this, nor the worker it starts, is downloaded in the classic editor.
 */
import type { BoardDoc, RailsBoard } from '@openshaper/board2';
import { isExactAnalysis, type Board3DViewProps, type ExternalSurface } from '@openshaper/render3d';
import { isStationTarget, type BoardState } from '@openshaper/store';
import { Info, LoaderCircle } from 'lucide-react';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { StoreApi } from 'zustand/vanilla';
import { CleanEmpty, CleanInfo, CleanLine, CleanSwitch } from './clean-layer';
import { publishCleanMeasures } from './clean-preview';
import { fmtSmallLen, fmtVol, type LengthUnit } from './format';
import { createNurbsClient } from './nurbs-client';
import { getWantedProbes, publishProbes, subscribeWantedProbes } from './nurbs-probes';
import { registerNurbsRelease } from './nurbs-session';
import { feedRailsSlices, railsProbePlaces } from './rails-slices';
import { boardStore, railsStore } from './store';
import { PatchReadout } from './PatchReadout';
import { surfaceOf } from './nurbs-surface';
import { localizeLengths, refusalHint, statusText, workspaceStatusText } from './nurbs-text';
import { createNurbsViewer, type NurbsViewer, type ViewerState } from './nurbs-viewer';
import { TEST_BOARDS, type NurbsEngine, type TestBoardName } from './workers/nurbs-protocol';

/** One viewer for the session, so its cache outlives the pane being remounted. */
let shared: NurbsViewer | null = null;
const sharedViewer = (): NurbsViewer => {
  if (!shared) {
    const viewer = createNurbsViewer({ client: createNurbsClient() });
    shared = viewer;
    // Turning the engine off (nurbs-session.ts) disposes it: worker, jobs and caches.
    registerNurbsRelease(() => {
      viewer.dispose();
      if (shared === viewer) shared = null;
    });
  }
  return shared;
};

// --- Classic / NURBS choice, kept across remounts ----------------------------

export type ShownEngine = 'nurbs' | 'classic';
let choice: ShownEngine = 'nurbs';
const choiceListeners = new Set<() => void>();
const setChoice = (next: ShownEngine): void => {
  choice = next;
  for (const l of [...choiceListeners]) l();
};
const subscribeChoice = (l: () => void) => {
  choiceListeners.add(l);
  return () => void choiceListeners.delete(l);
};

// --- Test board shown instead of the classic board, kept across remounts -----

let testChoice: TestBoardName | null = null;
const testListeners = new Set<() => void>();
const setTestChoice = (next: TestBoardName | null): void => {
  testChoice = next;
  for (const l of [...testListeners]) l();
};
const subscribeTest = (l: () => void) => {
  testListeners.add(l);
  return () => void testListeners.delete(l);
};

/** Milliseconds since `since`, ticking while it is set. */
function useElapsed(since: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [since]);
  return since === null ? 0 : Math.max(0, now - since);
}

const ms = (v: number): string => (v < 10 ? `${v.toFixed(1)} ms` : `${Math.round(v)} ms`);

function InfoPanel({
  state,
  units,
  workspace = false,
}: {
  state: ViewerState;
  units: LengthUnit;
  /** In the workspace there is no "Deviation from classic" to point at. */
  workspace?: boolean;
}) {
  const { model, issues, error } = state;
  const warnings = issues.filter((i) => i.severity === 'warning');
  const errors = issues.filter((i) => i.severity === 'error');
  const summary = model?.summary;
  const conversion = summary?.conversion;
  return (
    <div
      role="dialog"
      aria-label={workspace ? 'Board build details' : 'NURBS conversion details'}
      data-testid="nurbs-info"
      className="mt-1 max-h-72 w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-md border border-border bg-card/95 px-2 py-1.5 text-xs text-card-foreground shadow-lg"
    >
      {error && (
        <p className="text-red-400" data-testid="nurbs-refusal">
          <strong>The NURBS model cannot hold this board yet.</strong> The classic mesh is shown.
        </p>
      )}
      {errors.length > 0 && (
        <ul className="mt-1 list-disc space-y-1 pl-4">
          {errors.map((i, k) => {
            const hint = refusalHint(i.code);
            return (
              <li key={k}>
                {hint && <span className="block">{hint}</span>}
                <span className="text-muted-foreground">
                  <span className="font-mono">{i.code}</span> {localizeLengths(i.message, units)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {error && errors.length === 0 && (
        <p className="mt-1 text-muted-foreground">{localizeLengths(error, units)}</p>
      )}
      {model && summary && (
        <>
          <p>
            {summary.source === 'test' ? (
              <>
                This is one of the NURBS <strong>test boards</strong>, shown on its own. It is not
                your board, and the classic editors do not change it.
              </>
            ) : summary.source === 'doc' ? (
              <>
                This is the NURBS board you are editing. Its outline, rocker and deck are the lines
                you drag, and its cross-sections, which you reshape at the stations, blend smoothly
                between them.
                {!workspace && (
                  <>
                    {' '}
                    Use <strong>Deviation from classic</strong> to compare it with the board you
                    opened.
                  </>
                )}
              </>
            ) : (
              <>
                The NURBS surface is built from the classic board&apos;s outline, rocker, deck and
                cross-sections. It matches them at the stations and differs between them by design.
                {!workspace && (
                  <>
                    {' '}
                    Use <strong>Deviation from classic</strong> to see where.
                  </>
                )}
              </>
            )}
          </p>
          <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-2 tabular-nums">
            <dt>Volume</dt>
            <dd>{fmtVol(summary.volume)}</dd>
            {summary.engine === 'rails' && (
              <>
                <dt>Engine</dt>
                <dd>Rails</dd>
              </>
            )}
            {conversion && (
              <>
                <dt>Stations</dt>
                <dd>{conversion.stations}</dd>
                <dt>Tail</dt>
                <dd>{conversion.tail === 'notched' ? 'notched (swallow / fish)' : 'standard'}</dd>
              </>
            )}
            <dt>Station fit</dt>
            <dd>{fmtSmallLen(summary.stationFitError, units)}</dd>
            {summary.blendOvershoot > 0 && (
              <>
                <dt>Blend overshoot (clamped)</dt>
                <dd>{fmtSmallLen(summary.blendOvershoot, units)}</dd>
              </>
            )}
          </dl>
          <p className="mt-1 text-muted-foreground tabular-nums">
            Last update {ms(model.roundTripMs)}: converted {ms(model.timings.convertMs)}, built{' '}
            {ms(model.timings.buildMs)}, meshed {ms(model.timings.meshMs)} (
            {(model.mesh.positions.length / 3).toLocaleString('en-US')} vertices).
          </p>
        </>
      )}
      <p className="mt-1 font-medium">
        {warnings.length > 0
          ? `Warnings (${warnings.length})`
          : model
            ? 'No warnings.'
            : 'No further details.'}
      </p>
      {warnings.length > 0 && (
        <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-muted-foreground">
          {warnings.map((i, k) => (
            <li key={k}>
              <span className="font-mono">{i.code}</span> {localizeLengths(i.message, units)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A board store, and the section or rails store's document when it is one (docs/design/m2-editor.md §1). */
export type LayerStore = StoreApi<BoardState & { doc?: BoardDoc | RailsBoard | null }>;

/** The place along the board of the station whose curve is selected (the one a drag edits), if any. */
function editedStationX(
  s: BoardState & { doc?: BoardDoc | RailsBoard | null },
  doc: RailsBoard,
): number | null {
  const target = s.selection?.target;
  return target && isStationTarget(target) ? (doc.stations[target.index]?.x ?? null) : null;
}

/**
 * The badge: its label, and the timings of the update on screen as attributes, for the browser
 * measurement scripts and the end-to-end specs. `hidden` keeps it in the page without drawing it
 * (the workspace): it is out of the accessibility tree too, as the chips it stands in for are gone.
 */
function Badge({
  state,
  surface,
  docMode,
  hidden = false,
  clean = false,
}: {
  state: ViewerState;
  surface: ExternalSurface | null;
  docMode: boolean;
  hidden?: boolean;
  /** The new engine is in use: with no surface nothing is shown, not the classic hull. */
  clean?: boolean;
}) {
  const model = state.model;
  return (
    <span
      data-testid="nurbs-badge"
      data-phase={state.phase}
      data-showing={surface ? 'nurbs' : clean ? 'none' : 'classic'}
      data-behind={state.behind || undefined}
      data-stale={state.stale || undefined}
      // Timings of the update on screen, for the browser measurement script.
      data-update={model?.sequence}
      data-round-trip-ms={model ? model.roundTripMs : undefined}
      data-worker-ms={model ? model.timings.totalMs.toFixed(1) : undefined}
      data-convert-ms={model ? model.timings.convertMs.toFixed(1) : undefined}
      data-build-ms={model ? model.timings.buildMs.toFixed(1) : undefined}
      data-mesh-ms={model ? model.timings.meshMs.toFixed(1) : undefined}
      data-curvature-ms={model ? model.timings.curvatureMs.toFixed(1) : undefined}
      data-deviation-ms={model ? model.timings.deviationMs.toFixed(1) : undefined}
      data-ladders-reused={model ? String(model.mesh.laddersReused) : undefined}
      data-source={model?.summary.source}
      data-engine={model?.summary.engine}
      data-test-board={model?.testBoard ?? undefined}
      data-vertices={model ? model.mesh.positions.length / 3 : undefined}
      aria-hidden={hidden || undefined}
      className={
        hidden
          ? 'sr-only'
          : 'rounded-md border border-amber-500/60 bg-card/90 px-2 py-1 font-medium text-amber-300 shadow-lg'
      }
    >
      {docMode ? 'NURBS — editing' : 'NURBS — read-only'}
    </span>
  );
}

/**
 * The workspace's layer: one line over the board in place of the chips, and the hidden badge. The line
 * holds what a tap does (the Patches look), the build status when there is one, and the "i" button once
 * there is anything to read behind it (`hasDetails`, as in the tabbed layout): the button counts the
 * warnings beside it, and says "Details" after a refusal. Before the first build there is no line at all.
 *
 * It takes no pointer but at the button and its popover, so a tap or a drag beside it reaches the board.
 * It stands in the top left; a computed analysis has its legend there, so the line moves to the bottom
 * left, which only the Patches key uses.
 */
function QuietLayer({
  state,
  units,
  analysis,
  surface,
  docMode,
  elapsed,
  infoOpen,
  onInfo,
  viewOnly,
  clean,
  preview,
}: {
  state: ViewerState;
  units: LengthUnit;
  analysis: NonNullable<Board3DViewProps['analysis']>;
  surface: ExternalSurface | null;
  docMode: boolean;
  elapsed: number;
  infoOpen: boolean;
  onInfo: (open: boolean) => void;
  viewOnly: boolean;
  /** The new geometry engine is the one in use. */
  clean: boolean;
  /** The new geometry engine is offered: its switch is over the board. */
  preview: boolean;
}) {
  const warnings = state.issues.filter((i) => i.severity === 'warning').length;
  const hasDetails = !!(state.model || state.error || state.issues.length);
  const refused = !!state.error || state.phase === 'failed';
  // What the button says beside its icon: how many warnings, or that there is a refusal to read; nothing
  // when the build is clean, so the button is then the icon alone
  const detail =
    warnings > 0 ? `${warnings} warning${warnings === 1 ? '' : 's'}` : refused ? 'Details' : '';
  const line = clean ? '' : workspaceStatusText(state, elapsed);
  // what a tap does is a line of its own, and only where a tap chooses something
  const tapHint = !viewOnly && analysis === 'patches' && !!surface?.patch;
  const legendInCorner = isExactAnalysis(analysis) || analysis === 'ghost-deviation';
  return (
    <>
      {clean && <CleanEmpty state={state} units={units} />}
      <div
        data-testid="nurbs-layer"
        className={`pointer-events-none absolute left-2 right-28 z-[2] flex gap-1 text-xs ${
          legendInCorner ? 'bottom-2 flex-col-reverse items-start' : 'top-2 flex-col items-start'
        }`}
      >
        <Badge state={state} surface={surface} docMode={docMode} hidden clean={clean} />
        {preview && <CleanSwitch on={clean} />}
        {(tapHint || line || hasDetails) && (
          <div className="flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border border-border bg-card/85 px-2 py-1 text-muted-foreground shadow-sm">
            {tapHint && <PatchReadout units={units} quiet />}
            {clean && <CleanLine state={state} units={units} elapsed={elapsed} />}
            {line && (
              <span role="status" data-testid="nurbs-status" className="flex items-center gap-1.5">
                {state.job && <LoaderCircle aria-hidden="true" className="size-3 animate-spin" />}
                {line}
              </span>
            )}
            {hasDetails && (
              <button
                type="button"
                aria-label="Board build details"
                aria-expanded={infoOpen}
                title={
                  detail
                    ? `Board build details (${refused ? 'refused' : detail})`
                    : 'Board build details'
                }
                onClick={() => onInfo(!infoOpen)}
                onKeyDown={(e) => e.key === 'Escape' && onInfo(false)}
                className="pointer-events-auto inline-flex items-center gap-1 rounded px-1 text-foreground hover:bg-accent pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center"
              >
                <Info aria-hidden="true" className="size-3.5" />
                {detail}
              </button>
            )}
          </div>
        )}
        {infoOpen && hasDetails && (
          <div className="pointer-events-auto">
            {clean ? (
              <CleanInfo state={state} units={units} />
            ) : (
              <InfoPanel state={state} units={units} workspace />
            )}
          </div>
        )}
      </div>
    </>
  );
}

export interface NurbsLayerProps {
  /** The store the editors edit: the classic store, or the section store (then jobs carry its document). */
  store: LayerStore;
  /**
   * The analysis mode shown: an exact curvature mode has curvature computed on every
   * update, "Deviation from classic" the deviation.
   */
  analysis: NonNullable<Board3DViewProps['analysis']>;
  units: LengthUnit;
  /** The engine that builds the surface; 'sections' when absent. */
  engine?: NurbsEngine;
  /** Receives the surface to draw (null: draw the classic hull). */
  onSurface: (surface: ExternalSurface | null) => void;
  /** Tests inject their own; the app uses the session's shared viewer. */
  viewer?: NurbsViewer;
  /**
   * The workspace is showing: the surface of the person's own board is the only one, so the Classic
   * choice and the test board kept in the browser do not apply, and the chips give way to a quiet line.
   */
  workspace?: boolean;
  /**
   * With `workspace`, the board is only looked at (the view-only layout): a tap on it chooses nothing, so
   * the line does not say what a tap does.
   */
  viewOnly?: boolean;
  /** The new geometry engine is offered (`clean-preview.ts`): the switch between the two is over the board. */
  preview?: boolean;
}

export default function NurbsLayer({
  store,
  analysis,
  units,
  engine = 'sections',
  onSurface,
  viewer: injected,
  workspace = false,
  viewOnly = false,
  preview = false,
}: NurbsLayerProps) {
  const clean = engine === 'clean';
  const viewer = injected ?? sharedViewer();
  const state = useSyncExternalStore(viewer.subscribe, viewer.getState, viewer.getState);
  const chosen = useSyncExternalStore(
    subscribeChoice,
    () => choice,
    () => 'nurbs' as const,
  );
  const chosenTest = useSyncExternalStore(
    subscribeTest,
    () => testChoice,
    () => null,
  );
  // What the tabbed layout kept is not the workspace's to honour (and not erased: that layout still does).
  const showing: ShownEngine = workspace || clean ? 'nurbs' : chosen;
  const testBoard: TestBoardName | null = workspace || clean ? null : chosenTest;
  const [infoOpen, setInfoOpen] = useState(false);
  // The section store edits a document (the badge says editing, not read-only).
  const docMode = useSyncExternalStore(
    store.subscribe,
    () => 'doc' in store.getState(),
    () => false,
  );
  // The section pane's ghosts: the station coordinates it wants, and (below) the answers it reads.
  const probes = useSyncExternalStore(
    subscribeWantedProbes,
    getWantedProbes,
    () => [] as readonly number[],
  );
  const wantCurvature = isExactAnalysis(analysis);
  const wantDeviation = analysis === 'nurbs-deviation';

  // Feed the live board to the viewer without re-rendering on every drag move: every
  // change converts at once (the section model takes milliseconds).
  useEffect(() => {
    const push = () => {
      const s = store.getState();
      const doc = s.doc ?? null;
      // A rails board's closed sections come from the engine too: every station's when settled, the one
      // being edited when dragging (`rails-slices.ts`).
      const places =
        doc && doc.model === 'rails'
          ? railsProbePlaces(doc, s.editing, editedStationX(s, doc), probes)
          : probes;
      viewer.setInput({
        enabled: true,
        board: s.board,
        doc,
        // A document is measured against the classic board it was imported from.
        reference: doc && wantDeviation ? boardStore.getState().board : null,
        generation: s.loadCount,
        editing: s.editing,
        wantCurvature,
        wantDeviation,
        testBoard,
        probes: doc ? places : [],
        ...(engine === 'sections' ? {} : { engine }),
      });
    };
    push();
    const unsubscribe = store.subscribe(push);
    return () => {
      unsubscribe();
      viewer.pause();
    };
  }, [store, viewer, wantCurvature, wantDeviation, testBoard, probes, engine]);

  // Hand the answers to the section pane, and a rails board's to its store.
  const answered = state.probes;
  useEffect(() => {
    publishProbes(answered?.items ?? []);
    feedRailsSlices(railsStore, answered ?? null);
  }, [answered]);
  useEffect(() => () => publishProbes([]), []);

  // The surface the 3D view should draw.
  const model = state.model;
  // With the new engine the board's measures are that surface's too, and its sections: the ones the rails
  // store holds from the current engine go when the switch is turned.
  const measured = clean && model && !state.stale && model.summary.clean ? model : null;
  useEffect(() => {
    const s = measured?.summary;
    publishCleanMeasures(
      measured && s?.clean
        ? {
            volume: s.volume,
            planArea: s.planArea,
            surfaceArea: s.surfaceArea,
            centreX: s.clean.centreX,
            loadCount: measured.generation,
          }
        : null,
    );
  }, [measured]);
  useEffect(() => () => publishCleanMeasures(null), []);
  useEffect(() => {
    if (clean && railsStore.getState().slices !== null) railsStore.getState().setSlices(null);
  }, [clean]);
  const surface: ExternalSurface | null =
    showing === 'nurbs' && model ? surfaceOf(model, model.generation === state.generation) : null;
  useEffect(() => {
    onSurface(surface);
  }, [surface, onSurface]);
  useEffect(() => () => onSurface(null), [onSurface]);

  const elapsed = useElapsed(state.job?.startedAt ?? null);
  const hasDetails = !!(state.model || state.error || state.issues.length);
  const shownTest = model?.testBoard ?? null;
  const warnings = state.issues.filter((i) => i.severity === 'warning').length;
  const ready = state.phase === 'ready';
  const toggle = useCallback((next: ShownEngine) => setChoice(next), []);

  if (workspace || clean) {
    return (
      <QuietLayer
        state={state}
        units={units}
        analysis={analysis}
        surface={surface}
        docMode={docMode}
        elapsed={elapsed}
        infoOpen={infoOpen}
        onInfo={setInfoOpen}
        viewOnly={viewOnly}
        clean={clean}
        preview={preview}
      />
    );
  }

  return (
    <div
      className="absolute right-2 top-2 z-[2] flex max-w-[calc(100%-1rem)] flex-col items-end gap-1 text-xs"
      data-testid="nurbs-layer"
    >
      <div className="flex items-center gap-1">
        <Badge state={state} surface={surface} docMode={docMode} />
        {hasDetails && (
          <button
            type="button"
            aria-label="NURBS conversion details"
            aria-expanded={infoOpen}
            title={
              warnings > 0 || state.error
                ? `NURBS conversion details (${state.error ? 'failed' : `${warnings} warning${warnings === 1 ? '' : 's'}`})`
                : 'NURBS conversion details'
            }
            onClick={() => setInfoOpen((o) => !o)}
            onKeyDown={(e) => e.key === 'Escape' && setInfoOpen(false)}
            className="relative grid size-7 place-items-center rounded-md border border-border bg-card/90 text-foreground shadow-lg hover:bg-card pointer-coarse:size-11"
          >
            <Info aria-hidden="true" className="size-4" />
            {(warnings > 0 || state.error) && (
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-amber-400"
              />
            )}
          </button>
        )}
      </div>
      <div
        role="group"
        aria-label="Engine shown in the 3D view"
        className="flex overflow-hidden rounded-md border border-border bg-card/90 shadow-lg"
      >
        {(['classic', 'nurbs'] as const).map((e) => (
          <button
            key={e}
            type="button"
            aria-pressed={showing === e}
            disabled={e === 'nurbs' && !ready}
            onClick={() => toggle(e)}
            title={
              e === 'nurbs'
                ? ready
                  ? 'Show the NURBS surface'
                  : 'The NURBS surface is not ready yet'
                : 'Show the classic mesh'
            }
            className={`px-2 py-1 pointer-coarse:min-h-11 pointer-coarse:px-3 ${
              showing === e ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground'
            } disabled:opacity-50`}
          >
            {e === 'nurbs' ? 'NURBS' : 'Classic'}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-1 rounded-md border border-border bg-card/90 px-2 py-1 text-muted-foreground shadow-lg pointer-coarse:min-h-11">
        <span>Test board</span>
        <select
          data-testid="nurbs-test-board"
          aria-label="NURBS test board (experimental)"
          title="Show one of the NURBS test boards instead of your board. Experimental, display only: the classic editors keep editing your board."
          value={testBoard ?? ''}
          onChange={(e) => setTestChoice((e.target.value || null) as TestBoardName | null)}
          className="rounded border border-border bg-background px-1 py-0.5 text-foreground"
        >
          <option value="">My board</option>
          {TEST_BOARDS.map((n) => (
            <option key={n} value={n}>
              {n[0]!.toUpperCase() + n.slice(1)}
            </option>
          ))}
        </select>
      </label>
      {statusText(state, surface ? 'nurbs' : 'classic', elapsed, shownTest) && (
        <div
          role="status"
          data-testid="nurbs-status"
          className="flex items-center gap-1.5 rounded-md border border-border bg-card/90 px-2 py-1 text-muted-foreground shadow-lg"
        >
          {state.job && <LoaderCircle aria-hidden="true" className="size-3 animate-spin" />}
          {statusText(state, surface ? 'nurbs' : 'classic', elapsed, shownTest)}
        </div>
      )}
      {analysis === 'patches' && surface?.patch && <PatchReadout units={units} />}
      {infoOpen && hasDetails && <InfoPanel state={state} units={units} />}
    </div>
  );
}
