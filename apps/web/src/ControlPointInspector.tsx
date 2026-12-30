import {
  curvatureSteps,
  knotCurvature,
  NEAR_STRAIGHT_CURVATURE,
  tangentToNextLength,
  tangentToPrevLength,
  type Knot,
  type RefPoint,
  type Spline,
} from '@openshaper/kernel';
import {
  alignTangentsHorizontal,
  blankLocks,
  canDeleteKnot,
  canLockKnot,
  constrainSectionToBlank,
  getTargetSpline,
  isStationTarget,
  refPointInPane,
  sameTarget,
  type BoardState,
  type LockedAxes,
  whyKnotIsKept,
  type SplineTarget,
} from '@openshaper/store';
import {
  COMB_STEP_COLOR,
  COMB_STEP_RELATIVE,
  handleSideName,
  visualSideForHandleKind,
} from '@openshaper/render2d';
import { Button, Input } from '@openshaper/ui';
import { Lock, LockOpen } from 'lucide-react';
import { NumericInput } from './components/numeric-input';
import { NUDGE, shortcutKeys } from './shortcuts';
import { useNudgeMode, type NudgeMode } from './use-nudge-mode';
import { useSyncedText } from './use-numeric-field';
import { useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { StoreApi } from 'zustand/vanilla';
import {
  cmToUnitNumber,
  fmtLen,
  lengthEditStep,
  parseLen,
  parseTypedLen,
  unitDecimals,
  unitSuffix,
  type LengthUnit,
} from './format';

/** A clean decimal in the current unit (the editable fields parse fractions on input). */
const display = (cm: number, units: LengthUnit): string =>
  cmToUnitNumber(cm, units).toFixed(unitDecimals(units));

const parse = (text: string, units: LengthUnit): number => parseLen(text, units);

/** Control-point nudges are intentionally finer than station-position edits. */
const pointEditStep = (units: LengthUnit): number => lengthEditStep(units) / 2;

/** One arrow-key step in cm: a {@link pointEditStep}, or `NUDGE.shiftFactor` of them with Shift. */
const nudgeStepCm = (units: LengthUnit, big: boolean): number =>
  parse(String(pointEditStep(units)), units) * (big ? NUDGE.shiftFactor : 1);

type ArrowKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

const isArrowKey = (key: string): key is ArrowKey =>
  key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown';

/**
 * Which way an arrow turns a handle: ← and ↑ counter-clockwise (+1), → and ↓
 * clockwise (−1), as seen on screen.
 *
 * A positive angle in a spline's own x/y is counter-clockwise on screen in every
 * pane, so this needs no per-view case: every 2D view draws its splines y-up; a pane
 * that stands the board nose-up turns its canvas a quarter turn, a rotation and never
 * a reflection; and the mirrored halves (the outline below the stringer, a
 * cross-section's left side) are drawn copies that carry no control points, so a
 * selected handle is always on the half drawn the right way round. Pinned in
 * `render2d/src/viewport.test.ts`.
 */
const turnSign = (key: ArrowKey): 1 | -1 => (key === 'ArrowLeft' || key === 'ArrowUp' ? 1 : -1);

/** Which way an arrow changes a handle's length: → and ↑ lengthen, ← and ↓ shorten. */
const growSign = (key: ArrowKey): 1 | -1 => (key === 'ArrowRight' || key === 'ArrowUp' ? 1 : -1);

const targetLabel = (t: SplineTarget): string => {
  switch (t.kind) {
    case 'outline':
      return 'Outline';
    case 'deck':
      return 'Deck';
    case 'bottom':
      return 'Bottom';
    case 'crossSection':
      return `Cross-section ${t.index}`;
    // a rails board's station curves, numbered as their station's cross-section
    case 'stationBottom':
      return `Cross-section ${t.index + 1} bottom`;
    case 'stationDeck':
      return `Cross-section ${t.index + 1} deck`;
  }
};

/**
 * Display names for a target spline's own x and y, as board axes.
 *
 * Outline is length × half-width, deck and bottom are length × height, and a
 * cross-section lies in the board's transverse Y-Z plane. Deliberately not
 * "horizontal"/"vertical": a phone pane draws the board turned nose-up, so the
 * spline's x is the axis running *up* the screen there (see `turnFitsLarger`).
 */
const coordinateLabels = (target: SplineTarget): readonly [string, string] =>
  target.kind === 'crossSection' || isStationTarget(target)
    ? ['Y', 'Z']
    : ['X', target.kind === 'outline' ? 'Y' : 'Z'];

/** A slice point the blank holds, as the editors name and explain it. */
interface BlankHold {
  /** The coordinates no edit can change. */
  readonly locked: LockedAxes;
  /** What the point is, in place of "Point". */
  readonly name: string;
  /** Why it is held, in a few words. */
  readonly note: string;
  /** Where to make the change instead, for the locked fields. */
  readonly hint: string;
}

const CENTRE_HINT =
  "A slice's centre points sit on the rocker and the deck. With Resize cross-sections to rocker/deck on, they follow the Rocker view; off, the slice keeps its own thickness.";
const APEX_HINT =
  'The apex keeps the slice as wide as the outline, so it moves up and down only. With Resize cross-sections to rocker/deck on, it follows the Outline view; off, the slice keeps its own width.';

/**
 * What the blank holds of point `index` of `target`'s spline: a slice's centre points are
 * fixed and its apex moves up and down only (`constrainSectionToBlank` in the store). Null
 * for a free point, and for every point of the outline, deck and bottom.
 */
const blankHold = (target: SplineTarget, spline: Spline, index: number): BlankHold | null => {
  // a rails station curve's held points (stringer, wall) have no words here yet: shown free
  if (isStationTarget(target)) return null;
  const locked = blankLocks(target, spline)?.[index];
  if (!locked || (!locked.x && !locked.y)) return null;
  if (!locked.y) return { locked, name: 'Apex', note: 'width from the outline', hint: APEX_HINT };
  return index === 0
    ? { locked, name: 'Bottom centre', note: 'on the rocker', hint: CENTRE_HINT }
    : { locked, name: 'Deck centre', note: 'on the deck', hint: CENTRE_HINT };
};

/** A handle's length (cm): its distance from the point. */
const handleLength = (knot: Knot, which: 'prev' | 'next'): number =>
  which === 'prev' ? tangentToPrevLength(knot) : tangentToNextLength(knot);

/** Whether a handle's direction is locked. */
const handleLocked = (knot: Knot, which: 'prev' | 'next'): boolean =>
  (which === 'prev' ? knot.lock?.prev : knot.lock?.next) !== undefined;

/**
 * Toggle for a point's handle-angle lock — both of its handles. Disabled on a point
 * with no handle to lock (both collapsed), where there is no direction to keep.
 */
function LockToggle({
  store,
  target,
  index,
  knot,
  className,
}: {
  store: StoreApi<BoardState>;
  target: SplineTarget;
  index: number;
  knot: Knot;
  className?: string;
}) {
  const locked = knot.lock !== undefined;
  const lockable = locked || canLockKnot(knot);
  const action = locked ? 'Unlock handle angles' : 'Lock handle angles';
  return (
    <Button
      size="sm"
      variant={locked ? 'secondary' : 'ghost'}
      className={className}
      aria-label={action}
      title={
        lockable
          ? `${action} (${shortcutKeys('toggle-lock')})`
          : 'Pull a handle out first: there is no direction to lock'
      }
      aria-pressed={locked}
      disabled={!lockable}
      onClick={() => store.getState().setLocked(target, index, !locked)}
    >
      {locked ? <Lock /> : <LockOpen />}
    </Button>
  );
}

/** One compact native-number field; browser steppers commit immediately on pointer/arrow release. */
function HeaderCoordInput({
  label,
  ariaLabel = `${label} position`,
  valueCm,
  units,
  onCommit,
  onDismiss,
  onNudge,
  disabled,
  title,
}: {
  label: string;
  ariaLabel?: string;
  valueCm: number;
  units: LengthUnit;
  onCommit: (cm: number) => void;
  onDismiss: () => void;
  /** An arrow key in the field; `big` when Shift is held, `repeat` when auto-repeated. */
  onNudge: (key: ArrowKey, big: boolean, repeat: boolean) => void;
  /** Shown but not editable: a coordinate the blank holds. */
  disabled?: boolean;
  /** Why the field is read-only. */
  title?: string;
}) {
  const shown = display(valueCm, units);
  // Re-sync when the value changes, even below display precision (drag, undo, reselect).
  const [text, setText] = useSyncedText(shown, `${shown}|${valueCm}`);
  const lastCommitted = useRef(valueCm);
  // Set by typing or the native steppers; leaving an untouched field must not
  // commit the rounded display value over the exact one.
  const dirty = useRef(false);
  useEffect(() => {
    lastCommitted.current = valueCm;
    dirty.current = false;
  }, [shown, valueCm]);
  const commit = (next = text) => {
    if (!dirty.current) return;
    if (next.trim() === '' || !Number.isFinite(Number(next))) return;
    dirty.current = false;
    const parsed = parse(next, units);
    if (Math.abs(parsed - lastCommitted.current) <= 1e-9) return;
    lastCommitted.current = parsed;
    onCommit(parsed);
    // Show what was stored, not what was typed: the blank may have held the point short of
    // it, or refused it, and then the value (and so the re-sync) never changes.
    setText(shown);
  };
  return (
    <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground" title={title}>
      <span>{label}</span>
      <Input
        aria-label={ariaLabel}
        type="number"
        step={pointEditStep(units)}
        disabled={disabled}
        value={text}
        onChange={(e) => {
          dirty.current = true;
          setText(e.target.value);
        }}
        onBlur={() => commit()}
        onPointerUp={(e) => commit(e.currentTarget.value)}
        onKeyUp={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') commit(e.currentTarget.value);
        }}
        onKeyDown={(e) => {
          // Shift+← → is left to the field: it selects text there.
          const selecting = e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
          if (isArrowKey(e.key) && !selecting && !e.altKey && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            onNudge(e.key, e.shiftKey, e.repeat);
          } else if (e.key === 'Enter') {
            commit(e.currentTarget.value);
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            dirty.current = false;
            onDismiss();
          }
        }}
        className="h-7 w-24 px-1.5 text-xs tabular-nums pointer-coarse:h-9 pointer-coarse:w-28"
      />
    </label>
  );
}

/**
 * Position editor shown in the header of the pane containing the active point/handle, and the arrow keys
 * that move it. With `keysOnly` the numbers are left to the panel that shows them beside the drawing.
 */
export function SelectedPointEditor({
  store,
  units,
  targets,
  fallback,
  keysOnly = false,
}: {
  store: StoreApi<BoardState>;
  units: LengthUnit;
  targets: SplineTarget[];
  /** Header content shown whenever this pane does not own the spline selection. */
  fallback?: ReactNode;
  /** The point's own panel is on screen: say nothing here, and keep the keys. */
  keysOnly?: boolean;
}) {
  const board = useSyncExternalStore(store.subscribe, () => store.getState().board);
  const selection = useSyncExternalStore(store.subscribe, () => store.getState().selection);

  const mode = useNudgeMode();
  // The mode the last fresh arrow press acted in. A held arrow's auto-repeats carry on
  // only in that mode: letting go of R or T a moment before the arrow must not turn
  // the rest of a turn into moves.
  const pressMode = useRef<NudgeMode>('move');
  const continues = useCallback(
    (repeat: boolean): boolean => {
      if (!repeat) pressMode.current = mode.current;
      return pressMode.current === mode.current;
    },
    [mode],
  );

  /**
   * One arrow-key press on the selection, if this pane holds it: a move by one step,
   * or, with R or T held, a turn or a length change of the selected handle — of both
   * handles when the point itself is selected. Shift makes the step ten times larger.
   * Each press is its own undo step; an auto-repeat that outlived its mode is
   * swallowed (see `continues`).
   */
  const nudge = useCallback(
    (key: ArrowKey, big: boolean, repeat = false): boolean => {
      const state = store.getState();
      const active = state.selection;
      if (!state.board || !active || !targets.some((target) => sameTarget(target, active.target)))
        return false;

      const activeKnot = getTargetSpline(state.board, active.target).knots[active.index];
      if (!activeKnot) return false;
      if (!continues(repeat)) return true;
      const activeKind = active.kind ?? 'end';
      const handles = activeKind === 'end' ? 'both' : activeKind;
      const stepCm = nudgeStepCm(units, big);
      if (mode.current === 'rotate') {
        const degrees = turnSign(key) * NUDGE.turnDegrees * (big ? NUDGE.shiftFactor : 1);
        state.rotateTangent(active.target, active.index, handles, (degrees * Math.PI) / 180);
        return true;
      }
      if (mode.current === 'length') {
        state.stepTangentLength(active.target, active.index, handles, growSign(key) * stepCm);
        return true;
      }

      const activePoint =
        activeKind === 'prev'
          ? activeKnot.tangentToPrev
          : activeKind === 'next'
            ? activeKnot.tangentToNext
            : activeKnot.end;
      const next = {
        x: activePoint.x + (key === 'ArrowLeft' ? -stepCm : key === 'ArrowRight' ? stepCm : 0),
        y: activePoint.y + (key === 'ArrowDown' ? -stepCm : key === 'ArrowUp' ? stepCm : 0),
      };

      if (activeKind === 'end') state.moveControlPoint(active.target, active.index, next);
      else state.moveTangent(active.target, active.index, activeKind, next);
      return true;
    },
    [store, targets, units, mode, continues],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        !isArrowKey(event.key) ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      )
        return;
      // Like the global shortcuts, leave the board alone behind an open dialog.
      if (document.querySelector('[data-modal]')) return;
      if (nudge(event.key, event.shiftKey, event.repeat)) event.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nudge]);

  if (
    keysOnly ||
    !board ||
    !selection ||
    !targets.some((target) => sameTarget(target, selection.target))
  )
    return fallback ?? null;

  const spline = getTargetSpline(board, selection.target);
  const knot = spline.knots[selection.index];
  if (!knot) return fallback ?? null;
  const kind = selection.kind ?? 'end';
  const point =
    kind === 'prev' ? knot.tangentToPrev : kind === 'next' ? knot.tangentToNext : knot.end;
  // The blank holds a slice's points, never their handles.
  const hold = kind === 'end' ? blankHold(selection.target, spline, selection.index) : null;
  const label =
    kind === 'end'
      ? (hold?.name ?? 'Point')
      : `${handleSideName(selection.target, visualSideForHandleKind(knot, selection.target, kind))} handle`;
  const commit = (x: number, y: number) => {
    if (kind === 'end')
      store.getState().moveControlPoint(selection.target, selection.index, { x, y });
    else store.getState().moveTangent(selection.target, selection.index, kind, { x, y });
  };
  const [splineXLabel, splineYLabel] = coordinateLabels(selection.target);
  const dismiss = () => store.getState().select(null);

  return (
    // min-w-0 + horizontal scroll (never wrap): this sits in a fixed-height pane
    // header, and adding a row there resizes the canvas mid-drag.
    <div
      className="no-scrollbar flex min-w-0 items-center gap-2 overflow-x-auto"
      aria-label={`${label} position editor`}
    >
      <span className="shrink-0 text-xs font-medium text-foreground">{label}</span>
      <LockToggle
        store={store}
        target={selection.target}
        index={selection.index}
        knot={knot}
        className="h-7 w-7 shrink-0 p-0 pointer-coarse:h-9 pointer-coarse:w-9"
      />
      {kind !== 'end' && handleLocked(knot, kind) ? (
        // A locked handle only slides along its line, so its length is the one
        // number left to edit; X and Y could not be typed independently.
        <HeaderCoordInput
          label="Length"
          ariaLabel={`${label} length`}
          valueCm={handleLength(knot, kind)}
          units={units}
          onCommit={(len) =>
            store.getState().setTangentLength(selection.target, selection.index, kind, len)
          }
          onDismiss={dismiss}
          onNudge={(key, big, repeat) => {
            // The field's own arrows step the one number it shows; a held R or T
            // still means what it does everywhere else.
            if (mode.current !== 'move') nudge(key, big, repeat);
            else if (continues(repeat))
              store
                .getState()
                .stepTangentLength(
                  selection.target,
                  selection.index,
                  kind,
                  growSign(key) * nudgeStepCm(units, big),
                );
          }}
        />
      ) : (
        <>
          <HeaderCoordInput
            label={splineXLabel}
            valueCm={point.x}
            units={units}
            onCommit={(x) => commit(x, point.y)}
            onDismiss={dismiss}
            onNudge={nudge}
            disabled={hold?.locked.x}
            title={hold?.locked.x ? hold.hint : undefined}
          />
          <HeaderCoordInput
            label={splineYLabel}
            valueCm={point.y}
            units={units}
            onCommit={(y) => commit(point.x, y)}
            onDismiss={dismiss}
            onNudge={nudge}
            disabled={hold?.locked.y}
            title={hold?.locked.y ? hold.hint : undefined}
          />
        </>
      )}
      <span className="shrink-0 text-[11px] text-muted-foreground">{unitSuffix(units)}</span>
    </div>
  );
}

/** What a reference point measures, and the names of its two coordinates in its pane. */
const refPointDescription = (
  p: RefPoint,
  units: LengthUnit,
): { what: string; x: string; y: string } => {
  switch (p.plane) {
    case 'outline':
      return { what: 'Outline', x: 'X', y: 'Y' };
    case 'rocker':
      return { what: p.curve === 'deck' ? 'Deck' : 'Bottom', x: 'X', y: 'Z' };
    case 'section':
      return { what: `Section at ${fmtLen(p.station, units)}`, x: 'Y', y: 'Z' };
  }
};

/** The selected reference point's label field; commits on Enter or blur. */
function RefLabelInput({
  point,
  onCommit,
  onDismiss,
}: {
  point: RefPoint;
  onCommit: (label: string) => void;
  onDismiss: () => void;
}) {
  const shown = point.label ?? '';
  const [text, setText] = useSyncedText(shown, `${point.id}|${shown}`);
  const commit = () => {
    if (text.trim() !== shown) onCommit(text);
  };
  return (
    <Input
      aria-label="Reference point label"
      placeholder="Label"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setText(shown);
          onDismiss();
        }
      }}
      className="h-7 w-28 px-1.5 text-xs pointer-coarse:h-9"
    />
  );
}

/**
 * Header editor for the selected reference point, in the pane that shows it. Typing
 * is deliberate, so its fields stay editable while points are locked against dragging.
 */
export function SelectedRefPointEditor({
  store,
  units,
  targets,
  fallback,
}: {
  store: StoreApi<BoardState>;
  units: LengthUnit;
  targets: SplineTarget[];
  /** Header content shown whenever this pane does not hold the selected reference point. */
  fallback?: ReactNode;
}) {
  const board = useSyncExternalStore(store.subscribe, () => store.getState().board);
  const refPoints = useSyncExternalStore(store.subscribe, () => store.getState().refPoints);
  const selectedRef = useSyncExternalStore(store.subscribe, () => store.getState().selectedRef);
  const point = selectedRef ? refPoints.find((p) => p.id === selectedRef) : undefined;
  if (!board || !point || !refPointInPane(board, point, targets)) return fallback ?? null;

  const { what, x: xLabel, y: yLabel } = refPointDescription(point, units);
  const update = (patch: { x?: number; y?: number; label?: string }) =>
    store.getState().updateRefPoint(point.id, patch);
  const dismiss = () => store.getState().selectRef(null);
  const nudge = (key: ArrowKey) => {
    // Read the live point: key repeat can outrun this render.
    const live = store.getState().refPoints.find((p) => p.id === point.id);
    if (!live) return;
    const step = parse(String(pointEditStep(units)), units);
    update({
      x: live.x + (key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0),
      y: live.y + (key === 'ArrowDown' ? -step : key === 'ArrowUp' ? step : 0),
    });
  };

  return (
    <div
      className="no-scrollbar flex min-w-0 items-center gap-2 overflow-x-auto"
      aria-label="Reference point editor"
    >
      <span className="shrink-0 text-xs font-medium text-foreground">Reference · {what}</span>
      <RefLabelInput point={point} onCommit={(label) => update({ label })} onDismiss={dismiss} />
      <HeaderCoordInput
        label={xLabel}
        ariaLabel={`Reference point ${xLabel}`}
        valueCm={point.x}
        units={units}
        onCommit={(x) => update({ x })}
        onDismiss={dismiss}
        onNudge={nudge}
      />
      <HeaderCoordInput
        label={yLabel}
        ariaLabel={`Reference point ${yLabel}`}
        valueCm={point.y}
        units={units}
        onCommit={(y) => update({ y })}
        onDismiss={dismiss}
        onNudge={nudge}
      />
      <span className="shrink-0 text-[11px] text-muted-foreground">{unitSuffix(units)}</span>
    </div>
  );
}

/**
 * One coordinate field: commits on Enter/blur, reverts on Escape, re-syncs on edits.
 *
 * `group` names the row this field belongs to ("Endpoint", "Tangent to next", …).
 * Without it the wrapping `<label>` supplies the accessible name, which is the axis
 * letter run straight into the unit suffix ("Ymm") and is repeated by all six fields.
 * Spelled out rather than reusing the visible "Tangent ← prev": arrow glyphs do not
 * read aloud.
 */
function CoordInput({
  group,
  label,
  valueCm,
  units,
  onCommit,
  disabled,
  title,
}: {
  group: string;
  label: string;
  valueCm: number;
  units: LengthUnit;
  onCommit: (cm: number) => void;
  /** Shown but not editable — a locked handle's X/Y, or a coordinate the blank holds. */
  disabled?: boolean;
  /** Why the field is read-only. */
  title?: string;
}) {
  const shown = display(valueCm, units);
  // Re-sync when the underlying value changes (drag, undo, reselect).
  const [text, setText] = useSyncedText(shown);

  const commit = () => {
    const cm = parseTypedLen(text, units);
    if (cm !== null) onCommit(cm);
    // Back to what is stored: a value the blank held short or refused changes nothing, so
    // the re-sync would never fire and the typed number would stay up, unstored.
    setText(shown);
  };
  return (
    <label className="flex items-center gap-2" title={title}>
      <span className="min-w-3 text-muted-foreground">{label}</span>
      <NumericInput
        value={text}
        onValueChange={setText}
        onCommit={commit}
        onEscape={() => setText(shown)}
        ariaLabel={`${group} ${label}`}
        className="tabular-nums"
        disabled={disabled}
      />
      <span className="text-xs text-muted-foreground">{unitSuffix(units)}</span>
    </label>
  );
}

/**
 * One tangent handle's fields. While the point's handle angles are locked the handle
 * can only slide along its line, so its X/Y are shown read-only and its length is
 * the field to edit.
 */
function HandleFields({
  store,
  target,
  index,
  knot,
  which,
  units,
}: {
  store: StoreApi<BoardState>;
  target: SplineTarget;
  index: number;
  knot: Knot;
  which: 'prev' | 'next';
  units: LengthUnit;
}) {
  const [xLabel, yLabel] = coordinateLabels(target);
  const handle = which === 'prev' ? knot.tangentToPrev : knot.tangentToNext;
  const group = which === 'prev' ? 'Tangent to previous' : 'Tangent to next';
  const locked = handleLocked(knot, which);
  const move = (x: number, y: number) =>
    store.getState().moveTangent(target, index, which, { x, y });
  return (
    <>
      <div className="text-xs font-medium text-muted-foreground">
        {which === 'prev' ? 'Tangent ← prev' : 'Tangent → next'}
        {locked ? ' · angle locked' : ''}
      </div>
      <CoordInput
        group={group}
        label={xLabel}
        valueCm={handle.x}
        units={units}
        onCommit={(x) => move(x, handle.y)}
        disabled={locked}
      />
      <CoordInput
        group={group}
        label={yLabel}
        valueCm={handle.y}
        units={units}
        onCommit={(y) => move(handle.x, y)}
        disabled={locked}
      />
      {locked && (
        <CoordInput
          group={group}
          label="Length"
          valueCm={handleLength(knot, which)}
          units={units}
          onCommit={(len) => store.getState().setTangentLength(target, index, which, len)}
        />
      )}
    </>
  );
}

/** Below this the two sides match: curvature-continuous (G2) for any practical purpose. */
const STEP_MATCHED = 0.01;
/** A bend radius past this (cm, 1 km) reads as straight. */
const STRAIGHT_RADIUS = 1e5;

/**
 * How the curve bends either side of the selected point: the bend radius arriving (←)
 * and leaving (→), and, where the point is smooth, how much the curvature steps there —
 * the number behind the comb's amber bar. Drag a handle's length while watching it fall
 * to match the two sides.
 */
function CurvatureReadout({
  spline,
  index,
  units,
}: {
  spline: Spline;
  index: number;
  units: LengthUnit;
}) {
  const { before, after } = knotCurvature(spline, index);
  if (before === undefined && after === undefined) return null;
  const radius = (k: number | undefined): string => {
    if (k === undefined) return '—';
    const r = 1 / Math.abs(k);
    return r > STRAIGHT_RADIUS ? 'straight' : fmtLen(r, units);
  };
  const interior = index > 0 && index < spline.knots.length - 1;
  // Measured from the curve's own tangents, as the comb is, whatever the smooth flag says.
  const step =
    interior && before !== undefined && after !== undefined
      ? (curvatureSteps(spline, 0).find((s) => s.index === index) ?? null)
      : null;
  // Amber exactly where the comb draws its bar.
  const flagged =
    step !== null &&
    step.jump >= COMB_STEP_RELATIVE &&
    Math.max(Math.abs(step.before), Math.abs(step.after)) >= NEAR_STRAIGHT_CURVATURE;
  let status: ReactNode = null;
  if (interior && before !== undefined && after !== undefined) {
    if (!step) status = <span>Corner</span>;
    else if (step.jump < STEP_MATCHED) status = <span>Matched (G2)</span>;
    else
      status = (
        <span style={flagged ? { color: COMB_STEP_COLOR } : undefined}>
          Curvature step {Math.round(step.jump * 100)}%
        </span>
      );
  }
  return (
    <div className="space-y-0.5 text-xs text-muted-foreground" aria-label="Curvature at this point">
      <div className="font-medium">Bend radius</div>
      <div className="tabular-nums">
        {interior ? (
          <>
            ← {radius(before)} · → {radius(after)}
          </>
        ) : (
          radius(before ?? after)
        )}
      </div>
      {status && <div className="tabular-nums">{status}</div>}
    </div>
  );
}

/**
 * Numeric editor for the selected control point — port of the legacy
 * `ControlPointInfo`. Edits the on-curve endpoint (X/Y), numeric tangent-handle
 * X/Y fields (prev + next), toggles smooth/corner continuity and the handle-angle
 * lock, deletes interior points, and offers horizontal/vertical tangent alignment
 * buttons.
 */
export function ControlPointInspector({
  store,
  units,
}: {
  store: StoreApi<BoardState>;
  units: LengthUnit;
}) {
  const board = useSyncExternalStore(store.subscribe, () => store.getState().board);
  const selection = useSyncExternalStore(store.subscribe, () => store.getState().selection);

  if (!board || !selection) {
    return (
      <p className="text-xs text-muted-foreground">
        Double-click a curve to add a point. Click a point to edit it here; press Delete to remove
        it.
      </p>
    );
  }

  const spline = getTargetSpline(board, selection.target);
  const knot = spline.knots[selection.index];
  if (!knot) return null; // selection went stale (e.g. just deleted)

  const { target, index } = selection;
  const [splineXLabel, splineYLabel] = coordinateLabels(target);
  const deletable = canDeleteKnot(spline, index, target);
  const hold = blankHold(target, spline, index);
  // Lying a slice's apex handles flat would push one out past the apex line, where it would
  // collapse onto the point; the store refuses it, so the button says so.
  const flatAligned = target.kind === 'crossSection' && alignTangentsHorizontal(spline, index);
  const noFlat = flatAligned && constrainSectionToBlank(spline, flatAligned) !== flatAligned;
  const setEnd = (x: number, y: number) =>
    store.getState().moveControlPoint(target, index, { x, y });

  return (
    <div className="space-y-2">
      <div className="text-xs text-muted-foreground">
        {targetLabel(target)} · point {index + 1}/{spline.knots.length}
      </div>

      {/* Endpoint */}
      <div className="text-xs font-medium text-muted-foreground">
        {hold ? `${hold.name} · ${hold.note}` : 'Endpoint'}
      </div>
      <CoordInput
        group="Endpoint"
        label={splineXLabel}
        valueCm={knot.end.x}
        units={units}
        onCommit={(x) => setEnd(x, knot.end.y)}
        disabled={hold?.locked.x}
        title={hold?.locked.x ? hold.hint : undefined}
      />
      <CoordInput
        group="Endpoint"
        label={splineYLabel}
        valueCm={knot.end.y}
        units={units}
        onCommit={(y) => setEnd(knot.end.x, y)}
        disabled={hold?.locked.y}
        title={hold?.locked.y ? hold.hint : undefined}
      />

      {/* Tangent handles, toward the previous and the next segment */}
      <HandleFields
        store={store}
        target={target}
        index={index}
        knot={knot}
        which="prev"
        units={units}
      />
      <HandleFields
        store={store}
        target={target}
        index={index}
        knot={knot}
        which="next"
        units={units}
      />

      <CurvatureReadout spline={spline} index={index} units={units} />

      {/* Controls row */}
      <div className="flex items-center gap-2 pt-1">
        <Button
          size="sm"
          variant={knot.continuous ? 'secondary' : 'outline'}
          className="flex-1"
          onClick={() => store.getState().setContinuous(target, index, !knot.continuous)}
          title="Toggle smooth (collinear tangents) vs corner"
        >
          {knot.continuous ? 'Smooth' : 'Corner'}
        </Button>
        <LockToggle store={store} target={target} index={index} knot={knot} className="shrink-0" />
        <Button
          size="sm"
          variant="ghost"
          disabled={!deletable}
          onClick={() => store.getState().deleteControlPoint(target, index)}
          title={whyKnotIsKept(spline, index, target) ?? 'Delete this point (Del)'}
        >
          Delete
        </Button>
      </div>

      {/* Tangent alignment buttons — port of the legacy ControlPointInfo mask buttons */}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          className="flex-1 font-mono"
          disabled={noFlat}
          onClick={() => store.getState().alignTangentsHorizontal(target, index)}
          title={
            noFlat
              ? "A handle laid flat here would reach past the slice's apex, the outline's width"
              : 'Align both tangent handles to horizontal axis, preserving their lengths. A locked point stays locked, now horizontal.'
          }
        >
          —
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="flex-1 font-mono"
          onClick={() => store.getState().alignTangentsVertical(target, index)}
          title="Align both tangent handles to vertical axis, preserving their lengths. A locked point stays locked, now vertical."
        >
          |
        </Button>
      </div>
    </div>
  );
}
