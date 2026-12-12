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
import type { NurbsCurve, NurbsSurface } from '@openshaper/geom';
import type { RailsBoard } from '../../trim/board';
import { probeFrom } from './clean-assemble';
import type { ProbeBase, ProbeOptions, ProbeSource } from './clean-assemble';
import { CLEAN_BUDGET } from './clean-budget';
import {
  cubicKnots,
  fitEntries,
  fitLaw,
  fitOutline,
  interiorOf,
  LAW_NAMES,
  tolOf,
  unionKnots,
} from './clean-curves';
import type { LawName } from './clean-curves';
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
import { acrossOf, builderOf, controlsOf } from './clean-net';
import type { Builder, Design } from './clean-net';

/** A stage observer: runs `f` and may time it. */
export type Stage = <T>(name: string, f: () => T) => T;

export const noStage: Stage = (_name, f) => f();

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

/** What the ring and the fills read of a `probeFrom` run. */
export interface Construction {
  readonly K: ProbeBase['K'];
  readonly O: NurbsCurve<2>;
  readonly laws: Readonly<Record<LawName, NurbsCurve<1>>>;
  readonly design: Design;
  readonly builder: Builder;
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

/** The inward normal of column `i` (clean-net's rule 1, which only `buildColumns` runs): into `b.normals`. */
function setNormals(b: Builder): void {
  const O = b.design.O;
  const n = b.design.K.count;
  for (let i = 0; i < n; i++) {
    let nx: number;
    let ny: number;
    if (i <= 1) [nx, ny] = [-1, 0];
    else if (i >= n - 2) [nx, ny] = [1, 0];
    else {
      const dx = O[2 * (i + 1)]! - O[2 * (i - 1)]!;
      const dy = O[2 * (i + 1) + 1]! - O[2 * (i - 1) + 1]!;
      const l = Math.hypot(dx, dy);
      [nx, ny] = [-dy / l, dx / l];
    }
    b.normals[2 * i] = nx;
    b.normals[2 * i + 1] = ny;
  }
}

/**
 * What `probeFrom` builds for the ring and the fills, and nothing else (the module comment). The
 * order, the arguments and the knot rule are `probeFrom`'s for `contours: 'lines'`, `contourEnds: 'flat'`, no grow.
 */
export function constructionOf(
  src: ProbeSource,
  o: {
    readonly gs: readonly number[];
    readonly railTs: readonly number[];
    readonly tuckTs: readonly number[];
    readonly k: NonNullable<ProbeOptions['k']>;
    readonly minData: number;
    readonly panelAt: NonNullable<ProbeOptions['panelAt']>;
    readonly frozenK?: Construction['K'];
  },
  stage: Stage = noStage,
): Construction {
  const { today, dense } = src;
  const { fit } = fitEntries(today);
  const frozen = o.frozenK;
  const Oown =
    frozen === undefined ? stage('own outline fit', () => fitOutline(dense, null)) : null;
  const own = new Map<LawName, NurbsCurve<1>>();
  const drivers: LawName[] =
    frozen !== undefined
      ? []
      : o.k === 'all'
        ? [...LAW_NAMES]
        : o.k === 'rail'
          ? ['band', 'tuck']
          : [];
  for (const name of drivers)
    own.set(
      name,
      stage(`own fit ${name}`, () => fitLaw(today.laws[name], today, fit, null, tolOf(name))),
    );
  const lists: number[][] =
    Oown === null ? [] : [interiorOf(Oown), ...drivers.map((n) => interiorOf(own.get(n)!))];
  const fitParams = fit.map((e) => today.s[e]!);
  const K = frozen ?? cubicKnots(unionKnots(lists, fitParams, o.minData));
  const laws = stage(
    'laws on K',
    () =>
      Object.fromEntries(
        LAW_NAMES.map((name) => [name, fitLaw(today.laws[name], today, fit, K, tolOf(name))]),
      ) as Record<LawName, NurbsCurve<1>>,
  );
  const lines = stage('contour laws on K', () => ({
    dropD: today.dropD.map((v) => fitLaw(v, today, fit, K, CLEAN_BUDGET.curveFit, 'flat')),
    riseB: today.riseB.map((v) => fitLaw(v, today, fit, K, CLEAN_BUDGET.curveFit, 'flat')),
  }));
  const O = stage('outline on K', () => fitOutline(dense, K));
  const design: Design = {
    K,
    O: controlsOf(O),
    laws: Object.fromEntries(LAW_NAMES.map((n) => [n, controlsOf(laws[n])])) as Record<
      LawName,
      Float64Array
    >,
    gs: o.gs,
    contours: {
      kind: 'lines',
      dropD: lines.dropD.map(controlsOf),
      riseB: lines.riseB.map(controlsOf),
    },
    railTs: o.railTs,
    tuckTs: o.tuckTs,
    panelAt: o.panelAt,
  };
  const [b0, b1, b2, b3, b4] = src.breaks as [number, number, number, number, number];
  const c2 = b1 + 1 * (b2 - b1);
  const c3 = c2 + 1 * 1 * (b3 - b2);
  const across = stage('across solver', () =>
    acrossOf([b0, b1, c2, c3, c3 + (b4 - b3)], o.gs, o.railTs, o.tuckTs, 1),
  );
  const builder = builderOf(design, across);
  stage('normals', () => setNormals(builder));
  return { K, O, laws, design, builder };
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
