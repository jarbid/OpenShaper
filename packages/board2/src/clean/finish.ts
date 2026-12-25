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
import { ringFaces } from './faces';
import type { Stretch, StretchKind } from './faces';
import { fillFolds, ringFold } from './folds';
import type { Heights } from './heights';
import { seamSamples } from './seam';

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
  /** Where, board cm (the plus side). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The deck or the bottom on the ring: its surface, its corners' s on the ring, and the ring's v at its edge. */
export interface PanelOnRing extends Pick<Heights, 'which' | 'surface' | 'sN' | 'sT' | 'vFoot'> {
  /** What is the right side's own on a board whose two sides differ: the corners' s on its own ring. */
  readonly right?: Pick<Heights, 'sN' | 'sT'> & {
    /** Where the stringer lies on the nose's edge and on the tail's, from the left corner's 0 to the right one's 1. */
    readonly stringer: readonly [nose: number, tail: number];
  };
}

/** The rail ring and the two panels on it. The ring's s runs nose to tail on the plus side, its v from 1 to 3. */
export interface RingAndPanels {
  readonly ring: {
    readonly band: NurbsSurface;
    /** The ring without its hard edges: what the panels join smoothly. Absent where it has none. */
    readonly smooth?: NurbsSurface;
  };
  readonly deck: PanelOnRing;
  readonly bottom: PanelOnRing;
}

/** What is drawn of a board, whichever route built it. It may not be checked yet: a drag's steps are not. */
export interface DrawnSurface {
  readonly parts: RingAndPanels;
  readonly stretches: readonly Stretch[];
  readonly faces: readonly CleanFace[];
  /**
   * Where the board starts and ends, cm: its surface runs over x in [start, length]. A tip's rounding stops
   * short of the corner the shaper drew at x = 0, so a sharp swallow starts a little way in.
   */
  readonly start: number;
  readonly length: number;
  /** Places round the half outline (the ring's s), 0 and 1 among them, close enough to follow its turning. */
  readonly outline: ArrayLike<number>;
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

/** The panels' worst angle to the ring along both feet. */
function readSeams({ ring, deck, bottom }: RingAndPanels): SeamReading {
  let worst: SeamReading = { degrees: 0, x: 0, y: 0, z: 0 };
  for (const F of [deck, bottom])
    for (const { degrees, x, y, z } of seamSamples(ring.smooth ?? ring.band, F))
      if (degrees > worst.degrees) worst = { degrees, x, y, z };
  return worst;
}

/** Whether a panel's `Su x Sv` points up (1) or down (-1). */
function upOf({ surface }: PanelOnRing): 1 | -1 {
  const [u, w] = midOf(surface);
  return normalAlong(surface, u, w, [0, 0, 1]) > 0 ? 1 : -1;
}

/** The panels and the pieces of the rail ring as the shaper's faces, and which way each points. */
export function facesOf(
  { ring, deck, bottom }: RingAndPanels,
  stretches: readonly Stretch[],
): CleanFace[] {
  const faces: CleanFace[] = [deck, bottom].map((F) => ({
    name: F.which,
    kind: F.which,
    surface: F.surface,
    outward: upOf(F) === (F.which === 'deck' ? 1 : -1),
  }));
  const [us, vs] = [0.5, 2];
  const plusOut = normalAlong(ring.band, us, vs, [0, 1, 0]) > 0;
  for (const f of ringFaces(ring.band, stretches))
    faces.push({
      name: f.name,
      kind: KIND[f.kind],
      surface: f.surface,
      // a mirror turns the normal over, and the minus faces are mirrors
      outward: f.name.endsWith(' -') ? !plusOut : plusOut,
    });
  return faces;
}

/** Control points of all the faces. */
export const controlsOf = (faces: readonly CleanFace[]): number =>
  faces.reduce((n, f) => n + f.surface.u.count * f.surface.v.count, 0);

const place = (x: number): string => `${x.toFixed(1)} cm from the tail`;

/** `parts` checked for folds, and their joins read; `halfLength` is the half outline's length, cm. */
export function checkParts(parts: RingAndPanels, halfLength: number, stage: Stage): Checked {
  const { ring, deck, bottom } = parts;
  const placeAt = (s: number): string => {
    const at = new Float64Array(3);
    surfaceEvalInto(ring.band, s, 2, 0, at, 0, createScratch({ maxDegree: 3, maxDerivs: 0 }));
    return place(at[0]!);
  };
  const folded = (what: string, s: number): Checked => ({
    ok: false,
    message: `The ${what} folds over itself ${placeAt(s)}. A corner radius or a rail width there is too small for the outline.`,
  });
  let cornerFlips = 0;
  for (const F of [deck, bottom]) {
    const r = stage('fold check', () => fillFolds(F.surface, F.sN, F.sT, halfLength, upOf(F)));
    cornerFlips += r.cornerFlips;
    if (r.folds > 0) return folded(F.which, r.at);
  }
  const railFold = stage('fold check', () => ringFold(ring.band));
  if (!Number.isNaN(railFold)) return folded('rail', railFold);
  return { ok: true, seam: stage('seam check', () => readSeams(parts)), cornerFlips };
}
