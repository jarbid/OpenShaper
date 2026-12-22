// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The clean surface of a board, built from what the shaper typed and nothing else: the outline and its
 * corner radii, the rocker, the deck line, the stations and the rail settings (docs/design/live-engine-plan.md).
 *
 * 1. The outline loop's plus half ({@link halfLoopOf}) and the authored numbers along it (`nativeSource`).
 * 2. The design curves on one shared knot vector ({@link constructionOf}).
 * 3. The ring: rails, corner fillets, tail edge and nose fillet as one cubic strip round the outline (`ringOf`).
 * 4. The deck and the bottom: one untrimmed surface each, on the ring's own foot curves (`heightsOf`,
 *    `panelsOn`; with corners of their own, `panelCorners`).
 *
 * Continuity: C2 along the ring in its own parameter and G2 across the apex; the deck and the bottom meet
 * the ring exactly in position and in tangent plane at the collocation points (the angle between them is
 * read, not assumed: `CLEAN_BUDGET.g1Degrees`). This file reads no part of the previous engine
 * (`clean-guard.test.ts`).
 */
import { curveLength } from '@openshaper/geom';
import type { ClampedBasis, NurbsCurve } from '@openshaper/geom';
import type { RailsBoard } from '../trim/board';
import { CLEAN_BUDGET, GUARD } from './budget';
import {
  cubicKnots,
  fitEntries,
  fitLaw,
  fitOutline,
  interiorOf,
  LAW_NAMES,
  tolOf,
  unionKnots,
} from './curves';
import type { LawName } from './curves';
import { FILL_EASE } from './fills';
import type { FillWhich } from './fills';
import { heightsOf } from './heights';
import type { Heights, HeightsOptions } from './heights';
import { acrossOf, builderOf, controlsOf } from './net';
import type { Builder, Design, PanelAt } from './net';
import {
  featureWidthRule,
  halfLoopOf,
  RING_LINES,
  RING_SKIRT,
  ringLayout,
  ringOf,
  skirtPanel,
  stretchesOf,
} from './ring';
import type { HalfLoop, Ring } from './ring';
import { isNotched, notchBlend } from './notch';
import { panelCorners } from './corners';
import { panelsOn } from './panels';
import { nativeSource, OUTLINE_SPACING, RING_RAIL, sectionOf } from './source';
import type { ProbeSource, Section } from './source';

/** A stage observer: runs `f` and may time it. */
export type Stage = <T>(name: string, f: () => T) => T;

export const noStage: Stage = (_name, f) => f();

/** Whose own knots make `K`: the outline's, and with `'rail'` the band's and the tuck's, with `'all'` every law's. */
export type KnotDrivers = 'outline' | 'rail' | 'all';

/** What the ring and the fills read. */
export interface Construction {
  readonly K: ClampedBasis;
  readonly O: NurbsCurve<2>;
  readonly laws: Readonly<Record<LawName, NurbsCurve<1>>>;
  readonly design: Design;
  readonly builder: Builder;
}

/** The inward normal of column `i` (net.ts's rule 1): into `b.normals`. */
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
 * The design curves on one shared knot vector `K`, and the net's builder with its normals. `K` is the
 * union of the outline's own knots and those of the driving laws (`k`), each fitted once by itself to its
 * tolerance; every curve is then fitted on `K`.
 */
export function constructionOf(
  src: ProbeSource,
  o: {
    readonly gs: readonly number[];
    readonly railTs: readonly number[];
    readonly tuckTs: readonly number[];
    readonly k: KnotDrivers;
    readonly minData: number;
    readonly panelAt: PanelAt;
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

/** How the ring's feet meet the panels: the tangent held to the authored conics' ends, the curvature free to step. */
export const RING_FEET = { footTie: 'g1', footTangent: true } as const;

/** The fewest fit samples in a span of `K`. */
export const MIN_DATA = 2;

/** An authored panel's gradient at the stringer (x, 0+): h_x central, h_y one-sided with a Richardson step. */
export const lawGradient =
  (H: (x: number, y: number) => number) =>
  (x: number): readonly [number, number] => {
    const e = GUARD.gradientStep;
    const d = (h: number): number => (H(x, h) - H(x, 0)) / h;
    return [(H(x + e, 0) - H(x - e, 0)) / (2 * e), 2 * d(e / 2) - d(e)];
  };

export interface CompileCleanOptions {
  /** The dense outline's spacing (cm, default `OUTLINE_SPACING`). */
  readonly spacing?: number;
  /** The authored samples' arc spacing where the plan is straight (cm, default `NATIVE_STEP`). */
  readonly step?: number;
  readonly stage?: Stage;
}

/** The surface's parts: the ring (plus half) and the two fills. */
export interface CleanParts {
  readonly half: HalfLoop;
  readonly section: Section;
  readonly pb: Construction;
  readonly ring: Ring;
  readonly deck: Heights;
  readonly bottom: Heights;
}

/** The ring's v at each panel's foot. */
const FOOT: Record<FillWhich, number> = { deck: 1, bottom: 3 };

/** Builds `board`'s surface (module comment). Throws with the reason on a board it cannot build. */
export function compileClean(board: RailsBoard, o: CompileCleanOptions = {}): CleanParts {
  const st = o.stage ?? noStage;
  const spacing = o.spacing ?? OUTLINE_SPACING;
  const { gs, railTs, tuckTs } = RING_LINES;
  const half = st('outline', () => halfLoopOf(board, spacing, RING_RAIL));
  const panelAt = skirtPanel(RING_SKIRT);
  const src = st('authored samples', () =>
    nativeSource(board, {
      gs,
      railTs,
      tuckTs,
      spacing,
      ...(o.step !== undefined ? { step: o.step } : {}),
      dense: half.dense,
      panelAt,
      widthRule: featureWidthRule(half, RING_RAIL),
    }),
  );
  const pb = st('design curves', () =>
    constructionOf(src, { gs, railTs, tuckTs, k: 'rail', minData: MIN_DATA, panelAt }),
  );
  const ring = st('ring', () =>
    ringOf(
      pb.builder,
      ringLayout(gs, railTs, tuckTs),
      undefined,
      undefined,
      undefined,
      RING_FEET.footTie,
      RING_FEET.footTangent,
    ),
  );
  const section = sectionOf(board, 0, Math.max(...half.dense.x));
  const halfLength = curveLength(pb.O).value;
  const notched = isNotched(stretchesOf(half));
  const optionsOf = (which: FillWhich): HeightsOptions => {
    const height = (x: number, y: number): number => section.height(which, x, y);
    const vFoot = FOOT[which];
    const corners = panelCorners(ring.band, vFoot);
    return {
      which,
      gs,
      height,
      halfLength,
      across: lawGradient(height),
      corners,
      ease: FILL_EASE,
      audit: false,
      ...(notched ? { tailBlend: notchBlend(ring.band, vFoot, corners[1]) } : {}),
    };
  };
  const { band, deck, bottom } = st('panels', () => {
    const o = { deck: optionsOf('deck'), bottom: optionsOf('bottom') };
    return panelsOn(ring.band, [o.deck.corners!, o.bottom.corners!], halfLength, (which, b) =>
      heightsOf(b, pb.O, o[which]),
    );
  });
  return { half, section, pb, ring: { ...ring, band }, deck, bottom };
}
