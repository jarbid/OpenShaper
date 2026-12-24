/**
 * Shared presentational building blocks for the app shell: small atoms (labeled
 * rows, selects, toggles), the 3D appearance controls, and the canvas editor pane.
 * Extracted from App so the shell stays an orchestrator and these stay reusable.
 */
import {
  getDeckAtPos,
  getRockerAtPos,
  getThickness,
  getThicknessAtPos,
  getWidthAtPos,
  type Spline,
  type Vec2,
} from '@openshaper/kernel';
import {
  MEASURE_COLORS,
  SplineEditor,
  type Bounds,
  type EditorFrame,
  type EditorOverlays,
  type SectionMarker,
} from '@openshaper/render2d';
import type { CameraPresetId } from '@openshaper/render3d';
import { minusHalf, type SplineTarget } from '@openshaper/store';
import {
  Button,
  Checkbox,
  cn,
  Panel,
  PanelBody,
  PanelHeader,
  PanelTitle,
  Select,
} from '@openshaper/ui';
import { useMemo } from 'react';
import { fmtLen, fmtSmallLen, type LengthUnit } from './format';
import type { Longitudinal, MeasurementAxis } from './longitudinal';
import { SelectedPointEditor, SelectedRefPointEditor } from './ControlPointInspector';
import type { RailsCurve } from './rails-section-pane';
import { activeStore } from './store';
import type { EditorSettings } from './settings';
import { useIsCoarsePointer } from './useMediaQuery';
import {
  ANALYSIS_3D,
  DEVIATION_BAND,
  LIGHTING_3D,
  MATERIAL_3D,
  MODE_3D,
  QUALITY_3D,
  type AnalysisBlock,
  type View3DSettings,
} from './view3d-settings';

export { SpecRow } from './components/spec-row';
export { UnitSelect } from './components/unit-select';

export type EditorKind = 'outline' | 'rocker' | 'crossSection';
/** What a single pane can show — one of the 2D editors or the 3D surface. */
export type SplitPaneKind = EditorKind | '3d';
export type View = 'quad' | 'split' | EditorKind | '3d';

/** The panes a split half can be pointed at, in picker order. */
export const SPLIT_PANE_KINDS: readonly SplitPaneKind[] = [
  'outline',
  'rocker',
  'crossSection',
  '3d',
];

/** Short pane names, for the split pickers. */
export const PANE_LABELS: Record<SplitPaneKind, string> = {
  outline: 'Outline',
  rocker: 'Rocker',
  crossSection: 'Cross-section',
  '3d': '3D',
};

/** The layout tier, as the two media-query answers that gate a view. */
export interface ViewTier {
  isPhone: boolean;
  isDesktop: boolean;
}

/**
 * Whether a view is offered at the current layout tier.
 *
 * Quad stacks its four panes into a scrolling column below `lg`. On a phone that
 * is ~1200px of scroll inside a ~740px viewport, and because every canvas sets
 * `touch-action: none` the column can only be scrolled from the gaps between
 * panes and the pane headers — so most of it is unreachable by the gesture a
 * phone user would naturally try. Phones get the single views instead.
 *
 * Split halves the viewport height between two full-width panes, so it needs a
 * height budget the compact tiers do not have: below `lg` each half would be
 * shorter than the fixed pane height the stacked quad column already settled on,
 * with a pane header eating into it twice. It is a desktop layout, and the tab
 * and its number key are both withheld everywhere else.
 */
export const isViewAvailable = (view: View, { isPhone, isDesktop }: ViewTier): boolean => {
  if (view === 'quad') return !isPhone;
  if (view === 'split') return isDesktop;
  return true;
};

/** Where a tier lands when the view it would otherwise restore is unavailable. */
export const FALLBACK_VIEW: View = 'outline';

// Re-export 3D settings so existing importers from view-toolkit keep working
export { faceSizeFor } from './view3d-settings';
export type { MeshQuality, View3DSettings } from './view3d-settings';

/**
 * A stable header shared by every 2D and 3D editor pane.
 *
 * `PanelHeader`'s `px-4` becomes `px-2` on a coarse pointer. 16px of gutter is
 * cheap on a desktop and expensive on a phone: the cross-section cluster needs
 * every pixel of a 360px row once its controls are at the touch floor, and the
 * pane title beside it is already truncating to nothing at that width.
 */
export function ViewPaneHeader({ className, ...props }: React.ComponentProps<typeof PanelHeader>) {
  return <PanelHeader className={cn('min-h-14 pointer-coarse:px-2', className)} {...props} />;
}

/** Hover hint for the pane titles that toggle between Quad and a single view. */
export const VIEW_TOGGLE_HINT = 'Double-click to switch between this view and Quad';

/**
 * A pane title that doubles as the Quad <-> single-view toggle.
 *
 * Double-click is a mouse-only shorthand — the tab strip and the number keys in
 * `shortcuts.ts` remain the discoverable route, and a tier that does not offer the
 * target view simply ignores it. So the heading only advertises itself when a
 * handler is actually wired: a pointer cursor, the hint above, and `select-none`,
 * without which a double-click leaves the title text highlighted behind the view
 * it just switched to.
 */
export function ViewToggleTitle({
  className,
  onDoubleClick,
  children,
}: {
  className?: string;
  onDoubleClick?: React.MouseEventHandler<HTMLHeadingElement>;
  children: React.ReactNode;
}) {
  return (
    <PanelTitle
      className={cn(onDoubleClick && 'cursor-pointer select-none', className)}
      title={onDoubleClick ? VIEW_TOGGLE_HINT : undefined}
      onDoubleClick={onDoubleClick}
    >
      {children}
    </PanelTitle>
  );
}

/**
 * The pane picker that stands in for a split half's title.
 *
 * Split view is two panes and two choices, so the choice lives where the pane
 * name would otherwise be: the heading *is* the control, and there is no second
 * place to look for it. It replaces `ViewToggleTitle` rather than joining the
 * header actions, because those are the fallback slot of `SelectedPointEditor`
 * and vanish the moment a control point is selected — which is exactly when
 * someone is most likely to want the other half of the board on screen.
 */
export function SplitPaneSelect({
  slot,
  value,
  onChange,
}: {
  slot: 'Top' | 'Bottom';
  value: SplitPaneKind;
  onChange: (kind: SplitPaneKind) => void;
}) {
  const label = `${slot} pane view`;
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value as SplitPaneKind)}
      title={label}
      aria-label={label}
      // Sized and weighted like the `PanelTitle` it stands in for, so the header
      // still reads as a row of pane names rather than a row of form controls.
      className="mr-auto h-8 w-auto shrink-0 border-transparent bg-transparent px-1 text-sm font-medium shadow-none hover:border-input"
    >
      {SPLIT_PANE_KINDS.map((k) => (
        <option key={k} value={k}>
          {PANE_LABELS[k]}
        </option>
      ))}
    </Select>
  );
}

// --- small atoms -----------------------------------------------------------

export function MeasurementAxisSelect({
  value,
  onChange,
}: {
  value: MeasurementAxis;
  onChange: (axis: MeasurementAxis) => void;
}) {
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value as MeasurementAxis)}
      title="Longitudinal measurement axis"
      aria-label="Longitudinal measurement axis"
      className="shrink-0 bg-card text-card-foreground [&>option]:bg-card [&>option]:text-card-foreground"
    >
      <option value="x-axis">x-axis</option>
      <option value="o-curve">o/curve</option>
    </Select>
  );
}

/** A compact typed `<select>`. An option can be disabled, with its reason as its title. */
export function Sel<T extends string>({
  value,
  onChange,
  options,
  title,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; disabled?: boolean; title?: string }[];
  title: string;
}) {
  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      title={title}
      // Denser than the default with a mouse; the coarse-pointer size survives the
      // merge, so a fingertip still gets the full 44px.
      className="h-7 px-1 text-xs"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} disabled={o.disabled} title={o.title}>
          {o.label}
        </option>
      ))}
    </Select>
  );
}

/** A labeled checkbox row for an analysis overlay toggle. */
export function OverlayToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  // The floor lives on the label, not the box: a native checkbox cannot be grown
  // with padding, and a 44px one would look broken. The whole row is clickable, so
  // that is the target worth measuring.
  return (
    <label className="flex cursor-pointer items-center gap-2 pointer-coarse:min-h-11">
      <Checkbox checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

// --- 3D appearance controls ------------------------------------------------

/** One-click camera moves: sight down the blank from either end, or back to the 3/4 view. */
const CAMERA_SHORTCUTS: { preset: CameraPresetId; label: string; title: string }[] = [
  { preset: 'sight-nose', label: 'Sight nose', title: 'Look from the nose down the board' },
  { preset: 'sight-tail', label: 'Sight tail', title: 'Look from the tail down the board' },
  { preset: 'station', label: 'Station', title: 'Frame the active cross-section' },
  { preset: 'hero', label: '3/4', title: 'Reset to the 3/4 view' },
];

/**
 * The deviation map's ± band: a slider over {@link DEVIATION_BAND} (cm), read out in
 * the display unit. Full colour at this much more or less foam than the ghost.
 */
export function DeviationBandControl({
  band,
  onChange,
  units,
  reference = 'the ghost',
}: {
  band: number;
  onChange: (band: number) => void;
  units: LengthUnit;
  /** What the board is compared with, for the tooltip. */
  reference?: string;
}) {
  const text = `±${fmtSmallLen(band, units)}`;
  return (
    <label
      className="flex items-center gap-1 text-xs pointer-coarse:min-h-11"
      title={`Deviation band: full colour at this much more or less foam than ${reference}`}
    >
      <input
        type="range"
        min={DEVIATION_BAND.min}
        max={DEVIATION_BAND.max}
        step={DEVIATION_BAND.step}
        value={band}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Deviation band"
        aria-valuetext={text}
        className="w-20 pointer-coarse:w-28"
      />
      <span className="min-w-12 tabular-nums">{text}</span>
    </label>
  );
}

/**
 * 3D appearance + analysis controls. `compact` (quad view) shows render mode,
 * lighting, the guide toggles, analysis, and mesh quality; the full 3D view also
 * exposes material and board color. With "Deviation from ghost" chosen, its band
 * control follows the analysis menu in both.
 */
export function ThreeDControls({
  settings,
  onChange,
  units,
  onCameraPreset,
  compact = false,
  exactUnavailable = null,
  ghostUnavailable = null,
  nurbsEngine = false,
  patches = false,
}: {
  settings: View3DSettings;
  onChange: (patch: Partial<View3DSettings>) => void;
  /** The display unit, for the deviation band's readout. */
  units: LengthUnit;
  /** Fly the 3D camera to a preset; omitted, the sightline buttons are not drawn. */
  onCameraPreset?: (preset: CameraPresetId) => void;
  compact?: boolean;
  /**
   * Why the exact analysis modes cannot run on this board (a concave tail), or
   * null. They stay listed, disabled, with the reason on them and on the select.
   */
  exactUnavailable?: AnalysisBlock | null;
  /**
   * Why "Deviation from ghost" cannot run (no ghost is loaded), or null. Listed
   * disabled with the reason, like the exact modes.
   */
  ghostUnavailable?: AnalysisBlock | null;
  /** The NURBS engine is on: also offer "Deviation from classic". */
  nurbsEngine?: boolean;
  /** The surface has patches (the rails engine): also offer the Patches look. */
  patches?: boolean;
}) {
  const set = onChange;
  // Spelled out in the entry itself, not only in a tooltip: a phone has no hover.
  const analysisOptions = ANALYSIS_3D.filter(
    (o) => (!o.nurbs || nurbsEngine) && (!o.patches || patches),
  ).map((o) => {
    const block = o.exact ? exactUnavailable : o.ghost ? ghostUnavailable : null;
    return block
      ? { ...o, label: `${o.label} (${block.short})`, disabled: true, title: block.reason }
      : o;
  });
  // The select carries the concave-tail reason whenever it applies, as before; the
  // missing ghost only once its mode is the one chosen, since that is the usual case.
  const reasons = [
    exactUnavailable?.reason,
    settings.analysis === 'ghost-deviation' ? ghostUnavailable?.reason : undefined,
  ].filter((r): r is string => !!r);
  return (
    <div className="flex flex-wrap items-center gap-1">
      <div className="flex gap-1">
        {MODE_3D.map((m) => (
          <Button
            key={m.value}
            size="sm"
            variant={settings.mode === m.value ? 'secondary' : 'ghost'}
            onClick={() => set({ mode: m.value })}
            title={`3D: ${m.label}`}
          >
            {m.label}
          </Button>
        ))}
      </div>
      {/* Lighting is useful in the quad mini-pane too, so it stays out of `!compact`. */}
      <Sel
        value={settings.lighting}
        onChange={(lighting) => set({ lighting })}
        options={LIGHTING_3D}
        title="Lighting"
      />
      <Button
        size="sm"
        variant={settings.showStringer ? 'secondary' : 'ghost'}
        onClick={() => set({ showStringer: !settings.showStringer })}
        title="Draw the stringer line down the centre of the board"
      >
        Stringer
      </Button>
      <Button
        size="sm"
        variant={settings.showSections ? 'secondary' : 'ghost'}
        onClick={() => set({ showSections: !settings.showSections })}
        title="Draw a ring at every cross-section (the active one in cyan)"
      >
        Sections
      </Button>
      <Button
        size="sm"
        variant={settings.showApex ? 'secondary' : 'ghost'}
        onClick={() => set({ showApex: !settings.showApex })}
        title="Draw the rail apex: each station's widest point, where the deck meets the bottom"
      >
        Apex
      </Button>
      <Button
        size="sm"
        variant={settings.showFins ? 'secondary' : 'ghost'}
        onClick={() => set({ showFins: !settings.showFins })}
        title="Show or hide the fins"
        aria-label="Show fins in 3D"
        aria-pressed={settings.showFins}
      >
        Fins
      </Button>
      {!compact && (
        <>
          <Sel
            value={settings.material}
            onChange={(material) => set({ material })}
            options={MATERIAL_3D}
            title="Material"
          />
          <input
            type="color"
            value={settings.color}
            onChange={(e) => set({ color: e.target.value })}
            title="Board color"
            className="h-7 w-8 cursor-pointer rounded border border-border bg-transparent p-0.5"
          />
        </>
      )}
      <Sel
        value={settings.analysis}
        onChange={(analysis) => set({ analysis })}
        options={analysisOptions}
        title={reasons.length ? `Surface analysis. ${reasons.join(' ')}` : 'Surface analysis'}
      />
      {((settings.analysis === 'ghost-deviation' && !ghostUnavailable) ||
        settings.analysis === 'nurbs-deviation') && (
        <DeviationBandControl
          band={settings.deviationBand}
          onChange={(deviationBand) => set({ deviationBand })}
          units={units}
          reference={settings.analysis === 'nurbs-deviation' ? 'the classic surface' : undefined}
        />
      )}
      <Sel
        value={settings.meshQuality}
        onChange={(meshQuality) => set({ meshQuality })}
        options={QUALITY_3D}
        title="Mesh quality"
      />
      {onCameraPreset && (
        <div className="flex gap-1" role="group" aria-label="Camera sightlines">
          {CAMERA_SHORTCUTS.map((c) => (
            <Button
              key={c.preset}
              size="sm"
              variant="ghost"
              onClick={() => onCameraPreset(c.preset)}
              title={c.title}
            >
              {c.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

// --- canvas editor pane ----------------------------------------------------

/**
 * View-aware "sliding info" readout (legacy sliding-info overlay): live
 * measurements at the hovered point, in the active units. Outline → width &
 * distance from the rail; rocker → rocker/thickness/%; cross-section → from-CL
 * & height.
 */
export function makeReadout(kind: EditorKind, units: LengthUnit, longitudinal: Longitudinal) {
  return (world: Vec2): { label: string; value: string; color?: string }[] => {
    const b = activeStore.getState().board;
    if (!b) return [];
    const L = (cm: number) => fmtLen(cm, units);
    const pos = (x: number) => ({
      label: 'Pos' + longitudinal.mark,
      value: L(longitudinal.toDisplay(x)),
      color: cyan,
    });
    // The scrub probe is the cyan vertical line at the cursor's board-x; its readouts
    // (position + the span it measures) are coloured to match it.
    const cyan = MEASURE_COLORS.fromCl;
    if (kind === 'outline') {
      // An asymmetric board has a different half-width on each side of the stringer.
      const half = minusHalf(b);
      const plusW = getWidthAtPos(b, world.x) / 2;
      const minusW = half ? getWidthAtPos(half, world.x) / 2 : plusW;
      const halfW = half && world.y < 0 ? minusW : plusW;
      return [
        pos(world.x),
        { label: 'Width', value: L(plusW + minusW), color: cyan },
        { label: 'From rail', value: L(Math.max(0, halfW - Math.abs(world.y))) },
      ];
    }
    if (kind === 'rocker') {
      const thk = getThicknessAtPos(b, world.x);
      const center = getThickness(b) || 1;
      return [
        pos(world.x),
        { label: 'Rocker', value: L(getRockerAtPos(b, world.x)) },
        { label: 'Deck', value: L(getDeckAtPos(b, world.x)) },
        { label: 'Thick', value: `${L(thk)} (${((thk / center) * 100).toFixed(0)}%)`, color: cyan },
      ];
    }
    // Colour-coded to match the measurement-cursor probes (legacy "sliding info"):
    // From CL ↔ vertical probe, Height ↔ horizontal probe.
    return [
      { label: 'From CL', value: L(Math.abs(world.x)), color: MEASURE_COLORS.fromCl },
      { label: 'Height', value: L(world.y), color: MEASURE_COLORS.height },
    ];
  };
}

/** Resolve the SplineEditor props for a single editor kind. */
function paneProps(
  kind: EditorKind,
  csIndex: number,
  settings?: EditorSettings,
  asymmetric = false,
  railsTargets?: SplineTarget[],
  railsCurve?: RailsCurve,
) {
  // An asymmetric board has a spline for each half: the pane shows both, the minus half reflected.
  // With the rails store the cross-section pane edits a station's deck or bottom curve (`railsTargets`).
  const targets: SplineTarget[] =
    kind === 'crossSection' && railsTargets
      ? railsTargets
      : kind === 'outline'
        ? asymmetric
          ? [{ kind: 'outline' }, { kind: 'outline', side: 'minus' }]
          : [{ kind: 'outline' }]
        : kind === 'rocker'
          ? [{ kind: 'deck' }, { kind: 'bottom' }]
          : asymmetric
            ? [
                { kind: 'crossSection', index: csIndex },
                { kind: 'crossSection', index: csIndex, side: 'minus' },
              ]
            : [{ kind: 'crossSection', index: csIndex }];
  // Resolve per-pane curve colors from settings when provided, falling back to
  // the hardcoded theme defaults so callers that pass nothing are unchanged.
  let colors: string[] | undefined;
  if (kind === 'rocker') {
    colors = [settings?.deckColor ?? '#22D3EE', settings?.bottomColor ?? '#F472B6'];
  } else if (kind === 'outline') {
    colors = [settings?.outlineColor ?? '#22D3EE'];
    if (asymmetric) colors.push(settings?.deckColor ?? '#A78BFA');
  } else {
    // crossSection
    colors = [settings?.crossSectionColor ?? '#2DD4BF'];
    if (asymmetric) colors.push(settings?.bottomColor ?? '#F472B6');
  }
  return {
    targets,
    colors,
    mirrorY: kind === 'outline',
    mirrorX: kind === 'crossSection',
    splitSides: asymmetric && kind !== 'rocker',
    key: kind === 'crossSection' ? `cs-${csIndex}${railsCurve ? `-${railsCurve}` : ''}` : kind,
  };
}

export function EditorPane({
  title,
  titleControl,
  kind,
  csIndex,
  asymmetric = false,
  units,
  longitudinal,
  sectionMarkers,
  onPickSection,
  focusedSection,
  onFocusSection,
  onMoveSection,
  onDeleteSection,
  onAddSectionAt,
  onScrub,
  overlays,
  onTunniChange,
  ghostSplines,
  background,
  traceInteractive,
  onTraceTransform,
  calibration,
  onCalibrationClick,
  viewCommand,
  initialView,
  onViewChange,
  headerActions,
  onTitleDoubleClick,
  settings,
  railsTargets,
  railsCurve,
  curveControl,
  pointInPanel = false,
  frame,
  overlay,
}: {
  title: string;
  /** Replaces the pane heading — the split layout puts its pane picker here. */
  titleControl?: React.ReactNode;
  kind: EditorKind;
  csIndex: number;
  /** The NURBS board is asymmetric: the outline and cross-section panes show and edit both halves. */
  asymmetric?: boolean;
  units: LengthUnit;
  /** Converts board-length positions for the marker labels and the cursor readout. */
  longitudinal: Longitudinal;
  sectionMarkers?: SectionMarker[];
  onPickSection?: (index: number) => void;
  focusedSection?: number | null;
  onFocusSection?: (index: number | null) => void;
  onMoveSection?: (index: number, position: number) => void;
  onDeleteSection?: (index: number) => void;
  onAddSectionAt?: (x: number) => void;
  onScrub?: (x: number | null) => void;
  overlays?: EditorOverlays;
  onTunniChange?: (enabled: boolean) => void;
  ghostSplines?: Spline[];
  background?: React.ComponentProps<typeof SplineEditor>['background'];
  traceInteractive?: React.ComponentProps<typeof SplineEditor>['traceInteractive'];
  onTraceTransform?: React.ComponentProps<typeof SplineEditor>['onTraceTransform'];
  calibration?: React.ComponentProps<typeof SplineEditor>['calibration'];
  onCalibrationClick?: React.ComponentProps<typeof SplineEditor>['onCalibrationClick'];
  viewCommand?: React.ComponentProps<typeof SplineEditor>['viewCommand'];
  initialView?: React.ComponentProps<typeof SplineEditor>['initialView'];
  onViewChange?: React.ComponentProps<typeof SplineEditor>['onViewChange'];
  headerActions?: React.ReactNode;
  onTitleDoubleClick?: React.MouseEventHandler<HTMLHeadingElement>;
  /** Optional visual settings (colors, sizes). When absent the draw defaults apply. */
  settings?: EditorSettings;
  /**
   * With the rails store active: the cross-section pane's targets (a station's deck or bottom curve,
   * `rails-section-pane.ts`) and which curve they are. Must be stable between renders.
   */
  railsTargets?: SplineTarget[];
  railsCurve?: RailsCurve;
  /** The Deck | Bottom control, kept in the header beside the point editor. */
  curveControl?: React.ReactNode;
  /** The chosen point's numbers are in a panel beside the drawing, so the header does not show them. */
  pointInPanel?: boolean;
  /** The world box the editor frames instead of its curves' own (the Tail step's zoom on the tail). */
  frame?: Bounds;
  /** Something laid over the editor, given where the board lies on the pane (the Tail step's round handles). */
  overlay?: (frame: EditorFrame) => React.ReactNode;
}) {
  // Stable across re-renders so the editor's target set (and the SplineEditor
  // re-fit/draw effects keyed on it) only changes when the pane actually changes.
  const p = useMemo(
    () => paneProps(kind, csIndex, settings, asymmetric, railsTargets, railsCurve),
    [kind, csIndex, settings, asymmetric, railsTargets, railsCurve],
  );
  // Only the length-wise views have anything to gain from turning the board — a
  // cross-section is already the shape of the pane it sits in. Gated on the pointer
  // rather than on width so a narrow desktop window does not suddenly rotate under
  // a mouse; whether the turn actually helps is then decided per pane inside
  // `SplineEditor`, which is what keeps it from ever making a pane worse.
  // a plan the caller frames keeps its orientation: whether the turn fits it larger follows the frame, which changes with the
  // tail's shape and width, and the plan must not turn under the hand
  const allowTurn = useIsCoarsePointer() && kind !== 'crossSection' && frame === undefined;
  return (
    // `h-full` is load-bearing: in the quad layouts the pane is a grid item and
    // stretches on its own, but a maximized pane's parent is a plain block, so
    // without it the Panel shrinks to its content and leaves the rest of the
    // screen empty — two thirds of it on a phone. The 3D pane has always passed
    // its own `h-full` for the same reason.
    <Panel className="flex h-full min-h-0 flex-col">
      {/*
        The header must keep a constant height. It used to wrap, and on a narrow
        (phone) pane selecting a control point pushed the position editor onto a
        second row — which shrank the canvas mid-drag and yanked the viewport out
        from under the finger. One row always: the title truncates and the editor
        scrolls sideways rather than either of them adding a row.
      */}
      <ViewPaneHeader className="gap-2">
        {titleControl ?? (
          <ViewToggleTitle className="mr-auto min-w-0 truncate" onDoubleClick={onTitleDoubleClick}>
            {title}
          </ViewToggleTitle>
        )}
        {curveControl && <div className="flex shrink-0 items-center">{curveControl}</div>}
        <SelectedPointEditor
          store={activeStore}
          units={units}
          targets={p.targets}
          keysOnly={pointInPanel}
          fallback={
            <SelectedRefPointEditor
              store={activeStore}
              units={units}
              targets={p.targets}
              fallback={
                headerActions && (
                  <div className="flex shrink-0 items-center gap-1">{headerActions}</div>
                )
              }
            />
          }
        />
      </ViewPaneHeader>
      <PanelBody className="min-h-0 flex-1 p-0">
        <SplineEditor
          key={p.key}
          store={activeStore}
          targets={p.targets}
          colors={p.colors}
          mirrorY={p.mirrorY}
          mirrorX={p.mirrorX}
          splitSides={p.splitSides}
          sectionMarkers={kind !== 'crossSection' ? sectionMarkers : undefined}
          onPickSection={kind !== 'crossSection' ? onPickSection : undefined}
          focusedSection={focusedSection}
          onFocusSection={onFocusSection}
          onMoveSection={kind !== 'crossSection' ? onMoveSection : undefined}
          onDeleteSection={kind !== 'crossSection' ? onDeleteSection : undefined}
          formatSectionPosition={(cm) =>
            fmtLen(longitudinal.toDisplay(cm), units) + longitudinal.mark
          }
          onAddSectionAt={kind !== 'crossSection' ? onAddSectionAt : undefined}
          onScrub={kind !== 'crossSection' ? onScrub : undefined}
          allowTurn={allowTurn}
          readout={makeReadout(kind, units, longitudinal)}
          measureCursor={kind === 'crossSection'}
          overlays={overlays}
          onTunniChange={onTunniChange}
          ghostSplines={ghostSplines}
          background={background}
          traceInteractive={traceInteractive}
          onTraceTransform={onTraceTransform}
          calibration={calibration}
          onCalibrationClick={onCalibrationClick}
          ghostColor={settings?.ghostColor}
          gridColor={settings?.gridColor}
          controlPointSize={settings?.controlPointSize}
          curveThickness={settings?.curveThickness}
          viewCommand={viewCommand}
          initialView={initialView}
          onViewChange={onViewChange}
          frame={frame}
          overlay={overlay}
        />
      </PanelBody>
    </Panel>
  );
}
