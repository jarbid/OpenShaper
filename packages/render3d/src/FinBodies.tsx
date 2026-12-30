// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Bodies that stand on the board, the fins: drawn over every look and leaving the board's own colours as they are, and
 * each one tappable. A tap on one is marked as taken (`preventDefault`), so that the board behind it takes no tap.
 */
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BufferAttribute,
  BufferGeometry,
  Raycaster,
  Vector2,
  type Group,
  type Object3D,
} from 'three';
import { createTapTracker } from './tap';

/**
 * A closed body in board coordinates, cm, and what a tap on it is told as; or, with a `part`, a flat face on the bottom: a
 * fin box's plug or a slot in it.
 */
export interface FinShape {
  readonly fin: number;
  readonly part?: 'plug' | 'slot';
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
}

const COLOR = '#94A3B8';
/** A plug as moulded, a grey that reads against foam and timber, and the dark in its slots. */
const PARTS = { plug: '#8A94A6', slot: '#111418' } as const;
/** How far each is brought to the front of the board's own face, so that it is not lost in it. */
const FRONT = { plug: -2, slot: -4 } as const;

function Body({ shape, color }: { shape: FinShape; color: string }) {
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(shape.positions, 3));
    g.setIndex(new BufferAttribute(shape.indices, 1));
    return g;
  }, [shape]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const { part } = shape;
  return (
    <mesh geometry={geometry} userData={{ fin: shape.fin }} castShadow={!part}>
      <meshStandardMaterial
        color={part ? PARTS[part] : color}
        roughness={0.45}
        flatShading
        polygonOffset={!!part}
        polygonOffsetFactor={part ? FRONT[part] : 0}
        polygonOffsetUnits={part ? FRONT[part] : 0}
      />
    </mesh>
  );
}

export function FinBodies({
  fins,
  color = COLOR,
  onPick,
  ignoreCorner,
}: {
  fins: readonly FinShape[];
  color?: string | undefined;
  onPick?: ((fin: number) => void) | undefined;
  /** As in `PatchSurface`: a tap this near the bottom right corner is the cube's. */
  ignoreCorner: number;
}) {
  const { camera, gl } = useThree();
  const group = useRef<Group>(null);
  const latest = useRef({ onPick, ignoreCorner });
  latest.current = { onPick, ignoreCorner };

  useEffect(() => {
    const element = gl.domElement;
    const tracker = createTapTracker();
    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const point = (e: PointerEvent) => ({
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      time: e.timeStamp,
      primary: e.isPrimary,
      button: e.button,
      touch: e.pointerType === 'touch',
    });
    const down = (e: PointerEvent) => tracker.down(point(e));
    const move = (e: PointerEvent) => tracker.move(point(e));
    const cancel = () => tracker.cancel();
    const up = (e: PointerEvent) => {
      const { onPick: report, ignoreCorner: corner } = latest.current;
      // the board and all that stands on it: the fins' own group is beside the board's meshes
      const scene: Object3D | null | undefined = group.current?.parent;
      if (!tracker.up(point(e)) || !report || !scene) return;
      const rect = element.getBoundingClientRect();
      const [x, y] = [e.clientX - rect.left, e.clientY - rect.top];
      if (x > rect.width - corner && y > rect.height - corner) return;
      ndc.set((x / rect.width) * 2 - 1, 1 - (y / rect.height) * 2);
      raycaster.setFromCamera(ndc, camera);
      const fin = raycaster.intersectObject(scene, true)[0]?.object.userData.fin as
        | number
        | undefined;
      if (fin === undefined) return;
      e.preventDefault();
      report(fin);
    };
    // before the board's own listener, which looks at whether the tap is taken
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up, { capture: true });
    element.addEventListener('pointercancel', cancel);
    return () => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up, { capture: true });
      element.removeEventListener('pointercancel', cancel);
    };
  }, [camera, gl]);

  return (
    <group ref={group}>
      {fins.map((shape, i) => (
        <Body key={i} color={color} shape={shape} />
      ))}
    </group>
  );
}
