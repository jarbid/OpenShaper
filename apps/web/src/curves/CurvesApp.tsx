// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The new engine's screen (`/app?engine=curves`, docs/design/core-design.md, 5): a step's drawing, the outline from above
 * or the rocker and the deck's centre line from the side, under the board in 3D. Its document is the board of curves itself; it
 * starts from one of the five starting boards and is not saved anywhere, and the person's own board is never read.
 *
 * The layout is the workspace's: the steps, the board over its drawing, and one panel. The steps that have no editor on
 * this engine yet are listed and off.
 */
import type { ExactAnalysisMode, SurfaceAnalysis } from '@openshaper/render3d/looks';
import { surfaceStatus } from '@openshaper/render3d/looks';
import type { SurfaceViewHandle } from '@openshaper/render3d/surface-view';
import type { OutlineSpot } from '@openshaper/board2/core/outline-reader';
import { createCurvesStore, type CurvesStore } from '@openshaper/store/curves';
import { Button, cn, Panel, PanelBody, Select } from '@openshaper/ui';
import { FlipHorizontal2, Redo2, Undo2 } from 'lucide-react';
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { AnalysisLegend } from '../AnalysisLegend';
import { Brandmark } from '../components/brandmark';
import { SpecRow } from '../components/spec-row';
import { UnitSelect } from '../components/unit-select';
import {
  DEFAULT_LENGTH_UNIT,
  lengthUnitByKey,
  localizeLengths,
  NO_VALUE,
  type LengthUnit,
} from '../lengths';
import { LOOK_GROUPS, type LookAvailability } from '../look';
import { BOARD_COLOR, type LookSettings } from '../look-settings';
import { LookMenu } from '../LookMenu';
import { PatchKey } from '../PatchKey';
import { readRaw, writeRaw } from '../persisted';
import { EDIT_SHORTCUTS, isTextEntry, matches } from '../shortcut-keys';
import { useIsDesktop, useViewOnlyLayout } from '../useMediaQuery';
import { SplitPane } from '../workspace/SplitPane';
import { STEPS, type StepId } from '../workspace/step-list';
import {
  canRemove,
  countOf,
  movePoint,
  placeOf,
  removePoint,
  type BoardPoint,
} from './board-points';
import { spawnCurvesWorker, type SpawnCurvesWorker } from './drawer';
import { READER, STARTERS } from './engine';
import { OutlinePanel } from './OutlinePanel';
import { OutlineView } from './OutlineView';
import { nudgeStep } from './panel-parts';
import { PaneHeader, ToolPanel } from './parts';
import { RockerPanel } from './RockerPanel';
import { sideBounds, type SideCurve } from './side-view';
import { SideView } from './SideView';
import { timeThisComputer, type DragTimes } from './timed-drag';
import { useCurvesSurface, type CurvesView } from './use-curves-surface';

const SurfaceView = lazy(() => import('@openshaper/render3d/surface-view'));

/** Every look this surface has; there is no other board here to measure it against. */
const LOOKS = LOOK_GROUPS.map((g) => ({ ...g, looks: g.looks.filter((l) => l.needs !== 'ghost') }));
const ALL: LookAvailability = { exact: null, ghost: null, patches: true };
/** The looks that paint by the surface's own curvature. */
const BY_CURVATURE: ReadonlySet<LookSettings['analysis']> = new Set<ExactAnalysisMode>([
  'mean-curvature',
  'gaussian-curvature',
  'rail-radius',
]);
const ONE_RAIL = { plus: [], minus: [] };

/** The board in 3D, with its look. */
const Board = memo(function Board({
  store,
  view,
  settings,
  units,
}: {
  store: CurvesStore;
  view: CurvesView;
  settings: LookSettings;
  units: LengthUnit;
}) {
  const scene = useRef<SurfaceViewHandle>(null);
  // the menu offers no other
  const analysis = settings.analysis as SurfaceAnalysis;
  const name = useStore(store, (s) => s.name);
  // the frame is a new board's, not each edit's
  const box = useMemo(() => {
    const { board } = store.getState();
    const { maxY } = sideBounds(board);
    const y = 2 * Math.max(...board.outline.points.map((p) => p.out));
    return { name, x: board.length, y, z: maxY };
  }, [store, name]);
  return (
    <div className="relative h-full" data-testid="curves-3d" data-drawn={view.surface !== null}>
      <Suspense fallback={null}>
        <SurfaceView
          ref={scene}
          surface={view.surface}
          box={box}
          lighting={settings.lighting}
          material={settings.material}
          color={settings.color}
          analysis={analysis}
        />
      </Suspense>
      {!view.surface && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted-foreground">
          {view.failed ? 'The new engine did not start in this browser.' : 'Building the board…'}
        </p>
      )}
      <Button
        size="sm"
        variant="secondary"
        aria-label="Turn the board over"
        title="Turn the board over"
        className="absolute bottom-28 right-9 px-2"
        onClick={() => scene.current?.turnOver()}
      >
        <FlipHorizontal2 aria-hidden className="size-4" />
      </Button>
      {analysis === 'patches' ? (
        <PatchKey zones={ONE_RAIL} />
      ) : (
        <AnalysisLegend status={surfaceStatus(analysis, view.surface)} units={units} />
      )}
    </div>
  );
});

/** The steps here: the older editor's, but that the tail is part of the outline. */
const HERE = STEPS.filter((s) => s.id !== 'tail').map((s) =>
  s.id === 'outline' ? { ...s, label: 'Outline and tail' } : s,
);
/** The steps that have an editor on this engine. */
type EditorId = Extract<StepId, 'outline' | 'rocker'>;
const EDITORS: Readonly<Record<EditorId, { readonly title: string; readonly hint: string }>> = {
  outline: {
    title: 'Outline and tail',
    hint: 'Drag a point, or double-click the blue line to add one.',
  },
  rocker: { title: 'Rocker and foil', hint: 'Drag a point, or double-click a line to add one.' },
};
const isEditor = (id: StepId): id is EditorId => id in EDITORS;

/** The steps of a board, in the order it is shaped: the ones that have an editor here, and the ones to come. */
function Steps({ step, onStep }: { step: EditorId; onStep: (id: EditorId) => void }) {
  return (
    <nav
      aria-label="Design steps"
      className="flex w-[168px] shrink-0 flex-col gap-0.5 overflow-y-auto rounded-lg border border-border bg-card p-1.5"
    >
      {HERE.map(({ id, label, icon: Icon }) => {
        const here = id === step;
        const ready = isEditor(id);
        return (
          <Button
            key={id}
            size="sm"
            variant={here ? 'secondary' : 'ghost'}
            aria-current={here ? 'step' : undefined}
            disabled={!ready}
            onClick={() => ready && onStep(id)}
            className="h-11 w-full shrink-0 justify-start px-2 text-sm"
          >
            <Icon aria-hidden />
            <span className="flex min-w-0 flex-col items-start leading-tight">
              <span className="max-w-full truncate">{label}</span>
              {!ready && (
                <span className="text-[11px] font-normal text-muted-foreground">Not yet</span>
              )}
            </span>
          </Button>
        );
      })}
    </nav>
  );
}

const ms = (t: number): string => `${t.toFixed(0)} ms`;
const timesText = ({ usual, slow }: DragTimes): string => `${ms(usual)}, slowest ${ms(slow)}`;

/** How fast this computer follows a drag: the last one made, and the heaviest there is, run by itself. */
function Speed({
  store,
  last,
  spawn,
}: {
  store: CurvesStore;
  last: DragTimes | null;
  spawn: SpawnCurvesWorker;
}) {
  const [test, setTest] = useState<DragTimes | 'running' | 'failed' | null>(null);
  const run = () => {
    setTest('running');
    timeThisComputer(store.getState().board, spawn).then(
      (t) => setTest(t ?? 'failed'),
      () => setTest('failed'),
    );
  };
  return (
    <section
      aria-label="Speed"
      className="flex flex-col gap-1.5 border-t border-border pt-3 text-xs"
    >
      <h3 className="text-sm font-medium">Speed on this computer</h3>
      <SpecRow label="Your last drag" value={last ? timesText(last) : NO_VALUE} />
      <SpecRow
        label="Heaviest drag"
        value={
          test === null
            ? NO_VALUE
            : test === 'running'
              ? 'Timing…'
              : test === 'failed'
                ? 'Could not be timed'
                : timesText(test)
        }
      />
      <Button size="sm" variant="secondary" disabled={test === 'running'} onClick={run}>
        Time this computer
      </Button>
      <p className="text-muted-foreground">
        From a move of your hand to the new shape. Under about 30 ms feels live. The heaviest drag
        is the outline’s. The button runs one for you without showing it, so its times leave out
        drawing on the screen, which your own drags count.
      </p>
    </section>
  );
}

/** The arrow keys, and how each moves a point: along the board, and up. */
const ARROWS: Readonly<Record<string, readonly [along: number, up: number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

export interface CurvesAppProps {
  /** Tests give an engine without a worker. */
  spawn?: SpawnCurvesWorker;
}

export function CurvesApp({ spawn = spawnCurvesWorker }: CurvesAppProps) {
  const [store] = useState(() => createCurvesStore(STARTERS[0]!, READER));
  const [settings, setSettings] = useState<LookSettings>({
    analysis: 'patches',
    material: 'gloss',
    lighting: 'studio',
    color: BOARD_COLOR,
  });
  const [unitKey, setUnitKey] = useState(() => readRaw('bs.lengthUnit') ?? DEFAULT_LENGTH_UNIT.key);
  const units = lengthUnitByKey(unitKey);
  const [step, setStep] = useState<EditorId>('outline');
  const [comb, setComb] = useState(false);
  // a point is known by its number, so it is chosen only while the curves have as many as when it was
  const [pick, setPick] = useState<{ point: BoardPoint; of: number } | null>(null);
  const count = useStore(store, (s) => pick && countOf(s.board, pick.point));
  const chosen = pick && pick.of === count ? pick.point : null;
  const choose = useCallback(
    (point: BoardPoint | null) =>
      setPick(point && { point, of: countOf(store.getState().board, point) }),
    [store],
  );
  const add = useCallback(
    (curve: SideCurve, at: number) => {
      const before = store.getState().board;
      store.getState().addPoint(at);
      const { board } = store.getState();
      if (board !== before) choose({ curve, i: board[curve].findIndex((p) => p[0] === at) });
    },
    [store, choose],
  );
  const addSpot = useCallback(
    (spot: OutlineSpot) => {
      const before = store.getState().board;
      store.getState().addOutlinePoint(spot);
      if (store.getState().board !== before) choose({ curve: 'outline', i: spot.after + 1 });
    },
    [store, choose],
  );
  const remove = useCallback(() => {
    const s = store.getState();
    if (!chosen || s.editing || !canRemove(s.board, chosen)) return;
    removePoint(s, chosen);
    setPick(null);
  }, [store, chosen]);
  const goTo = useCallback((id: EditorId) => {
    setStep(id);
    setPick(null);
  }, []);
  const viewOnly = useViewOnlyLayout();
  const isDesktop = useIsDesktop();
  const view = useCurvesSurface(store, BY_CURVATURE.has(settings.analysis), spawn);
  const name = useStore(store, (s) => s.name);
  const refusal = useStore(store, (s) => s.refusal);
  const canUndo = useStore(store, (s) => s.past.length > 0);
  const canRedo = useStore(store, (s) => s.future.length > 0);

  const changeUnits = useCallback((key: string) => {
    setUnitKey(key);
    writeRaw('bs.lengthUnit', key);
  }, []);
  const open = (to: string) => {
    const starter = STARTERS.find((s) => s.name === to);
    if (!starter) return;
    setPick(null);
    store.getState().open(starter.name, starter.board);
  };

  useEffect(() => {
    if (viewOnly) return;
    // a held arrow key is one undo step
    let nudging = false;
    const stop = () => {
      if (nudging) store.getState().endEdit();
      nudging = false;
    };
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField = target !== null && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      const { board, undo, redo, editing, beginEdit } = store.getState();
      const arrow = ARROWS[e.key];
      if (arrow && chosen && !inField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (editing && !nudging) return;
        if (!nudging) beginEdit();
        nudging = true;
        const by = nudgeStep(units, e.shiftKey);
        const { x, y } = placeOf(board, chosen);
        movePoint(store.getState(), chosen, x + arrow[0] * by, y + arrow[1] * by);
        return;
      }
      const key = STEPS.find((s) => s.key === e.key)?.id;
      const to = key === 'tail' ? 'outline' : key;
      if (to && isEditor(to) && !inField && !editing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        goTo(to);
        return;
      }
      const acts: Partial<Record<string, () => void>> = {
        undo,
        redo,
        'redo-alt': redo,
        'delete-point': chosen ? remove : undefined,
      };
      const hit = EDIT_SHORTCUTS.find(
        (s) => acts[s.id] && matches(s, e, inField, isTextEntry(target)),
      );
      if (!hit) return;
      e.preventDefault();
      if (!editing) acts[hit.id]!();
    };
    const onKeyUp = (e: KeyboardEvent) => e.key in ARROWS && stop();
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', stop);
    return () => {
      stop();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', stop);
    };
  }, [store, viewOnly, chosen, units, remove, goTo]);

  const said = view.refused
    ? `This cannot be built. ${localizeLengths(view.refused, units)} Let go here and the board goes back to how it was.`
    : refusal
      ? `Your last change was taken back. ${localizeLengths(refusal, units)}`
      : null;

  const drawing = (
    <Panel className="flex h-full min-h-0 flex-col">
      <PaneHeader title={EDITORS[step].title}>
        <span className="truncate text-xs text-muted-foreground">
          {viewOnly ? 'Tail on the left' : `${EDITORS[step].hint} Tail on the left.`}
        </span>
        {!isDesktop && (
          <div role="group" aria-label="Design steps" className="flex shrink-0 gap-1">
            {HERE.filter((s) => isEditor(s.id)).map(({ id, label, icon: Icon }) => (
              <Button
                key={id}
                size="sm"
                variant={id === step ? 'secondary' : 'ghost'}
                aria-label={label}
                aria-pressed={id === step}
                className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                onClick={() => goTo(id as EditorId)}
              >
                <Icon aria-hidden />
              </Button>
            ))}
          </div>
        )}
      </PaneHeader>
      <PanelBody className="relative min-h-0 flex-1 p-0">
        {step === 'outline' ? (
          <OutlineView
            store={store}
            units={units}
            editable={!viewOnly}
            chosen={chosen}
            comb={comb}
            onChoose={choose}
            onAdd={addSpot}
          />
        ) : (
          <SideView
            store={store}
            units={units}
            editable={!viewOnly}
            chosen={chosen}
            comb={comb ? (chosen?.curve === 'deck' ? 'deck' : 'rocker') : null}
            onChoose={choose}
            onAdd={add}
          />
        )}
        <p
          role="status"
          data-testid="curves-refusal"
          className={cn(
            'absolute left-2 right-40 top-2 w-fit rounded-md border border-destructive bg-card px-3 py-1.5 text-sm shadow-sm',
            !said && 'hidden',
          )}
        >
          {said}
        </p>
      </PanelBody>
    </Panel>
  );

  return (
    <div className="flex h-full flex-col" data-testid="curves-app">
      <header className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-2 py-1 text-card-foreground">
        <a
          href="/"
          aria-label="OpenShaper home"
          className="flex items-center gap-2 px-1.5 font-semibold hover:text-primary pointer-coarse:min-h-11"
        >
          <Brandmark className="h-6 w-6" />
        </a>
        <Select aria-label="Board" value={name} onChange={(e) => open(e.target.value)}>
          {STARTERS.map((s) => (
            <option key={s.name}>{s.name}</option>
          ))}
        </Select>
        {!viewOnly && (
          <>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Undo"
              disabled={!canUndo}
              onClick={() => store.getState().undo()}
            >
              <Undo2 className="size-4" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Redo"
              disabled={!canRedo}
              onClick={() => store.getState().redo()}
            >
              <Redo2 className="size-4" />
            </Button>
          </>
        )}
        <p className="order-last min-w-0 basis-full px-1.5 text-xs text-muted-foreground sm:order-none sm:flex-1 sm:basis-0">
          <strong className="font-semibold text-foreground">New engine, first try.</strong> Nothing
          here is saved, and your own board is not touched.
        </p>
        <UnitSelect value={unitKey} onChange={changeUnits} />
        <a
          href="/app"
          className="px-2 text-sm text-primary hover:underline pointer-coarse:min-h-11 pointer-coarse:content-center"
        >
          Normal editor
        </a>
      </header>
      <main className="flex min-h-0 flex-1 gap-3 p-3">
        {isDesktop && <Steps step={step} onStep={goTo} />}
        <SplitPane
          className="min-h-0 min-w-0 flex-1"
          top={
            <Panel className="flex h-full min-h-0 flex-col">
              <PaneHeader title="3D">
                <LookMenu
                  settings={settings}
                  onChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
                  available={ALL}
                  groups={LOOKS}
                  viewOnly
                />
              </PaneHeader>
              <PanelBody className="min-h-0 flex-1 p-0">
                <Board store={store} view={view} settings={settings} units={units} />
              </PanelBody>
            </Panel>
          }
          bottom={drawing}
        />
        {!viewOnly && (
          <aside aria-label="Board panels" className="flex min-h-0 w-72 shrink-0 flex-col">
            <ToolPanel title={EDITORS[step].title}>
              {step === 'outline' ? (
                <>
                  <OutlinePanel
                    store={store}
                    view={view}
                    chosen={chosen}
                    comb={comb}
                    units={units}
                    onAdd={addSpot}
                    onRemove={remove}
                    onComb={setComb}
                  />
                  <p className="text-xs text-muted-foreground">
                    On the drawing, pull a point of the blue side: the other side does the same. The
                    rails, the deck and the bottom follow.
                  </p>
                </>
              ) : (
                <>
                  <RockerPanel
                    store={store}
                    view={view}
                    chosen={chosen?.curve === 'outline' ? null : chosen}
                    comb={comb}
                    units={units}
                    onAdd={add}
                    onRemove={remove}
                    onComb={setComb}
                  />
                  <p className="text-xs text-muted-foreground">
                    On the drawing, the blue line is the rocker: pull a point and the board bends,
                    as thick as it was. The white line is the deck: pull a point for a thicker or
                    thinner board there. Zoom in to reach its points where the board is thin.
                  </p>
                </>
              )}
              <Speed store={store} last={view.times} spawn={spawn} />
            </ToolPanel>
          </aside>
        )}
      </main>
    </div>
  );
}
