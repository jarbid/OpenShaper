// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The clean surface as triangles, for the 3D view and for a printer (stl.ts): points, exact normals and curvature read
 * off the surfaces themselves, never averaged from the triangles.
 *
 * **No cracks.** The rail ring is sampled once along each half of the outline, and a panel's edge is the
 * ring's own row of points: a panel's edge parameter is the ring's s ({@link footOf}), so the two agree to
 * rounding, and the ring's point is the one both use. Along the sides a panel's columns are the ring's
 * samples there. Along its nose and tail edges it has the ring's points as chains of their own
 * ({@link Panel.nose}, {@link Panel.tail}), each joined to the column next to it by one strip of triangles:
 * the deck and the bottom end at corners of their own, so no one set of rows would suit both. Where the two sides differ
 * the same goes for the right side ({@link Panel.right}): its ring has columns of its own.
 *
 * **Channels.** The rail over them takes the ring's place in its columns. The strips are panels too: along the board their
 * columns are the ring's beside the last of them, and where two parts meet the later one has the points of the earlier one
 * ({@link Panel.shares}).
 *
 * **Parts.** Each vertex says which part of the board it is on, in the ids the Patches view uses. Where two
 * parts meet each has its own vertices (their positions are the same numbers); `same` names the one vertex
 * that stands for them.
 */
import {
  createScratch,
  isoCurve,
  reparameterize,
  surfaceEvalGridInto,
  surfaceEvalInto,
} from '@openshaper/geom';
import type { NurbsCurve, NurbsSurface } from '@openshaper/geom';
import { DISPLAY, GUARD } from './budget';
import type { Detail, STL_DETAIL } from './budget';
import type {
  ChannelledBottom,
  CleanFaceKind,
  DrawnSurface,
  HalfOfRing,
  PanelOnRing,
} from './finish';
import { placesOn, rowsForTwist } from './places';
import { footOf, ringOnStrip } from './seam';

/** The parts' ids: the 3D view's Patches table reads them. A tuck's is its rail blend's plus `tuck`. */
export const CLEAN_FACE = { deck: 0, bottom: 1, rail: 2, tail: 3, corner: 4, tuck: 3 } as const;

/** The ring's parts along the outline. The nose fillet is a corner to the Patches view. */
const RING_PART: Record<Exclude<CleanFaceKind, 'deck' | 'bottom'>, number> = {
  rail: CLEAN_FACE.rail,
  tailEdge: CLEAN_FACE.tail,
  corner: CLEAN_FACE.corner,
  nose: CLEAN_FACE.corner,
};

export interface CleanMesh {
  readonly positions: Float32Array;
  /** Unit outward normals. */
  readonly normals: Float32Array;
  /** Outward counter-clockwise triangles. */
  readonly indices: Uint32Array;
  readonly face: Uint8Array;
  /** Segments along the parts' edges, the deck's and the tuck's band edges first (`bandEdges` of them). */
  readonly seams: { readonly positions: Float32Array; readonly bandEdges: number };
  readonly vertexCount: number;
  /** Principal curvatures (1/cm, convex positive, k1 >= k2), when asked for. */
  readonly k1?: Float32Array;
  readonly k2?: Float32Array;
}

/** A sampled surface: a grid of `us` by `vs`, and per vertex its parameters, position, normal and any curvatures. */
export interface Net {
  readonly surface: NurbsSurface;
  readonly us: Float64Array;
  readonly vs: Float64Array;
  /** (u, v) per vertex. */
  readonly par: Float64Array;
  readonly pos: Float64Array;
  readonly nrm: Float64Array;
  /** The principal curvatures; both are empty where the detail leaves them out. */
  readonly k1: Float64Array;
  readonly k2: Float64Array;
}

/** Vertices that a part has from another: its own number for each, and the other's. */
export interface Shared {
  readonly of: Net;
  readonly vertices: readonly (readonly [own: number, its: number])[];
}

/**
 * A panel: its grid stops one column short of the nose and tail edges, whose points follow the grid's in the
 * arrays.
 */
export interface Panel extends Net {
  /** The nose edge's vertices, w from 0 to 1. */
  readonly nose: readonly number[];
  /** The tail edge's, the same way. */
  readonly tail: readonly number[];
  /** The right side's, from the nose edge's last to the tail edge's, where the sides differ: the grid stops one row short. */
  readonly right?: readonly number[];
  /** What it has from the parts before it: of a board whose sides are the same, on the left side only. */
  readonly shares: readonly Shared[];
}

/** The left half of the ring over s in [0, 1] and v in [1, 3], and each panel over its whole width. */
export interface HalfNet {
  /** The rail over channels in its place. */
  readonly ring: Net;
  readonly deck: Panel;
  /** On a board with channels what lies in front of them. */
  readonly bottom: Panel;
  /** What lies behind them, and the strips from the one over the stringer to the one beside the left rail. */
  readonly channels?: { readonly back: Panel | null; readonly strips: readonly Panel[] };
  /** Index in the ring's `vs` of the apex. */
  readonly apexRow: number;
  /** The right half of the ring where it is not the left's mirror, its y outward and its rows the same. */
  readonly right?: Net;
}

/** The bottom's own parts, the shared ones first. */
export const undersideOf = ({ bottom, channels }: HalfNet): readonly Panel[] => [
  bottom,
  ...(channels?.back ? [channels.back] : []),
  ...(channels?.strips ?? []),
];

/** Samples `surface` on the grid; `outward` says which way `Su x Sv` points. */
function netOf(
  surface: NurbsSurface,
  us: Float64Array,
  vs: Float64Array,
  outward: boolean,
  curvature: boolean,
): Net {
  const n = us.length * vs.length;
  const order = curvature ? 2 : 1;
  const size = curvature ? 18 : 9;
  const d = new Float64Array(size * n);
  surfaceEvalGridInto(surface, us, vs, order, d, createScratch({ maxDegree: 3, maxDerivs: order }));
  const par = new Float64Array(2 * n);
  const pos = new Float64Array(3 * n);
  const nrm = new Float64Array(3 * n);
  const k1 = new Float64Array(curvature ? n : 0);
  const k2 = new Float64Array(curvature ? n : 0);
  const sign = outward ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const o = size * k;
    par[2 * k] = us[Math.floor(k / vs.length)]!;
    par[2 * k + 1] = vs[k % vs.length]!;
    pos[3 * k] = d[o]!;
    pos[3 * k + 1] = d[o + 1]!;
    pos[3 * k + 2] = d[o + 2]!;
    const [ux, uy, uz] = [d[o + 3]!, d[o + 4]!, d[o + 5]!];
    const [vx, vy, vz] = [d[o + 6]!, d[o + 7]!, d[o + 8]!];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = sign * Math.hypot(nx, ny, nz);
    nx /= l;
    ny /= l;
    nz /= l;
    nrm[3 * k] = nx;
    nrm[3 * k + 1] = ny;
    nrm[3 * k + 2] = nz;
    if (!curvature) continue;
    const E = ux * ux + uy * uy + uz * uz;
    const F = ux * vx + uy * vy + uz * vz;
    const G = vx * vx + vy * vy + vz * vz;
    // the second form against the inward normal, so that a convex board reads positive
    const L = -(d[o + 9]! * nx + d[o + 10]! * ny + d[o + 11]! * nz);
    const M = -(d[o + 12]! * nx + d[o + 13]! * ny + d[o + 14]! * nz);
    const N = -(d[o + 15]! * nx + d[o + 16]! * ny + d[o + 17]! * nz);
    const W = E * G - F * F;
    const H = (E * N - 2 * F * M + G * L) / (2 * W);
    const K = (L * N - M * M) / W;
    const r = Math.sqrt(Math.max(0, H * H - K));
    k1[k] = H + r;
    k2[k] = H - r;
  }
  return { surface, us, vs, par, pos, nrm, k1, k2 };
}

/** `a` with `b`'s vertices after its own; the grid stays `a`'s. */
function append(a: Net, b: Net): Net {
  const join = (p: Float64Array, q: Float64Array): Float64Array => {
    const out = new Float64Array(p.length + q.length);
    out.set(p);
    out.set(q, p.length);
    return out;
  };
  return {
    ...a,
    par: join(a.par, b.par),
    pos: join(a.pos, b.pos),
    nrm: join(a.nrm, b.nrm),
    k1: join(a.k1, b.k1),
    k2: join(a.k2, b.k2),
  };
}

/** The ring's lines along the board that its columns are spaced for: the outline and the two panels' edges. */
const LONG_LINES = [1, 2, 3] as const;

/** A half of the ring with its outline's stretches and places. */
interface Half extends Pick<DrawnSurface, 'stretches' | 'outline'> {
  readonly ring: HalfOfRing;
}

/** The left half, and the right one where it is not its mirror. */
const halvesOf = ({
  parts: { ring, right },
  stretches,
  outline,
  right: other,
}: DrawnSurface): Half[] => [
  { ring, stretches, outline },
  ...(right && other ? [{ ring: right, ...other }] : []),
];

/** How many columns the ring has asked for from the nose to a place on it, read both ways. */
interface Spacing {
  readonly needAt: (s: number) => number;
  readonly sAt: (need: number) => number;
}

/** The angle between two directions, radians. */
const between = (a: ArrayLike<number>, b: ArrayLike<number>): number =>
  Math.atan2(
    Math.hypot(
      a[1]! * b[2]! - a[2]! * b[1]!,
      a[2]! * b[0]! - a[0]! * b[2]!,
      a[0]! * b[1]! - a[1]! * b[0]!,
    ),
    a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!,
  );

/**
 * How many columns a surface of the ring needs between each two of the places `s`: between two columns no line of
 * {@link LONG_LINES} is longer than the detail's step, turns more in plan than its turn, or strays further from its chord
 * than its sag. The outline alone would not do: beside a pointed nose it runs straight while the panels' own edges are
 * still turning. Nor does the rail itself turn more (`edges`) along a hard edge, which may come in or fade within a cm.
 */
function neededOn(
  surface: NurbsSurface,
  s: Float64Array,
  edges: boolean,
  detail: Detail,
): number[] {
  const n = s.length;
  const d = new Float64Array(9 * n * LONG_LINES.length);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  surfaceEvalGridInto(surface, s, Float64Array.from(LONG_LINES), 1, d, sc);
  const square = (o: number): number[] => {
    const [ux, uy, uz, vx, vy, vz] = d.subarray(o + 3, o + 9) as unknown as number[];
    return [uy! * vz! - uz! * vy!, uz! * vx! - ux! * vz!, ux! * vy! - uy! * vx!];
  };
  return Array.from({ length: n - 1 }, (_, i) => {
    let most = 0;
    for (let k = 0; k < LONG_LINES.length; k++) {
      const a = 9 * (i * LONG_LINES.length + k);
      const b = a + 9 * LONG_LINES.length;
      const len = Math.hypot(d[b]! - d[a]!, d[b + 1]! - d[a + 1]!);
      const [ax, ay, bx, by] = [d[a + 3]!, d[a + 4]!, d[b + 3]!, d[b + 4]!];
      const turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
      // a line that runs off a hollow tail bends up and down, and not in plan
      const chord = Math.hypot(len, d[b + 2]! - d[a + 2]!);
      const bend = between(d.subarray(a + 3, a + 6), d.subarray(b + 3, b + 6));
      const bent = Math.sqrt((chord * bend) / (8 * detail.sag));
      most = Math.max(most, len / detail.step, turn / detail.turn, bent);
      if (edges) most = Math.max(most, between(square(a), square(b)) / detail.turn);
    }
    return most;
  });
}

/** The ring's column spacing ({@link neededOn}), on the rail over channels where there is one. */
function spacingOf({ ring, outline: s }: Half, detail: Detail): Spacing {
  const n = s.length;
  const all = Float64Array.from(s);
  const edges = ring.smooth !== undefined;
  const steps = neededOn(ring.band, all, edges, detail);
  for (const { surface } of ring.over ?? []) {
    const [a, b] = surface.u.domain;
    const first = all.findIndex((q) => q >= a);
    const own = all.filter((q) => q >= a && q <= b);
    if (own.length > 1)
      neededOn(surface, own, edges, detail).forEach((q, i) => (steps[first + i] = q));
  }
  const need = new Float64Array(n);
  steps.forEach((q, i) => (need[i + 1] = need[i]! + q));
  const read = (from: ArrayLike<number>, to: ArrayLike<number>, q: number): number => {
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (from[m]! < q) lo = m;
      else hi = m;
    }
    return to[lo]! + ((q - from[lo]!) / (from[hi]! - from[lo]!)) * (to[hi]! - to[lo]!);
  };
  return { needAt: (q) => read(s, need, q), sAt: (q) => read(need, s, q) };
}

/** A half's columns from nose to tail (s), every joint of the parts and every one of `more` among them. */
function columnsOf(half: Half, more: readonly number[], detail: Detail): number[] {
  const { needAt, sAt } = spacingOf(half, detail);
  const inside = [...half.stretches.map((q) => q.s0), ...more].filter((q) => q > 0 && q < 1);
  const cuts = [...new Set([0, ...inside, 1])].sort((p, q) => p - q);
  const out = [0];
  for (let k = 1; k < cuts.length; k++) {
    const [a, b] = [needAt(cuts[k - 1]!), needAt(cuts[k]!)];
    const steps = Math.max(1, Math.ceil(b - a));
    for (let q = 1; q < steps; q++) out.push(sAt(a + ((b - a) * q) / steps));
    out.push(cuts[k]!);
  }
  return out;
}

/** Where a board is sampled. */
interface Places {
  /** The columns (s) of each half of the ring: the left one, and the right one where it is not its mirror. */
  readonly s: readonly (readonly number[])[];
  /** The ring's rows (v). */
  readonly v: readonly number[];
  /** The panels' rows (w), from the left side to the right one. */
  readonly w: readonly number[];
  /** The rows (v) of each strip of a bottom with channels. */
  readonly strips: readonly (readonly number[])[];
}

/** Rows from the left side to the stringer, and their mirror. */
const both = (w: readonly number[]): number[] => [
  ...w,
  ...w
    .slice(0, -1)
    .reverse()
    .map((q) => 1 - q),
];

/** The columns of both halves on a panel's two end edges as the panel's w, from the left corner to the right one. */
function onEnds(
  F: PanelOnRing,
  [left, right = left]: Places['s'],
): {
  readonly nose: readonly number[];
  readonly tail: readonly number[];
} {
  const r = F.right ?? F;
  const w = (s: number, other = false): number => footOf(F, s, other)[1];
  return {
    nose: [
      ...left!
        .filter((s) => s <= F.sN)
        .map((s) => w(s))
        .reverse(),
      ...right!.filter((s) => s > 0 && s <= r.sN).map((s) => w(s, true)),
    ],
    tail: [
      ...left!.filter((s) => s >= F.sT).map((s) => w(s)),
      ...right!
        .filter((s) => s < 1 && s >= r.sT)
        .map((s) => w(s, true))
        .reverse(),
    ],
  };
}

/** The numbers in order, each once. */
const inOrder = (all: readonly number[]): number[] => [...new Set(all)].sort((a, b) => a - b);

/** `kept`, and of `more` those that lie further than `apart` from all that are there, in order. */
function withRoom(kept: readonly number[], more: readonly number[], apart: number): number[] {
  const out = [...kept];
  for (const q of more) if (out.every((r) => Math.abs(r - q) > apart)) out.push(q);
  return inOrder(out);
}

/** The ring's places where the parts of a bottom with channels begin and end, nose to tail. */
const stopsOf = ({ front, back, strips, corner }: ChannelledBottom): number[] =>
  inOrder([front.sT, corner, ...(back ? [] : strips.flatMap((q) => q.end.filter((s) => s < 1)))]);

/** The places for the screen, which shows how far the outline turns; the rows are evenly spaced. */
function placesToSee(c: DrawnSurface, detail: Detail): Places {
  const { deck, bottom, channels } = c.parts;
  const s = halvesOf(c).map((half, i) =>
    columnsOf(
      half,
      [
        ...[deck, bottom].flatMap((F) => {
          const { sN, sT } = (i === 1 && F.right) || F;
          return [sN, sT];
        }),
        ...(channels ? stopsOf(channels) : []),
      ],
      detail,
    ),
  );
  const half = detail.acrossHalf;
  const step = 0.5 / half;
  const evenly = (n: number): number[] => Array.from({ length: n - 1 }, (_, k) => (k + 1) * step);
  const { nose, tail } = onEnds(deck, s);
  const ends = [...nose, ...tail];
  const apart = DISPLAY.crowd * step;
  const w = deck.right
    ? withRoom(ends, evenly(2 * half), apart)
    : both(
        withRoom(
          ends.filter((q) => q <= 0.5),
          evenly(half),
          apart,
        ),
      );
  const v = [
    ...Array.from({ length: detail.bandRows }, (_, k) => 1 + k / detail.bandRows),
    ...Array.from({ length: detail.tuckRows + 1 }, (_, k) => 2 + k / detail.tuckRows),
  ];
  const strips = (channels?.strips ?? []).map(({ front: [a, b] }, i) => {
    const count = Math.max(detail.strip, Math.ceil((b - a) / step));
    // the one over the stringer has a row on it
    const steps = i === 0 ? 2 * Math.ceil(count / 2) : count;
    return Array.from({ length: steps + 1 }, (_, k) => k / steps);
  });
  return { s, v, w, strips };
}

/**
 * The places for a file, whose triangles have to be near the surfaces and no more: the lines along the board and those
 * across it are each within `near` of them. How far the outline turns says nothing here, and in a corner of 2 mm it
 * would set points closer together than a file's numbers can tell apart.
 *
 * Lines at knots that all but meet would do so too, and most of all beside a panel's corner. The outline does not turn
 * there, so a line across the panel close by runs along its end edge and past the corner, nearer to it than a file can
 * tell. So where lines crowd only the one nearest to the tip stays, be it a corner's or a knot's. Those where the parts of
 * a bottom with channels meet the ring always stay.
 */
function placesNear(c: DrawnSurface, { near, crowd, apart }: typeof STL_DETAIL): Places {
  const { deck, bottom, channels } = c.parts;
  const halves = halvesOf(c);
  const panels = [deck.surface, bottom.surface];
  const over = (c.parts.ring.over ?? []).map((q) => q.surface);
  /** The stretch of the ring that the last strip lies along, and all of them with it. */
  const beside = channels && ([channels.front.sT, channels.corner] as const);
  const strips = channels?.strips ?? [];
  /** The ring's s beside a strip's u. */
  const alongRing = (u: number): number => beside![0] + u * (beside![1] - beside![0]);
  /** Those of the ring's places that a strip lies beside, by its u. */
  const alongStrip = (s: readonly number[]): number[] =>
    beside
      ? s
          .filter((q) => q >= beside[0] && q <= beside[1])
          .map((q) => (q - beside[0]) / (beside[1] - beside[0]))
      : [];
  /** Each half's joints, its own knots, and what of the panels there is on it. */
  const spans = halves.map(({ ring, stretches }, i) =>
    inOrder([
      ...stretches.map((q) => q.s0),
      ...Array.from(ring.band.u.knots),
      ...(i === 0
        ? [...panels, ...over].flatMap((S) => Array.from(S.u.knots))
        : [deck, bottom].flatMap((F) => [F.right!.sN, F.right!.sT])),
      ...(channels ? stopsOf(channels) : []),
      ...strips.flatMap(({ surface }) => Array.from(surface.u.knots, alongRing)),
    ]),
  );
  // the lines across are looked at twice between every two knots
  const quarters = spans.map((all) =>
    all.slice(1).flatMap((b, k) => [(3 * all[k]! + b) / 4, (all[k]! + 3 * b) / 4]),
  );
  const across = (S: NurbsSurface, half = 0): NurbsCurve[] => {
    const [from, to] = S.u.domain;
    return quarters[half]!.filter((s) => s > from && s < to).map((s) => isoCurve(S, 'u', s));
  };
  const v = placesOn(
    inOrder([halves[0]!.ring.band, ...over].flatMap((S) => Array.from(S.v.knots))),
    [...halves.flatMap(({ ring }, i) => across(ring.band, i)), ...over.flatMap((S) => across(S))],
    near,
  );
  const knots = panels.flatMap((S) => Array.from(S.v.knots));
  const rows = (upTo: number): number[] =>
    placesOn(
      withRoom(
        [0, upTo],
        knots.filter((w) => w < upTo),
        apart,
      ),
      panels.flatMap((S) => across(S)),
      near,
    );
  const w = deck.right ? rows(1) : both(rows(0.5));
  const stripRows = strips.map(({ surface, front: [a, b] }, i) => {
    const upTo = i === 0 ? 0.5 : 1;
    const cuts = withRoom(
      [0, upTo],
      Array.from(surface.v.knots).filter((t) => t < upTo),
      apart / (b - a),
    );
    const lines = alongStrip(quarters[0]!).map((u) => isoCurve(surface, 'u', u));
    return placesOn(cuts, lines, near);
  });
  const s = halves.map(({ ring }, i) => {
    const along = [
      ...v.flatMap((row) => [ring.band, ...over].map((S) => isoCurve(S, 'v', row))),
      ...(i === 0 ? panels.flatMap((S) => w.map((row) => isoCurve(S, 'v', row))) : []),
      ...strips.flatMap(({ surface }, k) =>
        stripRows[k]!.map((row) => reparameterize(isoCurve(surface, 'v', row), beside!)),
      ),
    ];
    const all = spans[i]!;
    const stops = channels
      ? stopsOf(channels).map((q) => all.indexOf(q))
      : [Math.floor(all.length / 2)];
    const fromTip = (cuts: readonly number[]): number[] => placesOn(cuts, along, near, crowd);
    return inOrder([
      ...[0, ...stops].slice(0, -1).flatMap((from, k) => fromTip(all.slice(from, stops[k]! + 1))),
      ...fromTip(all.slice(stops.at(-1)).reverse()),
    ]);
  });
  const columns = alongStrip(s[0]!);
  return {
    ...{ s, v, w },
    strips: strips.map(({ surface }, i) => {
      const own = rowsForTwist(surface, columns, stripRows[i]!, near);
      // the one over the stringer is even
      return i === 0 ? both(own) : own;
    }),
  };
}

type AnyDetail = Detail | typeof STL_DETAIL;

const nets = new WeakMap<DrawnSurface, Map<AnyDetail, HalfNet>>();

/** `c` sampled (module comment), once for each detail. */
export function halfNet(c: DrawnSurface, detail: AnyDetail = DISPLAY): HalfNet {
  const have = nets.get(c) ?? new Map<AnyDetail, HalfNet>();
  nets.set(c, have);
  const net = have.get(detail) ?? netsOf(c, detail);
  have.set(detail, net);
  return net;
}

/** The ring's half sampled in its columns, the rail over channels in its place. */
function ringNet(
  { band, over = [] }: HalfOfRing,
  s: readonly number[],
  vs: Float64Array,
  outward: boolean,
  curvature: boolean,
): Net {
  const net = netOf(band, Float64Array.from(s), vs, outward, curvature);
  for (const { surface } of over) {
    const [a, b] = surface.u.domain;
    const own = s.filter((q) => q >= a && q <= b);
    const at = s.indexOf(own[0]!) * vs.length;
    const piece = netOf(surface, Float64Array.from(own), vs, outward, curvature);
    net.pos.set(piece.pos, 3 * at);
    net.nrm.set(piece.nrm, 3 * at);
    net.k1.set(piece.k1, curvature ? at : 0);
    net.k2.set(piece.k2, curvature ? at : 0);
  }
  return net;
}

function netsOf(c: DrawnSurface, detail: AnyDetail): HalfNet {
  const { deck, bottom, channels } = c.parts;
  const { curvature } = detail;
  const { s, v, w, strips } = 'near' in detail ? placesNear(c, detail) : placesToSee(c, detail);
  const vs = Float64Array.from(v);
  const nv = vs.length;
  const outward = new Map(c.faces.map((f) => [f.surface, f.outward]));
  const ringOut = c.faces.find((f) => f.kind === 'rail')!.outward;
  const rings = halvesOf(c).map(({ ring }, i) => ({
    smooth: ring.smooth ?? ring.band,
    places: s[i]!,
    net: ringNet(ring, s[i]!, vs, ringOut, curvature),
  }));
  const [left, right = left] = rings;
  if (right !== left) {
    // on the stringer both have the same points, to the last bit
    const [tipL, tipR] = [left, right].map((q) => 3 * nv * (q!.places.length - 1));
    for (let k = 0; k < 3 * nv; k++)
      for (const [from, to] of [
        [k, k],
        [tipL! + k, tipR! + k],
      ] as const)
        right!.net.pos[to] = left!.net.pos[from]! * (k % 3 === 1 ? -1 : 1);
  }
  /** `net` takes these points from another, or their mirrors. */
  const take = (net: Net, { of, vertices }: Shared, mirror: 1 | -1 = 1): void => {
    for (const [own, its] of vertices)
      for (let q = 0; q < 3; q++)
        net.pos[3 * own + q] = of.pos[3 * its + q]! * (q === 1 ? mirror : 1);
  };
  /** The normal and the curvatures of a panel's corner, where it has none of its own: those of the ring without hard edges. */
  const smoothAt = (net: Net, own: number, ring: NurbsSurface, s: number, foot: number, m = 1) => {
    const there = netOf(ring, Float64Array.of(s), Float64Array.of(foot), ringOut, curvature);
    for (let q = 0; q < 3; q++) net.nrm[3 * own + q] = there.nrm[q]! * (q === 1 ? m : 1);
    if (!curvature) return;
    net.k1[own] = there.k1[0]!;
    net.k2[own] = there.k2[0]!;
  };
  /** `cut`: the rows of an end that is not the ring's edge but a cut across the bottom. */
  const panel = (
    F: PanelOnRing,
    col: number,
    cut: { readonly nose?: readonly number[]; readonly tail?: readonly number[] } = {},
  ): Panel => {
    const out = outward.get(F.surface)!;
    const netAt = (u: readonly number[], rows: readonly number[]): Net =>
      netOf(F.surface, Float64Array.from(u), Float64Array.from(rows), out, curvature);
    const us = left!.places.filter((q) => q > F.sN && q < F.sT);
    const ws = F.right ? w.slice(0, -1) : w;
    const ends = { ...onEnds(F, s), ...cut };
    /** The right side's own columns, by the panel's u. */
    const across = right!.places
      .filter((q) => F.right && q > F.right.sN && q < F.right.sT)
      .map((q) => footOf(F, q, true)[0]);
    const net = [
      netAt(us, ws),
      netAt([F.sN], ends.nose),
      netAt([F.sT], ends.tail),
      ...(F.right ? [netAt(across, [1])] : []),
    ].reduce(append);
    const nw = ws.length;
    let next = us.length * nw;
    const [nose, tail, beside] = [ends.nose, ends.tail, across].map((q) => q.map(() => next++));
    // the panel's edges are the ring's own points, the right side's after the left's
    const shares = [left!, right!].map((ring, side): Shared => {
      const { sN, sT } = (side === 1 && F.right) || F;
      const { places } = ring;
      // the columns of its two corners. Where lines crowd, a file has none at the corner itself
      const [first, last] = [
        places.filter((q) => q <= sN).length - 1,
        places.filter((q) => q < sT).length,
      ];
      /** The k-th vertex of an end from this side's corner. */
      const from = (end: readonly number[], k: number): number => end.at(side === 0 ? k : -1 - k)!;
      const vertices = places.flatMap((_, i): [number, number][] => {
        const its = i * nv + col;
        const k = i - first - 1;
        if (i <= first) return cut.nose && i < first ? [] : [[from(nose!, first - i), its]];
        if (i >= last) return cut.tail && i > last ? [] : [[from(tail!, i - last), its]];
        return [[side === 0 ? k * nw : F.right ? beside![k]! : k * nw + nw - 1, its]];
      });
      const mirror = side === 0 ? 1 : -1;
      take(net, { of: ring.net, vertices }, mirror);
      smoothAt(net, from(nose!, 0), ring.smooth, sN, F.vFoot, mirror);
      smoothAt(net, from(tail!, 0), ring.smooth, sT, F.vFoot, mirror);
      return { of: ring.net, vertices };
    });
    const whole = F.right && [nose!.at(-1)!, ...beside!, tail!.at(-1)!];
    return {
      ...net,
      nose: nose!,
      tail: tail!,
      ...(whole && { right: whole }),
      shares: right === left ? shares.slice(0, 1) : shares,
    };
  };
  /** What lies in front of the channels, behind them, and between. */
  const withChannels = ({ front, back, strips: all, corner }: ChannelledBottom) => {
    const { places, net: ring, smooth } = left!;
    const last = all.length - 1;
    /** Where on a cut the strips' rows lie, from the left rail to the right one. */
    const rowsOn = (end: 'front' | 'end'): number[] => {
      const [centre, ...beside] = all.map((q, i) => {
        const [from, to] = q[end];
        return strips[i]!.map((v) => from + v * (to - from));
      });
      const outer = beside.reverse().flatMap((rows) => rows.slice(0, -1));
      return [...outer, ...centre!, ...outer.map((q) => 1 - q).reverse()];
    };
    /** Which of these a strip's first one is. */
    const startOf = (i: number): number =>
      strips.slice(i + 1).reduce((sum, rows) => sum + rows.length - 1, 0);
    /** The right half of a line across the stringer takes the left half's points. */
    const even = (net: Net, line: readonly number[]): void => {
      const half = (line.length - 1) / 2;
      const vertices = line.slice(0, half).map((its, k) => [line.at(-1 - k)!, its] as const);
      take(net, { of: net, vertices }, -1);
    };
    const [before, behind] = [
      panel(front, nv - 1, { tail: rowsOn('front') }),
      back && panel(back, nv - 1, { nose: rowsOn('end') }),
    ];
    even(before, before.tail);
    if (behind) even(behind, behind.nose);
    const columns = places.flatMap((q, at) => (q > front.sT && q < corner ? [at] : []));
    const foot = (at: number): number => at * nv + nv - 1;
    const nets: Panel[] = [];
    all.forEach(({ surface, end }, i) => {
      const on = (at: number) => ringOnStrip({ front, strips: all, corner }, i, places[at]!);
      const netAt = (u: readonly number[], rows: readonly number[]): Net =>
        netOf(
          surface,
          Float64Array.from(u),
          Float64Array.from(rows),
          outward.get(surface)!,
          curvature,
        );
      const rows = strips[i]!;
      const nw = rows.length;
      const us = columns.map((at) => (places[at]! - front.sT) / (corner - front.sT));
      const ends = places.flatMap((q, at) => (q >= end[0] && q <= end[1] ? [at] : []));
      const own = ends.map((at) => on(at)[1]);
      const edge = back ? rows : i === 0 ? both(own) : own;
      const net = [netAt(us, rows), netAt([0], rows), netAt([1], edge)].reduce(append);
      let next = us.length * nw;
      const [nose, tail] = [rows, edge].map((q) => q.map(() => next++)) as [number[], number[]];
      const onCut = (to: Panel, its: readonly number[], line: readonly number[]): Shared => ({
        of: to,
        vertices: line.map((q, j) => [q, its[startOf(i) + j]!]),
      });
      const inner = nets[i - 1];
      const shares: Shared[] = [
        onCut(before, before.tail, nose),
        behind
          ? onCut(behind, behind.nose, tail)
          : { of: ring, vertices: ends.map((at, j) => [tail[j]!, foot(at)]) },
        ...(i === last
          ? [{ of: ring, vertices: columns.map((at, k) => [k * nw, foot(at)] as const) }]
          : []),
        ...(inner
          ? [
              {
                of: inner,
                vertices: columns.map((_, k) => [k * nw + nw - 1, k * inner.vs.length] as const),
              },
            ]
          : []),
      ];
      for (const shared of shares) take(net, shared);
      if (i === 0)
        for (const k of [...columns.keys()])
          even(
            net,
            rows.map((_, j) => k * nw + j),
          );
      if (i === 0) even(net, tail);
      if (i === last && !back) smoothAt(net, tail[0]!, smooth, corner, front.vFoot);
      nets.push({ ...net, nose, tail, shares });
    });
    return { bottom: before, channels: { back: behind, strips: nets } };
  };
  return {
    ring: left!.net,
    deck: panel(deck, 0),
    ...(channels ? withChannels(channels) : { bottom: panel(bottom, nv - 1) }),
    apexRow: v.indexOf(2),
    ...(right !== left && { right: right!.net }),
  };
}

/** Triangles as they are written: three of a net's vertices each, `end` numbers so far. */
interface Triangles {
  readonly of: Uint32Array;
  end: number;
}

function put(to: Triangles, a: number, b: number, c: number, flip: boolean): void {
  to.of[to.end] = a;
  to.of[to.end + 1] = flip ? c : b;
  to.of[to.end + 2] = flip ? b : c;
  to.end += 3;
}

const lengthOf = (pos: Float64Array, i: number, j: number): number =>
  Math.hypot(
    pos[3 * i]! - pos[3 * j]!,
    pos[3 * i + 1]! - pos[3 * j + 1]!,
    pos[3 * i + 2]! - pos[3 * j + 2]!,
  );

/**
 * The two triangles of a grid cell, cut along its shorter diagonal, wound to agree with `flip`. Its corners are
 * a (i, j), b (i + 1, j), c (i + 1, j + 1) and d (i, j + 1): `Su x Sv` sees a, b, c counter-clockwise.
 */
function putCell(
  to: Triangles,
  pos: Float64Array,
  a: number,
  b: number,
  c: number,
  d: number,
  flip: boolean,
): void {
  const ac = lengthOf(pos, a, c) <= lengthOf(pos, b, d);
  put(to, a, b, ac ? c : d, flip);
  put(to, ac ? a : b, c, d, flip);
}

/** Every cell of a sampled surface, over the given columns and rows, as triangles of its own vertices. */
export function trianglesOf(
  net: Net,
  outward: boolean,
  rows: readonly [number, number] = [0, net.vs.length - 1],
  cols: readonly [number, number] = [0, net.us.length - 1],
  to: Triangles = trianglesFor(2 * (cols[1] - cols[0]) * (rows[1] - rows[0])),
): Uint32Array {
  const nv = net.vs.length;
  for (let i = cols[0]; i < cols[1]; i++)
    for (let j = rows[0]; j < rows[1]; j++) {
      const a = i * nv + j;
      putCell(to, net.pos, a, a + nv, a + nv + 1, a + 1, !outward);
    }
  return to.of;
}

const trianglesFor = (count: number): Triangles => ({ of: new Uint32Array(3 * count), end: 0 });

/**
 * A panel's triangles: its grid's, and the strips between its first column and its nose edge, between its last and its
 * tail edge, and between its last row and a right side with columns of its own. Of the two sides of a strip, the one whose
 * next point comes first steps. `half` stops at the stringer, where the two sides are alike.
 */
export function panelTriangles(p: Panel, outward: boolean, half = false): Uint32Array {
  const nw = p.vs.length;
  const nu = p.us.length;
  const upTo = (n: number): number => (half ? (n - 1) / 2 : n - 1);
  const nj = upTo(nw);
  const beside = p.right ?? [];
  // a strip takes one triangle for every step on either side of it
  const to = trianglesFor(
    2 * (nu - 1) * nj +
      2 * nj +
      upTo(p.nose.length) +
      upTo(p.tail.length) +
      (p.right ? nu + beside.length - 2 : 0),
  );
  trianglesOf(p, outward, [0, nj], [0, nu - 1], to);
  // `axis`: of the parameter that both run along. `out`: whether from `line` to `edge` and then along it is how an outward
  // panel's triangles go round
  const strip = (
    line: readonly number[],
    edge: readonly number[],
    axis: 0 | 1,
    out: boolean,
  ): void => {
    const at = (k: number): number => p.par[2 * k + axis]!;
    const [nl, nk] = [line.length - 1, edge.length - 1];
    for (let j = 0, k = 0; j < nl || k < nk; ) {
      const [a, b] = [line[j]!, edge[k]!];
      const ahead = k === nk ? -1 : j === nl ? 1 : at(line[j + 1]!) - at(edge[k + 1]!);
      if (j < nl && k < nk && Math.abs(ahead) < GUARD.sameRow) {
        putCell(to, p.pos, a, b, edge[k + 1]!, line[j + 1]!, !out);
        j++;
        k++;
      } else if (ahead < 0) {
        put(to, a, b, line[j + 1]!, !out);
        j++;
      } else {
        put(to, a, b, edge[k + 1]!, !out);
        k++;
      }
    }
  };
  const column = (i: number): number[] => Array.from({ length: nj + 1 }, (_, j) => i * nw + j);
  strip(column(0), p.nose.slice(0, upTo(p.nose.length) + 1), 1, !outward);
  strip(column(nu - 1), p.tail.slice(0, upTo(p.tail.length) + 1), 1, outward);
  if (p.right)
    strip(
      Array.from({ length: nu }, (_, i) => i * nw + nj),
      beside,
      0,
      !outward,
    );
  return to.of;
}

/** A piece of the mesh: some triangles of a net, on one side of the board, all of one part. */
interface MeshPiece {
  readonly net: Net;
  readonly triangles: Uint32Array;
  readonly part: number;
  readonly mirror: 1 | -1;
}

/**
 * A half of the ring's widest line in its columns, three numbers each. Over a channel it is not a row of the net, and
 * where one takes all of the rail under it, it is not there (`NaN`).
 */
function widestLine(
  { band, over = [] }: HalfOfRing,
  { us, vs, pos }: Net,
  row: number,
): Float64Array {
  const at = (i: number, j: number): Float64Array =>
    pos.subarray(3 * (i * vs.length + j), 3 * (i * vs.length + j) + 3);
  const line = new Float64Array(3 * us.length);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 0 });
  us.forEach((s, i) => {
    const own = line.subarray(3 * i, 3 * i + 3);
    if (over.some(({ surface: { u } }) => s > u.domain[0] && s < u.domain[1])) {
      surfaceEvalInto(band, s, 2, 0, own, 0, sc);
      if (at(i, vs.length - 1)[2]! > own[2]!) own.fill(NaN);
    } else own.set(at(i, row));
  });
  return line;
}

/** The board's mesh: both halves of the ring, the deck and the bottom (module comment). */
export function meshClean(
  c: DrawnSurface,
  o: { readonly curvature?: boolean; readonly detail?: AnyDetail } = {},
): CleanMesh {
  const net = halfNet(c, o.detail);
  const outwardOf = (kind: CleanFaceKind): boolean => c.faces.find((f) => f.kind === kind)!.outward;

  const nv = net.ring.vs.length;
  const last = nv - 1;
  const ringOut = outwardOf('rail');
  const lines: { band: number[]; tuck: number[]; apex: number[]; cross: number[] } = {
    band: [],
    tuck: [],
    apex: [],
    cross: [],
  };
  const pieces: MeshPiece[] = [];
  for (const mirror of [1, -1] as const) {
    const ring = (mirror === -1 && net.right) || net.ring;
    const { stretches } = (mirror === -1 && c.right) || c;
    const segment = (to: number[], a: number, b: number, pos = ring.pos): void => {
      const [p, q] = [a, b].map((k) => [pos[3 * k]!, mirror * pos[3 * k + 1]!, pos[3 * k + 2]!]);
      if (!Number.isNaN(p![0]! + q![0]!)) to.push(...p!, ...q!);
    };
    const colOf = (s: number): number => {
      let best = 0;
      ring.us.forEach((u, i) => {
        if (Math.abs(u - s) < Math.abs(ring.us[best]! - s)) best = i;
      });
      return best;
    };
    for (const st of stretches) {
      const part =
        RING_PART[st.kind === 'wall' ? 'tailEdge' : st.kind === 'crotch' ? 'corner' : st.kind];
      const cols = [colOf(st.s0), colOf(st.s1)] as const;
      for (const [rows, id] of [
        [[0, net.apexRow], part],
        [[net.apexRow, last], part + CLEAN_FACE.tuck],
      ] as const) {
        const triangles = trianglesOf(ring, ringOut === (mirror === 1), rows, cols);
        pieces.push({ net: ring, triangles, part: id, mirror });
      }
      if (st.s0 > 0)
        for (let j = 0; j < last; j++) segment(lines.cross, cols[0] * nv + j, cols[0] * nv + j + 1);
    }
    const widest = widestLine((mirror === -1 && c.parts.right) || c.parts.ring, ring, net.apexRow);
    for (let i = 0; i + 1 < ring.us.length; i++) {
      segment(lines.band, i * nv, (i + 1) * nv);
      segment(lines.tuck, i * nv + last, (i + 1) * nv + last);
      segment(lines.apex, i, i + 1, widest);
    }
    // where one strip meets the next
    for (const strip of net.channels?.strips.slice(0, -1) ?? []) {
      const side = [
        strip.nose[0]!,
        ...Array.from(strip.us, (_, i) => i * strip.vs.length),
        strip.tail[0]!,
      ];
      for (let i = 1; i < side.length; i++) segment(lines.cross, side[i - 1]!, side[i]!, strip.pos);
    }
  }
  const [, ...beside] = net.channels?.strips ?? [];
  for (const which of ['deck', 'bottom'] as const)
    for (const own of which === 'deck' ? [net.deck] : undersideOf(net))
      for (const mirror of beside.includes(own) ? ([1, -1] as const) : ([1] as const))
        pieces.push({
          net: own,
          triangles: panelTriangles(own, outwardOf(which) === (mirror === 1)),
          part: CLEAN_FACE[which],
          mirror,
        });
  return {
    ...joined(pieces, o.curvature ?? false),
    seams: {
      positions: Float32Array.from([...lines.band, ...lines.tuck, ...lines.apex, ...lines.cross]),
      bandEdges: (lines.band.length + lines.tuck.length) / 6,
    },
  };
}

/** The pieces as one mesh, each with vertices of its own, in the order its triangles come to them. */
function joined(pieces: readonly MeshPiece[], curvature: boolean): Omit<CleanMesh, 'seams'> {
  const indices = new Uint32Array(pieces.reduce((n, p) => n + p.triangles.length, 0));
  // of which piece's net each vertex is, and which of its vertices
  const from: { readonly piece: MeshPiece; readonly vertices: number[] }[] = [];
  let [vertexCount, end] = [0, 0];
  for (const piece of pieces) {
    const { net, triangles } = piece;
    const own = net.par.length / 2;
    const at = new Int32Array(own).fill(-1);
    const vertices: number[] = [];
    for (let i = 0; i < triangles.length; i++) {
      const k = triangles[i]!;
      if (at[k]! < 0) at[k] = vertices.push(k) - 1;
      indices[end++] = vertexCount + at[k]!;
    }
    from.push({ piece, vertices });
    vertexCount += vertices.length;
  }
  const positions = new Float32Array(3 * vertexCount);
  const normals = new Float32Array(3 * vertexCount);
  const face = new Uint8Array(vertexCount);
  const k1 = new Float32Array(curvature ? vertexCount : 0);
  const k2 = new Float32Array(curvature ? vertexCount : 0);
  let v = 0;
  for (const { piece, vertices } of from) {
    const { net, part, mirror } = piece;
    for (const k of vertices) {
      positions[3 * v] = net.pos[3 * k]!;
      positions[3 * v + 1] = mirror * net.pos[3 * k + 1]!;
      positions[3 * v + 2] = net.pos[3 * k + 2]!;
      normals[3 * v] = net.nrm[3 * k]!;
      normals[3 * v + 1] = mirror * net.nrm[3 * k + 1]!;
      normals[3 * v + 2] = net.nrm[3 * k + 2]!;
      face[v] = part;
      if (curvature) {
        k1[v] = net.k1[k]!;
        k2[v] = net.k2[k]!;
      }
      v++;
    }
  }
  return { positions, normals, indices, face, vertexCount, ...(curvature ? { k1, k2 } : {}) };
}
