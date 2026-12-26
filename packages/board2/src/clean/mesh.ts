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
 * **Parts.** Each vertex says which part of the board it is on, in the ids the Patches view uses. Where two
 * parts meet each has its own vertices (their positions are the same numbers); `same` names the one vertex
 * that stands for them.
 */
import { createScratch, isoCurve, surfaceEvalGridInto } from '@openshaper/geom';
import type { NurbsCurve, NurbsSurface } from '@openshaper/geom';
import { DISPLAY, GUARD } from './budget';
import type { Detail, STL_DETAIL } from './budget';
import type { CleanFaceKind, DrawnSurface, HalfOfRing, PanelOnRing } from './finish';
import { placesOn } from './places';
import { footOf } from './seam';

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
}

/** Per panel, the vertex at a half ring's column `i`. */
type EdgeVertices = Readonly<Record<'deck' | 'bottom', readonly number[]>>;

/** The left half of the ring over s in [0, 1] and v in [1, 3], and each panel over its whole width. */
export interface HalfNet {
  readonly ring: Net;
  readonly deck: Panel;
  readonly bottom: Panel;
  /** Index in the ring's `vs` of the apex. */
  readonly apexRow: number;
  readonly edge: EdgeVertices;
  /** The right half where it is not the left's mirror, its y outward and its rows the same. */
  readonly right?: { readonly ring: Net; readonly edge: EdgeVertices };
}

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
 * The ring's column spacing: between two columns no line of {@link LONG_LINES} is longer than the detail's step,
 * turns more in plan than its turn, or strays further from its chord than its sag. The outline alone would not do:
 * beside a pointed nose it runs straight while the panels' own edges are still turning. Nor does the rail itself
 * turn more along a hard edge, which may come in or fade within a cm.
 */
function spacingOf({ ring, outline: s }: Half, detail: Detail): Spacing {
  const n = s.length;
  const d = new Float64Array(9 * n * LONG_LINES.length);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  surfaceEvalGridInto(ring.band, Float64Array.from(s), Float64Array.from(LONG_LINES), 1, d, sc);
  const square = (o: number): number[] => {
    const [ux, uy, uz, vx, vy, vz] = d.subarray(o + 3, o + 9) as unknown as number[];
    return [uy! * vz! - uz! * vy!, uz! * vx! - ux! * vz!, ux! * vy! - uy! * vx!];
  };
  const edges = ring.smooth !== undefined;
  const need = new Float64Array(n);
  for (let j = 1; j < n; j++) {
    let most = 0;
    for (let k = 0; k < LONG_LINES.length; k++) {
      const b = 9 * (j * LONG_LINES.length + k);
      const a = b - 9 * LONG_LINES.length;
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
    need[j] = need[j - 1]! + most;
  }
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

/** The places for the screen, which shows how far the outline turns; the rows are evenly spaced. */
function placesToSee(c: DrawnSurface, detail: Detail): Places {
  const { deck, bottom } = c.parts;
  const s = halvesOf(c).map((half, i) =>
    columnsOf(
      half,
      [deck, bottom].flatMap((F) => {
        const { sN, sT } = (i === 1 && F.right) || F;
        return [sN, sT];
      }),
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
  return { s, v, w };
}

/**
 * The places for a file, whose triangles have to be near the surfaces and no more: the lines along the board and those
 * across it are each within `near` of them. How far the outline turns says nothing here, and in a corner of 2 mm it
 * would set points closer together than a file's numbers can tell apart.
 *
 * Lines at knots that all but meet would do so too, and most of all beside a panel's corner. The outline does not turn
 * there, so a line across the panel close by runs along its end edge and past the corner, nearer to it than a file can
 * tell. So where lines crowd only the one nearest to the tip stays, be it a corner's or a knot's.
 */
function placesNear(c: DrawnSurface, { near, crowd, apart }: typeof STL_DETAIL): Places {
  const { deck, bottom } = c.parts;
  const halves = halvesOf(c);
  const panels = [deck.surface, bottom.surface];
  /** Each half's joints, its own knots, and what of the panels there is on it. */
  const spans = halves.map(({ ring, stretches }, i) =>
    inOrder([
      ...stretches.map((q) => q.s0),
      ...Array.from(ring.band.u.knots),
      ...(i === 0
        ? panels.flatMap((S) => Array.from(S.u.knots))
        : [deck, bottom].flatMap((F) => [F.right!.sN, F.right!.sT])),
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
    inOrder(Array.from(halves[0]!.ring.band.v.knots)),
    halves.flatMap(({ ring }, i) => across(ring.band, i)),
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
  const s = halves.map(({ ring }, i) => {
    const along = [
      ...v.map((row) => isoCurve(ring.band, 'v', row)),
      ...(i === 0 ? panels.flatMap((S) => w.map((row) => isoCurve(S, 'v', row))) : []),
    ];
    const all = spans[i]!;
    const middle = Math.floor(all.length / 2);
    const fromTip = (cuts: readonly number[]): number[] => placesOn(cuts, along, near, crowd);
    return inOrder([...fromTip(all.slice(0, middle + 1)), ...fromTip(all.slice(middle).reverse())]);
  });
  return { s, v, w };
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

function netsOf(c: DrawnSurface, detail: AnyDetail): HalfNet {
  const { deck, bottom } = c.parts;
  const { curvature } = detail;
  const { s, v, w } = 'near' in detail ? placesNear(c, detail) : placesToSee(c, detail);
  const vs = Float64Array.from(v);
  const nv = vs.length;
  const outward = new Map(c.faces.map((f) => [f.surface, f.outward]));
  const ringOut = c.faces.find((f) => f.kind === 'rail')!.outward;
  const rings = halvesOf(c).map(({ ring }, i) => ({
    smooth: ring.smooth ?? ring.band,
    places: s[i]!,
    net: netOf(ring.band, Float64Array.from(s[i]!), vs, ringOut, curvature),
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
  const panel = (F: PanelOnRing, col: number): { net: Panel; edges: readonly number[][] } => {
    const out = outward.get(F.surface)!;
    const netAt = (u: readonly number[], rows: readonly number[]): Net =>
      netOf(F.surface, Float64Array.from(u), Float64Array.from(rows), out, curvature);
    const us = left!.places.filter((q) => q > F.sN && q < F.sT);
    const ws = F.right ? w.slice(0, -1) : w;
    const ends = onEnds(F, s);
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
    /** Per side, the columns of the panel's two corners. Where lines crowd, a file has none at the corner itself. */
    const corners = [left!, right!].map(({ places }, side) => {
      const { sN, sT } = (side === 1 && F.right) || F;
      return [places.filter((q) => q <= sN).length - 1, places.filter((q) => q < sT).length];
    });
    /** The stringer's vertex on the nose edge and on the tail edge. */
    const middle = [corners[0]![0]!, left!.places.length - 1 - corners[0]![1]!];
    // the panel's edges are the ring's own points, the right side's after the left's; at its corners, where it has no
    // normal of its own, the ring's without hard edges
    const edges = [left!, right!].map((ring, side) => {
      const m = side === 0 ? 1 : -1;
      const { sN, sT } = (side === 1 && F.right) || F;
      const [first, last] = corners[side] as [number, number];
      const tip = ring.places.length - 1;
      /** The panel's vertex at the ring's column i. */
      const edge = ring.places.map((_, i) => {
        if (i <= first) return nose![middle[0]! - m * i]!;
        if (i >= last) return tail![middle[1]! - m * (tip - i)]!;
        const k = i - first - 1;
        return side === 0 ? k * nw : F.right ? beside![k]! : k * nw + nw - 1;
      });
      edge.forEach((to, i) => {
        for (let q = 0; q < 3; q++)
          net.pos[3 * to + q] = ring.net.pos[3 * (i * nv + col) + q]! * (q === 1 ? m : 1);
      });
      const atCorners = netOf(
        ring.smooth,
        Float64Array.of(sN, sT),
        Float64Array.of(F.vFoot),
        ringOut,
        curvature,
      );
      [first, last].forEach((i, corner) => {
        const to = edge[i]!;
        for (let q = 0; q < 3; q++)
          net.nrm[3 * to + q] = atCorners.nrm[3 * corner + q]! * (q === 1 ? m : 1);
        if (!curvature) return;
        net.k1[to] = atCorners.k1[corner]!;
        net.k2[to] = atCorners.k2[corner]!;
      });
      return edge;
    });
    const whole = F.right && [nose!.at(-1)!, ...beside!, tail!.at(-1)!];
    return { net: { ...net, nose: nose!, tail: tail!, ...(whole && { right: whole }) }, edges };
  };
  const d = panel(deck, 0);
  const b = panel(bottom, nv - 1);
  const edgeOf = (side: number): EdgeVertices => ({ deck: d.edges[side]!, bottom: b.edges[side]! });
  return {
    ring: left!.net,
    deck: d.net,
    bottom: b.net,
    apexRow: v.indexOf(2),
    edge: edgeOf(0),
    ...(right !== left && { right: { ring: right!.net, edge: edgeOf(1) } }),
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
    const { ring } = (mirror === -1 && net.right) || net;
    const { stretches } = (mirror === -1 && c.right) || c;
    const segment = (to: number[], a: number, b: number): void => {
      for (const k of [a, b])
        to.push(ring.pos[3 * k]!, mirror * ring.pos[3 * k + 1]!, ring.pos[3 * k + 2]!);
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
    for (let i = 0; i + 1 < ring.us.length; i++) {
      segment(lines.band, i * nv, (i + 1) * nv);
      segment(lines.tuck, i * nv + last, (i + 1) * nv + last);
      segment(lines.apex, i * nv + net.apexRow, (i + 1) * nv + net.apexRow);
    }
  }
  for (const which of ['deck', 'bottom'] as const)
    pieces.push({
      net: net[which],
      triangles: panelTriangles(net[which], outwardOf(which)),
      part: CLEAN_FACE[which],
      mirror: 1,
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
