// SPDX-License-Identifier: GPL-3.0-or-later
import { ContactShadows } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { memo, useLayoutEffect } from 'react';

/**
 * Re-draw the key light's shadow map, once, when something it depends on changed.
 *
 * `Board3DView` turns the shadow map's `autoUpdate` off: the board and the light do not
 * move while the camera orbits, so redrawing a 2048² map (both faces of the hull) on
 * every orbit, pan and zoom frame was pure waste. Anything that changes what casts a
 * shadow — a new hull or fin mesh, the rig, which surface is drawn — mounts one of these
 * with that as `on`, and the map is redrawn for the next frame only.
 */
export function ShadowRefresh({ on }: { on: readonly unknown[] }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, invalidate, ...on]);
  return null;
}

/**
 * The baked contact shadow under the board.
 *
 * drei's `ContactShadows` allocates two render targets and never frees them, so it must
 * not be remounted: this stays mounted for the life of the hull. It re-bakes when a
 * prop changes — `settled` (the hull stopped changing) is the one that matters; `size` is
 * rounded up so a length edit does not rebuild the targets either. `memo` stops any
 * other re-render of the parent from re-baking it. `visible` hides it without
 * unmounting (analysis views, matcap).
 */
export const BakedContactShadow = memo(function BakedContactShadow({
  floorZ,
  size,
  height,
  opacity,
  visible,
}: {
  floorZ: number;
  /** Plane edge in cm, already quantised by the caller. */
  size: number;
  height: number;
  opacity: number;
  visible: boolean;
  /** Identity of the settled hull: a change re-bakes. */
  settled: string;
}) {
  return (
    // drei's shadow plane faces +Y; the board's up is +Z, so stand it up on the floor.
    <group position={[0, 0, floorZ]} rotation={[Math.PI / 2, 0, 0]} visible={visible}>
      <ContactShadows
        frames={1}
        opacity={opacity}
        blur={2.4}
        scale={size}
        far={height * 2 + 2}
        resolution={512}
      />
    </group>
  );
});

/** Plane size for the contact shadow: the board length ×1.5, rounded up to 50 cm. */
export const contactShadowSize = (length: number): number =>
  Math.max(50, Math.ceil((length * 1.5) / 50) * 50);
