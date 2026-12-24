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
} from 'react';
import { CurvatureSurface } from './CurvatureSurface';
import { isExactAnalysis } from './analysis-modes';
import { FinBodies, type FinShape } from './FinBodies';
import {
  BACKGROUND,
  Lights,
  SurfaceMaterial,
  useScreenSpaceMaterial,
  type LightingPreset,
  type MaterialPreset,
} from './look-parts';
import { PatchSurface } from './PatchSurface';
import type { PatchPick, PatchSelection, RailZones } from './patches';
import type { BoardSurface, SurfaceAnalysis } from './surface';
import { surfaceGeometry } from './surface-geometry';
import { otherSide, toSee, type BoardSide, type Direction } from './view-directions';
import {
  defaultCameraPosition,
  orthographicZoomForBox,
  projectedExtent,
  type BoxSize,
} from './view-framing';
import { CUBE_MARGIN, ViewCube } from './ViewCube';

export type { BoardSide } from './view-directions';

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
  onFinPick?: (fin: number) => void;
  ref?: Ref<SurfaceViewHandle>;
}

const NO_ZONES: RailZones = { plus: [], minus: [] };
const MARK_COLOR = '#F97316';
/** The mark is not there to be tapped: it takes no ray. */
const noRaycast = (): void => undefined;
/** A tap this near the pane's bottom right corner is the cube's. */
const CUBE_CORNER = 2 * CUBE_MARGIN;
/** The camera stands this many board lengths off: far enough that no part of a turned board is behind it. */
const STAND_OFF = 2;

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

function Surface({
  surface,
  analysis,
  material,
  color,
  railZones,
  patchSelection,
  onPatchPick,
  mark,
  fins,
  onFinPick,
}: Omit<SurfaceViewProps, 'surface' | 'box' | 'lighting' | 'ref'> & { surface: BoardSurface }) {
  const geometry = useMemo(() => surfaceGeometry(surface.mesh, surface.patch), [surface]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const painted = useScreenSpaceMaterial(
    analysis === 'zebra' || analysis === 'curvature' || analysis === 'slope' ? analysis : null,
  );
  const [x, y, z] = surface.centre;
  let body: ReactNode;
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
  else if (painted) body = <mesh geometry={geometry} material={painted} />;
  else
    body = (
      <mesh geometry={geometry}>
        <SurfaceMaterial preset={material} color={color} wireframe={false} />
      </mesh>
    );
  return (
    <group position={[-x, -y, -z]}>
      {body}
      {mark && <Mark mark={mark} />}
      {fins && <FinBodies fins={fins} onPick={onFinPick} ignoreCorner={CUBE_CORNER} />}
    </group>
  );
}

export function SurfaceView({ surface, box, lighting, ref, ...look }: SurfaceViewProps) {
  // read once: the camera is the person's from then on
  const start = useRef(box.x);
  return (
    <Canvas
      // a frame is drawn when something changed, not sixty times a second
      frameloop="demand"
      dpr={[1, 2]}
      orthographic
      camera={{
        position: defaultCameraPosition(STAND_OFF * start.current, 'threeQuarter'),
        up: [0, 0, 1],
        near: 1,
        far: 50 * start.current,
      }}
    >
      <color attach="background" args={[BACKGROUND[lighting]]} />
      <Lights preset={lighting} span={box.x} />
      {surface && <Surface surface={surface} {...look} />}
      <Camera box={box} handle={ref} />
    </Canvas>
  );
}

export default SurfaceView;
