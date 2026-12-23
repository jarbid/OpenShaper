// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * From a stored board to its surface (docs/design/core-design.md, sections 3 and 4): the rail ring and the two
 * panels, each a smooth surface through the exact shape the stored curves describe, and then the hard edges on the
 * ring. Nothing is fitted, and nothing of the engines before it is read.
 *
 * The first build of a board chooses the surface's knots. Given those knots again, a changed board is only
 * solved: that is what a drag does, and it is the same surface to the last bit where nothing changed.
 */
import type { NurbsSurface } from '@openshaper/geom';
import { finish } from '../clean/finish';
import type { BoardSurface, PanelOnRing, RingAndPanels, SeamReading, Stage } from '../clean/finish';
import { alongBoard, readerOf } from './curve';
import { edgeRuns, hardAt, ringWithEdges } from './edges';
import type { EdgedRing, EdgeRuns } from './edges';
import { heightsOf } from './heights';
import type { HeightAt, PanelName } from './heights';
import type { CurvesKnots } from './knots';
import { jointsOf, shareAt } from './knots';
import { lineWidthOf } from './line-width';
import { planOf, stretchesOf } from './outline';
import type { Plan } from './outline';
import { choosePanel, panelOn } from './panel';
import { placeOf, Refused } from './refuse';
import type { CurvesRefusal } from './refuse';
import { chooseRing, kept, ringOn } from './ring';
import type { SectionAt } from './ring';
import { limitOf, roomAt, samplesOf } from './room';
import type { OutlineSamples } from './room';
import { railOf, sectionsOf } from './section';
import type { CurvesBoard } from './types';
import { checkBoard } from './validate';

export interface CurvesReport {
  readonly seam: SeamReading;
  /** Normal flips at the panels' corners, reported and not judged (clean/folds.ts). */
  readonly cornerFlips: number;
  /** Control points of all the faces. */
  readonly controls: number;
  /**
   * The most each surface is off the exact shape between its knots, cm; of the hard edges also the most their angle
   * is off, degrees. `null` where the knots were given: then it is not measured.
   */
  readonly miss:
    | (Readonly<Record<'ring' | PanelName, number>> & {
        readonly edges: { readonly cm: number; readonly degrees: number };
      })
    | null;
  /** Time by part of the build, ms. */
  readonly ms: Readonly<Record<string, number>>;
}

export interface CurvesSurface extends BoardSurface {
  readonly board: CurvesBoard;
  readonly knots: CurvesKnots;
  readonly report: CurvesReport;
}

export type CurvesResult =
  | { readonly ok: true; readonly value: CurvesSurface }
  | {
      readonly ok: false;
      readonly code: CurvesRefusal;
      readonly message: string;
      /** Where, cm from the tail. */
      readonly at?: number;
    };

/** The exact shape a stored board describes, read at any place. */
export interface Shape {
  readonly plan: Plan;
  readonly samples: OutlineSamples;
  readonly section: SectionAt;
  readonly heights: Readonly<Record<PanelName, HeightAt>>;
  readonly edges: EdgeRuns;
}

export function shapeOf(board: CurvesBoard, stage: Stage = (_, f) => f()): Shape {
  const plan = stage('outline', () => planOf(board.outline, board.length));
  const samples = stage('room', () => samplesOf(plan));
  const room = stage('room', () => limitOf(samples, roomAt(samples)));
  const heights = stage('outline', () => heightsOf(board, lineWidthOf(plan.rails)));
  const edges = edgeRuns(board.edges, board.length);
  const section = kept(
    sectionsOf({
      plan,
      room,
      heights,
      rail: railOf(board.rail, board.length),
      hard: {
        deck: (x) => hardAt(edges.deck, x),
        bottom: (x) => hardAt(edges.bottom, x),
      },
    }),
  );
  return { plan, samples, section, heights, edges };
}

type Built = Pick<CurvesSurface, 'parts' | 'knots'> & Pick<CurvesReport, 'miss'>;

/** The ring as the panels meet it, and with its hard edges if it has any. */
const ringPart = (smooth: NurbsSurface, { band }: EdgedRing): RingAndPanels['ring'] =>
  band === smooth ? { band } : { band, smooth };

function chosen(shape: Shape, stage: Stage): Built {
  const { plan, section, heights } = shape;
  const ring = stage('ring', () => chooseRing(plan, section));
  const deck = stage('deck', () => choosePanel(ring, 'deck', heights.deck, plan));
  const bottom = stage('bottom', () => choosePanel(ring, 'bottom', heights.bottom, plan));
  const edges = stage('edges', () => ringWithEdges(ring.band, shape.edges, shape));
  return {
    parts: { ring: ringPart(ring.band, edges), deck: deck.panel, bottom: bottom.panel },
    knots: {
      segments: plan.segments.length,
      ring: ring.knots,
      deck: deck.knots,
      bottom: bottom.knots,
      edges: edges.knots,
    },
    miss: { ring: ring.miss, deck: deck.miss, bottom: bottom.miss, edges: edges.miss! },
  };
}

function solved(shape: Shape, knots: CurvesKnots, stage: Stage): Built {
  const { plan, section, heights } = shape;
  const joints = jointsOf(plan);
  const shares = (places: readonly number[]): number[] => places.map((c) => shareAt(joints, c));
  const smooth = stage('ring', () => ringOn(shares(knots.ring), section));
  const panel = (which: PanelName): PanelOnRing =>
    stage(which, () =>
      panelOn(smooth, which, heights[which], plan.length, {
        along: shares(knots[which].along),
        across: knots[which].across,
      }),
    );
  const [deck, bottom] = [panel('deck'), panel('bottom')];
  const edges = stage('edges', () => ringWithEdges(smooth, shape.edges, shape, knots.edges));
  return {
    parts: { ring: ringPart(smooth, edges), deck, bottom },
    knots: { ...knots, edges: edges.knots },
    miss: null,
  };
}

/** Refuses a board whose deck and bottom meet away from the stringer: read at the deck's own controls. */
function checkThickness({ surface }: PanelOnRing, heights: Shape['heights']): void {
  const [nu, nw] = [surface.u.count, surface.v.count];
  const [top, foot] = [new Float64Array(3), new Float64Array(3)];
  for (let i = 0; i < nu; i++)
    for (let j = 0; j <= (nw - 1) / 2; j++) {
      const o = 4 * (i * nw + j);
      const [x, y] = [surface.cw[o]!, surface.cw[o + 1]!];
      heights.deck(x, y, top);
      heights.bottom(x, y, foot);
      if (!(top[0]! > foot[0]!))
        throw new Refused(
          'heights',
          `The deck meets the bottom ${placeOf(x)}, ${y.toFixed(1)} cm out from the stringer. Make the board thicker there.`,
          x,
        );
    }
}

/**
 * The surface of a stored board, or why it has none. `held`: the knots of an earlier build of nearly the same
 * board, kept if its outline has as many segments; then only the surface's values are worked out.
 */
export function buildCurves(board: CurvesBoard, held?: CurvesKnots): CurvesResult {
  const ms: Record<string, number> = {};
  const stage: Stage = (name, f) => {
    const t = performance.now();
    const v = f();
    ms[name] = (ms[name] ?? 0) + performance.now() - t;
    return v;
  };
  try {
    stage('checks', () => checkBoard(board));
    const shape = shapeOf(board, stage);
    const { plan, samples } = shape;
    const { parts, knots, miss } =
      held?.segments === plan.segments.length ? solved(shape, held, stage) : chosen(shape, stage);
    stage('checks', () => checkThickness(parts.deck, shape.heights));
    const stretches = stretchesOf(plan);
    const done = finish(parts, stretches, plan.length, stage);
    if (!done.ok) return { ok: false, code: 'folded', message: done.message };
    const { faces, seam, cornerFlips, controls } = done;
    const rocker = readerOf(alongBoard(board.rocker, board.length));
    const z = new Float64Array(3);
    return {
      ok: true,
      value: {
        board,
        knots,
        parts,
        stretches,
        faces,
        start: Math.min(...samples.x),
        length: Math.max(...samples.x),
        outline: [...new Set(samples.l)].map((l) => l / plan.length),
        rocker: (x) => {
          rocker(x, z);
          return z[0]!;
        },
        report: { seam, cornerFlips, controls, miss, ms },
      },
    };
  } catch (err) {
    if (err instanceof Refused)
      return {
        ok: false,
        code: err.code,
        message: err.message,
        ...(err.at === undefined ? {} : { at: err.at }),
      };
    return {
      ok: false,
      code: 'failed',
      message: `The new engine could not build this shape: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
