// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board as its clean surface: one untrimmed surface per element (deck, bottom, rails, tail edge, corner
 * fillets, nose fillet), the checks every build gets, and the reason when a board cannot be built.
 *
 * A build is refused, never patched up: a folded surface or a shape this engine does not make yet comes
 * back as a reason in the shaper's words, and the caller keeps the last good surface.
 */
import { curveLength } from '@openshaper/geom';
import { RAIL_LIMITS } from '../defaults';
import type { RailsBoard } from '../trim/board';
import { compileClean } from './build';
import type { CleanParts, CompileCleanOptions } from './build';
import { finish } from './finish';
import type { BoardSurface, SeamReading } from './finish';
import { stretchesOf } from './ring';

export type { CleanFace, CleanFaceKind, SeamReading } from './finish';

export interface CleanReport {
  readonly seam: SeamReading;
  /** Normal flips at the panels' corners, reported and not judged (folds.ts). */
  readonly cornerFlips: number;
  /** Control points of all the faces. */
  readonly controls: number;
  /** Time per stage, ms. */
  readonly ms: Readonly<Record<string, number>>;
}

export interface CleanSurface extends BoardSurface {
  readonly board: RailsBoard;
  readonly parts: CleanParts;
  readonly report: CleanReport;
}

/** Why a board has no clean surface. */
export type CleanRefusal =
  | 'asymmetric'
  | 'own-right-rails'
  | 'bottom-features'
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

/**
 * The board with every rail key's numbers held to the ranges a rail is defined on (`RAIL_LIMITS`: a number
 * outside its range is the range's end). An imported board can hold a tuck or an apex of 0. The keys are held,
 * not the laws between them, so the laws stay as smooth as they are drawn. The same object if none is outside.
 */
function withinRanges(board: RailsBoard): RailsBoard {
  let moved = false;
  const plus = board.rails.plus.map((k) => {
    const rail = { ...k.rail };
    for (const name of Object.keys(RAIL_LIMITS) as (keyof typeof RAIL_LIMITS)[]) {
      const [lo, hi] = RAIL_LIMITS[name];
      rail[name] = Math.min(hi, Math.max(lo, rail[name]));
      moved ||= rail[name] !== k.rail[name];
    }
    return { ...k, rail };
  });
  return moved ? { ...board, rails: { ...board.rails, plus } } : board;
}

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
    const parts = compileClean(withinRanges(board), { ...o, stage });
    const stretches = stretchesOf(parts.half);
    const { dense } = parts.half;
    const done = finish(parts, stretches, curveLength(parts.pb.O).value, stage);
    if (!done.ok) return refuse('folded', done.message);
    const { faces, seam, cornerFlips, controls } = done;
    return {
      ok: true,
      value: {
        board,
        parts,
        stretches,
        faces,
        start: Math.min(...dense.x),
        length: Math.max(...dense.x),
        outline: dense.s,
        rocker: parts.section.rocker,
        report: { seam, cornerFlips, controls, ms },
      },
    };
  } catch (err) {
    return refuse(
      'failed',
      `The new engine could not build this shape: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
