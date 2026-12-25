// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board as one closed solid: its own faces, and the edges they share (docs/design/step-export.md).
 *
 * Nothing is fitted or sampled. Every face keeps its surface, and is the whole of it. Every edge is a piece of a rail
 * face's own border, and lies along a straight line in the parameters of both its faces: a panel's border *is* the
 * ring's edge, and its parameters follow the ring's s ({@link footOf}).
 *
 * The rail's faces lie one after another round the board. Where one meets the next an edge runs across the rail, from
 * the deck to the bottom. Along the deck and along the bottom each has an edge with that panel, in two pieces or more
 * where one of the panel's four corners lies on it. A hard edge needs nothing of its own: it is the edge between the
 * rail and its panel, whose two faces meet there at an angle.
 */
import {
  boundaryCurve,
  clampedBasis,
  controlPoint,
  makeBrep,
  makeCurve,
  splitCurve,
} from '@openshaper/geom';
import type {
  Brep,
  BrepCoedge,
  BrepEdge,
  BrepVertex,
  ClampedCurve,
  NurbsSurface,
} from '@openshaper/geom';
import type { BoardSurface, CleanFace, PanelOnRing } from './finish';
import { footOf } from './seam';

/** A place on a face, in its surface's own parameters. */
type Place = readonly [number, number];

const onRight = (f: CleanFace): boolean => f.name.endsWith(' -');

/** A face's name as a file gives it. Left and right are those of someone on the board who looks to the nose. */
function nameOf(f: CleanFace): string {
  const name = f.name
    .replace('wing-tip', 'corner')
    .replace(/ \+$/, ' left')
    .replace(/ -$/, ' right');
  return name[0]!.toUpperCase() + name.slice(1);
}

/** The panel's place at the ring's s. The left half's s goes on past the nose's 0 and the tail's 1 on the right. */
function onPanel(F: PanelOnRing, s: number, right: boolean): Place {
  const [u, w] = footOf(F, s < 0 ? -s : s > 1 ? 2 - s : s);
  return right || s < 0 || s > 1 ? [u, 1 - w] : [u, w];
}

/** The same way round, backwards. */
const backwards = (loop: readonly BrepCoedge[]): BrepCoedge[] =>
  [...loop].reverse().map((c) => ({ ...c, sense: !c.sense }));

export function solidOf({ parts, faces }: Pick<BoardSurface, 'parts' | 'faces'>): Brep {
  const vertices: BrepVertex[] = [];
  const edges: BrepEdge[] = [];
  const endOf = (c: ClampedCurve<3>): number =>
    vertices.push({ point: controlPoint(c, c.basis.count - 1) }) - 1;
  /** An edge's use by a face, on which it runs straight from `a` to `b`. */
  const use = (edge: number, a: Place, b: Place): BrepCoedge => {
    const [t0, t1] = edges[edge]!.curve.basis.domain;
    const pcurve = makeCurve({
      dim: 2,
      basis: clampedBasis(1, [t0, t0, t1, t1]),
      points: [...a, ...b],
    });
    return { edge, sense: true, pcurve, master: 'curve3d' };
  };

  // the rail's faces as they lie round the board: from the nose down the left, and back up the right
  const rim = faces.filter((f) => f.kind !== 'deck' && f.kind !== 'bottom');
  const round = [...rim.filter((f) => !onRight(f)), ...rim.filter(onRight).reverse()];
  /** The edge across the rail at which each starts, on that way round. */
  const across = round.map((f) => {
    const curve = boundaryCurve(f.surface, onRight(f) ? 'u1' : 'u0') as ClampedCurve<3>;
    const start = vertices.push({ point: controlPoint(curve, 0) }) - 1;
    return edges.push({ curve, start, end: endOf(curve) }) - 1;
  });

  /** Each face's way round itself, counter-clockwise in its surface's parameters. */
  const loops = new Map<NurbsSurface, readonly BrepCoedge[]>();
  const panels = [parts.deck, parts.bottom].map((F) => ({ F, loop: [] as BrepCoedge[] }));
  round.forEach((f, k) => {
    const right = onRight(f);
    const [a, b] = f.surface.u.domain;
    const [v0, v1] = f.surface.v.domain;
    const here = across[k]!;
    const next = across[(k + 1) % round.length]!;
    const [low, high] = right ? [next, here] : [here, next];
    const [alongDeck, alongBottom] = panels.map(({ F, loop }) => {
      const deck = F.vFoot === v0;
      const vertexAt = (e: number): number => (deck ? edges[e]!.start : edges[e]!.end);
      const corners = [-F.sN, F.sN, F.sT, 2 - F.sT].filter((s) => s > a && s < b);
      const own: BrepCoedge[] = [];
      const its: BrepCoedge[] = [];
      let rest = boundaryCurve(f.surface, deck ? 'v0' : 'v1') as ClampedCurve<3>;
      let [from, start] = [a, vertexAt(low)];
      for (const to of [...corners, b]) {
        let curve = rest;
        if (to !== b) [curve, rest] = splitCurve(rest, to);
        const end = to === b ? vertexAt(high) : endOf(curve);
        const edge = edges.push({ curve, start, end }) - 1;
        own.push(use(edge, [from, F.vFoot], [to, F.vFoot]));
        its.push(use(edge, onPanel(F, from, right), onPanel(F, to, right)));
        [from, start] = [to, end];
      }
      loop.push(...(right ? backwards(its) : its));
      return own;
    });
    loops.set(f.surface, [
      ...alongDeck!,
      use(high, [b, v0], [b, v1]),
      ...backwards([use(low, [a, v0], [a, v1]), ...alongBottom!]),
    ]);
  });
  for (const { F, loop } of panels) loops.set(F.surface, loop);

  const solid = makeBrep({
    vertices,
    edges,
    faces: faces.map((f) => {
      const loop = loops.get(f.surface)!;
      return {
        surface: f.surface,
        sameSense: f.outward,
        outer: { coedges: f.outward ? loop : backwards(loop) },
        holes: [],
        label: nameOf(f),
      };
    }),
    shells: [{ faces: faces.map((_, i) => i), closed: true }],
    solids: [{ outer: 0 }],
  });
  if (!solid.ok) throw new Error(`the board's faces make no solid: ${solid.issues[0]!.message}`);
  return solid.value;
}
