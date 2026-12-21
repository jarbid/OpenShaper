// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the new geometry engine's preview adds over the 3D board (docs/design/live-engine-ui.md): the switch
 * between it and the current engine, one line that says what the surface on screen is, the message that
 * stands where the board would be while there is no surface, and the details behind the "i" button.
 */
import { LoaderCircle } from 'lucide-react';
import { chooseClean } from './clean-preview';
import { fmtLen, fmtVol, type LengthUnit } from './format';
import { cleanEmptyText, cleanReadout, cleanStatusText, localizeLengths } from './nurbs-text';
import type { ViewerState } from './nurbs-viewer';

const CHOICES = [
  { on: false, label: 'Current', title: 'The engine that saves and exports today' },
  {
    on: true,
    label: 'New (preview)',
    title: 'The new geometry engine: look and edit, no export yet',
  },
] as const;

/** Current | New (preview). Shown only where the preview is offered. */
export function CleanSwitch({ on }: { on: boolean }) {
  return (
    <div
      role="group"
      aria-label="Geometry engine"
      className="pointer-events-auto flex overflow-hidden rounded-md border border-border bg-card/90 shadow-sm"
    >
      {CHOICES.map((c) => (
        <button
          key={c.label}
          type="button"
          aria-pressed={c.on === on}
          title={c.title}
          onClick={() => chooseClean(c.on)}
          className={`px-2 py-1 pointer-coarse:min-h-11 pointer-coarse:px-3 ${
            c.on === on
              ? 'bg-secondary font-medium text-secondary-foreground'
              : 'text-muted-foreground hover:bg-accent'
          }`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

/** The state of the surface on screen, or its readout when it is the board's. */
export function CleanLine({
  state,
  units,
  elapsed,
}: {
  state: ViewerState;
  units: LengthUnit;
  elapsed: number;
}) {
  const status = cleanStatusText(state, elapsed);
  if (status) {
    return (
      <span role="status" data-testid="nurbs-status" className="flex items-center gap-1.5">
        {state.job && <LoaderCircle aria-hidden="true" className="size-3 animate-spin" />}
        {status}
      </span>
    );
  }
  if (!state.model || state.model.generation !== state.generation) return null;
  return (
    <span data-testid="clean-readout" className="tabular-nums">
      {cleanReadout(state.model.summary, units).join(' · ')}
    </span>
  );
}

/** In the middle of the view while the new engine has no surface of this board. */
export function CleanEmpty({ state, units }: { state: ViewerState; units: LengthUnit }) {
  const text = cleanEmptyText(state, units);
  if (!text) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center p-6">
      <div
        role="status"
        data-testid="clean-empty"
        className="pointer-events-auto max-w-sm rounded-lg border border-border bg-card/95 px-4 py-3 text-center text-sm text-card-foreground shadow-lg"
      >
        <p className="flex items-center justify-center gap-2 font-medium">
          {state.phase !== 'failed' && (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          )}
          {text.title}
        </p>
        {text.reason && <p className="mt-1 text-muted-foreground">{text.reason}</p>}
        {state.phase === 'failed' && (
          <button
            type="button"
            onClick={() => chooseClean(false)}
            className="mt-2 rounded-md border border-border px-3 py-1 hover:bg-accent pointer-coarse:min-h-11"
          >
            Show it with the current engine
          </button>
        )}
      </div>
    </div>
  );
}

/** The details of the new engine's surface: what it is, what it measures, what the preview leaves out. */
export function CleanInfo({ state, units }: { state: ViewerState; units: LengthUnit }) {
  const { model, error } = state;
  const summary = model?.summary;
  const c = summary?.clean;
  return (
    <div
      role="dialog"
      aria-label="Board build details"
      data-testid="nurbs-info"
      className="mt-1 max-h-72 w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-md border border-border bg-card/95 px-2 py-1.5 text-xs text-card-foreground shadow-lg"
    >
      {error && (
        <p data-testid="nurbs-refusal" className="text-red-400">
          <strong>{model ? 'This edit was refused.' : 'This board was refused.'}</strong>{' '}
          {localizeLengths(error, units)}
        </p>
      )}
      <p className={error ? 'mt-1' : undefined}>
        The new engine builds one surface for each part of the board, straight from your curves. The
        3D view, the sections and the volume are all read from those surfaces.
      </p>
      {summary && c && (
        <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-2 tabular-nums">
          <dt>Volume</dt>
          <dd>{fmtVol(summary.volume)}</dd>
          <dt>Largest angle where panel meets rail</dt>
          <dd>{c.seamDegrees.toFixed(3)}°</dd>
          <dt>Its limit</dt>
          <dd>{c.seamBudget}°</dd>
          <dt>Where, from the tail</dt>
          <dd>{fmtLen(c.seamX, units)}</dd>
          <dt>Control points</dt>
          <dd>{c.controls.toLocaleString('en-US')}</dd>
        </dl>
      )}
      <p className="mt-1 text-muted-foreground">
        Not in the preview yet: fish and swallow tails, bottom features, left and right sides that
        differ, exports, and the stringer, section, apex and volume distribution overlays. Saving
        keeps your curves as always.
      </p>
    </div>
  );
}
