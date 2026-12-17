// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the B-rep of a notched board whose deck and bottom fills each sit on their OWN corner
 * (docs/design/convert-decisions-1.md, section B3 and S0: clean-patches.ts's `brepOf` allows one edge per whole face
 * side, so it cannot hold two corners). Here a face's side is an ordered list of segments, each a named seam with the
 * parameter ends it runs between; the ring is cut at both corners (nose end, body, the strip between the two corners,
 * the tail face joined with its mirror), the fills' sides carry vertices where the ring's cuts meet them, and no face
 * is cut for the fills. Eight faces: rail +/-, strip +/-, nose, tail, deck, bottom.
 *
 * Every seam's 3D curve is the boundary of the first (ring) face that has it as a whole side; a fill's segment is its
 * pcurve, a straight line between the segment's two parameter ends (exact: the fill's edge column is the ring's foot
 * row, shared controls, with w affine in the ring's s), checked against the ring's end points to 1e-7 cm.
 */
import {
  boundaryCurve,
  clampedBasis,
  curvePoint,
  makeBrep,
  makeCurve,
  orientBrep,
  splitSurface,
  surfacePoint,
} from '@openshaper/geom';
import type {
  Brep,
  BrepCoedge,
  BrepFace,
  ClampedCurve,
  NurbsSurface,
  Point3,
} from '@openshaper/geom';
import { joinMirror } from './clean-ends';
import { mirrored } from './clean-patches';

export type SideName = 'u0' | 'u1' | 'v0' | 'v1';

/** A seam on a side, and the (u, v) the side passes from and to (in the side's increasing-parameter direction). */
export interface Seg {
  readonly seam: string;
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
}

export interface SegFace {
  readonly name: string;
  readonly surface: NurbsSurface;
  readonly sides: Readonly<Record<SideName, readonly Seg[]>>;
}

function sideEnds(S: NurbsSurface, side: SideName): [[number, number], [number, number]] {
  const [ua, ub] = S.u.domain;
  const [va, vb] = S.v.domain;
  switch (side) {
    case 'v0':
      return [
        [ua, va],
        [ub, va],
      ];
    case 'v1':
      return [
        [ua, vb],
        [ub, vb],
      ];
    case 'u0':
      return [
        [ua, va],
        [ua, vb],
      ];
    case 'u1':
      return [
        [ub, va],
        [ub, vb],
      ];
  }
}

/** A ring face with one seam per side. */
export function wholeSides(
  surface: NurbsSurface,
  seams: Record<SideName, string>,
): Record<SideName, readonly Seg[]> {
  const o = {} as Record<SideName, readonly Seg[]>;
  for (const side of ['v0', 'u1', 'v1', 'u0'] as const) {
    const [a, b] = sideEnds(surface, side);
    o[side] = [{ seam: seams[side], from: a, to: b }];
  }
  return o;
}

/** The B-rep of faces whose sides are segment lists (module comment); throws if a segment's ends are not on its seam. */
export function brepOfSegments(faces: readonly SegFace[]): { brep: Brep; maxEnd: number } {
  const vertices: Point3[] = [];
  const vertexOf = (P: Point3): number => {
    const k = vertices.findIndex((q) => Math.hypot(q.x - P.x, q.y - P.y, q.z - P.z) < 1e-9);
    if (k >= 0) return k;
    vertices.push(P);
    return vertices.length - 1;
  };
  interface EdgeRec {
    curve: ClampedCurve<3>;
    start: number;
    end: number;
    t0: number;
    t1: number;
    P0: Point3;
    P1: Point3;
  }
  const edges = new Map<string, EdgeRec>();
  const order: string[] = [];
  for (const f of faces)
    for (const side of ['v0', 'u1', 'v1', 'u0'] as const) {
      const segs = f.sides[side];
      if (segs.length !== 1 || edges.has(segs[0]!.seam)) continue;
      const curve = boundaryCurve(f.surface, side) as ClampedCurve<3>;
      const [t0, t1] = curve.basis.domain;
      const P0 = curvePoint(curve, t0) as Point3;
      const P1 = curvePoint(curve, t1) as Point3;
      edges.set(segs[0]!.seam, { curve, start: vertexOf(P0), end: vertexOf(P1), t0, t1, P0, P1 });
      order.push(segs[0]!.seam);
    }
  let maxEnd = 0;
  const dist = (A: Point3, B: Point3): number => Math.hypot(A.x - B.x, A.y - B.y, A.z - B.z);
  const loops = faces.map((f) => {
    const S = f.surface;
    const out: { edge: number; sense: boolean; pcurve: ClampedCurve<2> }[] = [];
    for (const [k, side] of (['v0', 'u1', 'v1', 'u0'] as const).entries()) {
      const forwardSide = k < 2;
      const segs = f.sides[side];
      const seq = forwardSide ? segs : [...segs].reverse();
      for (const g of seq) {
        const e = edges.get(g.seam);
        if (e === undefined)
          throw new Error(`brepOfSegments: seam ${g.seam} has no whole-side face`);
        const A = surfacePoint(S, g.from[0], g.from[1]);
        const B = surfacePoint(S, g.to[0], g.to[1]);
        const along = dist(A, e.P0) < 1e-7 && dist(B, e.P1) < 1e-7;
        const across = dist(A, e.P1) < 1e-7 && dist(B, e.P0) < 1e-7;
        maxEnd = Math.max(
          maxEnd,
          Math.min(dist(A, e.P0) + dist(B, e.P1), dist(A, e.P1) + dist(B, e.P0)),
        );
        if (!along && !across)
          throw new Error(
            `brepOfSegments: ${f.name} ${side} seam ${g.seam}: segment ends are not the edge's ends`,
          );
        const [p0, p1] = along ? [g.from, g.to] : [g.to, g.from];
        const pcurve = makeCurve({
          basis: clampedBasis(1, [e.t0, e.t0, e.t1, e.t1]),
          points: [p0[0], p0[1], p1[0], p1[1]],
          dim: 2,
        }) as ClampedCurve<2>;
        out.push({ edge: order.indexOf(g.seam), sense: forwardSide === along, pcurve });
      }
    }
    return out;
  });
  const flipped = new Array<boolean>(faces.length).fill(false);
  const seen = new Array<boolean>(faces.length).fill(false);
  const queue = [0];
  seen[0] = true;
  const senseOf = (fi: number, e: number): boolean | undefined => {
    const c = loops[fi]!.find((x) => x.edge === e);
    return c === undefined ? undefined : c.sense !== flipped[fi];
  };
  while (queue.length > 0) {
    const fi = queue.shift()!;
    for (const c of loops[fi]!)
      for (let g = 0; g < faces.length; g++) {
        if (g === fi || seen[g]) continue;
        const sg = senseOf(g, c.edge);
        if (sg === undefined) continue;
        if (sg === senseOf(fi, c.edge)) flipped[g] = true;
        seen[g] = true;
        queue.push(g);
      }
  }
  const brepFaces: BrepFace[] = faces.map((f, fi) => {
    const co: BrepCoedge[] = loops[fi]!.map((c) => ({
      edge: c.edge,
      sense: c.sense,
      pcurve: c.pcurve,
      master: 'curve3d' as const,
    }));
    const coedges = flipped[fi] ? [...co].reverse().map((c) => ({ ...c, sense: !c.sense })) : co;
    return { surface: f.surface, sameSense: !flipped[fi], outer: { coedges }, holes: [] };
  });
  const made = makeBrep({
    vertices: vertices.map((point) => ({ point })),
    edges: order.map((k) => {
      const e = edges.get(k)!;
      return { curve: e.curve, start: e.start, end: e.end };
    }),
    faces: brepFaces,
    shells: [{ faces: brepFaces.map((_, i) => i), closed: true }],
    solids: [{ outer: 0 }],
  });
  if (!made.ok) throw new Error(made.issues.map((i) => i.message).join('; '));
  return { brep: orientBrep(made.value), maxEnd };
}

/** What a fill is to the assembly: its surface, own corner, and which foot ('dk' deck, 'bt' bottom). */
export interface FillIn {
  readonly surface: NurbsSurface;
  readonly sN: number;
  readonly sT: number;
  readonly tag: 'dk' | 'bt';
}

/** The eight faces of the notched board: the ring cut at both corners, the fills uncut (module comment). */
export function notchedFaces(
  band: NurbsSurface,
  sN: number,
  deck: FillIn,
  bottom: FillIn,
): SegFace[] {
  const sLo = Math.min(deck.sT, bottom.sT);
  const sHi = Math.max(deck.sT, bottom.sT);
  if (!(sHi - sLo > 1e-9)) throw new Error('notchedFaces: the two corners coincide (use brepOf)');
  const [noseP, rest] = splitSurface(band, 'u', sN);
  const [mid, r2] = splitSurface(rest, 'u', sLo);
  const [strip, tailP] = splitSurface(r2, 'u', sHi);
  const nose = joinMirror(noseP, 'start');
  const tail = joinMirror(tailP, 'end');
  const w = (s: number, sT: number): number => (s - sT) / (2 * (1 - sT));
  const faces: SegFace[] = [
    {
      name: 'rail +',
      surface: mid,
      sides: wholeSides(mid, { v0: 'dk +a', v1: 'bt +a', u0: 'nose +', u1: 'cut1 +' }),
    },
    {
      name: 'rail -',
      surface: mirrored(mid),
      sides: wholeSides(mid, { v0: 'dk -a', v1: 'bt -a', u0: 'nose -', u1: 'cut1 -' }),
    },
    {
      name: 'strip +',
      surface: strip,
      sides: wholeSides(strip, { v0: 'dk +b', v1: 'bt +b', u0: 'cut1 +', u1: 'cut2 +' }),
    },
    {
      name: 'strip -',
      surface: mirrored(strip),
      sides: wholeSides(strip, { v0: 'dk -b', v1: 'bt -b', u0: 'cut1 -', u1: 'cut2 -' }),
    },
    {
      name: 'nose',
      surface: nose,
      sides: wholeSides(nose, { v0: 'dk nose', v1: 'bt nose', u0: 'nose -', u1: 'nose +' }),
    },
    {
      name: 'tail',
      surface: tail,
      sides: wholeSides(tail, { v0: 'dk tail', v1: 'bt tail', u0: 'cut2 +', u1: 'cut2 -' }),
    },
  ];
  for (const F of [deck, bottom]) {
    const t = F.tag;
    const S = F.surface;
    const long = F.sT === sHi;
    const [uN, uT] = [S.u.domain[0], S.u.domain[1]];
    const foot = (v: 0 | 1, sg: '+' | '-'): readonly Seg[] =>
      long
        ? [
            { seam: `${t} ${sg}a`, from: [uN, v], to: [sLo, v] },
            { seam: `${t} ${sg}b`, from: [sLo, v], to: [sHi, v] },
          ]
        : [{ seam: `${t} ${sg}a`, from: [uN, v], to: [uT, v] }];
    const wB = w(sHi, F.sT);
    const tailSide: readonly Seg[] = long
      ? [{ seam: `${t} tail`, from: [uT, 0], to: [uT, 1] }]
      : [
          { seam: `${t} +b`, from: [uT, 0], to: [uT, wB] },
          { seam: `${t} tail`, from: [uT, wB], to: [uT, 1 - wB] },
          { seam: `${t} -b`, from: [uT, 1 - wB], to: [uT, 1] },
        ];
    faces.push({
      name: t === 'dk' ? 'deck' : 'bottom',
      surface: S,
      sides: {
        v0: foot(0, '+'),
        v1: foot(1, '-'),
        u1: tailSide,
        u0: [{ seam: `${t} nose`, from: [uN, 0], to: [uN, 1] }],
      },
    });
  }
  return faces;
}
