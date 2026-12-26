// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board in 3D: one surface, its look, and the means to turn it. It draws what it is given and works nothing out:
 * no document, no kernel. The camera is an orthographic one turned by three's own OrbitControls about the board's
 * middle; its up is always the board's.
 */
import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { BufferAttribute, BufferGeometry, DoubleSide } from 'three';
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type ComponentRef,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { CurvatureSurface } from './CurvatureSurface';
import { isExactAnalysis } from './analysis-modes';
import { FinBodies, type FinShape } from './FinBodies';
import type { SurfaceHandle } from './handles';
import { LevelSurface, type Levels } from './LevelSurface';
import {
  BACKGROUND,
  Lights,
  useScreenSpaceMaterial,
  type LightingPreset,
  type MaterialPreset,
} from './look-parts';
import { PatchSurface } from './PatchSurface';
import type { PatchPick, PatchSelection, RailZones } from './patches';
import { BakedContactShadow, ShadowRefresh, contactShadowSize } from './ShadowTools';
import { RigExposure, StudioDirectLights, StudioEnvironment } from './StudioLights';
import { backdropCss, STUDIO_RIGS } from './studio-presets';
import { HandleDots, HandleTouch, type Projection, type Pull } from './SurfaceHandles';
import { SurfaceMaterial } from './SurfaceMaterial';
import type { BoardSurface, SurfaceAnalysis } from './surface';
import { surfaceGeometry } from './surface-geometry';
import { useMatcap } from './use-matcap';
import { useSettled } from './use-settled';
import { otherSide, toSee, type BoardSide, type Direction } from './view-directions';
import {
  defaultCameraPosition,
  orthographicZoomForBox,
  projectedExtent,
  type BoxSize,
} from './view-framing';
import { CUBE_MARGIN, ViewCube } from './ViewCube';

export type { BoardSide } from './view-directions';
export type { Outward, SurfaceHandle } from './handles';
export type { Pull } from './SurfaceHandles';
export type { Levels } from './LevelSurface';

/** What the app can ask of the view. */
export interface SurfaceViewHandle {
  /** See the bottom from where the deck is seen, and back. */
  turnOver(): void;
  /** See the deck or the bottom: turned over only where the other one is seen. */
  show(side: BoardSide): void;
}

/** A strip laid on the board to mark a place on it: triangles in board coordinates, cm. */
export interface SurfaceMark {
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

export interface SurfaceViewProps {
  /** Null while there is none: the room is empty. */
  surface: BoardSurface | null;
  /** The board's size, which the view is framed by. A new object frames it again. */
  box: BoxSize;
  lighting: LightingPreset;
  material: MaterialPreset;
  color: string;
  analysis: SurfaceAnalysis;
  railZones?: RailZones;
  patchSelection?: PatchSelection | null;
  /** A tap on the board in the Patches look: the part under it, or null beside the board. */
  onPatchPick?: (pick: PatchPick | null) => void;
  /** Where on the board the person is at work, over every look. */
  mark?: SurfaceMark | null;
  /** The fins on the board, over every look, and a tap on one of them. */
  fins?: readonly FinShape[] | null;
  finColor?: string | undefined;
  onFinPick?: (fin: number) => void;
  /** Dots on the board that are pulled along its lines, and the pull of one. */
  handles?: readonly SurfaceHandle[];
  onGrab?: ((id: string) => Pull) | undefined;
  /** The steps of the level lines, where the look is that. */
  levels?: Levels | undefined;
  ref?: Ref<SurfaceViewHandle>;
}

const NO_ZONES: RailZones = { plus: [], minus: [] };
const NO_HANDLES: readonly SurfaceHandle[] = [];
const MARK_COLOR = '#F97316';
/** The mark is not there to be tapped: it takes no ray. */
const noRaycast = (): void => undefined;
/** A tap this near the pane's bottom right corner is the cube's. */
const CUBE_CORNER = 2 * CUBE_MARGIN;
/** The camera stands this many board lengths off: far enough that no part of a turned board is behind it. */
const STAND_OFF = 2;

/** A shadow is worked out again only after the board has been still this long, ms: never during a drag. */
const SETTLE = 250;

/** The camera and what moves it: a drag turns the board, the wheel and two fingers zoom and slide it. */
function Camera({ box, handle }: { box: BoxSize; handle: Ref<SurfaceViewHandle> | undefined }) {
  const { camera, size, invalidate } = useThree();
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);

  const lookFrom = ([x, y, z]: Direction): void => {
    const orbit = controls.current;
    if (!orbit) return;
    const off = camera.position.distanceTo(orbit.target);
    camera.position.set(x, y, z).multiplyScalar(off).add(orbit.target);
    orbit.update();
    invalidate();
  };
  const lookFromOther = (other: (now: Direction) => Direction | null): void => {
    const target = controls.current?.target;
    if (!target) return;
    const { x, y, z } = camera.position.clone().sub(target);
    const to = other([x, y, z]);
    if (to) lookFrom(to);
  };
  useImperativeHandle(handle, () => ({
    turnOver: () => lookFromOther(otherSide),
    show: (side) => lookFromOther((now) => toSee(side, now)),
  }));

  // The board fills the view until someone zooms: the zoom that is there is then theirs, and stays through every
  // change of the pane's size. Another board is seen whole again.
  const fitted = useRef<{ box: BoxSize; zoom: number } | null>(null);
  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return;
    const last = fitted.current;
    if (last?.box === box && camera.zoom !== last.zoom) return;
    if (last && last.box !== box) controls.current?.target.set(0, 0, 0);
    const { x, y, z } = camera.position;
    camera.zoom = orthographicZoomForBox(size, projectedExtent(box, [x, y, z]));
    camera.updateProjectionMatrix();
    fitted.current = { box, zoom: camera.zoom };
    controls.current?.update();
    invalidate();
  }, [camera, size, box, invalidate]);

  return (
    <>
      <OrbitControls ref={controls} makeDefault enableDamping={false} zoomToCursor />
      <ViewCube onLook={lookFrom} />
    </>
  );
}

function Mark({ mark }: { mark: SurfaceMark }) {
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(mark.positions, 3));
    g.setIndex(new BufferAttribute(mark.indices, 1));
    return g;
  }, [mark]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} raycast={noRaycast}>
      <meshBasicMaterial color={MARK_COLOR} side={DoubleSide} />
    </mesh>
  );
}

/**
 * The board as a painted object, in the studio. Its shadows are worked out once it is still: while a drag moves it,
 * it takes none, and the one under it is the last.
 */
function Finish({
  geometry,
  material,
  color,
  lighting,
  centre,
}: {
  geometry: BufferGeometry;
  material: MaterialPreset;
  color: string;
  lighting: LightingPreset;
  centre: readonly [number, number, number];
}) {
  const settled = useSettled(geometry, SETTLE);
  const matcap = useMatcap(material === 'matcap');
  if (!settled.boundingBox) settled.computeBoundingBox();
  const floor = settled.boundingBox!;
  const [x, y, z] = centre;
  return (
    <>
      <group position={[-x, -y, -z]}>
        <mesh geometry={geometry} castShadow receiveShadow={settled === geometry}>
          {material === 'matcap' ? (
            <meshMatcapMaterial matcap={matcap ?? undefined} color={color} side={DoubleSide} />
          ) : (
            <SurfaceMaterial preset={material} color={color} wireframe={false} />
          )}
        </mesh>
      </group>
      {material !== 'matcap' && (
        <BakedContactShadow
          floorZ={floor.min.z - z - 0.5}
          size={contactShadowSize(floor.max.x - floor.min.x)}
          height={floor.max.z - floor.min.z}
          opacity={STUDIO_RIGS[lighting].contactOpacity}
          visible
          settled={settled.uuid}
        />
      )}
      <ShadowRefresh on={[settled, lighting, material]} />
    </>
  );
}

function Surface({
  surface,
  analysis,
  material,
  color,
  lighting,
  railZones,
  patchSelection,
  onPatchPick,
  mark,
  fins,
  finColor,
  onFinPick,
  levels,
  handles,
  projection,
  report,
}: Omit<SurfaceViewProps, 'surface' | 'box' | 'ref' | 'handles' | 'onGrab'> & {
  surface: BoardSurface;
  handles: readonly SurfaceHandle[];
  projection: RefObject<Projection | null>;
  report: RefObject<HTMLDivElement | null>;
}) {
  const geometry = useMemo(() => surfaceGeometry(surface.mesh, surface.patch), [surface]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const painted = useScreenSpaceMaterial(
    analysis === 'zebra' || analysis === 'curvature' || analysis === 'slope' ? analysis : null,
  );
  const [x, y, z] = surface.centre;
  // until the heights of the lines have come the board is shown as it is
  const unlevelled = analysis === 'levels' && !(surface.heights && levels);
  let body: ReactNode = null;
  if (isExactAnalysis(analysis)) body = <CurvatureSurface mesh={surface.mesh} mode={analysis} />;
  else if (analysis === 'patches')
    body = (
      <PatchSurface
        geometry={geometry}
        patch={surface.patch}
        seams={surface.seams}
        zones={railZones ?? NO_ZONES}
        selection={patchSelection ?? null}
        onPick={onPatchPick}
        ignoreCorner={CUBE_CORNER}
      />
    );
  else if (analysis === 'levels' && surface.heights && levels)
    body = <LevelSurface geometry={geometry} heights={surface.heights} levels={levels} />;
  else if (painted) body = <mesh geometry={geometry} material={painted} />;
  return (
    <>
      {(analysis === 'none' || unlevelled) && (
        <Finish
          geometry={geometry}
          material={material}
          color={color}
          lighting={lighting}
          centre={surface.centre}
        />
      )}
      <group position={[-x, -y, -z]}>
        {body}
        {mark && <Mark mark={mark} />}
        {fins && (
          <FinBodies fins={fins} color={finColor} onPick={onFinPick} ignoreCorner={CUBE_CORNER} />
        )}
      </group>
      <HandleDots
        handles={handles}
        centre={surface.centre}
        projection={projection}
        report={report}
      />
    </>
  );
}

export function SurfaceView({
  surface,
  box,
  lighting,
  ref,
  handles = NO_HANDLES,
  onGrab,
  ...look
}: SurfaceViewProps) {
  const projection = useRef<Projection | null>(null);
  const host = useRef<HTMLDivElement>(null);
  // read once: the camera is the person's from then on
  const start = useRef(box.x);
  // a finish is shown in the studio; the looks that are read, in the plain room they were made for
  const studio = look.analysis === 'none';
  return (
    <HandleTouch
      handles={handles}
      onGrab={onGrab}
      projection={projection}
      corner={CUBE_CORNER}
      host={host}
    >
      <Canvas
        // a frame is drawn when something changed, not sixty times a second
        frameloop="demand"
        dpr={[1, 2]}
        orthographic
        // the studio's key light casts shadows, drawn when `ShadowRefresh` asks and not on every turn of the view
        shadows="percentage"
        onCreated={({ gl }) => {
          gl.shadowMap.autoUpdate = false;
        }}
        // in the studio the backdrop is plain CSS behind a clear canvas
        style={studio ? { background: backdropCss(lighting) } : {}}
        camera={{
          position: defaultCameraPosition(STAND_OFF * start.current, 'threeQuarter'),
          up: [0, 0, 1],
          near: 1,
          far: 50 * start.current,
        }}
      >
        {studio ? (
          <>
            <RigExposure preset={lighting} />
            <StudioEnvironment preset={lighting} />
            <StudioDirectLights preset={lighting} span={box.x} />
          </>
        ) : (
          <>
            <color attach="background" args={[BACKGROUND[lighting]]} />
            <Lights preset={lighting} span={box.x} />
          </>
        )}
        {surface && (
          <Surface
            surface={surface}
            lighting={lighting}
            handles={handles}
            projection={projection}
            report={host}
            {...look}
          />
        )}
        <Camera box={box} handle={ref} />
      </Canvas>
    </HandleTouch>
  );
}

export default SurfaceView;
