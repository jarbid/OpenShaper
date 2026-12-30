// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The body that fills a fin's pocket: a flat mouth, for each of its layers a straight wall and under it a flat ledge or,
 * at the last, the floor. The floor is where the pocket's is, and its mouth a little out of the bottom, so that the body
 * can be cut out of the board. The walls over a figure's arcs are exact.
 */
import {
  circle2,
  circleArc,
  controlPoint,
  extrude,
  line,
  line2,
  makeBrep,
  planeSurface,
  reverseCurve,
} from '@openshaper/geom';
import type { Brep, BrepCoedge, ClampedCurve, Point3 } from '@openshaper/geom';
import { figurePieces, type Piece } from '../core/fin-boxes';
import { POCKET_OUT } from './budget';
import type { Pocket } from './pocket';

export function pocketSolid(pocket: Pocket): Brep {
  const { at, along, inward, layers } = pocket;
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

  const [X, Y] = [vector(1, 0, 0), vector(0, 1, 0)];
  /** A piece of an outline: on a flat of its own, and in space at a depth. */
  const flat = (p: Piece): ClampedCurve<2> => {
    if (!('r' in p)) return line2({ x: p.from[0], y: p.from[1] }, { x: p.to[0], y: p.to[1] });
    const [x, y] = p.centre;
    return p.to > p.from
      ? circle2({ x, y }, p.r, [p.from, p.to])
      : reverseCurve(circle2({ x, y }, p.r, [p.to, p.from]));
  };
  const deep = (p: Piece, z: number): ClampedCurve<3> => {
    if (!('r' in p)) return line(place(p.from[0], p.from[1], z), place(p.to[0], p.to[1], z));
    const centre = place(p.centre[0], p.centre[1], z);
    return p.to > p.from
      ? circleArc(centre, X, Y, p.r, p.from, p.to)
      : reverseCurve(circleArc(centre, X, Y, p.r, p.to, p.from));
  };

  // each layer is a ring of walls from where the one above it ends; each piece of a ring has two vertices, where it
  // starts, and three edges: along the top, along the foot and from one to the other where it starts
  const rings = layers.map(({ figure, depth }, k) => {
    const z = k === 0 ? -POCKET_OUT : layers[k - 1]!.depth;
    const pieces = figurePieces(figure);
    return {
      z,
      depth,
      pieces,
      tops: pieces.map((p) => deep(p, z)),
      feet: pieces.map((p) => deep(p, depth)),
    };
  });
  const vertices: { point: Point3 }[] = [];
  const edges: { curve: ClampedCurve<3>; start: number; end: number }[] = [];
  /** Where each ring's edges begin. */
  const from = rings.map(({ tops, feet }) => {
    const [v, e] = [vertices.length, edges.length];
    tops.forEach((c, i) => {
      vertices.push({ point: controlPoint(c, 0) }, { point: controlPoint(feet[i]!, 0) });
    });
    tops.forEach((c, i) => {
      const [start, end] = [v + 2 * i, v + 2 * ((i + 1) % tops.length)];
      edges.push(
        { curve: c, start, end },
        { curve: feet[i]!, start: start + 1, end: end + 1 },
        { curve: line(vertices[start]!.point, vertices[start + 1]!.point), start, end: start + 1 },
      );
    });
    return e;
  });
  const use = (edge: number, sense: boolean, pcurve: ClampedCurve<2>): BrepCoedge => ({
    ...{ edge, sense, pcurve, master: 'curve3d' },
  });
  /** A loop round a ring's top or its foot, as the ring runs or the other way. */
  const round = (k: number, foot: 0 | 1, sense: boolean): { coedges: BrepCoedge[] } => {
    const coedges = rings[k]!.pieces.map((p, i) => use(from[k]! + 3 * i + foot, sense, flat(p)));
    return { coedges: sense ? coedges : coedges.reverse() };
  };
  // the widest is the first: flats twice as big as it need be each way, trimmed to their outlines
  const { length, width } = layers[0]!.figure;
  const plane = (z: number) =>
    planeSurface(place(0, 0, z), X, Y, { u: [-length, length], v: [-width, width] });
  // a wall's own corners: along the top in x, and down to the foot in y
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
      outer: round(0, 0, false),
      holes: [],
      label: 'Mouth',
    },
    ...rings.flatMap(({ z, depth, tops }, k) => [
      {
        surface: plane(depth),
        sameSense: true,
        outer: round(k, 1, true),
        holes: k + 1 < rings.length ? [round(k + 1, 0, false)] : [],
        label: k + 1 < rings.length ? 'Ledge' : 'Floor',
      },
      ...tops.map((c, i) => {
        const e = from[k]!;
        return {
          surface: extrude(c, vector(0, 0, depth - z)),
          sameSense: true,
          outer: {
            coedges: [
              use(e + 3 * i, true, line2(here, next)),
              use(e + 3 * ((i + 1) % tops.length) + 2, true, line2(next, nextDown)),
              use(e + 3 * i + 1, false, line2(hereDown, nextDown)),
              use(e + 3 * i + 2, false, line2(here, hereDown)),
            ],
          },
          holes: [],
          label: 'Wall',
        };
      }),
    ]),
  ];
  const solid = makeBrep({
    vertices,
    edges,
    faces,
    shells: [{ faces: faces.map((_, i) => i), closed: true }],
    solids: [{ outer: 0 }],
  });
  if (!solid.ok) throw new Error(`${pocket.name} makes no solid: ${solid.issues[0]!.message}`);
  return solid.value;
}
