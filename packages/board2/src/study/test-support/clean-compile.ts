// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the study's whole compile (the device ring, then the deck and the bottom fill: what
 * clean-hash.measure.test.ts builds), composed from the exported pieces of `runRing` so that it takes a
 * board OBJECT (an edited board) and the knobs a scaling study turns, and so that every stage can be
 * timed from outside (`stage`). docs/design/compile-perf.md says why it exists.
 *
 * Two routes to the same bits:
 * - `compileOf`: the default route, as `runRing` + `heightsOf` run it (`probeFrom` as it is, reports and
 *   the native net's columns included).
 * - `compileOf(..., { construction: true })`: only what the ring and the fills read. `probeFrom` also
 *   fits every law once more by itself (the adaptive "own" fits that only its reports use), reads the
 *   held-out error of every curve, and solves the native net's columns, which the ring never reads
 *   (it needs the columns' normals). This route fits what drives K and what the surface is built from,
 *   and sets the normals by the same rule. Nothing here is a new fit or a new basis: every call is
 *   the one `probeFrom` makes. The test proves the two routes' control arrays are bit-identical.
 */
import { createHash } from 'node:crypto';
import { curveLength } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { constructionOf, noStage } from '../../clean/build';
import type { Construction, Stage } from '../../clean/build';
import type { RailsBoard } from '../../trim/board';
import { probeFrom } from './clean-assemble';
import type { ProbeOptions, ProbeSource } from './clean-assemble';
import {
  featureWidthRule,
  halfLoopOf,
  RING_LINES,
  RING_SKIRT,
  ringLayout,
  ringOf,
  skirtPanel,
} from './clean-ends';
import type { HalfLoop, Ring } from './clean-ends';
import { DEVICE } from './clean-gates';
import { lawGradient } from './clean-gates-authored';
import { heightsOf } from './clean-heights';
import type { Heights, HeightsOptions } from './clean-heights';
import { nativeSource, RING_RAIL, sectionOf } from './clean-native';
import type { Section } from './clean-native';

export { constructionOf, noStage };
export type { Construction, Stage };

/** The knobs: the ones the scaling study turns, all at the study's defaults when omitted. */
export interface CompileOptions {
  /** The dense outline's spacing (cm, default 0.05). */
  readonly spacing?: number;
  /** The authored samples' arc spacing where the plan is straight (cm, default 0.1). */
  readonly step?: number;
  /** Which curves' knots make K (default 'rail': the outline's, the band's and the tuck's). */
  readonly k?: ProbeOptions['k'];
  /** The fewest fit entries in a knot span (default 2). */
  readonly minData?: number;
  /** The fills' corner refinement (default the study's; 'off' for none). */
  readonly refine?: HeightsOptions['refine'];
  /** Skip what the ring and the fills do not read (module comment). */
  readonly construction?: boolean;
  /**
   * Build on this knot vector instead of the own fits' (a frozen-K rebuild, clean-frozen.ts): the own
   * fits that only decide K are skipped. Implies the construction route.
   */
  readonly frozenK?: Construction['K'];
  readonly stage?: Stage;
}

export interface Compiled {
  readonly board: RailsBoard;
  readonly half: HalfLoop;
  readonly src: ProbeSource;
  readonly pb: Construction;
  readonly ring: Ring;
  readonly sec: Section;
  readonly halfLength: number;
  readonly deck: Heights;
  readonly bottom: Heights;
}

/** The study's compile of `board` (module comment). */
export function compileOf(board: RailsBoard, o: CompileOptions = {}): Compiled {
  const st = o.stage ?? noStage;
  const { gs, railTs, tuckTs } = RING_LINES;
  const half = st('half loop', () => halfLoopOf(board, o.spacing ?? 0.05, RING_RAIL));
  const panelAt = skirtPanel(RING_SKIRT);
  const src = st('authored samples', () =>
    nativeSource(board, {
      gs,
      railTs,
      tuckTs,
      ...(o.spacing !== undefined ? { spacing: o.spacing } : {}),
      ...(o.step !== undefined ? { step: o.step } : {}),
      panelAt,
      widthRule: featureWidthRule(half, RING_RAIL),
    }),
  );
  const k = o.k ?? 'rail';
  const minData = o.minData ?? 2;
  const pb: Construction =
    o.construction === true || o.frozenK !== undefined
      ? st('construction', () =>
          constructionOf(
            src,
            {
              gs,
              railTs,
              tuckTs,
              k,
              minData,
              panelAt,
              ...(o.frozenK !== undefined ? { frozenK: o.frozenK } : {}),
            },
            st,
          ),
        )
      : st('fits and native net', () =>
          probeFrom(src, {
            board: 'edited',
            gs,
            railTs,
            tuckTs,
            contours: 'lines',
            k,
            minData,
            panelAt,
            contourEnds: 'flat',
          }),
        );
  const ring = st('ring', () =>
    ringOf(
      pb.builder,
      ringLayout(gs, railTs, tuckTs),
      undefined,
      undefined,
      undefined,
      DEVICE.footTie,
      DEVICE.footTangent,
    ),
  );
  const sec = st('authored section', () => sectionOf(board, 0, Math.max(...half.dense.x)));
  const halfLength = curveLength(pb.O).value;
  const fill = (which: 'deck' | 'bottom'): Heights =>
    st(`${which} fill`, () => {
      const height = (x: number, y: number): number => sec.height(which, x, y);
      return heightsOf(ring.band, pb.O, {
        which,
        gs,
        height,
        halfLength,
        across: lawGradient(height),
        ...(o.refine !== undefined ? { refine: o.refine } : {}),
      });
    });
  return {
    board,
    half,
    src,
    pb,
    ring,
    sec,
    halfLength,
    deck: fill('deck'),
    bottom: fill('bottom'),
  };
}

const sha = (a: ArrayLike<number>): string =>
  createHash('sha256').update(Float64Array.from(a)).digest('hex');

/** The sha256 of the control array and of the knot vectors of a surface (clean-hash.measure.test.ts's fingerprint). */
export const hashOf = (S: NurbsSurface): { cw: string; knots: string; size: string } => ({
  cw: sha(S.cw),
  knots: sha([...S.u.knots, ...S.v.knots]),
  size: `${S.u.count} x ${S.v.count}`,
});

/** The fingerprints of a compile's three surfaces: the ring band, the deck fill, the bottom fill. */
export const hashesOf = (
  c: Compiled,
): Record<'ring' | 'deck' | 'bottom', ReturnType<typeof hashOf>> => ({
  ring: hashOf(c.ring.band),
  deck: hashOf(c.deck.surface),
  bottom: hashOf(c.bottom.surface),
});
