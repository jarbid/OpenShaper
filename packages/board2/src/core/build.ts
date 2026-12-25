// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * From a stored board to its surface (docs/design/core-design.md, sections 3 and 4): the rail ring and the two
 * panels, each a smooth surface through the exact shape the stored curves describe, and then the hard edges on the
 * ring. Nothing is fitted, and nothing of the engines before it is read.
 *
 * The first build of a board chooses the surface's knots. Given those knots again, a changed board is only
 * solved, and it is the same surface to the last bit where nothing changed. That is what a drag does at each of its
 * steps ({@link draftCurves}), which leaves the checks out as well: they are for the board that is let go of.
 */
import type { ClampedBasis, NurbsSurface } from '@openshaper/geom';
import { CURVES, CURVES_LAYOUT } from '../clean/budget';
import { checkParts, controlsOf, facesOf } from '../clean/finish';
import type {
  BoardSurface,
  BuildReport,
  DrawnSurface,
  PanelOnRing,
  RingAndPanels,
  Stage,
} from '../clean/finish';
import { channelsOf } from './channels';
import type { Channels } from './channels';
import { alongBoard, breaksOf, readerOf } from './curve';
import { edgeRuns, hardAt, ringWithEdges } from './edges';
import type { EdgedRing, EdgeRuns } from './edges';
import { foamOf } from './foam';
import type { Thinnest } from './foam';
import { heightsOf } from './heights';
import type { HeightAt, PanelName } from './heights';
import type { CurvesKnots } from './knots';
import { jointsOf, shareAt } from './knots';
import { lineWidthOf } from './line-width';
import type { LineWidth } from './line-width';
import { cutOf, fitsIn, gradeOn, notchOn } from './notch';
import type { Cut, Fit, Notch } from './notch';
import { planOf, planPoint, stretchesOf } from './outline';
import type { Plan } from './outline';
import { choosePanel, panelOn } from './panel';
import { Refused } from './refuse';
import type { CurvesRefusal } from './refuse';
import { chooseRing, ringOn } from './ring';
import type { SectionAt } from './ring';
import { limitOf, roomAt, samplesOf } from './room';
import type { OutlineSamples } from './room';
import { ACROSS, railOf, sectionsOf } from './section';
import type { RailAsked, RailPlace } from './section';
import { differs } from './sides';
import type { CurvesBoard } from './types';
import { checkBoard } from './validate';

export interface CurvesReport extends BuildReport {
  /** The least foam that the contours of the bottom leave. `null` where they take none. */
  readonly foam: Thinnest | null;
  /**
   * The most each surface is off the exact shape between its knots, cm; of the hard edges also the most their angle
   * is off, degrees. `null` where the knots were given: then it is not measured.
   */
  readonly miss:
    | (Readonly<Record<'ring' | PanelName, number>> & {
        readonly edges: { readonly cm: number; readonly degrees: number };
      })
    | null;
}

/** A board's surface worked out and not checked: what a step of a drag draws. */
export interface CurvesDraft extends DrawnSurface {
  readonly board: CurvesBoard;
  readonly knots: CurvesKnots;
  /** The exact shape it goes through. */
  readonly shape: Shape;
}

export interface CurvesSurface extends CurvesDraft, BoardSurface {
  readonly report: CurvesReport;
}

/** A board's surface, or why it has none. */
export type CurvesResult<T = CurvesSurface> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly code: CurvesRefusal;
      readonly message: string;
      /** Where, cm from the tail. */
      readonly at?: number;
    };

/** The exact shape a stored board describes, read at any place. */
export interface Shape extends Footprint {
  /** The places of the outline read so far. */
  readonly places: ReadonlyMap<number, RailPlace>;
  readonly section: SectionAt;
  /** The deck and the bottom, the bottom without its channels. */
  readonly heights: Readonly<Record<PanelName, HeightAt>>;
  readonly channels: Channels | null;
  readonly edges: EdgeRuns;
  readonly notch: Notch | null;
}

/** What follows from the outline and the length alone, which most drags leave as they are. */
interface Footprint {
  readonly plan: Plan;
  readonly samples: OutlineSamples;
  readonly width: LineWidth;
  /** The cut into the tail and what has room on it, if it has an edge of its own. */
  readonly cut: (Cut & { readonly fits: readonly Fit[] }) | null;
  /** Reads the outline at the share s of its length. */
  readonly place: (s: number) => RailPlace;
}

/** Reads `f` at each place once. `before`: what it gave earlier, of which only what is asked for again is kept. */
function once<T>(
  f: (s: number) => T,
  before?: ReadonlyMap<number, T>,
): { readonly at: (s: number) => T; readonly all: ReadonlyMap<number, T> } {
  const all = new Map<number, T>();
  const at = (s: number): T => {
    let v = all.get(s);
    if (v === undefined) {
      v = before?.get(s) ?? f(s);
      all.set(s, v);
    }
    return v;
  };
  return { at, all };
}

const untimed: Stage = (_, f) => f();

/** Whether two parts of boards are the same, number by number: a board that went to a worker is a copy. */
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function footprintOf(board: CurvesBoard, stage: Stage): Footprint {
  const plan = stage('outline', () => planOf(board.outline, board.length));
  const width = stage('outline', () => lineWidthOf(plan.rails));
  const samples = stage('room', () => samplesOf(plan));
  const cut = board.notch ? cutOf(plan, samples) : null;
  const room = stage('room', () =>
    limitOf(samples, roomAt(samples), cut ? gradeOn(cut) : undefined),
  );
  const place = (s: number): RailPlace => {
    const p = planPoint();
    plan.at(s * plan.length, p);
    return { ...p, room: room(s * plan.length) };
  };
  return {
    plan,
    samples,
    width,
    cut: cut && { ...cut, fits: fitsIn(cut, samples, room) },
    place,
  };
}

/** `last`: an earlier board and its shape. What follows from the outline is taken from it if that is the same. */
export function shapeOf(
  board: CurvesBoard,
  last?: Pick<CurvesDraft, 'board' | 'shape'>,
  stage: Stage = untimed,
): Shape {
  const before =
    last &&
    last.board.length === board.length &&
    !last.board.notch === !board.notch &&
    same(last.board.outline, board.outline)
      ? last.shape
      : undefined;
  const { plan, samples, width, cut, place } = before ?? footprintOf(board, stage);
  const places = once(place, before?.places);
  const heights = stage('outline', () => heightsOf(board, width));
  const channels = channelsOf(board, width);
  const edges = edgeRuns(board.edges, board.length);
  const rail = railOf(board.rail, board.length);
  const notch = board.notch && cut ? notchOn(board.notch, cut, cut.fits, plan) : null;
  const asked = (s: number, x: number): RailAsked => {
    const there = {
      ...rail(x),
      share: CURVES.room.share,
      hard: { deck: hardAt(edges.deck, x), bottom: hardAt(edges.bottom, x) },
    };
    return notch ? notch.on(s, there) : there;
  };
  const section = once(sectionsOf({ place: places.at, heights, rail: asked })).at;
  return {
    plan,
    samples,
    width,
    cut,
    place,
    places: places.all,
    section,
    heights,
    channels,
    edges,
    notch,
  };
}

type Built = Pick<CurvesDraft, 'parts' | 'knots'> & Pick<CurvesReport, 'miss'>;

/** The ring as the panels meet it, and with its hard edges if it has any. */
const ringPart = (smooth: NurbsSurface, { band }: EdgedRing): RingAndPanels['ring'] =>
  band === smooth ? { band } : { band, smooth };

function chosen(shape: Shape, stage: Stage): Built {
  const { plan, section, heights, notch } = shape;
  const ring = stage('ring', () => chooseRing(plan, section, notch !== null));
  const deck = stage('deck', () => choosePanel(ring, 'deck', heights.deck, plan));
  const bottom = stage('bottom', () => choosePanel(ring, 'bottom', heights.bottom, plan));
  const edges = stage('edges', () => ringWithEdges(ring.band, shape.edges, shape));
  return {
    parts: { ring: ringPart(ring.band, edges), deck: deck.panel, bottom: bottom.panel },
    knots: {
      segments: plan.segments.length,
      notch: shape.notch !== null,
      ring: ring.knots,
      deck: deck.knots,
      bottom: bottom.knots,
      edges: edges.knots,
    },
    miss: { ring: ring.miss, deck: deck.miss, bottom: bottom.miss, edges: edges.miss! },
  };
}

/** The stored curves that the rail and each panel are made from, besides the outline. */
const CURVES_OF: Record<'rail' | PanelName, (b: CurvesBoard) => readonly unknown[]> = {
  // the deck falls by shares of the thickness
  deck: (b) => [b.rocker, b.deck, b.deckLines],
  bottom: (b) => [b.rocker, b.bottomLines, b.contours],
  rail: (b) => [b.rail, b.notch],
};

/** Whether two rings have the same controls on a panel's edge and in the row beside it: all of a ring that it reads. */
function sameEdge(a: NurbsSurface, b: NurbsSurface, which: PanelName): boolean {
  const nv = ACROSS.count;
  const j = which === 'deck' ? 0 : nv - 2;
  for (let i = 0; i < a.u.count; i++)
    for (let o = 4 * (i * nv + j); o < 4 * (i * nv + j + 2); o++)
      if (a.cw[o] !== b.cw[o]) return false;
  return true;
}

/** `last`: an earlier draft on the same knots, whose parts are taken over where all they are made from is the same. */
function solved(
  board: CurvesBoard,
  shape: Shape,
  knots: CurvesKnots,
  last: CurvesDraft | undefined,
  stage: Stage,
): Built {
  const { plan, section, heights } = shape;
  const before = last?.shape.plan === plan ? last : undefined;
  const still = (of: keyof typeof CURVES_OF): boolean =>
    before !== undefined && same(CURVES_OF[of](before.board), CURVES_OF[of](board));
  const unmoved = { deck: still('deck'), bottom: still('bottom') };
  const was = before?.parts.ring.smooth ?? before?.parts.ring.band;
  const joints = jointsOf(plan);
  const shares = (places: readonly number[]): number[] => places.map((c) => shareAt(joints, c));
  const smooth = stage('ring', () =>
    was && unmoved.deck && unmoved.bottom && still('rail')
      ? was
      : ringOn(shares(knots.ring), section),
  );
  const panel = (which: PanelName): PanelOnRing =>
    stage(which, () =>
      before && was && unmoved[which] && sameEdge(was, smooth, which)
        ? before.parts[which]
        : panelOn(smooth, which, heights[which], plan.length, {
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

/** Places round the ring that follow all its turning: between two of its knots it is one cubic. */
function placesOn(ring: NurbsSurface): number[] {
  const n = CURVES_LAYOUT.places;
  const knots = breaksOf(ring.u as ClampedBasis);
  return [
    ...knots
      .slice(0, -1)
      .flatMap((a, i) => Array.from({ length: n }, (_, k) => a + ((knots[i + 1]! - a) * k) / n)),
    1,
  ];
}

/** The surface of a board on `held` if its outline still has as many segments, else on knots of its own. */
function drafted(
  board: CurvesBoard,
  held: CurvesKnots | undefined,
  last: CurvesDraft | undefined,
  stage: Stage,
): { readonly draft: CurvesDraft } & Pick<CurvesReport, 'miss'> {
  stage('checks', () => checkBoard(board));
  if (differs(board)) throw new Refused('outline', 'Two different sides cannot be drawn yet.');
  const shape = shapeOf(board, last, stage);
  if (shape.channels) throw new Refused('contours', 'This version cannot build channels yet.');
  const { plan, samples } = shape;
  const { parts, knots, miss } =
    held?.segments === plan.segments.length && held.notch === (shape.notch !== null)
      ? solved(board, shape, held, last, stage)
      : chosen(shape, stage);
  const stretches = stretchesOf(plan);
  const draft = {
    board,
    knots,
    shape,
    parts,
    stretches,
    faces: stage('faces', () => facesOf(parts, stretches)),
    start: Math.min(...samples.x),
    length: Math.max(...samples.x),
    outline: placesOn(parts.ring.band),
  };
  return { draft, miss };
}

/** What `f` gives, or why it refused. */
function attempt<T>(f: () => T): CurvesResult<T> {
  try {
    return { ok: true, value: f() };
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

/**
 * One step of a drag: the surface of `board`, as drawn while it changes. It keeps what it can of `last`, the step
 * before. Nothing says that it does not fold: when the board is let go of, {@link buildCurves} makes it afresh.
 */
export function draftCurves(
  board: CurvesBoard,
  last?: CurvesDraft,
  stage: Stage = untimed,
): CurvesResult<CurvesDraft> {
  return attempt(() => drafted(board, last?.knots, last, stage).draft);
}

/**
 * The surface of a stored board, checked, or why it has none. `held`: the knots of an earlier build of nearly the
 * same board, kept if its outline has as many segments; then only the surface's values are worked out.
 */
export function buildCurves(board: CurvesBoard, held?: CurvesKnots): CurvesResult {
  const ms: Record<string, number> = {};
  const stage: Stage = (name, f) => {
    const t = performance.now();
    const v = f();
    ms[name] = (ms[name] ?? 0) + performance.now() - t;
    return v;
  };
  return attempt(() => {
    const { draft, miss } = drafted(board, held, undefined, stage);
    const { parts, shape, faces } = draft;
    const foam = stage('checks', () => foamOf(draft));
    const checked = checkParts(parts, shape.plan.length, stage);
    if (!checked.ok) throw new Refused('folded', checked.message);
    const { seam, cornerFlips } = checked;
    const rocker = readerOf(alongBoard(board.rocker, board.length));
    const z = new Float64Array(3);
    return {
      ...draft,
      rocker: (x) => {
        rocker(x, z);
        return z[0]!;
      },
      report: { seam, cornerFlips, controls: controlsOf(faces), foam, miss, ms },
    };
  });
}
