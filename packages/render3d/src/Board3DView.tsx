import type { BezierBoard } from '@openshaper/kernel';
import type { BoardState } from '@openshaper/store';
import { GizmoHelper, OrbitControls } from '@react-three/drei';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentRef,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  BufferGeometry,
  DoubleSide,
  OrthographicCamera,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { StoreApi } from 'zustand/vanilla';
import {
  ANALYSIS_OFF,
  analysisStatus,
  curvatureCenter,
  DEFAULT_DEVIATION_BAND,
  deviationCenter,
  deviationStatus,
  isExactAnalysis,
  ownSurfaceCenter,
  sameStatus,
  surfaceCenter,
  surfaceCurvatureStatus,
  surfaceDeviationStatus,
  type AnalysisMode,
  type AnalysisStatus,
  type CurvatureResult,
  type DeviationResult,
} from './analysis';
import { curvatureUnsupported } from './curvature-mesh';
import { CurvatureSurface } from './CurvatureSurface';
import { DeviationSurface } from './DeviationSurface';
import { surfaceApplies, type ExternalSurface } from './external-surface';
import {
  boardBox,
  boardCenter,
  boardSpan,
  curvatureAsync,
  deviationAsync,
  meshToGeometry,
  tessellateAsync,
} from './geometry';
import { surfaceGeometry } from './surface-geometry';
import { BoardViewcube } from './BoardViewcube';
import {
  defaultCameraPosition,
  orthographicZoomFor,
  orthographicZoomForBox,
  projectedExtent,
  upForViewDirection,
  type BoxSize,
  type DefaultView,
} from './view-framing';
import { CameraRig, type CameraCommand, type FlyTo } from './CameraRig';
import { Fins3D } from './Fins3D';
import { BakedContactShadow, ShadowRefresh, contactShadowSize } from './ShadowTools';
import { StudioDirectLights, StudioEnvironment, RigExposure } from './StudioLights';
import { SurfaceMaterial } from './SurfaceMaterial';
import { STUDIO_RIGS, backdropCss, type LightingPreset } from './studio-presets';
import { paintMatcap } from './matcap';
import type { MaterialPreset, PhysicalPreset } from './surface-presets';
import { useBoardOffset } from './use-board-offset';
import { useSettled } from './use-settled';
import { Guides3D } from './Guides3D';
import { useScreenSpaceMaterial, type ScreenSpaceMode } from './look-parts';
import { PatchSurface } from './PatchSurface';
import type { PatchPick, PatchSelection, RailZones } from './patches';
import { RefPoints3D } from './RefPoints3D';
import { SurfaceMarks } from './SurfaceMarks';
import {
  objectCenteredRotation,
  rotateViewAboutOrigin,
  startsOrbit,
} from './object-centered-navigation';

/** How the board surface is drawn. */
export type Board3DMode = 'shaded' | 'wireframe' | 'shaded-wire' | 'normals';
export type { LightingPreset, MaterialPreset };
/** Orbit pose: camera position and look-at target, world cm. */
export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

export type { CameraCommand } from './CameraRig';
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
  /** Surface-analysis overlay (defaults to 'none'). */
  analysis?: AnalysisMode;
  /**
   * Where a computed analysis mode (exact curvature, deviation from the ghost)
   * stands — computing, ready (with its scale, for a legend), or unavailable —
   * reported whenever that changes. The view draws no legend of its own: lengths in
   * it are the app's to format.
   */
  onAnalysisStatus?: (status: AnalysisStatus) => void;
  /**
   * The ghost (reference) board the "Deviation from ghost" analysis measures
   * against. Without one that mode reports itself unavailable and the hull is drawn
   * plain.
   */
  ghost?: BezierBoard | null;
  /**
   * Half-width (cm) of the deviation map's colour band: full colour at ± this much,
   * saturated beyond it. Defaults to {@link DEFAULT_DEVIATION_BAND}.
   */
  deviationBand?: number;
  /**
   * A surface computed by the app (the experimental NURBS engine's) to draw instead
   * of the classic hull, with its own exact curvature and deviation. Shown only while
   * the store's board has the same hull shape as the one it came from; fins, guides
   * and the classic-only modes are unaffected. Without one the view is exactly the
   * classic view.
   */
  surface?: ExternalSurface | null;
  /**
   * The board is `surface` and nothing else: while there is none the scene is empty (no classic hull, no
   * fins or guides hung on it), and nothing of the classic loft is computed: neither its curvature, nor its
   * deviation, nor the guide lines drawn on it.
   */
  surfaceOnly?: boolean;
  /**
   * With `surfaceOnly`, the size of a board that has no classic one behind it (the store's board is null): the view
   * is framed by it, and the surface drawn alone.
   */
  box?: BoxSize | null;
  /**
   * The rail's zones along the board for the Patches look (`analysis` 'patches' on a surface that
   * has patches). Without them the rail is one neutral colour.
   */
  railZones?: RailZones;
  /** The patch drawn brighter in the Patches look, the rest quieter. */
  patchSelection?: PatchSelection | null;
  /**
   * With the Patches look on: a tap (a click that is not a drag) on the board reports the patch
   * under it, and a tap on nothing reports null.
   */
  onPatchPick?: (pick: PatchPick | null) => void;
  /** Target tessellation face size in cm (smaller = finer mesh). Defaults to ~0.9 cm. */
  targetFaceSize?: number;
  /** Draw the stringer plane's silhouette on the hull (defaults to false). */
  showStringer?: boolean;
  /** Draw a ring at every real cross-section (defaults to false). */
  showSections?: boolean;
  /** Draw the rail apex line on both rails (defaults to false). */
  showApex?: boolean;
  /** Board-length position of the active cross-section, drawn in cyan. */
  activeSectionX?: number | null;
  /** Draw the fins (defaults to true). */
  showFins?: boolean;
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
  /** The pose the camera starts at when there is no restored one (defaults to `side`). */
  defaultView?: DefaultView;
  /** Report the orbit pose whenever the user moves the camera (for persistence). */
  onCameraChange?: (pose: CameraPose) => void;
  className?: string;
}

/** Default viewport mesh density (cm per face) — noticeably finer than the legacy 120×48. */
const DEFAULT_FACE_SIZE = 0.9;

const BOARD_COLOR = '#E8EEF5';

/** The Patches look's zones when the app gives none: one stable object, so it never re-triggers an effect. */
const NO_ZONES: RailZones = { plus: [], minus: [] };
const COARSE_POINTER = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** Gizmo placement, shared by the view cube and the flip button stacked above it. */
const GIZMO_MARGIN = 56;
const FLIP_BUTTON_SIZE = 60;
/**
 * How far from the right and bottom edges a press counts as on the view cube. The
 * 60 px cube is centred `GIZMO_MARGIN` in from each edge, and its silhouette at any
 * angle stays within 30·√3 ≈ 52 px of that centre.
 */
const VIEWCUBE_HIT_EXTENT = 2 * GIZMO_MARGIN;

/** The flip button's turn: 180° about the board's length axis. */
const FLIP_ABOUT_LENGTH = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI);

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
 *
 * The fit is by length across the width, which is right for a view from the side and says nothing
 * of the height. Given the board's `box`, the fit is by its silhouette instead, in both directions,
 * as seen from where the camera is when the fit happens (its position about the orbit's target): a
 * board seen obliquely in a wide, short pane needs it, and a restored pose is fitted the same way.
 * Only a change of pane, of length or of the orbit's controls refits; the box is read then, so
 * dragging a width does not rescale the board, as it never did.
 */
function OrthographicFit({ span, box }: { span: number; box: BoxSize | null }) {
  const { camera, controls: orbit, size, invalidate } = useThree();
  const applied = useRef<number | null>(null);
  const boxRef = useRef(box);
  boxRef.current = box;
  const oblique = box !== null;
  // Neither the height nor the controls decide anything in a fit by length, so they must not refit one.
  const height = oblique ? size.height : 0;
  const controls = oblique ? orbit : null;
  useEffect(() => {
    if (!(camera instanceof OrthographicCamera) || size.width <= 0) return;
    const fitted = oblique ? boxRef.current : null;
    if (oblique && height <= 0) return;
    if (applied.current !== null && Math.abs(camera.zoom - applied.current) > 1e-6) return;
    const zoom = fitted
      ? orthographicZoomForBox(
          { width: size.width, height },
          projectedExtent(fitted, eyeAbout(camera.position, controls)),
        )
      : orthographicZoomFor(size.width, span);
    applied.current = zoom;
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, controls, size.width, height, span, oblique, invalidate]);
  return null;
}

/**
 * Asks for a frame when the set of things drawn over the board changes. A guide that is mounted
 * asks for its own frame, but one that is removed asks for none, and the canvas renders on demand:
 * the board would keep showing a guide that was turned off until something else repainted it.
 */
function RepaintWhenOverlaysChange({ overlays }: { overlays: number }) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    invalidate();
  }, [overlays, invalidate]);
  return null;
}

/**
 * Where the camera is about the orbit's target: the origin until the controls exist (R3F types
 * them as a bare event dispatcher; the orbit controls have a `target`).
 */
const eyeAbout = (position: Vector3, controls: unknown): [number, number, number] => {
  const target = (controls as { target?: unknown } | null)?.target;
  return target instanceof Vector3
    ? [position.x - target.x, position.y - target.y, position.z - target.z]
    : [position.x, position.y, position.z];
};

function ObjectCenteredNavigation({
  initialCamera,
  onCameraChange,
  flipViewSequence,
}: {
  initialCamera?: CameraPose;
  onCameraChange?: (pose: CameraPose) => void;
  flipViewSequence: number;
}) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, gl, invalidate } = useThree();

  const reportPose = () => {
    const controls = controlsRef.current;
    if (!controls || !onCameraChange) return;
    onCameraChange({
      position: controls.object.position.toArray() as [number, number, number],
      target: controls.target.toArray() as [number, number, number],
    });
  };
  // The pointer listeners are registered once, so they read the latest callback here.
  const reportPoseRef = useRef(reportPose);
  reportPoseRef.current = reportPose;

  useEffect(() => {
    if (flipViewSequence === 0) return;
    const controls = controlsRef.current;
    if (!controls) return;
    rotateViewAboutOrigin(camera, controls.target, FLIP_ABOUT_LENGTH);
    controls.update();
    invalidate();
    reportPoseRef.current();
  }, [camera, flipViewSequence, invalidate]);

  useEffect(() => {
    const controls = controlsRef.current;
    const element = gl.domElement;
    if (!controls) return;
    let pointerId: number | null = null;
    let previousX = 0;
    let previousY = 0;
    const eye = new Vector3();

    const pointerDown = (event: PointerEvent) => {
      // A second finger hands the gesture to OrbitControls' pinch-zoom/pan.
      if (!event.isPrimary) pointerId = null;
      if (!startsOrbit(event)) return;
      // The view cube snaps on its own pointerdown; a drag must not also orbit.
      // (The flip button is an HTML sibling, so its presses never reach the canvas.)
      if (
        event.offsetX > element.clientWidth - VIEWCUBE_HIT_EXTENT &&
        event.offsetY > element.clientHeight - VIEWCUBE_HIT_EXTENT
      )
        return;
      pointerId = event.pointerId;
      previousX = event.clientX;
      previousY = event.clientY;
      element.setPointerCapture(pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (pointerId !== event.pointerId || !(event.buttons & 1)) return;
      const dx = event.clientX - previousX;
      const dy = event.clientY - previousY;
      previousX = event.clientX;
      previousY = event.clientY;

      eye.copy(camera.position).sub(controls.target);
      const horizontal = dx / Math.max(1, element.clientWidth);
      const vertical = -dy / Math.max(1, element.clientHeight);
      rotateViewAboutOrigin(
        camera,
        controls.target,
        objectCenteredRotation(eye, camera.up, horizontal, vertical),
      );
      controls.update();
      invalidate();
      reportPoseRef.current();
    };
    const pointerUp = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) return;
      if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
      pointerId = null;
    };

    element.addEventListener('pointerdown', pointerDown);
    element.addEventListener('pointermove', pointerMove);
    element.addEventListener('pointerup', pointerUp);
    element.addEventListener('pointercancel', pointerUp);
    return () => {
      element.removeEventListener('pointerdown', pointerDown);
      element.removeEventListener('pointermove', pointerMove);
      element.removeEventListener('pointerup', pointerUp);
      element.removeEventListener('pointercancel', pointerUp);
    };
  }, [camera, gl, invalidate]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableRotate={false}
      enableDamping={false}
      screenSpacePanning
      zoomToCursor
      target={initialCamera?.target}
      onChange={reportPose}
    />
  );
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

/**
 * The latest exact-curvature result for `board`, computed in the worker on demand.
 *
 * Asks only while `wanted`, and only for a board the fit can model. The result
 * stays until a newer one lands, tagged with the board it belongs to; whether it
 * still matches what is on screen is `analysisStatus`'s call, not this hook's.
 */
function useCurvatureResult(board: BezierBoard | null, wanted: boolean): CurvatureResult | null {
  const [result, setResult] = useState<CurvatureResult | null>(null);
  useEffect(() => {
    if (!wanted || !board || curvatureUnsupported(board)) return;
    let cancelled = false;
    const abort = new AbortController();
    curvatureAsync(board, abort.signal).then(
      (mesh) => {
        if (!cancelled) setResult({ board, mesh });
      },
      (err: unknown) => {
        // A superseded job rejects with AbortError after its asker has gone.
        if (cancelled) return;
        setResult({ board, error: err instanceof Error ? err.message : String(err) });
      },
    );
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [board, wanted]);
  return result;
}

/**
 * The latest deviation of `board` from `ghost`, measured in the worker on demand at
 * the viewport's face size, so the map is drawn on the hull's own triangles.
 *
 * Asks for the live board, not the settled one: a job takes a tenth to a third of a
 * second, and the map then follows an edit whenever the pointer rests. A superseded
 * board's result is ignored, as for the hull; `deviationStatus` decides whether the
 * one held still applies.
 */
function useDeviationResult(
  board: BezierBoard | null,
  ghost: BezierBoard | null,
  targetFaceSize: number,
): DeviationResult | null {
  const [result, setResult] = useState<DeviationResult | null>(null);
  useEffect(() => {
    if (!board || !ghost) return;
    let cancelled = false;
    const abort = new AbortController();
    deviationAsync(board, ghost, targetFaceSize, abort.signal).then(
      (mesh) => {
        if (!cancelled) setResult({ board, ghost, faceSize: targetFaceSize, mesh });
      },
      (err: unknown) => {
        if (cancelled) return;
        const error = err instanceof Error ? err.message : String(err);
        setResult({ board, ghost, faceSize: targetFaceSize, error });
      },
    );
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [board, ghost, targetFaceSize]);
  return result;
}

/** The hull mesh on screen, with the board it was meshed from and its centre. */
interface Hull {
  board: BezierBoard;
  geometry: BufferGeometry;
  /** What `meshToGeometry` subtracted: board-space overlays are offset by minus this. */
  center: [number, number, number];
}

function BoardMesh({
  board,
  mode,
  material,
  color,
  analysis,
  status,
  curvature,
  deviation,
  surface,
  railZones,
  patchSelection,
  onPatchPick,
  targetFaceSize,
  lighting,
}: {
  /** Null for a surface with no classic board behind it. */
  board: BezierBoard | null;
  mode: Board3DMode;
  material: MaterialPreset;
  color: string;
  analysis: AnalysisMode;
  status: AnalysisStatus;
  curvature: CurvatureResult | null;
  deviation: DeviationResult | null;
  /** The external surface to draw in place of the hull, already checked against `board`. */
  surface: ExternalSurface | null;
  railZones: RailZones;
  patchSelection: PatchSelection | null;
  onPatchPick: ((pick: PatchPick | null) => void) | undefined;
  targetFaceSize: number;
  lighting: LightingPreset;
}) {
  // Tessellation runs in a worker; while a new mesh computes we keep showing the
  // previous geometry so dragging control points stays smooth. A superseded board's
  // result is ignored (`cancelled`), and aborting tells the queue nobody here wants
  // it any more, so a job that has not started yet is dropped (mesh-queue.ts).
  const [hull, setHull] = useState<Hull | null>(null);

  // A live external surface is drawn in place of the hull and placed by its own centre (analysis.ts,
  // `surfaceCenter`), so the classic hull is not meshed per edit: a drag costs the app one mesh and one
  // frame instead of two. Only the ghost deviation still reads the hull's centre.
  const needHull = !(surface?.tracking === 'live') || analysis === 'ghost-deviation';

  useEffect(() => {
    if (!needHull || !board) return;
    let cancelled = false;
    const abort = new AbortController();
    tessellateAsync(board, targetFaceSize, abort.signal)
      .then((mesh) => {
        if (!cancelled) {
          setHull({ board, geometry: meshToGeometry(mesh), center: boardCenter(mesh) });
        }
      })
      .catch(() => {
        /* leave the last good geometry in place on failure */
      });
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [board, targetFaceSize, needHull]);

  const geometry = hull?.geometry ?? null;
  // Free the previous geometry when it changes, and on unmount.
  useEffect(() => () => geometry?.dispose(), [geometry]);

  // The external surface's own geometry, uncentred: it is placed by the classic hull's
  // centre (below), so fins and guides, which are, stay registered with it.
  const surfaceGeo = useMemo(
    () => (surface ? surfaceGeometry(surface.curvature, surface.patch) : null),
    [surface],
  );
  useEffect(() => () => surfaceGeo?.dispose(), [surfaceGeo]);

  // What the screen-space shader draws. A computed mode never reaches it, except as
  // the honest fallback for a concave tail: normal change is the one curvature
  // view that board can have. While a computed mode computes (or failed, or has no
  // ghost to measure against), the plain shaded hull shows instead.
  const screenSpace: ScreenSpaceMode | null =
    status.state === 'unavailable' && status.reason === 'concave-tail'
      ? 'curvature'
      : isExactAnalysis(analysis) ||
          analysis === 'ghost-deviation' ||
          analysis === 'nurbs-deviation' ||
          analysis === 'patches' ||
          analysis === 'none'
        ? null
        : analysis;

  const analysisMaterial = useScreenSpaceMaterial(screenSpace);

  // The matcap sphere is painted once, lazily, the first time the finish is chosen.
  const matcapTexture = useMemo(() => {
    if (material !== 'matcap' || typeof document === 'undefined') return null;
    const t = new CanvasTexture(paintMatcap());
    t.colorSpace = SRGBColorSpace;
    return t;
  }, [material]);
  useEffect(() => () => matcapTexture?.dispose(), [matcapTexture]);

  // The surface on screen: the external one when there is one, else the classic hull.
  const skin = surfaceGeo ?? geometry;
  // The baked contact shadow is rebuilt only once the hull has settled: it allocates
  // two render targets, which a control-point drag must not do on every move.
  const settledSkin = useSettled(skin, 250);

  // A computed analysis that is ready brings its own mesh and stands in for the surface.
  let instead: ReactNode = null;
  // The deviation map, on its own mesh: it needs no hull, and may be a step behind
  // the board during an edit (see `deviationStatus`). It is placed like the hull, so
  // it stays registered with the fins and guides (`deviationCenter`).
  if (
    status.state === 'ready' &&
    status.mode === 'ghost-deviation' &&
    deviation &&
    'mesh' in deviation
  ) {
    instead = (
      <DeviationSurface
        mesh={deviation.mesh}
        band={status.band}
        center={deviationCenter(hull, deviation.mesh)}
      />
    );
  } else if (
    // The external surface's deviation from the classic one: its own mesh, placed by the
    // classic hull's centre like the ghost deviation.
    status.state === 'ready' &&
    status.mode === 'nurbs-deviation' &&
    surface &&
    surface.deviation
  ) {
    instead = (
      <DeviationSurface
        mesh={surface.deviation}
        band={status.band}
        center={surfaceCenter(hull, surface, surface.deviation)}
      />
    );
  } else if (
    // The exact analysis of an external surface: its curvature came with it.
    surface &&
    status.state === 'ready' &&
    status.mode !== 'ghost-deviation' &&
    status.mode !== 'nurbs-deviation'
  ) {
    const [cx, cy, cz] = surfaceCenter(hull, surface, surface.curvature);
    instead = (
      <group position={[-cx, -cy, -cz]}>
        <CurvatureSurface mesh={surface.curvature} mode={status.mode} />
        <SurfaceMarks marks={surface.marks} />
      </group>
    );
  } else if (
    // The exact analysis, once it is for this board. It is its own mesh, so it does
    // not wait for the hull (`curvatureCenter` places it): what the legend reports as
    // ready is what is drawn.
    status.state === 'ready' &&
    status.mode !== 'ghost-deviation' &&
    status.mode !== 'nurbs-deviation' &&
    board &&
    curvature &&
    'mesh' in curvature &&
    curvature.board === board
  ) {
    const [cx, cy, cz] = curvatureCenter(hull, board, curvature.mesh);
    instead = (
      <group position={[-cx, -cy, -cz]}>
        <CurvatureSurface mesh={curvature.mesh} mode={status.mode} />
      </group>
    );
  }

  if (!skin) return instead;

  // Every surface stays mounted and only `visible` changes. Unmounting the finish
  // material when analysis was switched on and rebuilding it on the way back left the
  // hull rendering flat white; a material that is never torn down cannot lose its state,
  // and flipping back costs no shader recompile.
  const patches = !instead && analysis === 'patches' && !!surface?.patch && !!surfaceGeo;
  const plain = !instead && !patches && !analysisMaterial;
  const normals = plain && mode === 'normals';
  const finish = plain && mode !== 'normals';
  const matcap = material === 'matcap';
  const lit = finish && !matcap;
  const [cx, cy, cz] = surfaceGeo ? surfaceCenter(hull, surface!, surface!.curvature) : [0, 0, 0];
  if (settledSkin && !settledSkin.boundingBox) settledSkin.computeBoundingBox();
  const floor = settledSkin?.boundingBox;
  return (
    <>
      {instead}
      <group position={[-cx, -cy, -cz]}>
        {/* Lit, coloured by part; not a wireframe or normals view. */}
        {patches && (
          <PatchSurface
            geometry={surfaceGeo!}
            patch={surface!.patch!}
            seams={surface!.seams}
            zones={railZones}
            selection={patchSelection}
            onPick={onPatchPick}
            ignoreCorner={VIEWCUBE_HIT_EXTENT}
          />
        )}
        {/* Analysis overlay replaces the lit surface entirely. */}
        {analysisMaterial && !instead && <mesh geometry={skin} material={analysisMaterial} />}
        {/* `normals` colours faces by orientation: a flipped shell is then obvious. */}
        <mesh geometry={skin} visible={normals}>
          <meshNormalMaterial side={DoubleSide} />
        </mesh>
        {/* Matcap: shaded by view-space normal alone, so no rig and no reflections. */}
        <mesh geometry={skin} visible={finish && matcap}>
          <meshMatcapMaterial
            matcap={matcapTexture ?? undefined}
            color={color}
            side={DoubleSide}
            wireframe={mode === 'wireframe'}
          />
        </mesh>
        <mesh geometry={skin} castShadow receiveShadow visible={lit}>
          <SurfaceMaterial
            preset={matcap ? 'gloss' : (material as PhysicalPreset)}
            color={color}
            wireframe={mode === 'wireframe'}
          />
        </mesh>
        {/* Shaded + an overlaid wireframe: a second pass in a contrasting color. */}
        {finish && mode === 'shaded-wire' && (
          <mesh geometry={skin}>
            <meshBasicMaterial color="#0A1424" wireframe transparent opacity={0.25} />
          </mesh>
        )}
        {surface && !instead && <SurfaceMarks marks={surface.marks} />}
      </group>
      {floor && (
        <BakedContactShadow
          floorZ={floor.min.z - cz - 0.5}
          size={contactShadowSize(floor.max.x - floor.min.x)}
          height={floor.max.z - floor.min.z}
          opacity={STUDIO_RIGS[lighting].contactOpacity}
          visible={lit}
          settled={settledSkin.uuid}
        />
      )}
      {/* What casts a shadow changed: redraw the (otherwise static) shadow map once. */}
      <ShadowRefresh on={[skin, lit]} />
    </>
  );
}

/**
 * The board as of the last moment the store was not mid-gesture. The exact
 * analysis asks for this one, so a drag does not queue a second-long fit per
 * pointer move: it recomputes once, when the edit settles.
 */
function useSettledBoard(store: StoreApi<BoardState>, board: BezierBoard | null) {
  const editing = useSyncExternalStore(store.subscribe, () => store.getState().editing);
  const settled = useRef(board);
  if (!editing) settled.current = board;
  return settled.current;
}

/**
 * Hosts the camera rig with the hull's centre, so the `station` preset can target a
 * board-cm station on the centred hull. Read from the same cached tessellation as the
 * hull, so it never disagrees with it.
 */
function PresetRig({
  board,
  targetFaceSize,
  surfaceCentre,
  command,
  flyRef,
}: {
  board: BezierBoard;
  targetFaceSize: number;
  surfaceCentre: readonly [number, number, number] | null;
  command: CameraCommand | null;
  flyRef: MutableRefObject<FlyTo | null>;
}) {
  const placed = useBoardOffset(board, targetFaceSize, surfaceCentre);
  return <CameraRig command={command} centerX={placed ? -placed.offset[0] : 0} flyRef={flyRef} />;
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
  analysis: analysisProp = 'none',
  onAnalysisStatus,
  ghost = null,
  deviationBand = DEFAULT_DEVIATION_BAND,
  surface: surfaceProp = null,
  surfaceOnly = false,
  box = null,
  railZones = NO_ZONES,
  patchSelection = null,
  onPatchPick,
  targetFaceSize = DEFAULT_FACE_SIZE,
  showStringer: stringerProp = false,
  showSections: sectionsProp = false,
  showApex: apexProp = false,
  activeSectionX = null,
  showFins = true,
  cameraCommand = null,
  showRefPoints = false,
  refTolerance,
  initialCamera,
  defaultView,
  onCameraChange,
  className,
}: Board3DViewProps) {
  const board = useSyncExternalStore(store.subscribe, () => store.getState().board);
  const refPoints = useSyncExternalStore(store.subscribe, () => store.getState().refPoints);
  const selectedRef = useSyncExternalStore(store.subscribe, () => store.getState().selectedRef);
  const selectedFin = useSyncExternalStore(store.subscribe, () => store.getState().selectedFin);
  const flyRef = useRef<FlyTo | null>(null);
  const span = board ? boardSpan(board) : box ? Math.max(box.x, box.y, box.z) : 200;
  const d = span * 1.1;
  // A board that opens in three quarters is fitted by its silhouette, not by its length (see
  // `OrthographicFit`). Whether a pose was restored is no part of the choice: the pose changes with
  // every orbit, and a fit that followed it would rescale the board under the person's hand.
  const fitBox = useMemo(
    () => (defaultView !== 'threeQuarter' ? null : board ? boardBox(board) : box),
    [board, box, defaultView],
  );
  const resolved: Board3DMode = mode ?? 'shaded';
  const [flipViewSequence, setFlipViewSequence] = useState(0);
  const [flipHovered, setFlipHovered] = useState(false);

  // An external surface counts only for the hull it was built from.
  const applies = surfaceProp && (board ? surfaceApplies(surfaceProp, board) : surfaceOnly);
  const surface = applies ? surfaceProp : null;
  // With the surface alone being the board there is nothing to draw, or to hang fins on, until it is here.
  const bare = surfaceOnly && !surface;
  const standalone = surface?.tracking === 'standalone' || bare;
  const analysis = surfaceOnly && analysisProp === 'ghost-deviation' ? 'none' : analysisProp;
  const showStringer = stringerProp && !surfaceOnly;
  const showSections = sectionsProp && !surfaceOnly;
  const showApex = apexProp && !surfaceOnly;
  // What is drawn over the board, as one number that changes when any of it is added or removed.
  const overlays =
    (showStringer ? 1 : 0) |
    (showSections ? 2 : 0) |
    (showApex ? 4 : 0) |
    (board && !standalone && showFins && board.fins.setup !== 'none' ? 8 : 0) |
    (showRefPoints && refPoints.length > 0 ? 16 : 0);
  // Fins and guides sit on a live surface by its own centre (no hull to wait for), built for a board that
  // follows the drag at a lower priority, so a burst of edits does not build them for each one.
  const liveCentre = surface?.tracking === 'live' ? ownSurfaceCenter(surface) : null;
  const overlayBoard = useDeferredValue(board);
  const exact = isExactAnalysis(analysis);
  const settled = useSettledBoard(store, board);
  // With an external surface the exact modes read its curvature: no hull fit needed.
  const fitWanted = exact && !surface && !surfaceOnly;
  const curvature = useCurvatureResult(fitWanted ? settled : null, fitWanted);
  const deviationWanted = analysis === 'ghost-deviation';
  const deviation = useDeviationResult(deviationWanted ? board : null, ghost, targetFaceSize);
  const computed = deviationWanted
    ? deviationStatus(board, ghost, deviation, deviationBand, targetFaceSize)
    : analysis === 'nurbs-deviation'
      ? surfaceDeviationStatus(surface, deviationBand)
      : exact && surface
        ? surfaceCurvatureStatus(analysis, surface)
        : surfaceOnly
          ? ANALYSIS_OFF
          : analysisStatus(analysis, board, curvature);
  // One object per distinct state, so the report below fires on changes only.
  const statusRef = useRef<AnalysisStatus>(ANALYSIS_OFF);
  if (!sameStatus(statusRef.current, computed)) statusRef.current = computed;
  const status = statusRef.current;
  useEffect(() => {
    onAnalysisStatus?.(status);
  }, [onAnalysisStatus, status]);

  return (
    <div
      className={className}
      // The canvas is transparent: the cyclorama is plain CSS behind it, so it costs
      // no GPU and a theme change needs no scene rebuild.
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        background: backdropCss(lighting),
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
        orthographic
        camera={{
          position: initialCamera?.position ?? defaultCameraPosition(d, defaultView),
          up: [0, 0, 1],
          near: 1,
          far: span * 50,
        }}
      >
        <OrthographicFit span={span} box={fitBox} />
        <RepaintWhenOverlaysChange overlays={overlays} />
        <RigExposure preset={lighting} />
        <StudioEnvironment preset={lighting} />
        <StudioDirectLights preset={lighting} span={span} />
        <ShadowRefresh on={[lighting, span, showFins, selectedFin]} />
        {(board || surface) && !bare && (
          <BoardMesh
            board={board}
            mode={resolved}
            material={material}
            color={color}
            analysis={analysis}
            status={status}
            curvature={curvature}
            deviation={deviation}
            surface={surface}
            railZones={railZones}
            patchSelection={patchSelection}
            onPatchPick={onPatchPick}
            targetFaceSize={targetFaceSize}
            lighting={lighting}
          />
        )}
        {board && !standalone && showFins && board.fins.setup !== 'none' && (
          <Fins3D
            board={liveCentre && overlayBoard ? overlayBoard : board}
            targetFaceSize={targetFaceSize}
            color={finColor}
            surfaceCentre={liveCentre}
            selectedIndex={selectedFin}
          />
        )}
        {board && !surfaceOnly && showRefPoints && refPoints.length > 0 && (
          <RefPoints3D
            board={board}
            targetFaceSize={targetFaceSize}
            points={refPoints}
            selectedId={selectedRef}
            tolerance={refTolerance}
          />
        )}
        {board && !standalone && (showStringer || showSections || showApex) && (
          <Guides3D
            board={liveCentre && overlayBoard ? overlayBoard : board}
            surfaceCentre={liveCentre}
            targetFaceSize={targetFaceSize}
            showStringer={showStringer}
            showSections={showSections}
            showApex={showApex}
            activeSectionX={activeSectionX}
          />
        )}
        <ObjectCenteredNavigation
          initialCamera={initialCamera}
          onCameraChange={onCameraChange}
          flipViewSequence={flipViewSequence}
        />
        {board && !surfaceOnly ? (
          <PresetRig
            board={board}
            targetFaceSize={targetFaceSize}
            surfaceCentre={liveCentre}
            command={cameraCommand}
            flyRef={flyRef}
          />
        ) : (
          // no classic hull to mesh: the surface says where the board's middle is
          <CameraRig
            command={cameraCommand}
            centerX={surface ? ownSurfaceCenter(surface)[0] : 0}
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
