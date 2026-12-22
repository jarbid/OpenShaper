// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Rings round places on an external surface the app wants seen (where a panel meets the rail at too sharp an
 * angle). Drawn over the surface, so one on the far side of the board is found too, and never in the way of a tap.
 */
import { Billboard, Line } from '@react-three/drei';
import type { ExternalSurface } from './external-surface';

const COLOR = '#F97316';
/** The ring's radius, cm: round the place, not over it. */
const RADIUS = 1.6;
const SIDES = 32;

const RING = Array.from({ length: SIDES + 1 }, (_, i): [number, number, number] => {
  const a = (2 * Math.PI * i) / SIDES;
  return [RADIUS * Math.cos(a), RADIUS * Math.sin(a), 0];
});

/** Never the thing a tap finds. */
const noRaycast = () => null;

export function SurfaceMarks({ marks }: { marks: ExternalSurface['marks'] }) {
  return marks?.map(([x, y, z], i) => (
    <Billboard key={i} position={[x, y, z]}>
      <Line
        points={RING}
        color={COLOR}
        lineWidth={2.5}
        depthTest={false}
        transparent
        raycast={noRaycast}
      />
    </Billboard>
  ));
}
