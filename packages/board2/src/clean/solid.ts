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
 * rail and its panel, whose two faces meet there at an angle. Where the two sides differ each has faces of its own, and
 * those that go over the stringer are half of the one and half of the other.
 *
 * A bottom with channels has more faces along the rail's lower edge: the bottom in front of them and behind them, and the
 * ends of the strips. The strips meet each other, and the bottom where it is cut across, along their own borders.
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
import { GUARD } from './budget';
import type {
  BoardSurface,
  ChannelledBottom,
  ChannelStrip,
  CleanFace,
  PanelOnRing,
} from './finish';
import { footOf, ringOnStrip } from './seam';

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

/** The same way round, backwards. */
const backwards = (loop: readonly BrepCoedge[]): BrepCoedge[] =>
  [...loop].reverse().map((c) => ({ ...c, sense: !c.sense }));

/** A place on a side of the ring: its own s there. */
interface Station {
  readonly s: number;
  readonly right: boolean;
}

/** The same place where a left face goes past the nose's 0 or the tail's 1 over the right side. */
const stationOf = (s: number, right: boolean, scale: number): Station => {
  if (s < 0) return { s: -s / scale, right: true };
  return s > 1 ? { s: 1 - (s - 1) / scale, right: true } : { s, right };
};

/** What lies along the rail's upper or lower edge: the deck, or the bottom and what its channels make of it. */
interface Beside {
  /** Where one such face ends and the next begins, or turns a corner, on a side of the ring, s. */
  readonly corners: (right: boolean) => readonly number[];
  /** The face at a station, and where on it each station of its stretch is. */
  readonly at: (there: Station) => {
    readonly surface: NurbsSurface;
    readonly place: (at: Station) => Place;
  };
}

const besidePanel = (F: PanelOnRing): Beside => ({
  corners: (right) => {
    const { sN, sT } = (right && F.right) || F;
    return [sN, sT];
  },
  at: () => ({ surface: F.surface, place: ({ s, right }) => footOf(F, s, right) }),
});

/** `sides`: a strip's own surface on the left, and on the right. */
function besideChannels(
  c: ChannelledBottom,
  sides: (strip: ChannelStrip, right: boolean) => NurbsSurface,
): Beside {
  const { front, back, strips, corner } = c;
  const [before, behind] = [besidePanel(front), back && besidePanel(back)];
  const exits = back ? [] : strips.flatMap((q) => q.end.filter((s) => s < 1));
  return {
    corners: () => [...new Set([front.sN, front.sT, corner, ...exits, ...(back ? [back.sT] : [])])],
    at: (there) => {
      const { s, right } = there;
      if (s < front.sT) return before.at(there);
      if (behind && s > corner) return behind.at(there);
      const last = strips.length - 1;
      const i = s < corner ? last : strips.findIndex(({ end }) => s >= end[0] && s <= end[1]);
      return {
        surface: sides(strips[i]!, right),
        place: (at) => {
          const [u, v] = ringOnStrip(c, i, at.s);
          // the one over the stringer is one face
          return [u, i === 0 && at.right ? 1 - v : v];
        },
      };
    },
  };
}

/** A face's use of an edge, which on it runs straight from `a` to `b`. */
interface Use {
  readonly coedge: BrepCoedge;
  readonly a: Place;
  readonly b: Place;
}

/** The uses of a face's four sides as one way round it, counter-clockwise in its parameters, from the first of them on. */
function loopOf({ u, v }: NurbsSurface, uses: readonly Use[]): BrepCoedge[] {
  /** Where the middle of an edge is on the way round, a whole number to a side, and whether it runs that way too. */
  const round = uses.map(({ coedge, a, b }) => {
    const [x, y] = [u, v].map(
      ({ domain: [from, to] }, k) => ((a[k as 0 | 1] + b[k as 0 | 1]) / 2 - from) / (to - from),
    ) as [number, number];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const at = dy === 0 ? (y < 0.5 ? x : 3 - x) : x < 0.5 ? 4 - y : 1 + y;
    const along = dy === 0 ? dx > 0 === y < 0.5 : dy > 0 === x > 0.5;
    return { at, coedge: along ? coedge : { ...coedge, sense: !coedge.sense } };
  });
  const [first] = round;
  const from = (at: number): number => (at - first!.at + 4) % 4;
  return round.sort((p, q) => from(p.at) - from(q.at)).map(({ coedge }) => coedge);
}

export function solidOf({ parts, faces }: Pick<BoardSurface, 'parts' | 'faces'>): Brep {
  const scale = parts.right?.length ?? 1;
  const vertices: BrepVertex[] = [];
  const edges: BrepEdge[] = [];
  const uses = new Map<NurbsSurface, Use[]>(faces.map((f) => [f.surface, []]));
  const endOf = (c: ClampedCurve<3>): number =>
    vertices.push({ point: controlPoint(c, c.basis.count - 1) }) - 1;
  const startOf = (c: ClampedCurve<3>): number => vertices.push({ point: controlPoint(c, 0) }) - 1;
  /** An edge lies on a face too, straight from `a` to `b`. */
  const lies = (edge: number, surface: NurbsSurface, a: Place, b: Place): void => {
    const [t0, t1] = edges[edge]!.curve.basis.domain;
    const pcurve = makeCurve({
      dim: 2,
      basis: clampedBasis(1, [t0, t0, t1, t1]),
      points: [...a, ...b],
    });
    uses.get(surface)!.push({ coedge: { edge, sense: true, pcurve, master: 'curve3d' }, a, b });
  };

  const { channels } = parts;
  const surfaceOf = (name: string): NurbsSurface => faces.find((f) => f.name === name)!.surface;
  /** A strip's surface on a side: the one over the stringer is one face. */
  const strip = (q: ChannelStrip, right: boolean): NurbsSurface =>
    q === channels!.strips[0] ? q.surface : surfaceOf(`${q.name} ${right ? '-' : '+'}`);

  // the rail's faces as they lie round the board: from the nose down the left, and back up the right
  const rim = faces
    .filter((f) => f.kind !== 'deck' && f.kind !== 'bottom')
    .sort((f, g) => f.surface.u.domain[0] - g.surface.u.domain[0]);
  const round = [...rim.filter((f) => !onRight(f)), ...rim.filter(onRight).reverse()];
  /** The edge across the rail at which each starts, on that way round. */
  const across = round.map((f) => {
    const curve = boundaryCurve(f.surface, onRight(f) ? 'u1' : 'u0') as ClampedCurve<3>;
    const start = startOf(curve);
    return edges.push({ curve, start, end: endOf(curve) }) - 1;
  });

  const deckAndBottom = [
    besidePanel(parts.deck),
    channels ? besideChannels(channels, strip) : besidePanel(parts.bottom),
  ];
  /** The vertices along the rail's lower edge. */
  const foot: (Station & { readonly vertex: number })[] = [];
  round.forEach((f, k) => {
    const right = onRight(f);
    const [a, b] = f.surface.u.domain;
    const [v0, v1] = f.surface.v.domain;
    const here = across[k]!;
    const next = across[(k + 1) % round.length]!;
    const [low, high] = right ? [next, here] : [here, next];
    deckAndBottom.forEach((beside, i) => {
      const v = i === 0 ? v0 : v1;
      const vertexAt = (e: number): number => (i === 0 ? edges[e]!.start : edges[e]!.end);
      const [own, other] = [beside.corners(right), beside.corners(true)];
      const corners = [
        ...other.map((s) => -scale * s),
        ...own,
        ...other.map((s) => 1 + scale * (1 - s)),
      ]
        .filter((s) => s > a && s < b)
        .sort((p, q) => p - q);
      let rest = boundaryCurve(f.surface, i === 0 ? 'v0' : 'v1') as ClampedCurve<3>;
      let [from, start] = [a, vertexAt(low)];
      for (const to of [...corners, b]) {
        let curve = rest;
        if (to !== b) [curve, rest] = splitCurve(rest, to);
        const end = to === b ? vertexAt(high) : endOf(curve);
        const edge = edges.push({ curve, start, end }) - 1;
        lies(edge, f.surface, [from, v], [to, v]);
        const { surface, place } = beside.at(stationOf((from + to) / 2, right, scale));
        const [p, q] = [from, to].map((s) => stationOf(s, right, scale)) as [Station, Station];
        lies(edge, surface, place(p), place(q));
        if (i === 1) foot.push({ ...p, vertex: start }, { ...q, vertex: end });
        [from, start] = [to, end];
      }
    });
    lies(high, f.surface, [b, v0], [b, v1]);
    lies(low, f.surface, [a, v0], [a, v1]);
  });

  if (channels) {
    const { front, back, strips } = channels;
    /** A border of a strip from vertex `start` to `end`, and where it is on the face beside it. */
    const meet = (
      border: 'u0' | 'u1' | 'v1',
      [start, end]: readonly [number, number],
      surface: NurbsSurface,
      beside: NurbsSurface,
      ...there: readonly [Place, Place]
    ): void => {
      const curve = boundaryCurve(surface, border) as ClampedCurve<3>;
      const edge = edges.push({ curve, start, end }) - 1;
      const [u, v] = [border === 'u1' ? 1 : 0, border === 'v1' ? 1 : 0];
      lies(edge, surface, [u, v], [u + v, 1]);
      lies(edge, beside, ...there);
    };
    /** A strip's end on the cut in front of the set, or on the one behind it. */
    const onCut = (
      q: ChannelStrip,
      right: boolean,
      at: 'front' | 'end',
      ends: readonly [number, number],
    ): void => {
      const [F, u] = at === 'front' ? [front, front.sT] : [back!, back!.sN];
      const [a, b] = q[at].map((w): Place => [u, right ? 1 - w : w]) as [Place, Place];
      meet(at === 'front' ? 'u0' : 'u1', ends, strip(q, right), F.surface, a, b);
    };
    const footAt = (s: number, right: boolean): number =>
      foot.find((q) => q.right === right && Math.abs(q.s - s) < GUARD.sameRow)!.vertex;
    const [centre, ...beside] = strips as [ChannelStrip, ...ChannelStrip[]];
    /** Each side's ends of the line beside the centre strip. */
    const inner = [false, true].map((right) => {
      let [first, last] = [footAt(front.sT, right), back ? footAt(back.sN, right) : -1];
      for (let i = beside.length - 1; i >= 0; i--) {
        const q = beside[i]!;
        const surface = strip(q, right);
        const line = boundaryCurve(surface, 'v1') as ClampedCurve<3>;
        const [a, b] = [startOf(line), back ? endOf(line) : footAt(q.end[1], right)];
        onCut(q, right, 'front', [first, a]);
        if (back) onCut(q, right, 'end', [last, b]);
        const v = i === 0 && right ? 1 : 0;
        meet('v1', [a, b], surface, strip(strips[i]!, right), [0, v], [1, v]);
        [first, last] = [a, b];
      }
      return [first, last] as const;
    });
    const [left, other] = inner;
    onCut(centre, false, 'front', [left![0], other![0]]);
    if (back) onCut(centre, false, 'end', [left![1], other![1]]);
  }

  const solid = makeBrep({
    vertices,
    edges,
    faces: faces.map((f) => {
      const loop = loopOf(f.surface, uses.get(f.surface)!);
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
