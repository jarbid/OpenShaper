// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The last steps of every build: the rail ring and the two panels named as the shaper's faces ({@link facesOf}) and
 * checked ({@link checkParts}).
 *
 * Both read only the surfaces, so any route that makes a ring and two panels on it ends here, and the mesh
 * (mesh.ts), the sections (section.ts) and the measures (measure.ts) read what it gives ({@link BoardSurface}).
 */
import { createScratch, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { mirrored } from './chain';
import { ringFaces } from './faces';
import type { NamedFace, Stretch, StretchKind } from './faces';
import { fillFolds, ringFold } from './folds';
import type { Heights } from './heights';
import { joinSamples, seamSamples } from './seam';
import type { Join } from './seam';

/** What a face is to a shaper. A tail edge is a wall that runs across the stringer. */
export type CleanFaceKind = 'deck' | 'bottom' | 'rail' | 'tailEdge' | 'corner' | 'nose';

export interface CleanFace {
  readonly name: string;
  readonly kind: CleanFaceKind;
  readonly surface: NurbsSurface;
  /** Whether `Su x Sv` points out of the board (else it points in). */
  readonly outward: boolean;
}

/** The largest tangent angle between a panel and the rail ring, away from the panels' four corners. Not a hard edge's own. */
export interface SeamReading {
  readonly degrees: number;
  /** Where, board cm. On equal sides, on the left. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The deck or the bottom on the ring: its surface, its corners' s on the ring, and the ring's v at its edge. */
export interface PanelOnRing extends Pick<Heights, 'which' | 'surface' | 'sN' | 'sT' | 'vFoot'> {
  /** What is the right side's own on a board whose two sides differ: the corners' s on its own ring. */
  readonly right?: Pick<Heights, 'sN' | 'sT'> & {
    /**
     * Where the two sides' rails meet on the nose's edge and on the tail's, from the left corner's 0 to the right one's 1.
     * It is on the stringer if they cross it squarely, and beside it if they do so at a slant.
     */
    readonly stringer: readonly [nose: number, tail: number];
  };
}

/** A half of the rail ring: its s runs nose to tail, its v from 1 to 3, and its y outward, whichever side it is. */
export interface HalfOfRing {
  readonly band: NurbsSurface;
  /** The same without its hard edges: what the panels join smoothly. Absent where it has none. */
  readonly smooth?: NurbsSurface;
  /**
   * The rail over the channels that run off the board, nose to tail. Each has the ring's s and v, and takes its place
   * between its own two s.
   */
  readonly over?: readonly NamedFace[];
}

/**
 * A strip of a bottom with channels in it. Its u runs from the front of the set (0) to its other end (1), and its v from
 * its outer side (0) to its inner one (1).
 */
export interface ChannelStrip extends NamedFace {
  /** Its two sides' w on the bottom in front, */
  readonly front: readonly [outer: number, inner: number];
  /** and at its other end: s on the ring, or w on the bottom behind the set. */
  readonly end: readonly [outer: number, inner: number];
}

/** The bottom of a board with channels, whose two sides are the same. */
export interface ChannelledBottom {
  /** What is left of the bottom in front of the set, and behind it if the set ends before the tail. */
  readonly front: PanelOnRing;
  readonly back: PanelOnRing | null;
  /** From the one over the stringer to the one beside the rail. On the right side are the mirrors of all but the first. */
  readonly strips: readonly ChannelStrip[];
  /** The edges of the channels on the left from above, each a straight line from its end at the tail to its front. */
  readonly lips: readonly (readonly [x: number, y: number, frontX: number, frontY: number])[];
  /** The last strip lies along the ring from the front of the set as far as this s. */
  readonly corner: number;
  /** Where all of these, the ring and the rail over the channels meet each other smoothly. */
  readonly joins: readonly Join[];
}

/** The rail ring and the two panels on it. */
export interface RingAndPanels {
  /** The left half. On equal sides the right one is its mirror. */
  readonly ring: HalfOfRing;
  /** The right half where it differs, and how long its outline is, as a share of the left's. */
  readonly right?: HalfOfRing & { readonly length: number };
  readonly deck: PanelOnRing;
  /** The whole bottom without its channels. */
  readonly bottom: PanelOnRing;
  /** Its channels, if it has any. */
  readonly channels?: ChannelledBottom;
}

/** What is drawn of a board, whichever route built it. It may not be checked yet: a drag's steps are not. */
export interface DrawnSurface {
  readonly parts: RingAndPanels;
  /** The left outline's. */
  readonly stretches: readonly Stretch[];
  readonly faces: readonly CleanFace[];
  /**
   * Where the board starts and ends, cm: its surface runs over x in [start, length]. A tip's rounding stops
   * short of the corner the shaper drew at x = 0, so a sharp swallow starts a little way in.
   */
  readonly start: number;
  readonly length: number;
  /** Places round the left half outline (the ring's s), 0 and 1 among them, close enough to follow its turning. */
  readonly outline: ArrayLike<number>;
  /** The right outline's own, where it differs. */
  readonly right?: Pick<DrawnSurface, 'stretches' | 'outline'>;
}

/** What is read of a built and checked board: sections, measures and files are made from nothing less. */
export interface BoardSurface extends DrawnSurface {
  /** The rocker line's height at x, cm. */
  readonly rocker: (x: number) => number;
  readonly report: BuildReport;
}

export interface BuildReport {
  readonly seam: SeamReading;
  /** Normal flips at the panels' corners, reported and not judged (folds.ts). */
  readonly cornerFlips: number;
  /** Control points of all the faces. */
  readonly controls: number;
  /** Time by part of the build, ms. */
  readonly ms: Readonly<Record<string, number>>;
}

/** Runs a part of the build under a name, so that a caller can time it. */
export type Stage = <T>(name: string, f: () => T) => T;

export type Checked =
  | ({ readonly ok: true } & Pick<BuildReport, 'seam' | 'cornerFlips'>)
  | { readonly ok: false; readonly message: string };

const KIND: Record<StretchKind, CleanFaceKind> = {
  nose: 'nose',
  rail: 'rail',
  corner: 'corner',
  wall: 'tailEdge',
  crotch: 'corner',
};

/** The side of the surface `Su x Sv` points to at (u, v), read along `dir`. */
function normalAlong(S: NurbsSurface, u: number, v: number, dir: readonly number[]): number {
  const d = new Float64Array(9);
  surfaceEvalInto(S, u, v, 1, d, 0, createScratch({ maxDegree: 3, maxDerivs: 1 }));
  return (
    (d[4]! * d[8]! - d[5]! * d[7]!) * dir[0]! +
    (d[5]! * d[6]! - d[3]! * d[8]!) * dir[1]! +
    (d[3]! * d[7]! - d[4]! * d[6]!) * dir[2]!
  );
}

const midOf = (S: NurbsSurface): [number, number] => [
  0.5 * (S.u.domain[0] + S.u.domain[1]),
  0.25 * S.v.domain[0] + 0.75 * S.v.domain[1],
];

/** The panels' worst angle to the ring along both feet, and that of the channels' parts to all they join smoothly. */
function readSeams({ ring, right, deck, bottom, channels }: RingAndPanels): SeamReading {
  const samples = (right ? [ring, right] : [ring]).flatMap((half) =>
    [deck, bottom].flatMap((F) => seamSamples(half.smooth ?? half.band, F, half === right)),
  );
  let worst: SeamReading = { degrees: 0, x: 0, y: 0, z: 0 };
  for (const { degrees, x, y, z } of [...samples, ...(channels?.joins.flatMap(joinSamples) ?? [])])
    if (degrees > worst.degrees) worst = { degrees, x, y, z };
  return worst;
}

/** Whether a panel's `Su x Sv` points up (1) or down (-1). */
function upOf({ surface }: PanelOnRing): 1 | -1 {
  const [u, w] = midOf(surface);
  return normalAlong(surface, u, w, [0, 0, 1]) > 0 ? 1 : -1;
}

/** A face of the left side and its mirror on the right. */
const pair = (
  kind: CleanFaceKind,
  { name, surface }: NamedFace,
  outward: boolean,
): readonly CleanFace[] => [
  { name: `${name} +`, kind, surface, outward },
  { name: `${name} -`, kind, surface: mirrored(surface), outward: !outward },
];

/**
 * The panels and the pieces of the rail ring as the shaper's faces, and which way each points. `stretches`: the left
 * outline's, and the right one's where it differs.
 */
export function facesOf(
  { ring, right, deck, bottom, channels }: RingAndPanels,
  stretches: readonly Stretch[],
  other: readonly Stretch[] = stretches,
): CleanFace[] {
  const panels = [deck, channels?.front ?? bottom, ...(channels?.back ? [channels.back] : [])];
  const faces: CleanFace[] = panels.map((F) => ({
    name: F === channels?.back ? 'bottom behind the channels' : F.which,
    kind: F.which,
    surface: F.surface,
    outward: upOf(F) === (F.which === 'deck' ? 1 : -1),
  }));
  // the strips' u and v go round as the bottom's do
  const under = faces[1]!.outward;
  const [middle, ...beside] = channels?.strips ?? [];
  if (middle)
    faces.push({ name: middle.name, kind: 'bottom', surface: middle.surface, outward: under });
  faces.push(...beside.flatMap((strip) => pair('bottom', strip, under)));
  const [us, vs] = [0.5, 2];
  const plusOut = normalAlong(ring.band, us, vs, [0, 1, 0]) > 0;
  const halves = right && { ...right, stretches: other };
  for (const f of ringFaces(ring.band, stretches, halves, ring.over))
    faces.push({
      name: f.name,
      kind: KIND[f.kind],
      surface: f.surface,
      // each half has its y outward, so the right one's faces are mirrors, which turns the normal over
      outward: f.name.endsWith(' -') ? !plusOut : plusOut,
    });
  faces.push(...(ring.over ?? []).flatMap((piece) => pair('rail', piece, plusOut)));
  return faces;
}

/** Control points of all the faces. */
export const controlsOf = (faces: readonly CleanFace[]): number =>
  faces.reduce((n, f) => n + f.surface.u.count * f.surface.v.count, 0);

const place = (x: number): string => `${x.toFixed(1)} cm from the tail`;

/** The place of a surface at (u, v), board cm. */
function pointOf(S: NurbsSurface, u: number, v: number): Float64Array {
  const at = new Float64Array(3);
  surfaceEvalInto(S, u, v, 0, at, 0, createScratch({ maxDegree: 3, maxDerivs: 0 }));
  return at;
}

/** Past this many times as wide on one side of the stringer as on the other, a panel's rows turn back on the way across. */
const LOPSIDED = 3;

/** `parts` checked for folds, and their joins read; `halfLength` is the left half outline's length, cm. */
export function checkParts(parts: RingAndPanels, halfLength: number, stage: Stage): Checked {
  const { ring, right, deck, bottom, channels } = parts;
  const folded = (what: string, x: number): Checked => ({
    ok: false,
    message: `The ${what} folds over itself ${place(x)}. A corner radius or a rail width there is too small for the outline.`,
  });
  const length = right ? 0.5 * (1 + right.length) * halfLength : halfLength;
  let cornerFlips = 0;
  for (const F of [deck, bottom]) {
    const r = stage('fold check', () => fillFolds(F.surface, F.sN, F.sT, length, upOf(F)));
    cornerFlips += r.cornerFlips;
    if (r.folds === 0) continue;
    const x = pointOf(ring.band, r.at, 2)[0]!;
    const [left, other] = [pointOf(F.surface, r.at, 0)[1]!, -pointOf(F.surface, r.at, 1)[1]!];
    if (Math.max(left, other) <= LOPSIDED * Math.min(left, other)) return folded(F.which, x);
    const [wide, narrow] = left > other ? ['left', 'right'] : ['right', 'left'];
    return {
      ok: false,
      message: `The ${wide} side is more than three times as wide as the ${narrow} ${place(x)}. Bring the two nearer to each other there.`,
    };
  }
  for (const half of right ? [ring, right] : [ring]) {
    const s = stage('fold check', () => ringFold(half.band));
    if (Number.isNaN(s)) continue;
    const which = right ? (half === right ? 'right rail' : 'left rail') : 'rail';
    return folded(which, pointOf(half.band, s, 2)[0]!);
  }
  for (const [i, { surface }] of (channels?.strips ?? []).entries()) {
    // only the last one has a corner on the rail's edge
    const last = i === channels!.strips.length - 1;
    const long = last ? (channels!.corner - channels!.front.sT) * halfLength : Infinity;
    const r = stage('fold check', () => fillFolds(surface, 0, 1, long, upOf(bottom)));
    cornerFlips += r.cornerFlips;
    if (r.folds > 0) return folded('bottom beside the channels', pointOf(surface, r.at, 0)[0]!);
  }
  for (const { surface } of ring.over ?? []) {
    const s = stage('fold check', () => ringFold(surface));
    if (!Number.isNaN(s)) return folded('rail over a channel', pointOf(surface, s, 2)[0]!);
  }
  return { ok: true, seam: stage('seam check', () => readSeams(parts)), cornerFlips };
}
