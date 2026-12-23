// SPDX-License-Identifier: GPL-3.0-or-later
/** The view cube: drei's own, with the board's sides on it. A click looks at the board from there. */
import { GizmoHelper, GizmoViewcube } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import type { Direction } from './view-directions';
import { cubeDirection } from './view-directions';

/** From the pane's right and bottom edges to the cube's middle, px. */
export const CUBE_MARGIN = 56;
/** The faces in drei's order (+x, -x, +y, -y, +z, -z) of a cube whose y is up: its x is the board's, its z the right rail. */
const FACES = ['Nose', 'Tail', 'Deck', 'Bottom', 'Right', 'Left'];

export function ViewCube({ onLook }: { onLook: (from: Direction) => void }) {
  const look = (e: ThreeEvent<MouseEvent>): null => {
    e.stopPropagation();
    // the cube itself: the part that was hit is it, or one of its edges and corners, which lie in it
    const cube = e.eventObject.parent!;
    const { x, y, z } = cube.worldToLocal(e.point.clone());
    const from = cubeDirection([x, -z, y]);
    if (from) onLook(from);
    return null;
  };
  return (
    <GizmoHelper alignment="bottom-right" margin={[CUBE_MARGIN, CUBE_MARGIN]}>
      <group rotation={[Math.PI / 2, 0, 0]}>
        <GizmoViewcube
          faces={FACES}
          font="600 22px Inter var, Arial, sans-serif"
          color="#16263C"
          hoverColor="#7FA6D0"
          textColor="#E8EEF5"
          strokeColor="#4B6484"
          onClick={look}
        />
      </group>
    </GizmoHelper>
  );
}
