// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The body that fills a fin's pocket: a flat mouth and a flat floor, and straight walls between them. Its floor is where
 * the pocket's is, and its mouth a little out of the bottom, so that the body can be cut out of the board.
 */
import {
  circle,
  circle2,
  controlPoint,
  extrude,
  line,
  line2,
  makeBrep,
  planeSurface,
} from '@openshaper/geom';
import type { Brep, BrepCoedge, ClampedCurve, Point2, Point3 } from '@openshaper/geom';
import { POCKET_OUT } from './budget';
import type { Pocket } from './pocket';

export function pocketSolid(pocket: Pocket): Brep {
  const { at, along, inward, length, width, depth } = pocket;
  /** Square to both: along, over and inward turn as x, y and z do. */
  const over = [
    inward[1] * along[2] - inward[2] * along[1],
    inward[2] * along[0] - inward[0] * along[2],
    inward[0] * along[1] - inward[1] * along[0],
  ] as const;
  const vector = (x: number, y: number, z: number): Point3 => {
    const [a, b, c] = ([0, 1, 2] as const).map((k) => x * along[k] + y * over[k] + z * inward[k]);
    return { x: a!, y: b!, z: c! };
  };
  const place = (x: number, y: number, z: number): Point3 => {
    const v = vector(x, y, z);
    return { x: at[0] + v.x, y: at[1] + v.y, z: at[2] + v.z };
  };

  // its outline, turning from along to over, in pieces: on a flat of its own, and in space at a depth
  const [l, w] = [length / 2, width / 2];
  const corners: readonly Point2[] = [
    { x: -l, y: -w },
    { x: l, y: -w },
    { x: l, y: w },
    { x: -l, y: w },
  ];
  const sides = corners.map((a, i) => [a, corners[(i + 1) % corners.length]!] as const);
  const plug = pocket.shape === 'plug';
  const flat = plug ? [circle2({ x: 0, y: 0 }, l)] : sides.map(([a, b]) => line2(a, b));
  const outlineAt = (z: number): ClampedCurve<3>[] =>
    plug
      ? [circle(place(0, 0, z), vector(1, 0, 0), vector(0, 1, 0), l)]
      : sides.map(([a, b]) => line(place(a.x, a.y, z), place(b.x, b.y, z)));
  const [mouth, floor] = [outlineAt(-POCKET_OUT), outlineAt(depth)];

  // each piece has two vertices, where it starts, and three edges: along the mouth, along the floor and from one to
  // the other where it starts
  const n = flat.length;
  const vertices = mouth.flatMap((c, i) =>
    [c, floor[i]!].map((piece) => ({ point: controlPoint(piece, 0) })),
  );
  const edges = mouth.flatMap((c, i) => {
    const [start, end] = [2 * i, 2 * ((i + 1) % n)];
    const down = line(vertices[start]!.point, vertices[start + 1]!.point);
    return [
      { curve: c, start, end },
      { curve: floor[i]!, start: start + 1, end: end + 1 },
      { curve: down, start, end: start + 1 },
    ];
  });
  const use = (edge: number, sense: boolean, pcurve: ClampedCurve<2>): BrepCoedge => ({
    ...{ edge, sense, pcurve, master: 'curve3d' },
  });
  /** A flat twice as big as it need be each way, trimmed to the outline. */
  const plane = (z: number) =>
    planeSurface(place(0, 0, z), vector(1, 0, 0), vector(0, 1, 0), {
      u: [-length, length],
      v: [-width, width],
    });
  // a wall's own corners: along the mouth in x, and down to the floor in y
  const [here, next, nextDown, hereDown] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ] as const;
  const faces = [
    {
      surface: plane(-POCKET_OUT),
      sameSense: false,
      coedges: flat.map((piece, i) => use(3 * i, false, piece)).reverse(),
      label: 'Mouth',
    },
    {
      surface: plane(depth),
      sameSense: true,
      coedges: flat.map((piece, i) => use(3 * i + 1, true, piece)),
      label: 'Floor',
    },
    ...mouth.map((piece, i) => ({
      surface: extrude(piece, vector(0, 0, POCKET_OUT + depth)),
      sameSense: true,
      coedges: [
        use(3 * i, true, line2(here, next)),
        use(3 * ((i + 1) % n) + 2, true, line2(next, nextDown)),
        use(3 * i + 1, false, line2(hereDown, nextDown)),
        use(3 * i + 2, false, line2(here, hereDown)),
      ],
      label: 'Wall',
    })),
  ];
  const solid = makeBrep({
    vertices,
    edges,
    faces: faces.map(({ coedges, ...f }) => ({ ...f, outer: { coedges }, holes: [] })),
    shells: [{ faces: faces.map((_, i) => i), closed: true }],
    solids: [{ outer: 0 }],
  });
  if (!solid.ok) throw new Error(`${pocket.name} makes no solid: ${solid.issues[0]!.message}`);
  return solid.value;
}
