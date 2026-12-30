// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The new engine's screen (`/app?engine=curves`, docs/design/core-design.md, 5): a step's drawing, the outline or the fins
 * from above, the rocker and the deck's centre line from the side, or the board cut across for its deck, bottom and rails,
 * under the board in 3D. Its document is the board of curves itself, saved as a file of its own and kept in the browser
 * (`board-desk.ts`). The older editor's board is never read.
 *
 * The layout is the workspace's: the steps, the board over its drawing, and one panel. The steps that have no editor on
 * this engine yet are listed and off.
 */
import type { ExactAnalysisMode, SurfaceAnalysis } from '@openshaper/render3d/looks';
import type { PatchName, PatchPick } from '@openshaper/render3d/patches';
import { surfaceStatus } from '@openshaper/render3d/looks';
import type { BoardSide, SurfaceViewHandle } from '@openshaper/render3d/surface-view';
import type { CurvesBoard } from '@openshaper/board2/core';
import type { OutlineSpot } from '@openshaper/board2/core/outline-reader';
import {
  contourAt,
  contoursIn,
  moreEdges,
  type CurvesStore,
  type RailNumber,
} from '@openshaper/store/curves';
import { Button, cn, Panel, PanelBody } from '@openshaper/ui';
import { FlipHorizontal2, Redo2, TriangleAlert, Undo2 } from 'lucide-react';
import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useStore } from 'zustand';
import { AnalysisLegend } from '../AnalysisLegend';
import { Brandmark } from '../components/brandmark';
import { SpecRow } from '../components/spec-row';
import { UnitSelect } from '../components/unit-select';
import {
  DEFAULT_LENGTH_UNIT,
  fmtLen,
  lengthUnitByKey,
  localizeLengths,
  NO_VALUE,
  type LengthUnit,
} from '../lengths';
import { LEVELS_LOOK, LOOK_GROUPS, type LookAvailability } from '../look';
import { BOARD_COLOR, type LookSettings } from '../look-settings';
import { LookMenu } from '../LookMenu';
import { PatchKey } from '../PatchKey';
import { readRaw, writeRaw } from '../persisted';
import { EDIT_SHORTCUTS, isTextEntry, matches } from '../shortcut-keys';
import { useIsDesktop, useMediaQuery, useViewOnlyLayout } from '../useMediaQuery';
import { SplitPane } from '../workspace/SplitPane';
import { STEPS, type StepId } from '../workspace/step-list';
import { BoardNumbers, useOpenedNumbers, type Numbers } from './BoardNumbers';
import {
  canRemove,
  countOf,
  nudgePoint,
  onSide,
  removePoint,
  samePoint,
  type BoardPoint,
} from './board-points';
import { boardHandles, grabHandle } from './board-handles';
import { createDesk } from './board-desk';
import { ConversionPanel } from './ConversionPanel';
import { PictureFine, PicturePanel } from './PicturePanel';
import { createPictures } from './picture-store';
import { Traced } from './Traced';
import { TesterGuide } from './TesterGuide';
import { BottomPanel } from './BottomPanel';
import { DeckPanel } from './DeckPanel';
import { ExportMenu } from './ExportMenu';
import { spawnCurvesWorker, type SpawnCurvesWorker } from './drawer';
import { FileMenu } from './FileMenu';
import { Finding } from './Finding';
import type { Command } from '../CommandPalette';
import { FinsPanel } from './FinsPanel';
import { FinsView } from './FinsView';
import type { FilmedBoard } from './ShareVideo';
import {
  foamLimits,
  keepFoamLimits,
  readFoamLimits,
  thinPlace,
  type FoamLimits,
} from './foam-limits';
import { notchPoints } from './outline-view';
import { OutlinePanel } from './OutlinePanel';
import { cutFor, halfOf } from './half';
import { OutlineView } from './OutlineView';
import { lookStore } from './paper';
import { PaneHeader, ToolPanel } from './parts';
import { RailCurveView } from './RailCurveView';
import { RailsPanel } from './RailsPanel';
import { RockerPanel } from './RockerPanel';
import { cutPoints, holdCut, slideCut, tapeOf, type CutPart } from './section-view';
import { SectionView } from './SectionView';
import { sideBounds, type SideCurve } from './side-view';
import { SideView } from './SideView';
import { timeThisComputer, type DragTimes } from './timed-drag';
import { useCurvesSurface, type CurvesView } from './use-curves-surface';
import { COMPARE_WITH, useCompare, useGhost, type Compare, type Ghost } from './use-ghost';

const SurfaceView = lazy(() => import('@openshaper/render3d/surface-view'));

/** Every look this surface has; there is no other board here to measure it against. */
const LOOKS = LOOK_GROUPS.map((g) => ({
  ...g,
  looks: [
    ...g.looks.filter((l) => l.needs !== 'ghost'),
    ...(g.id === LEVELS_LOOK.group ? [LEVELS_LOOK] : []),
  ],
}));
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
  opened,
  compare,
  ghost,
  side,
  onPick,
  onFinPick,
  part,
  contour,
  line,
  onCut,
}: {
  store: CurvesStore;
  view: CurvesView;
  settings: LookSettings;
  units: LengthUnit;
  /** The numbers of the board as it was opened. */
  opened: Numbers | null;
  compare: Compare;
  ghost: Ghost | null;
  /** The side of the board to see, or null: as the person has it. */
  side: BoardSide | null;
  /** A part of the board was tapped, or a fin. */
  onPick: (pick: PatchPick | null) => void;
  onFinPick: (fin: number) => void;
  /** The step's part of the cut board, whose handles the board has; null where it has none, as on a phone. */
  part: CutPart | null;
  contour: number;
  line: number;
  onCut: (at: number) => void;
}) {
  const scene = useRef<SurfaceViewHandle>(null);
  const finColor = useSyncExternalStore(lookStore.subscribe, lookStore.get).fins;
  // the menu offers no other
  const analysis = settings.analysis as SurfaceAnalysis;
  const name = useStore(store, (s) => s.name);
  // the frame is a new board's, not each edit's
  const box = useMemo(() => {
    const { board } = store.getState();
    const { maxY } = sideBounds(board);
    const points = [...board.outline.points, ...(board.right?.outline?.points ?? [])];
    const y = 2 * Math.max(...points.map((p) => p.out));
    return { name, x: board.length, y, z: maxY };
  }, [store, name]);
  const mark = useMemo(() => view.cut && tapeOf(view.cut), [view.cut]);
  const editing = useStore(store, (s) => s.editing);
  // only a step that has handles hears of every move of a drag
  const stored = useStore(store, (s) => (part ? s.board : null));
  const inHand = useStore(store, (s) => s.side);
  // the handles are on the side in hand
  const board = useMemo(() => stored && halfOf(stored, inHand), [stored, inHand]);
  const handles = useMemo(
    () =>
      part && board && view.surface
        ? boardHandles(
            view.surface,
            board,
            view.cut,
            part,
            contour,
            line,
            stored !== board ? (inHand === 'right' ? -1 : 1) : undefined,
            stored!,
          )
        : undefined,
    [view.surface, view.cut, board, stored, inHand, part, contour, line],
  );
  const grab = useCallback(
    (id: string) => grabHandle(store, id, part!, contour, onCut, line),
    [store, part, contour, onCut, line],
  );
  useEffect(() => {
    if (side) scene.current?.show(side);
  }, [side]);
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
          levels={levelsIn(units)}
          onPatchPick={onPick}
          mark={mark}
          fins={view.fins?.bodies ?? null}
          finColor={finColor}
          onFinPick={onFinPick}
          {...(handles && { handles, onGrab: grab })}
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
      <BoardNumbers
        numbers={view.numbers}
        opened={opened}
        editing={editing}
        units={units}
        compare={compare}
        choices={COMPARE_WITH}
        otherName={ghost?.name ?? ''}
        other={ghost?.numbers ?? null}
      />
      {analysis === 'patches' ? (
        <PatchKey zones={ONE_RAIL} shares />
      ) : analysis === 'levels' ? (
        <p className="pointer-events-none absolute bottom-2 left-2 rounded-md border border-border bg-card/90 px-2 py-1 text-xs">
          {levelsKey(units)}
        </p>
      ) : (
        <AnalysisLegend status={surfaceStatus(analysis, view.surface)} units={units} />
      )}
    </div>
  );
});

/** The level lines' step, and every how many is stronger: a millimetre and five, or a 32nd of an inch and four. */
const inInches = (units: LengthUnit): boolean => units.key === 'in' || units.key === 'ftin';
const levelsIn = (units: LengthUnit) =>
  inInches(units) ? { step: 2.54 / 32, every: 4 } : { step: 0.1, every: 5 };
const levelsKey = (units: LengthUnit): string =>
  `${inInches(units) ? 'A line every 1/32″ of height, a stronger one every 1/8″' : 'A line every 1 mm of height, a stronger one every 5 mm'}, from the centre line.`;

/** The steps here: the older editor's, but that the tail is part of the outline. */
const HERE = STEPS.filter((s) => s.id !== 'tail').map((s) =>
  s.id === 'outline' ? { ...s, label: 'Outline and tail' } : s,
);
/** The steps that have an editor on this engine. */
type EditorId = Extract<StepId, 'outline' | 'rocker' | 'deck' | 'bottom' | 'rails' | 'fins'>;
interface Editor {
  readonly title: string;
  readonly hint: string;
  /** Which way round the board is on its drawing. */
  readonly way: string;
  /** It works on the board cut across, and on this part of it. */
  readonly part?: CutPart;
  /** The side of the board that it shapes, which is then the one to see. */
  readonly side?: BoardSide;
}
const [TAIL_LEFT, NOSE_UP] = ['Tail on the left', 'Nose up'] as const;
const EDITORS: Readonly<Record<EditorId, Editor>> = {
  outline: {
    title: 'Outline and tail',
    hint: 'Drag a point, or double-click the coloured line to add one.',
    way: TAIL_LEFT,
  },
  rocker: {
    title: 'Rocker and foil',
    hint: 'Drag a point, or double-click a line to add one.',
    way: TAIL_LEFT,
  },
  deck: {
    title: 'Deck',
    hint: 'Slide the orange line to where you want to look, then drag a point.',
    way: NOSE_UP,
    part: 'deck',
    side: 'deck',
  },
  bottom: {
    title: 'Bottom',
    hint: 'Pull the handles on the small outline to make a band longer or shorter, or to move a channel’s line.',
    way: NOSE_UP,
    part: 'bottom',
    side: 'bottom',
  },
  rails: {
    title: 'Rails',
    hint: 'Slide the orange line to where you want to look, then drag a point.',
    way: NOSE_UP,
    part: 'rail',
  },
  fins: {
    title: 'Fins',
    hint: 'Drag a fin along the board, or in and out.',
    way: TAIL_LEFT,
    side: 'bottom',
  },
};
const isEditor = (id: StepId): id is EditorId => id in EDITORS;
/** The step that shapes a part of the board that is tapped in 3D. */
const SHAPED_AT: Readonly<Partial<Record<PatchName, EditorId>>> = {
  deck: 'deck',
  bottom: 'bottom',
  rail: 'rails',
  tailEdge: 'outline',
  corner: 'outline',
};

/** A step that is not the chosen one, under the pointer: outlined, so that only the chosen one is filled. */
const UNCHOSEN =
  'hover:bg-transparent hover:text-inherit hover:ring-1 hover:ring-inset hover:ring-border';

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
            className={cn('h-11 w-full shrink-0 justify-start px-2 text-sm', !here && UNCHOSEN)}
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

/** Where the board is cut until somebody cuts it somewhere else. */
const MIDDLE = 0.5;

/** The board cut where its concave or vee `i` is seen: at `at` if it is there, or else in the middle of it. */
function cutOn(board: CurvesBoard, i: number, at: number): number {
  const places = contoursIn(board)[i]?.places;
  if (!places || (at >= places[0] && at <= places[3])) return at;
  return holdCut(board, (places[1] + places[2]) / 2);
}

export interface CurvesAppProps {
  /** Tests give an engine without a worker. */
  spawn?: SpawnCurvesWorker;
}

/** The board to make a video of: the one in the store, once it is drawn and measured. */
const filmable = (view: CurvesView, board: unknown): FilmedBoard | null => {
  const { surface, fins, numbers, numbersOf } = view;
  const volume = numbers?.volume;
  return surface && numbers && volume !== undefined && numbersOf === board
    ? { surface, fins: fins?.bodies ?? [], numbers: { ...numbers, volume } }
    : null;
};

export function CurvesApp({ spawn = spawnCurvesWorker }: CurvesAppProps) {
  const [desk] = useState(createDesk);
  const { store } = desk;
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
  const count = useStore(store, (s) => pick && countOf(halfOf(s.board, s.side), pick.point));
  // where the board is cut, 0 to 1: the same for every step that cuts it
  const [cutAt, setCutAt] = useState(MIDDLE);
  const { part = null, side = null } = EDITORS[step];
  // the concave or vee that is worked on, by its number: one of those the board has
  const [picked, setContour] = useState(0);
  const contours = useStore(store, (s) => contoursIn(s.board).length);
  const contour = Math.max(0, Math.min(picked, contours - 1));
  // the hard line that is worked on, likewise
  const [pickedLine, setLine] = useState(0);
  const lines = useStore(store, (s) => moreEdges(s.board).length);
  const line = Math.max(0, Math.min(pickedLine, lines - 1));
  // the bottom's own shape is under Fine tune, and is taken hold of only while that is open
  const [fine, setFine] = useState(false);
  const held = part !== 'bottom' || fine;
  // the rail number drawn from tail to nose, which goes with the rails' Fine tune
  const [railNumber, setRailNumber] = useState<RailNumber | null>(null);
  const drawn = step === 'rails' && fine ? railNumber : null;
  const [limits, setLimits] = useState(readFoamLimits);
  const changeLimits = useCallback(({ warn, stop }: FoamLimits) => {
    const next = foamLimits(warn, stop);
    if (!next) return;
    setLimits(next);
    keepFoamLimits(next);
  }, []);
  // a board that came by a link is only looked at, until it is kept
  const visiting = useSyncExternalStore(desk.subscribe, () => desk.view().visiting);
  // what opening an older board did to it takes the place of the step's tools until that has been read
  const conversion = useSyncExternalStore(desk.subscribe, () => desk.view().report);
  const phone = useViewOnlyLayout();
  const viewOnly = phone || visiting;
  const fileCommands = useRef<() => Command[]>(null);
  const exportCommands = useRef<() => Command[]>(null);
  const [pictures] = useState(() => createPictures());
  useEffect(() => {
    if (!viewOnly) void pictures.getState().load();
  }, [pictures, viewOnly]);
  const unpick = useCallback(() => setPick(null), []);
  const isDesktop = useIsDesktop();
  // the tester's guide, which a tester's link has open, but not on a phone
  const [trying, setTrying] = useState(
    () => !phone && new URLSearchParams(window.location.search).get('try') === '1',
  );
  const wide = useMediaQuery('(min-width: 1280px)', true);
  // where it takes their room, the steps are the icons over the drawing
  const listed = isDesktop && (wide || !trying);
  const curvature = BY_CURVATURE.has(settings.analysis);
  const [along, setAlong] = useState(false);
  const cutOfBoth = useCurvesSurface(
    store,
    curvature,
    part && cutAt,
    limits,
    spawn,
    along && step === 'outline',
    settings.analysis === 'levels',
  );
  const inHand = useStore(store, (s) => s.side);
  // the cut is drawn, pulled and measured on the side in hand
  const view = useMemo(() => {
    const { cut, slope, slopeRight } = cutOfBoth;
    const right = inHand === 'right' && slopeRight !== undefined;
    return {
      ...cutOfBoth,
      ...(cut && { cut: cutFor(cut, inHand) }),
      ...(right && { slope: slopeRight, slopeRight: slope }),
    };
  }, [cutOfBoth, inHand]);
  const { cut, slope } = view;
  const compare = useCompare();
  const asOpened = useSyncExternalStore(desk.subscribe, () => desk.view().opened);
  const openedNumbers = useOpenedNumbers(asOpened, view.numbers, view.numbersOf);
  const ghost = useGhost(store, compare, asOpened, part && cutAt, spawn);
  const ghostCut = useMemo(() => ghost?.cut && cutFor(ghost.cut, inHand), [ghost?.cut, inHand]);
  const known = pick && pick.of === count ? pick.point : null;
  // a point of a cut goes where the cut goes, one of a notch's slope where the notch goes, and one of a rail's number is
  // there while that number is drawn
  const chosen = useMemo(() => {
    if (known?.curve === 'railNumber') return known.name === drawn ? known : null;
    if (known?.curve !== 'cut' && known?.curve !== 'notch') return known;
    const points =
      known.curve === 'cut'
        ? cut && part && held && cutPoints(cut, part)
        : slope && fine && notchPoints(slope);
    return (points || []).find((p) => samePoint(p, known)) ?? null;
  }, [known, cut, part, held, slope, fine, drawn]);
  const choose = useCallback(
    (point: BoardPoint | null) =>
      setPick(
        point && {
          point,
          of: countOf(halfOf(store.getState().board, store.getState().side), point),
        },
      ),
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
    if (!chosen || s.editing || !canRemove(halfOf(s.board, s.side), chosen)) return;
    removePoint(s, chosen);
    setPick(null);
  }, [store, chosen]);
  const drawNumber = useCallback((name: RailNumber | null) => {
    setRailNumber(name);
    setPick(null);
  }, []);
  const toContour = useCallback(
    (i: number) => {
      setContour(i);
      setCutAt((at) => cutOn(store.getState().board, i, at));
    },
    [store],
  );
  const goTo = useCallback(
    (id: EditorId) => {
      setStep(id);
      setPick(null);
      if (id === 'bottom')
        setCutAt((at) => (at === MIDDLE ? cutOn(store.getState().board, picked, at) : at));
    },
    [store, picked],
  );
  /** Cuts the bottom at a place, for the concave or vee that is there. */
  const cutBottom = useCallback(
    (at: number) => {
      goTo('bottom');
      setCutAt(at);
      const there = contourAt(store.getState().board, at);
      if (there >= 0) setContour(there);
    },
    [store, goTo],
  );
  const tapped = useCallback(
    (at: PatchPick | null) => {
      const to = at && SHAPED_AT[at.patch];
      if (!to) return;
      const { board } = store.getState();
      const shaped = EDITORS[to].part;
      const share = shaped && slideCut(board, shaped, at.x / board.length);
      if (to === 'bottom' && share) return cutBottom(share);
      goTo(to);
      if (share) setCutAt(share);
    },
    [store, goTo, cutBottom],
  );
  const thin = thinPlace(view.foam, limits);
  const showThin = useCallback(
    (x: number) => {
      const { board } = store.getState();
      cutBottom(holdCut(board, x / board.length));
    },
    [store, cutBottom],
  );
  const finTapped = useCallback(
    (i: number) => {
      goTo('fins');
      choose({ curve: 'fin', i, side: 1 });
    },
    [goTo, choose],
  );
  const refusal = useStore(store, (s) => s.refusal);
  const canUndo = useStore(store, (s) => s.past.length > 0);
  const onScreen = useStore(store, (s) => s.board);
  const canRedo = useStore(store, (s) => s.future.length > 0);

  const changeUnits = useCallback((key: string) => {
    setUnitKey(key);
    writeRaw('bs.lengthUnit', key);
  }, []);
  const opened = useCallback(() => {
    setPick(null);
    setContour(0);
    setLine(0);
    setCutAt(step === 'bottom' ? cutOn(store.getState().board, 0, MIDDLE) : MIDDLE);
  }, [store, step]);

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
      const { undo, redo, editing, beginEdit } = store.getState();
      const arrow = ARROWS[e.key];
      if (arrow && chosen && !inField && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (editing && !nudging) return;
        if (!nudging) beginEdit();
        nudging = true;
        nudgePoint(store.getState(), chosen, arrow, units, e.shiftKey);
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
    ? `${localizeLengths(view.refused, units)} Let go here and the board goes back to how it was.`
    : refusal
      ? `Your last change was taken back. ${localizeLengths(refusal, units)}`
      : null;

  const warned = thin !== null && !viewOnly;
  const drawing = (
    <Panel className="flex h-full min-h-0 flex-col">
      {/* the hint gives way to a warning, and to the step icons where the board is edited */}
      <PaneHeader title={EDITORS[step].title} wraps={warned && !listed}>
        <span
          className={cn(
            'text-right text-xs text-muted-foreground max-sm:hidden',
            (warned || (!listed && (isDesktop || !viewOnly))) && 'hidden',
          )}
        >
          {viewOnly ? EDITORS[step].way : `${EDITORS[step].hint} ${EDITORS[step].way}.`}
        </span>
        {warned && (
          <Button
            size="sm"
            variant="outline"
            data-testid="thin-foam"
            title={`${fmtLen(thin.x, units)} from the tail. The limit is under Bottom, in Fine tune.`}
            className={cn(
              'border-destructive',
              listed ? 'shrink-0' : 'h-auto min-w-0 shrink whitespace-normal py-1 text-left',
            )}
            onClick={() => showThin(thin.x)}
          >
            <TriangleAlert aria-hidden className="size-4 text-destructive" />
            Thin foam, {fmtLen(thin.left, units)}: show where
          </Button>
        )}
        {!listed && (
          // on a narrow phone they share the width
          <div
            role="group"
            aria-label="Design steps"
            className={cn('flex min-w-0 gap-0.5', !warned && 'sm:shrink-0')}
          >
            {HERE.filter((s) => isEditor(s.id)).map(({ id, label, icon: Icon }) => (
              <Button
                key={id}
                size="sm"
                variant={id === step ? 'secondary' : 'ghost'}
                aria-label={label}
                aria-pressed={id === step}
                className={cn(
                  'min-w-0 shrink px-0 pointer-coarse:min-w-0',
                  isDesktop ? 'w-9' : 'w-11',
                  id !== step && UNCHOSEN,
                )}
                onClick={() => goTo(id as EditorId)}
              >
                <Icon aria-hidden />
              </Button>
            ))}
          </div>
        )}
      </PaneHeader>
      <PanelBody className="relative min-h-0 flex-1 p-0">
        {part ? (
          <div
            className={cn(
              'grid h-full min-h-0',
              drawn && 'grid-rows-2 md:grid-cols-2 md:grid-rows-1 xl:grid-cols-[2fr_3fr]',
            )}
          >
            <div className="relative min-h-0 min-w-0">
              <SectionView
                store={store}
                units={units}
                editable={!viewOnly}
                part={part}
                held={held}
                contour={contour}
                line={line}
                cut={cut}
                at={cutAt}
                chosen={chosen}
                ghost={ghostCut}
                onCut={setCutAt}
                onChoose={choose}
              />
            </div>
            {drawn && (
              <div className="relative min-h-0 min-w-0 border-border max-md:border-t md:border-l">
                <RailCurveView
                  key={drawn}
                  store={store}
                  name={drawn}
                  units={units}
                  editable={!viewOnly}
                  chosen={chosen}
                  at={cutAt}
                  ghost={ghost?.board}
                  onChoose={choose}
                  onCut={setCutAt}
                />
              </div>
            )}
          </div>
        ) : step === 'fins' ? (
          <FinsView
            store={store}
            units={units}
            editable={!viewOnly}
            chosen={chosen}
            onChoose={choose}
          />
        ) : step === 'outline' ? (
          <Traced key="outline" view="outline" store={store} pictures={pictures} onPlacing={unpick}>
            {(picture) => (
              <OutlineView
                store={store}
                units={units}
                editable={!viewOnly}
                chosen={chosen}
                comb={comb}
                ghost={ghost?.board}
                picture={viewOnly ? undefined : picture}
                along={view.along}
                slope={view.slope}
                slopeAcross={view.slopeRight}
                sloped={fine}
                onChoose={choose}
                onAdd={addSpot}
              />
            )}
          </Traced>
        ) : (
          <Traced key="side" view="side" store={store} pictures={pictures} onPlacing={unpick}>
            {(picture) => (
              <SideView
                store={store}
                units={units}
                editable={!viewOnly}
                chosen={onSide(chosen)}
                comb={comb ? (chosen?.curve === 'deck' ? 'deck' : 'rocker') : null}
                ghost={ghost?.board}
                picture={viewOnly ? undefined : picture}
                onChoose={choose}
                onAdd={add}
              />
            )}
          </Traced>
        )}
        <p
          role="status"
          data-testid="curves-refusal"
          className={cn(
            'absolute left-2 right-52 top-2 w-fit rounded-md border border-destructive bg-card px-3 py-1.5 text-sm shadow-sm',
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
        <FileMenu
          desk={desk}
          units={units}
          canSave={!viewOnly}
          onOpen={opened}
          onTry={() => setTrying(true)}
          offer={fileCommands}
        />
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
        <p className="order-last min-w-0 flex-1 basis-32 px-1.5 text-xs text-muted-foreground lg:order-none lg:basis-0">
          <strong className="font-semibold text-foreground">New engine, first try.</strong>{' '}
          <span className="sm:max-xl:hidden">
            {viewOnly
              ? 'Boards are kept in this browser.'
              : 'Kept in this browser. Save to a file to keep it safe.'}
          </span>
        </p>
        <ExportMenu
          desk={desk}
          units={units}
          video={filmable(view, onScreen)}
          canRename={!viewOnly}
          offer={exportCommands}
        />
        <UnitSelect value={unitKey} onChange={changeUnits} />
        <Button
          size="sm"
          variant="outline"
          aria-pressed={trying}
          className="max-sm:hidden"
          onClick={() => setTrying((on) => !on)}
        >
          Try this version
        </Button>
        <Finding
          steps={HERE.filter((s) => isEditor(s.id))}
          onStep={(id) => isEditor(id) && goTo(id)}
          looks={LOOKS}
          onLook={(patch) => setSettings((s) => ({ ...s, ...patch }))}
          menus={[fileCommands, exportCommands]}
        />
        <a
          href="/app"
          className="px-2 text-sm text-primary hover:underline pointer-coarse:min-h-11 pointer-coarse:content-center"
        >
          Normal editor
        </a>
      </header>
      <main className="flex min-h-0 flex-1 gap-3 p-3">
        {listed && <Steps step={step} onStep={goTo} />}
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
                <Board
                  store={store}
                  view={view}
                  settings={settings}
                  units={units}
                  opened={openedNumbers}
                  compare={compare}
                  ghost={ghost}
                  side={side}
                  onPick={tapped}
                  onFinPick={finTapped}
                  part={viewOnly ? null : part}
                  contour={contour}
                  line={line}
                  onCut={setCutAt}
                />
              </PanelBody>
            </Panel>
          }
          bottom={drawing}
        />
        {conversion && (
          <ConversionPanel
            report={conversion}
            board={asOpened}
            units={units}
            onKeep={desk.keepConverted}
            onClose={() => {
              desk.closeConverted();
              opened();
            }}
          />
        )}
        {!viewOnly && !conversion && (
          <aside aria-label="Board panels" className="flex min-h-0 w-72 shrink-0 flex-col">
            <ToolPanel title={EDITORS[step].title}>
              {step === 'deck' ? (
                <>
                  <DeckPanel
                    store={store}
                    view={view}
                    chosen={chosen}
                    units={units}
                    at={cutAt}
                    onCut={setCutAt}
                  />
                  <p className="text-xs text-muted-foreground">
                    The drawing is the board cut across at the orange line. Pull a point to raise or
                    lower the deck. The thickness in the middle is set in Rocker and foil.
                  </p>
                </>
              ) : step === 'bottom' ? (
                <>
                  <BottomPanel
                    store={store}
                    view={view}
                    contour={contour}
                    chosen={chosen}
                    units={units}
                    at={cutAt}
                    limits={limits}
                    onContour={toContour}
                    onCut={setCutAt}
                    onFine={setFine}
                    onLimits={changeLimits}
                  />
                  <p className="text-xs text-muted-foreground">
                    The drawing is the board cut across at the orange line, in its true shape. What
                    the concaves and vees change is filled in, and measured where it is most; on the
                    channels’ card it is what the channels cut. The blue band on the small outline
                    is the one you are on: pull its two handles to move its ends, or one of them off
                    the tail.
                  </p>
                </>
              ) : step === 'rails' ? (
                <>
                  <RailsPanel
                    store={store}
                    view={view}
                    chosen={chosen}
                    units={units}
                    at={cutAt}
                    onCut={setCutAt}
                    line={line}
                    onLine={setLine}
                    drawn={drawn}
                    onDraw={drawNumber}
                    onFine={setFine}
                    onRemove={remove}
                  />
                  <p className="text-xs text-muted-foreground">
                    The drawing is the rail at the orange line. Pull the top point for where it
                    begins on the deck, the outer one for its widest point, the lower one for the
                    tuck. The heavy line from the tail on the small outline is its hard edge: pull
                    the two handles to fade it sooner or later.
                  </p>
                </>
              ) : step === 'fins' ? (
                <>
                  <FinsPanel
                    store={store}
                    view={view}
                    chosen={chosen}
                    units={units}
                    onChoose={choose}
                  />
                  <p className="text-xs text-muted-foreground">
                    The drawing is the tail from above: each fin’s base with its box in white, to
                    scale.
                  </p>
                </>
              ) : step === 'outline' ? (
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
                    onFine={setFine}
                    along={along}
                    onAlong={setAlong}
                    picture={<PicturePanel view="outline" pictures={pictures} />}
                    pictureFine={<PictureFine view="outline" pictures={pictures} units={units} />}
                  />
                  <p className="text-xs text-muted-foreground">
                    On the drawing, pull a point of the coloured side: the other side does the same.
                    The rails, the deck and the bottom follow.
                  </p>
                </>
              ) : (
                <>
                  <RockerPanel
                    store={store}
                    view={view}
                    chosen={onSide(chosen)}
                    comb={comb}
                    units={units}
                    onAdd={add}
                    onRemove={remove}
                    onComb={setComb}
                    picture={<PicturePanel view="side" pictures={pictures} />}
                    pictureFine={<PictureFine view="side" pictures={pictures} units={units} />}
                  />
                  <p className="text-xs text-muted-foreground">
                    On the drawing, the coloured line is the rocker: pull a point and the board
                    bends, as thick as it was. The white line is the deck: pull a point for a
                    thicker or thinner board there. Zoom in to reach its points where the board is
                    thin.
                  </p>
                </>
              )}
              <Speed store={store} last={view.times} spawn={spawn} />
            </ToolPanel>
          </aside>
        )}
        {trying && (
          <TesterGuide
            desk={desk}
            lastDrag={view.times}
            units={units.key}
            onClose={() => setTrying(false)}
          />
        )}
      </main>
    </div>
  );
}
