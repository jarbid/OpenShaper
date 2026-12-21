import {
  getLength,
  MIN_ANALYSIS_FACE_CM,
  refPoint3D,
  type BezierBoard,
  type RefPoints,
  type BoardMesh as KernelMesh,
  type MeshValidity,
} from '@openshaper/kernel';
import type { BoardState } from '@openshaper/store';
import { GizmoHelper, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentRef,
  type MutableRefObject,
} from 'react';
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  BufferGeometry,
  DoubleSide,
  type Mesh,
  OrthographicCamera,
  SRGBColorSpace,
  Triangle,
  Vector3,
} from 'three';
import type { StoreApi } from 'zustand/vanilla';
import {
  EXTRA_FIELDS,
  EXTRA_VALIDITY,
  boardCenter,
  boardSpan,
  meshToGeometry,
  tessellateAsync,
} from './geometry';
import {
  DEFAULT_ANALYSIS,
  attachFieldAttributes,
  fieldArray,
  fieldOf,
  needsFields,
  resolveRange,
  sampleField,
  type AnalysisField,
  type AnalysisMode,
  type AnalysisSettings,
  type FieldRange,
} from './analysis';
import { applyAnalysis, createAnalysisMaterial } from './analysis-material';
import { ValidityOverlay } from './ValidityOverlay';
import { ShapingLines3D } from './ShapingLines3D';
import { DEFAULT_SHAPING_LINES, type ShapingLinesSettings } from './analysis-settings';
import { BoardViewcube } from './BoardViewcube';
import { orthographicZoomFor, upForViewDirection } from './view-framing';
import { CameraRig, type CameraCommand, type FlyTo } from './CameraRig';
import { Fins3D } from './Fins3D';
import { BakedContactShadow, ShadowRefresh, contactShadowSize } from './ShadowTools';
import { StudioDirectLights, StudioEnvironment, RigExposure } from './StudioLights';
import { SurfaceMaterial } from './SurfaceMaterial';
import { STUDIO_RIGS, backdropCss, type LightingPreset } from './studio-presets';
import { paintMatcap } from './matcap';
import type { MaterialPreset, PhysicalPreset } from './surface-presets';
import { useBoardOffset } from './use-board-offset';
import { useHullBox } from './use-hull-box';
import { Navigation, type NavCommand, type NavMode, type NavState } from './Navigation';
import type { Box, Insets, V3 } from './navigation';
import { Ghost3D } from './Ghost3D';
import { graphicsTexturePx, paintGraphicsSide } from './graphics-paint';
import { onDecalImageLoaded } from './graphics-images';
import {
  applyGraphicsZones,
  createGraphicsMaterial,
  setGraphicsTextures,
} from './graphics-material';
import { DEFAULT_GRAPHICS, type GraphicsSettings, type GraphicsSide } from '@openshaper/kernel';
import { useSettled } from './use-settled';
import { Guides3D } from './Guides3D';
import { RefPoints3D } from './RefPoints3D';

/** How the board surface is drawn. */
export type Board3DMode = 'shaded' | 'wireframe' | 'shaded-wire' | 'normals';
export type { LightingPreset, MaterialPreset };
export type { AnalysisMode };

/** What the legend needs to describe the scale on screen. */
export interface AnalysisInfo {
  field: AnalysisField;
  range: FieldRange;
  /** Median edge (cm) of the analysed mesh; a large value means under-resolved. */
  medianEdge: number;
  /** The mesh was refined past the chosen quality to analyse it. */
  refined: boolean;
}

/** The value under the cursor for the active field. */
export interface AnalysisProbe {
  field: AnalysisField;
  /** Canonical units: 1/cm (curvature), degrees (slope) or cm (concave depth); NaN = masked. */
  value: number;
  /** Position along the board (cm, tail = 0). */
  x: number;
}

/** Orbit pose: camera position and look-at target, world cm. */
export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  /** Camera up, and zoom relative to the default framing (1 = fit), so a reload restores the view. */
  up?: [number, number, number];
  zoom?: number;
}

export type { CameraCommand } from './CameraRig';
export type { NavCommand, NavMode, NavState, NavView } from './Navigation';
export type { CameraPresetId } from './camera-presets';

export interface Board3DViewProps {
  store: StoreApi<BoardState>;
  /** Surface rendering mode (defaults to 'shaded'). */
  mode?: Board3DMode;
  /** Lighting rig (defaults to 'studio'). */
  lighting?: LightingPreset;
  /** Material look (defaults to 'gloss'). */
  material?: MaterialPreset;
  /** Board surface color (defaults to a warm tan). */
  color?: string;
  /** Fin blade color (defaults to the brand cyan). */
  finColor?: string;
  /** View-cube labels and borders (defaults to the primary 2D curve color). */
  viewCubeLineColor?: string;
  /** Surface-analysis overlay settings (defaults to none). */
  analysis?: AnalysisSettings;
  /** The scale the active analysis is drawn with (null when none is). */
  onAnalysisInfo?: (info: AnalysisInfo | null) => void;
  /** The analysis value under the cursor (null when it leaves the hull). */
  onAnalysisProbe?: (probe: AnalysisProbe | null) => void;
  /** Mesh-validity summary while the validity overlay is on (null otherwise). */
  onValidity?: (v: Omit<MeshValidity, never> | null) => void;
  /** Target tessellation face size in cm (smaller = finer mesh). Defaults to ~0.9 cm. */
  targetFaceSize?: number;
  /** Draw the stringer plane's silhouette on the hull (defaults to false). */
  showStringer?: boolean;
  /** Draw a ring at every real cross-section (defaults to false). */
  showSections?: boolean;
  /** Board-length position of the active cross-section, drawn in cyan. */
  activeSectionX?: number | null;
  /** Draw the fins (defaults to true). */
  showFins?: boolean;
  /**
   * Skeleton view: the hull is hidden; section rings, the shaping lines and fin outlines
   * stand in for it. Combines with the other layers.
   */
  skeleton?: boolean;
  /** Shaping lines (apex, deck edge, tuck, plan insets), per rail. */
  shapingLines?: ShapingLinesSettings;
  /** Presentation layer: colour zones, rail stripes and decals drawn over the hull. */
  graphics?: GraphicsSettings;
  /**
   * While set, a single click on the board reports the board position (cm) and side
   * instead of orbiting about it, for placing decals.
   */
  graphicsPicking?: boolean;
  onGraphicsPick?: (p: { x: number; y: number; side: GraphicsSide }) => void;
  /** A comparison board drawn translucent over the live one (FR-14). */
  ghost?: BezierBoard | null;
  /** Fly the camera to a preset; a new `id` re-runs the same preset. */
  cameraCommand?: CameraCommand | null;
  /** Draw the board's reference points on the hull (defaults to false). */
  showRefPoints?: boolean;
  /** Gap (cm) reference points are judged against, for their colour; omitted = plain. */
  refTolerance?: number;
  /**
   * Restored orbit pose applied at mount instead of the default framing, so a
   * reloaded session reopens with the camera where it was. Pass a stable
   * object — it is read as the Canvas's initial camera state.
   */
  initialCamera?: CameraPose;
  /** Report the orbit pose whenever the user moves the camera (for persistence). */
  onCameraChange?: (pose: CameraPose) => void;
  /** How a drag turns the board (defaults to board-up: never rolls). */
  navMode?: NavMode;
  /** Keep spinning after a flick, then settle (defaults to on; off under reduced motion). */
  inertia?: boolean;
  /** Ignore navigation input, e.g. while a control point or fin is being dragged. */
  navSuspended?: boolean;
  /** A navigation request (fit, level, back/forward, restore a saved view). */
  navCommand?: NavCommand | null;
  /** Called with zoom %, history flags and the live view as they change. */
  onNavState?: (state: NavState) => void;
  /** Pixels covered by UI over the canvas, so fit frames the board in the visible part. */
  getNavInsets?: () => Insets;
  className?: string;
}

/** Default viewport mesh density (cm per face) — noticeably finer than the legacy 120×48. */
const DEFAULT_FACE_SIZE = 0.9;

const BOARD_COLOR = '#E8EEF5';

const COARSE_POINTER = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** Gizmo placement, shared by the view cube and the flip button stacked above it. */
const GIZMO_MARGIN = 56;
const FLIP_BUTTON_SIZE = 60;
/**
 * Frame the board to the view, for as long as the framing is still ours.
 *
 * An orthographic `camera.zoom` assignment is absolute, so refitting on every
 * `size.width` change would throw away whatever the user had scrolled to — and
 * `size.width` changes on every pane resize, maximise and quad/single switch.
 * Fitting only once is no good either: this pane first mounts inside the quad
 * layout, so a one-shot fit sizes the board for a quarter-width pane and leaves
 * it stranded there when the user opens the full-width 3D view.
 *
 * So: keep refitting while `camera.zoom` is the value we last wrote, and stand
 * down permanently once it isn't — that difference *is* the user having zoomed.
 * `initialCamera` gets a fit like any other mount; a restored `CameraPose`
 * carries position and target but no zoom, so there is nothing of theirs to keep.
 */
function OrthographicFit({ span }: { span: number }) {
  const { camera, size, invalidate } = useThree();
  const applied = useRef<number | null>(null);
  useEffect(() => {
    if (!(camera instanceof OrthographicCamera) || size.width <= 0) return;
    if (applied.current !== null && Math.abs(camera.zoom - applied.current) > 1e-6) return;
    const zoom = orthographicZoomFor(size.width, span);
    applied.current = zoom;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, span, invalidate]);
  return null;
}

/**
 * Memoized: it depends only on `lineColor` and on camera/controls, which reach it
 * through R3F context (and so still re-render it). Without this, every board edit
 * re-rendered the view cube's 20 hit areas through a fresh `snapToView`.
 */
const BoardGizmo = memo(function BoardGizmo({
  lineColor,
  flyRef,
}: {
  lineColor: string;
  flyRef: MutableRefObject<FlyTo | null>;
}) {
  const { camera, controls, invalidate } = useThree();
  const fallbackTarget = useMemo(() => new Vector3(), []);

  const snapToView = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const orbit = controls as ComponentRef<typeof OrbitControls> | null;
    const target = orbit?.target ?? fallbackTarget;
    const radius = camera.position.distanceTo(target);
    if (radius <= 0) return null;

    // Faces expose their direction through the hit normal. Edge and corner hit
    // meshes are positioned in the direction they represent.
    const direction = event.object.position.lengthSq()
      ? event.object.position.clone()
      : event.face?.normal.clone();
    if (!direction?.lengthSq()) return null;
    direction.normalize();

    const up = upForViewDirection(direction);
    const fly = flyRef.current;
    if (fly) {
      // Eased flight (CameraRig); the final pose is the same as the old instant snap.
      fly([direction.x, direction.y, direction.z], up);
      return null;
    }
    camera.position.copy(target).addScaledVector(direction, radius);
    camera.up.set(...up);
    camera.lookAt(target);
    orbit?.update();
    invalidate();
    return null;
  };

  return (
    <GizmoHelper alignment="bottom-right" margin={[GIZMO_MARGIN, GIZMO_MARGIN]}>
      <BoardViewcube
        onClick={snapToView}
        color="#0F1C30"
        hoverColor="#1E3149"
        textColor={lineColor}
        strokeColor="#1E3149"
      />
    </GizmoHelper>
  );
});

function BoardMesh({
  board,
  mode,
  material,
  color,
  analysis,
  targetFaceSize,
  lighting,
  refined,
  skeleton,
  onAnalysisInfo,
  onAnalysisProbe,
  onValidity,
  onTap,
  graphics,
  picking,
  onPick,
}: {
  board: BezierBoard;
  mode: Board3DMode;
  material: MaterialPreset;
  color: string;
  analysis: AnalysisSettings;
  targetFaceSize: number;
  lighting: LightingPreset;
  refined: boolean;
  skeleton: boolean;
  onAnalysisInfo?: (info: AnalysisInfo | null) => void;
  onAnalysisProbe?: (probe: AnalysisProbe | null) => void;
  onValidity?: (v: MeshValidity | null) => void;
  /** A click on the hull, for double-click/tap pivot picking. */
  onTap?: (e: ThreeEvent<MouseEvent>) => void;
  graphics: GraphicsSettings;
  picking: boolean;
  onPick?: (p: { x: number; y: number; side: GraphicsSide }) => void;
}) {
  // Tessellation runs in a worker; while a new mesh computes we keep showing the
  // previous geometry so dragging control points stays smooth. A superseded board's
  // result is ignored (`cancelled`), and aborting tells the queue nobody here wants
  // it any more, so a job that has not started yet is dropped (mesh-queue.ts).
  const [geometry, setGeometry] = useState<BufferGeometry | null>(null);
  // The kernel mesh the geometry was built from: it carries the analysis fields.
  const [kernelMesh, setKernelMesh] = useState<KernelMesh | null>(null);

  // Fields are asked for lazily, the first time a field mode is chosen, and kept asked
  // for after that: switching between modes then never recomputes or rebuilds anything.
  const fieldsWanted = needsFields(analysis.mode);
  const [fieldsLatched, setFieldsLatched] = useState(false);
  if (fieldsWanted && !fieldsLatched) setFieldsLatched(true);
  const wantValidity = analysis.validity;
  const extras = (fieldsLatched ? EXTRA_FIELDS : 0) | (wantValidity ? EXTRA_VALIDITY : 0);

  const geometryRef = useRef<{ board: BezierBoard; geometry: BufferGeometry } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();
    tessellateAsync(board, targetFaceSize, abort.signal, extras)
      .then((mesh) => {
        if (cancelled) return;
        // The same board and size meshes to the same vertices: when fields arrive for
        // the hull already on screen, attach them to it rather than rebuilding it.
        const prev = geometryRef.current;
        if (
          prev &&
          prev.board === board &&
          prev.geometry.getAttribute('position').count === mesh.positions.length / 3
        ) {
          if (mesh.analysis) attachFieldAttributes(prev.geometry, mesh);
          setKernelMesh(mesh);
          return;
        }
        const g = meshToGeometry(mesh);
        if (mesh.analysis) attachFieldAttributes(g, mesh);
        geometryRef.current = { board, geometry: g };
        setGeometry(g);
        setKernelMesh(mesh);
      })
      .catch(() => {
        /* leave the last good geometry in place on failure */
      });
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [board, targetFaceSize, extras]);

  // Free the previous geometry when it changes, and on unmount.
  useEffect(() => () => geometry?.dispose(), [geometry]);

  // One analysis material for the life of the mesh: its mode is a uniform, so
  // switching analysis never rebuilds or disposes it.
  const analysisMaterial = useMemo(() => createAnalysisMaterial(), []);
  const invalidate = useThree((s) => s.invalidate);
  const field = fieldOf(analysis.mode);
  const fieldValues = useMemo(
    () =>
      field && kernelMesh?.analysis
        ? fieldArray(kernelMesh.analysis, field, analysis.curvatureChannel)
        : null,
    [field, kernelMesh, analysis.curvatureChannel],
  );
  const range = useMemo(
    () => (field ? resolveRange(analysis, field, fieldValues) : null),
    [analysis, field, fieldValues],
  );
  useEffect(() => {
    applyAnalysis(analysisMaterial, analysis, field, range);
    invalidate();
  }, [analysis, analysisMaterial, field, range, invalidate]);
  useEffect(() => () => analysisMaterial.dispose(), [analysisMaterial]);

  // Report the scale and the validity summary to whoever draws the legend / badge.
  useEffect(() => {
    if (!onAnalysisInfo) return;
    if (field && range && kernelMesh?.analysis) {
      onAnalysisInfo({ field, range, medianEdge: kernelMesh.analysis.medianEdge, refined });
    } else onAnalysisInfo(null);
  }, [onAnalysisInfo, field, range, kernelMesh, refined]);
  useEffect(() => {
    onValidity?.(wantValidity && kernelMesh?.validity ? kernelMesh.validity : null);
  }, [onValidity, wantValidity, kernelMesh]);

  // Hover readout: interpolate the field at the pointer, throttled.
  const centre = useMemo(() => (kernelMesh ? boardCenter(kernelMesh) : null), [kernelMesh]);
  // Decal placement: a click reports where on the board (and which face) it landed.
  const tap =
    picking && onPick && centre
      ? (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          onPick({
            x: e.point.x + centre[0],
            y: e.point.y + centre[1],
            side: (e.face?.normal.z ?? 1) >= 0 ? 'deck' : 'bottom',
          });
        }
      : onTap;
  const lastProbe = useRef(0);
  const probe = (e: ThreeEvent<PointerEvent>) => {
    if (!onAnalysisProbe || !field || !fieldValues || !kernelMesh || !centre || !e.face) return;
    const now = performance.now();
    if (now - lastProbe.current < 40) return;
    lastProbe.current = now;
    const pos = kernelMesh.positions;
    const { a, b, c } = e.face;
    const at = (i: number) =>
      new Vector3(
        pos[i * 3]! - centre[0],
        pos[i * 3 + 1]! - centre[1],
        pos[i * 3 + 2]! - centre[2],
      );
    const bary = new Vector3();
    new Triangle(at(a), at(b), at(c)).getBarycoord(e.point, bary);
    const value = sampleField(fieldValues, [a, b, c], [bary.x, bary.y, bary.z]);
    onAnalysisProbe({ field, value, x: e.point.x + centre[0] });
  };

  // The matcap sphere is painted once, lazily, the first time the finish is chosen.
  const matcapTexture = useMemo(() => {
    if (material !== 'matcap' || typeof document === 'undefined') return null;
    const t = new CanvasTexture(paintMatcap());
    t.colorSpace = SRGBColorSpace;
    return t;
  }, [material]);
  useEffect(() => () => matcapTexture?.dispose(), [matcapTexture]);

  // The baked contact shadow is rebuilt only once the hull has settled: it allocates
  // two render targets, which a control-point drag must not do on every move.
  const settledGeometry = useSettled(geometry, 250);

  if (!geometry) return null;

  // Every surface stays mounted and only `visible` changes. Unmounting the finish
  // material when analysis was switched on and rebuilding it on the way back left the
  // hull rendering flat white; a material that is never torn down cannot lose its state,
  // and flipping back costs no shader recompile.
  // The lit surface stays under a translucent analysis; at 100 % it is hidden (no need to
  // shade what is fully covered) and the analysis mesh writes depth for itself.
  const analysing = analysis.mode !== 'none';
  const covered = analysing && analysis.opacity >= 100;
  const shown = !skeleton && !covered && mode !== 'normals';
  const matcap = material === 'matcap';
  const lit = shown && !matcap;
  const floor = settledGeometry?.boundingBox;
  const height = floor ? floor.max.z - floor.min.z : 0;
  return (
    <>
      {/* Analysis blends over the lit surface (FR-9). */}
      <mesh
        geometry={geometry}
        material={analysisMaterial}
        visible={analysing && !skeleton}
        onClick={tap}
        onPointerMove={analysing && field ? probe : undefined}
        onPointerOut={analysing && field ? () => onAnalysisProbe?.(null) : undefined}
      />
      {/* `normals` colours faces by orientation: a flipped shell is then obvious. */}
      <mesh geometry={geometry} visible={!skeleton && !covered && mode === 'normals'}>
        <meshNormalMaterial side={DoubleSide} />
      </mesh>
      {/* Matcap: shaded by view-space normal alone, so no rig and no reflections. */}
      <mesh geometry={geometry} visible={shown && matcap}>
        <meshMatcapMaterial
          matcap={matcapTexture ?? undefined}
          color={color}
          side={DoubleSide}
          wireframe={mode === 'wireframe'}
        />
      </mesh>
      <mesh geometry={geometry} castShadow receiveShadow visible={lit} onClick={tap}>
        <SurfaceMaterial
          preset={matcap ? 'gloss' : (material as PhysicalPreset)}
          color={color}
          wireframe={mode === 'wireframe'}
        />
      </mesh>
      {centre && (
        <GraphicsOverlay
          board={board}
          geometry={geometry}
          centre={centre}
          settings={graphics}
          visible={graphics.enabled && !analysing && !skeleton && mode !== 'normals'}
        />
      )}
      {wantValidity && kernelMesh?.validity && centre && (
        <group position={[-centre[0], -centre[1], -centre[2]]}>
          <ValidityOverlay validity={kernelMesh.validity} />
        </group>
      )}
      {settledGeometry && floor && (
        <BakedContactShadow
          floorZ={floor.min.z - 0.5}
          size={contactShadowSize(getLength(board))}
          height={height}
          opacity={STUDIO_RIGS[lighting].contactOpacity}
          visible={lit}
          settled={settledGeometry.uuid}
        />
      )}
      {/* What casts a shadow changed: redraw the (otherwise static) shadow map once. */}
      <ShadowRefresh on={[geometry, lit]} />
      {/* Shaded + an overlaid wireframe: a second pass in a contrasting color. */}
      {shown && mode === 'shaded-wire' && (
        <mesh geometry={geometry}>
          <meshBasicMaterial color="#0A1424" wireframe transparent opacity={0.25} />
        </mesh>
      )}
    </>
  );
}

/**
 * Hosts the camera rig with the hull's centre, so the `station` preset can target a
 * board-cm station on the centred hull. Read from the same cached tessellation as the
 * hull, so it never disagrees with it.
 */
function PresetRig({
  board,
  targetFaceSize,
  command,
  flyRef,
}: {
  board: BezierBoard;
  targetFaceSize: number;
  command: CameraCommand | null;
  flyRef: MutableRefObject<FlyTo | null>;
}) {
  const placed = useBoardOffset(board, targetFaceSize);
  return <CameraRig command={command} centerX={placed ? -placed.offset[0] : 0} flyRef={flyRef} />;
}

/**
 * The presentation layer over the hull: one shader mesh sharing the hull's geometry, so a
 * design edit repaints two textures and changes uniforms — it never rebuilds the mesh.
 * Painting waits for the board to settle, so a control-point drag does not repaint per move.
 */
function GraphicsOverlay({
  board,
  geometry,
  centre,
  settings,
  visible,
}: {
  board: BezierBoard;
  geometry: BufferGeometry;
  centre: readonly [number, number, number];
  settings: GraphicsSettings;
  visible: boolean;
}) {
  const { invalidate } = useThree();
  const material = useMemo(createGraphicsMaterial, []);
  useEffect(() => () => material.dispose(), [material]);
  const settledBoard = useSettled(board, 200);
  // The plan-view rectangle the textures cover, in board coordinates.
  const rect = useMemo(() => {
    geometry.computeBoundingBox();
    const b = geometry.boundingBox!;
    return {
      minX: b.min.x + centre[0],
      maxX: b.max.x + centre[0],
      minY: b.min.y + centre[1],
      maxY: b.max.y + centre[1],
    };
  }, [geometry, centre]);

  useEffect(() => {
    applyGraphicsZones(material, settings, rect, centre);
    invalidate();
  }, [material, settings, rect, centre, invalidate]);

  // A decoded image decal arriving is a reason to paint again.
  const [imageTick, setImageTick] = useState(0);
  useEffect(() => onDecalImageLoaded(() => setImageTick((t) => t + 1)), []);

  // A design is immutable, so a layer list or face colour that is the same object needs no
  // repaint. (The face colours are painted in, so blends have something to act on.)
  const { layers, deck: deckZone, bottom: bottomZone, enabled } = settings;
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return;
    const px = graphicsTexturePx();
    const paintSettings = { ...settings, layers, deck: deckZone, bottom: bottomZone };
    const deck = paintGraphicsSide(settledBoard, paintSettings, 'deck', rect, undefined, px);
    const bottom = paintGraphicsSide(settledBoard, paintSettings, 'bottom', rect, undefined, px);
    setGraphicsTextures(material, deck, bottom);
    invalidate();
    // `settings` itself changes for zones and strength the painter does not read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [material, settledBoard, layers, deckZone, bottomZone, imageTick, rect, enabled, invalidate]);

  return <mesh geometry={geometry} material={material} visible={visible} renderOrder={1} />;
}

/** Two taps/clicks within this time (ms) and distance (px) are a double-click or double-tap. */
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 24;

/**
 * A double-click/double-tap detector over plain `click`s, so one path serves mouse and
 * touch (a touch screen has no reliable `dblclick`). Hull taps get the world point under
 * the pointer; misses get none.
 */
function useDoubleTap(onDouble: (point: Vector3) => void) {
  const last = useRef<{ t: number; x: number; y: number } | null>(null);
  const seen = useRef(-1);
  const cb = useRef(onDouble);
  cb.current = onDouble;
  return useCallback((e: ThreeEvent<MouseEvent> | MouseEvent) => {
    const native = 'nativeEvent' in e ? e.nativeEvent : e;
    // One click reaches every mesh under the pointer (hull, analysis surface): count it once.
    if ('stopPropagation' in e) e.stopPropagation();
    if (seen.current === native.timeStamp) return;
    seen.current = native.timeStamp;
    const now = native.timeStamp;
    const prev = last.current;
    const double =
      prev &&
      now - prev.t <= DOUBLE_TAP_MS &&
      Math.hypot(native.clientX - prev.x, native.clientY - prev.y) <= DOUBLE_TAP_PX;
    last.current = double ? null : { t: now, x: native.clientX, y: native.clientY };
    if (double) cb.current('point' in e ? e.point : new Vector3());
  }, []);
}

/** The camera-frame box "fit selection" frames: the active section's slice, or a ref point. */
function useSelectionBox(
  board: BezierBoard | null,
  hull: Box | null,
  activeSectionX: number | null,
  refPoints: RefPoints,
  selectedRef: string | null,
): Box | null {
  return useMemo(() => {
    if (!board || !hull) return null;
    // Board x → centred frame: the hull's box is centred, so x − (length/2) when the
    // tail sits at 0 and the hull spans [0, L].
    const centreX = getLength(board) / 2;
    const pt = selectedRef ? refPoints.find((p) => p.id === selectedRef) : undefined;
    const at = pt ? refPoint3D(board, pt) : null;
    if (at) {
      const r = 4;
      const c: V3 = [at.x - centreX, at.y, at.z - (hull.min[2] + hull.max[2]) / 2];
      return { min: [c[0] - r, c[1] - r, c[2] - r], max: [c[0] + r, c[1] + r, c[2] + r] };
    }
    if (activeSectionX != null) {
      const x = activeSectionX - centreX;
      return {
        min: [x - 0.5, hull.min[1], hull.min[2]],
        max: [x + 0.5, hull.max[1], hull.max[2]],
      };
    }
    return null;
  }, [board, hull, activeSectionX, refPoints, selectedRef]);
}

/** A small ring marking the orbit pivot, constant size on screen at any zoom. */
function PivotMarker({ at }: { at: V3 }) {
  const ref = useRef<Mesh>(null);
  useFrame(({ camera }) => {
    const m = ref.current;
    if (!m || !(camera instanceof OrthographicCamera)) return;
    m.scale.setScalar(7 / camera.zoom);
    m.quaternion.copy(camera.quaternion);
  });
  return (
    <mesh ref={ref} position={at as [number, number, number]} renderOrder={10}>
      <ringGeometry args={[0.7, 1, 24]} />
      <meshBasicMaterial color="#facc15" depthTest={false} transparent opacity={0.95} />
    </mesh>
  );
}

/** Orbitable 3D view of the board, meshed from the kernel tessellation. */
export function Board3DView({
  store,
  mode,
  lighting = 'studio',
  material = 'gloss',
  color = BOARD_COLOR,
  finColor,
  viewCubeLineColor = '#22D3EE',
  analysis = DEFAULT_ANALYSIS,
  onAnalysisInfo,
  onAnalysisProbe,
  onValidity,
  targetFaceSize: chosenFaceSize = DEFAULT_FACE_SIZE,
  showStringer = false,
  showSections = false,
  activeSectionX = null,
  showFins = true,
  skeleton = false,
  shapingLines: lineSettings = DEFAULT_SHAPING_LINES,
  ghost = null,
  graphics = DEFAULT_GRAPHICS,
  graphicsPicking = false,
  onGraphicsPick,
  navMode = 'boardUp',
  inertia = true,
  navSuspended = false,
  navCommand = null,
  onNavState,
  getNavInsets,
  cameraCommand = null,
  showRefPoints = false,
  refTolerance,
  initialCamera,
  onCameraChange,
  className,
}: Board3DViewProps) {
  const board = useSyncExternalStore(store.subscribe, () => store.getState().board);
  const refPoints = useSyncExternalStore(store.subscribe, () => store.getState().refPoints);
  const selectedRef = useSyncExternalStore(store.subscribe, () => store.getState().selectedRef);
  const selectedFin = useSyncExternalStore(store.subscribe, () => store.getState().selectedFin);
  const flyRef = useRef<FlyTo | null>(null);
  // The point orbits turn about: the hull centre until a double-click/tap picks another.
  const [pivot, setPivot] = useState<V3 | null>(null);
  // The pivot is this component's state, so the reset request is answered here.
  const lastNavCommand = useRef<number | null>(navCommand?.id ?? null);
  useEffect(() => {
    if (!navCommand || navCommand.id === lastNavCommand.current) return;
    lastNavCommand.current = navCommand.id;
    if (navCommand.type === 'resetPivot') setPivot(null);
  }, [navCommand]);
  const tapHull = useDoubleTap((p) => setPivot([p.x, p.y, p.z]));
  const tapMiss = useDoubleTap(() => setPivot(null));
  // Analysis never reads a mesh coarser than Standard (resolution rule): Draft is refined
  // on demand, and everything that sits on the hull follows so they stay aligned.
  const analysing = analysis.mode !== 'none' || analysis.validity;
  const targetFaceSize = analysing
    ? Math.min(chosenFaceSize, MIN_ANALYSIS_FACE_CM)
    : chosenFaceSize;
  const refined = analysing && targetFaceSize < chosenFaceSize;
  // Skeleton view stands the key lines in for the hull, so it forces them on.
  const effectiveLines = skeleton
    ? { ...lineSettings, apex: true, deckEdge: true, tuck: true }
    : lineSettings;
  const linesOn =
    effectiveLines.apex ||
    effectiveLines.deckEdge ||
    effectiveLines.tuck ||
    effectiveLines.inset.length > 0;
  const span = board ? boardSpan(board) : 200;
  const hullBox = useHullBox(board, targetFaceSize);
  const selectionBox = useSelectionBox(board, hullBox, activeSectionX, refPoints, selectedRef);
  const d = span * 1.1;
  const resolved: Board3DMode = mode ?? 'shaded';
  const [flipViewSequence, setFlipViewSequence] = useState(0);
  const [flipHovered, setFlipHovered] = useState(false);

  return (
    <div
      className={className}
      data-board3d-host=""
      tabIndex={0}
      // The canvas is transparent: the cyclorama is plain CSS behind it, so it costs
      // no GPU and a theme change needs no scene rebuild.
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        background: backdropCss(lighting),
        outline: 'none',
      }}
    >
      <Canvas
        // Render only when something changed, not 60 times a second while idle.
        // R3F invalidates on every prop/state change in the scene and drei's
        // OrbitControls on every camera change; the imperative camera moves here
        // (flip, object-centred orbit, view-cube snap, orthographic fit) call
        // invalidate() themselves.
        frameloop="demand"
        // Phones and tablets fill-rate-limit before desktops do: cap their pixel ratio.
        dpr={[1, COARSE_POINTER ? 1.5 : 2]}
        // Soft shadow maps for the key light; the contact shadow is baked separately.
        shadows="percentage"
        gl={{ antialias: true, alpha: true, toneMapping: ACESFilmicToneMapping }}
        onCreated={({ gl }) => {
          // The board and key light do not move while the camera does: draw the shadow
          // map when `ShadowRefresh` asks, not on every orbit frame. The first frame
          // needs asking for too.
          gl.shadowMap.autoUpdate = false;
          gl.shadowMap.needsUpdate = true;
        }}
        onPointerMissed={tapMiss}
        orthographic
        camera={{
          position: initialCamera?.position ?? [0, -d, d * 0.45],
          up: [0, 0, 1],
          near: 0.1,
          far: span * 50,
        }}
      >
        <OrthographicFit span={span} />
        <RigExposure preset={lighting} />
        <StudioEnvironment preset={lighting} />
        <StudioDirectLights preset={lighting} span={span} />
        <ShadowRefresh on={[lighting, span, showFins, selectedFin]} />
        {board && (
          <BoardMesh
            board={board}
            mode={resolved}
            material={material}
            color={color}
            analysis={analysis}
            targetFaceSize={targetFaceSize}
            lighting={lighting}
            refined={refined}
            skeleton={skeleton}
            onAnalysisInfo={onAnalysisInfo}
            onAnalysisProbe={onAnalysisProbe}
            onValidity={onValidity}
            onTap={tapHull}
            graphics={graphics}
            picking={graphicsPicking}
            onPick={onGraphicsPick}
          />
        )}
        {board && showFins && board.fins.setup !== 'none' && (
          <Fins3D
            board={board}
            targetFaceSize={targetFaceSize}
            color={finColor}
            selectedIndex={selectedFin}
            outlineOnly={skeleton}
          />
        )}
        {board && showRefPoints && refPoints.length > 0 && (
          <RefPoints3D
            board={board}
            targetFaceSize={targetFaceSize}
            points={refPoints}
            selectedId={selectedRef}
            tolerance={refTolerance}
          />
        )}
        {board && (showStringer || showSections || skeleton) && (
          <Guides3D
            board={board}
            targetFaceSize={targetFaceSize}
            showStringer={showStringer}
            showSections={showSections || skeleton}
            activeSectionX={activeSectionX}
          />
        )}
        {board && ghost && <Ghost3D live={board} ghost={ghost} targetFaceSize={targetFaceSize} />}
        {board && linesOn && (
          <ShapingLines3D board={board} targetFaceSize={targetFaceSize} settings={effectiveLines} />
        )}
        <Navigation
          initialView={initialCamera}
          onViewChange={onCameraChange}
          flipViewSequence={flipViewSequence}
          mode={navMode}
          inertia={inertia}
          suspended={navSuspended}
          pivot={pivot}
          span={span}
          boxes={{ board: hullBox, selection: selectionBox }}
          getInsets={getNavInsets}
          command={navCommand}
          onState={onNavState}
        />
        {pivot && <PivotMarker at={pivot} />}
        {board && (
          <PresetRig
            board={board}
            targetFaceSize={targetFaceSize}
            command={cameraCommand}
            flyRef={flyRef}
          />
        )}
        <BoardGizmo lineColor={viewCubeLineColor} flyRef={flyRef} />
      </Canvas>
      <button
        type="button"
        onClick={() => setFlipViewSequence((sequence) => sequence + 1)}
        onMouseEnter={() => setFlipHovered(true)}
        onMouseLeave={() => setFlipHovered(false)}
        style={{
          position: 'absolute',
          // Centred on the gizmo's column, one button-height above it.
          right: GIZMO_MARGIN - FLIP_BUTTON_SIZE / 2,
          bottom: GIZMO_MARGIN + FLIP_BUTTON_SIZE,
          zIndex: 1,
          border: 0,
          padding: 0,
          background: 'transparent',
          // The cube's own label colour: the scene background is near-black, so the
          // panel navy this used to draw in came out at 1.08:1 against it.
          color: viewCubeLineColor,
          opacity: flipHovered ? 1 : 0.75,
          cursor: 'pointer',
        }}
        aria-label="Flip view"
        title="Flip the view 180° around the board length axis"
      >
        <svg
          width={FLIP_BUTTON_SIZE}
          height={FLIP_BUTTON_SIZE}
          viewBox="0 0 16 16"
          aria-hidden="true"
          focusable="false"
        >
          <path
            fill="currentColor"
            d="M2.6 5.6c.9-2.1 3-3.6 5.4-3.6 3 0 5.4 2.2 5.9 5h2C15.4 3.1 12.1 0 8 0 5 0 2.4 1.6 1.1 4.1L0 3v4h4L2.6 5.6z"
          />
          <path
            fill="currentColor"
            d="M16 9h-4.1l1.5 1.4c-.9 2.1-3 3.6-5.5 3.6C5 14 2.5 11.8 2 9H0c.5 3.9 3.9 7 7.9 7 3 0 5.6-1.7 7-4.1L16 13V9z"
          />
        </svg>
      </button>
    </div>
  );
}
