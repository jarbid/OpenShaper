// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board as its clean surface: one untrimmed surface per element (deck, bottom, rails, tail edge, corner
 * fillets, nose fillet), the checks every build gets, and the reason when a board cannot be built.
 *
 * A build is refused, never patched up: a folded surface or a shape this engine does not make yet comes
 * back as a reason in the shaper's words, and the caller keeps the last good surface.
 */
import { createScratch, curveLength, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import type { RailsBoard } from '../trim/board';
import { CLEAN_BUDGET } from './budget';
import { compileClean } from './build';
import type { CleanParts, CompileCleanOptions } from './build';
import { fillFolds, foldGrid, foldScan } from './folds';
import type { Heights } from './heights';
import { ringFaces, stretchesOf } from './ring';
import type { Stretch, StretchKind } from './ring';

/** What a face is to a shaper. A tail edge is a wall that runs across the stringer. */
export type CleanFaceKind = 'deck' | 'bottom' | 'rail' | 'tailEdge' | 'corner' | 'nose';

export interface CleanFace {
  readonly name: string;
  readonly kind: CleanFaceKind;
  readonly surface: NurbsSurface;
  /** Whether `Su x Sv` points out of the board (else it points in). */
  readonly outward: boolean;
}

/** The largest tangent angle between a panel and the rail ring, away from the panels' four corners. */
export interface SeamReading {
  readonly degrees: number;
  /** Where, board cm (the plus side). */
  readonly x: number;
  readonly y: number;
}

export interface CleanReport {
  readonly seam: SeamReading;
  /** Normal flips at the panels' corners, reported and not judged (folds.ts). */
  readonly cornerFlips: number;
  /** Control points of all the faces. */
  readonly controls: number;
  /** Time per stage, ms. */
  readonly ms: Readonly<Record<string, number>>;
}

export interface CleanSurface {
  readonly board: RailsBoard;
  readonly parts: CleanParts;
  readonly stretches: readonly Stretch[];
  readonly faces: readonly CleanFace[];
  /** The board's length, cm: its surface runs over x in [0, length]. */
  readonly length: number;
  readonly report: CleanReport;
}

/** Why a board has no clean surface. */
export type CleanRefusal =
  | 'asymmetric'
  | 'own-right-rails'
  | 'bottom-features'
  | 'notched-tail'
  | 'rail-edge-angles'
  | 'folded'
  | 'failed';

export type CleanResult =
  | { readonly ok: true; readonly value: CleanSurface }
  | { readonly ok: false; readonly code: CleanRefusal; readonly message: string };

const refuse = (code: CleanRefusal, message: string): CleanResult => ({ ok: false, code, message });

/** What the board itself says this engine does not make yet. */
function unsupported(board: RailsBoard): CleanResult | null {
  if (board.symmetry !== 'mirror')
    return refuse('asymmetric', 'The new engine does not build asymmetric boards yet.');
  if (board.rails.minus !== undefined)
    return refuse(
      'own-right-rails',
      'The new engine does not build a right rail of its own yet. Use one rail for both sides.',
    );
  if (board.features.some((f) => f.enabled))
    return refuse(
      'bottom-features',
      'The new engine does not build bottom features (concave, vee, channels) yet.',
    );
  if (board.rails.plus.some((k) => k.rail.deckEdge !== 0 || k.rail.bottomEdge !== 0))
    return refuse(
      'rail-edge-angles',
      'The new engine does not build a rail with a deck or bottom edge angle yet.',
    );
  return null;
}

/** The notch's own stretches: a crotch, or a wall that does not cross the stringer. */
const notched = (stretches: readonly Stretch[]): boolean =>
  stretches.some((s) => s.kind === 'crotch' || (s.kind === 'wall' && s.s1 < 1));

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

/** Where the ring's s lands on a fill's edge: (u, w) on the plus side (w <= 1/2). */
export function footOf(F: Pick<Heights, 'sN' | 'sT'>, s: number): readonly [number, number] {
  if (s < F.sN) return [F.sN, (1 - s / F.sN) / 2];
  if (s > F.sT) return [F.sT, (s - F.sT) / (2 * (1 - F.sT))];
  return [s, 0];
}

/** Samples per span of the ring's knots at which a seam's angle is read: between the collocation points as well as on them. */
const SEAM_SAMPLES = 8;

/** The panels' angle to the ring along both feet, outside `cornerZone` of the panels' corners. */
function readSeams(p: CleanParts): SeamReading {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const a = new Float64Array(9);
  const b = new Float64Array(9);
  const normal = (d: Float64Array): [number, number, number] => {
    const n: [number, number, number] = [
      d[4]! * d[8]! - d[5]! * d[7]!,
      d[5]! * d[6]! - d[3]! * d[8]!,
      d[3]! * d[7]! - d[4]! * d[6]!,
    ];
    const l = Math.hypot(...n);
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  const knots = [...new Set(p.ring.band.u.knots)];
  let worst: SeamReading = { degrees: 0, x: 0, y: 0 };
  for (const F of [p.deck, p.bottom]) {
    const corners = [F.sN, F.sT].map((s) => {
      surfaceEvalInto(p.ring.band, s, F.vFoot, 0, a, 0, sc);
      return [a[0]!, a[1]!] as const;
    });
    for (let k = 0; k + 1 < knots.length; k++) {
      for (let q = 0; q < SEAM_SAMPLES; q++) {
        const s = knots[k]! + ((knots[k + 1]! - knots[k]!) * (q + 0.5)) / SEAM_SAMPLES;
        surfaceEvalInto(p.ring.band, s, F.vFoot, 1, a, 0, sc);
        const [x, y] = [a[0]!, a[1]!];
        if (corners.some((c) => Math.hypot(x - c[0], y - c[1]) < CLEAN_BUDGET.cornerZone)) continue;
        surfaceEvalInto(F.surface, ...footOf(F, s), 1, b, 0, sc);
        const n = normal(a);
        const m = normal(b);
        const cross = Math.hypot(
          n[1] * m[2] - n[2] * m[1],
          n[2] * m[0] - n[0] * m[2],
          n[0] * m[1] - n[1] * m[0],
        );
        // the two surfaces' parameters may run in opposite senses, so the angle is between the planes
        const degrees = (Math.asin(Math.min(1, cross)) * 180) / Math.PI;
        if (degrees > worst.degrees) worst = { degrees, x, y };
      }
    }
  }
  return worst;
}

const place = (x: number): string => `${x.toFixed(1)} cm from the tail`;

/** Builds and checks `board`'s clean surface (module comment). Never throws. */
export function buildClean(
  board: RailsBoard,
  o: Pick<CompileCleanOptions, 'spacing' | 'step'> = {},
): CleanResult {
  const no = unsupported(board);
  if (no !== null) return no;
  const ms: Record<string, number> = {};
  const stage = <T>(name: string, f: () => T): T => {
    const t = performance.now();
    const v = f();
    ms[name] = (ms[name] ?? 0) + performance.now() - t;
    return v;
  };
  try {
    // the plan map of a notched tail is not built here yet: say so before the work, from the outline alone
    let stretches: Stretch[] = [];
    const parts = compileClean(board, {
      ...o,
      stage,
      onOutline: (half) => {
        stretches = stretchesOf(half);
        return !notched(stretches);
      },
    });
    if (parts === null)
      return refuse(
        'notched-tail',
        'The new engine does not build fish and swallow tails in the editor yet.',
      );
    const { ring, deck, bottom } = parts;
    const halfLength = curveLength(parts.pb.O).value;
    const placeAt = (s: number): string => {
      const at = new Float64Array(3);
      surfaceEvalInto(ring.band, s, 2, 0, at, 0, createScratch({ maxDegree: 3, maxDerivs: 0 }));
      return place(at[0]!);
    };
    const signs = new Map<Heights, -1 | 1>();
    let cornerFlips = 0;
    for (const F of [deck, bottom]) {
      const [u, w] = midOf(F.surface);
      const sign = normalAlong(F.surface, u, w, [0, 0, 1]) > 0 ? 1 : -1;
      signs.set(F, sign);
      const r = stage('fold check', () => fillFolds(F.surface, F.sN, F.sT, halfLength, sign));
      cornerFlips += r.cornerFlips;
      if (r.folds > 0)
        return refuse(
          'folded',
          `The ${F.which} folds over itself ${placeAt(r.at)}. A corner radius or a rail width there is too small for the outline.`,
        );
    }
    const [rail] = stage('fold check', () =>
      foldScan(ring.band, [{ name: 'ring', v0: 1, v1: 3, planSign: 0 }], foldGrid()),
    );
    if (rail!.flips > 0)
      return refuse(
        'folded',
        `The rail folds over itself ${placeAt(rail!.runs[0]![0])}. A corner radius or a rail width there is too small for the outline.`,
      );
    const seam = stage('seam check', () => readSeams(parts));
    const faces: CleanFace[] = [deck, bottom].map((F) => ({
      name: F.which,
      kind: F.which,
      surface: F.surface,
      outward: signs.get(F)! === (F.which === 'deck' ? 1 : -1),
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
    return {
      ok: true,
      value: {
        board,
        parts,
        stretches,
        faces,
        length: Math.max(...parts.half.dense.x),
        report: {
          seam,
          cornerFlips,
          controls: faces.reduce((n, f) => n + f.surface.u.count * f.surface.v.count, 0),
          ms,
        },
      },
    };
  } catch (err) {
    return refuse(
      'failed',
      `The new engine could not build this shape: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
