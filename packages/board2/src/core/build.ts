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
  HalfOfRing,
  PanelOnRing,
  RingAndPanels,
  Stage,
} from '../clean/finish';
import { channelParts } from './channel-parts';
import { channelsOf } from './channels';
import type { Channels } from './channels';
import { alongBoard, breaksOf, readerOf } from './curve';
import { edgeRuns, hardAt, ringsWithEdges } from './edges';
import type { EdgedRing, EdgeRuns } from './edges';
import { foamOf } from './foam';
import type { Thinnest } from './foam';
import { heightsOf } from './heights';
import type { HeightAt, PanelName } from './heights';
import type { ChannelKnots, CurvesKnots, SideKnots } from './knots';
import { jointsOf, shareAt } from './knots';
import { lineWidthOf, widthOfTwo } from './line-width';
import type { LineWidth } from './line-width';
import { cutOf, fitsIn, gradeOn, notchOn } from './notch';
import type { Cut, Fit, Notch } from './notch';
import { planOf, planPoint, plansOf, stretchesOf } from './outline';
import type { Plan } from './outline';
import { choosePanel, panelOn } from './panel';
import type { ChosenPanel } from './panel';
import { Refused } from './refuse';
import type { CurvesRefusal } from './refuse';
import { chooseRing, chooseRings, ringOn, ringsOn } from './ring';
import type { SectionAt } from './ring';
import { limitOf, limitsOf, roomAt, samplesOf } from './room';
import type { OutlineSamples } from './room';
import { ACROSS, railOf, sectionsOf } from './section';
import type { RailAsked, RailPlace } from './section';
import { differs, goingOver, seenFromRight, sharing, sideOf } from './sides';
import type { OwnRail } from './sides';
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
        readonly channels?: number;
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

/** The exact shape a stored board describes, read at any place: its left side's, whose mirror the right one is. */
export interface Shape extends SideShape {
  readonly width: LineWidth;
  /** The deck and the bottom, the bottom without its channels. */
  readonly heights: Readonly<Record<PanelName, HeightAt>>;
  /** The right side's own, with its y outward, where the two differ. */
  readonly right?: SideShape;
}

/** The outline and the rail of one side. */
export interface SideShape extends Footprint {
  /** The places of the outline read so far. */
  readonly places: ReadonlyMap<number, RailPlace>;
  readonly section: SectionAt;
  readonly channels: Channels | null;
  readonly edges: EdgeRuns;
  readonly notch: Notch | null;
}

/** What follows from the outline and the length alone, which most drags leave as they are. */
interface Footprint {
  readonly plan: Plan;
  readonly samples: OutlineSamples;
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

/** Of `sides`, the left and the right one where they differ, and the line width they share. */
function footprintsOf(
  sides: readonly CurvesBoard[],
  stage: Stage,
): { readonly prints: readonly Footprint[]; readonly width: LineWidth } {
  const [left, right] = sides;
  const { length } = left!;
  const plans = stage('outline', () =>
    right ? plansOf([left!.outline, right.outline], length) : [planOf(left!.outline, length)],
  );
  const width = stage('outline', () => {
    const [own, other] = plans.map((plan) => lineWidthOf(plan.rails));
    return other ? widthOfTwo(own!, other) : own!;
  });
  const all = stage('room', () => plans.map((plan) => samplesOf(plan)));
  const halves = plans.map((plan, i) => {
    const samples = all[i]!;
    const cut = sides[i]!.notch ? cutOf(plan, samples) : null;
    const room = stage('room', () => roomAt(samples, all[1 - i]));
    return { plan, samples, cut, room, grade: cut ? gradeOn(cut) : undefined };
  });
  const [own, other] = halves;
  const rooms = stage('room', () =>
    other ? limitsOf(own!, other) : [limitOf(own!.samples, own!.room, own!.grade)],
  );
  // a cut has one pair of widths, so on both sides they go by the room of both
  const fits = halves.flatMap(({ samples, cut }, i) =>
    cut ? fitsIn(cut, samples, rooms[i]!) : [],
  );
  const prints = halves.map(({ plan, samples, cut }, i): Footprint => {
    const room = rooms[i]!;
    const place = (s: number): RailPlace => {
      const p = planPoint();
      plan.at(s * plan.length, p);
      return { ...p, room: room(s * plan.length) };
    };
    return { plan, samples, cut: cut && { ...cut, fits }, place };
  });
  return { prints, width };
}

/** The outlines of a board's two sides, and whether its cut has an edge: what {@link footprintsOf} reads, but the length. */
const outlinesOf = ({ outline, right, notch }: CurvesBoard): unknown => [
  outline,
  right?.outline,
  !notch,
];

/** `last`: an earlier board and its shape. What follows from the outline is taken from it if that is the same. */
export function shapeOf(
  board: CurvesBoard,
  last?: Pick<CurvesDraft, 'board' | 'shape'>,
  stage: Stage = untimed,
): Shape {
  const { length } = board;
  const sides = differs(board) ? [sideOf(board, 'left'), sideOf(board, 'right')] : [board];
  const before =
    last &&
    last.board.length === length &&
    !last.shape.right === !sides[1] &&
    same(outlinesOf(last.board), outlinesOf(board))
      ? last.shape
      : undefined;
  const { prints, width } = before
    ? { prints: before.right ? [before, before.right] : [before], width: before.width }
    : footprintsOf(sides, stage);
  const heights = stage('outline', () => heightsOf(board, width));
  const own = sides.map((side, i) => {
    const { plan, samples, cut, place } = prints[i]!;
    const places = once(place, (i === 0 ? before : before?.right)?.places);
    const edges = edgeRuns(side.edges, length);
    const rail = railOf(side.rail, length);
    const notch = side.notch && cut ? notchOn(side.notch, cut, cut.fits, plan) : null;
    const asked = (s: number, x: number): RailAsked => {
      const there = {
        ...rail(x),
        share: CURVES.room.share,
        hard: { deck: hardAt(edges.deck, x), bottom: hardAt(edges.bottom, x) },
      };
      return notch ? notch.on(s, there) : there;
    };
    const channels = channelsOf(side, width);
    const print = { plan, samples, cut, place, places: places.all, channels, edges, notch };
    return { print, at: places.at, rail: { asked, length: plan.length } satisfies OwnRail };
  });
  const [left, right] = own;
  if (!right) {
    const section = once(sectionsOf({ place: left!.at, heights, rail: left!.rail.asked })).at;
    return { ...left!.print, section, width, heights };
  }
  const section = once(
    sectionsOf({ place: left!.at, heights, rail: goingOver(left!.rail, right.rail) }),
  ).at;
  const seen = { deck: seenFromRight(heights.deck), bottom: seenFromRight(heights.bottom) };
  const other = once(
    sectionsOf({ place: right.at, heights: seen, rail: goingOver(right.rail, left!.rail) }),
  ).at;
  return {
    ...left!.print,
    section,
    width,
    heights,
    right: { ...right.print, section: sharing(other, section) },
  };
}

type Built = Pick<CurvesDraft, 'parts' | 'knots'> & Pick<CurvesReport, 'miss'>;

/** The ring as the panels meet it, and with its hard edges if it has any. */
const ringPart = (smooth: NurbsSurface, { band }: EdgedRing): HalfOfRing =>
  band === smooth ? { band } : { band, smooth };

/** The halves of the ring with their hard edges: the left one, and the right one where the two sides differ. */
function ringParts(
  shape: Shape,
  smooth: readonly NurbsSurface[],
  edges: readonly EdgedRing[],
): Pick<RingAndPanels, 'ring' | 'right'> {
  const [ring, right] = smooth.map((band, i) => ringPart(band, edges[i]!));
  const length = shape.right && shape.right.plan.length / shape.plan.length;
  return { ring: ring!, ...(right && { right: { ...right, length: length! } }) };
}

const sidesOf = (shape: Shape): readonly SideShape[] =>
  shape.right ? [shape, shape.right] : [shape];

/** What the places among a side's knots stand for. */
const standingOn = ({ plan, notch }: SideShape): Pick<SideKnots, 'segments' | 'notch'> => ({
  segments: plan.segments.length,
  notch: notch !== null,
});

function chosen(shape: Shape, stage: Stage): Built {
  const { plan, heights, right } = shape;
  const asked = sidesOf(shape).map((side) => ({ ...side, notch: side.notch !== null }));
  const rings = stage('ring', () =>
    right ? chooseRings(asked[0]!, asked[1]!) : [chooseRing(plan, shape.section, asked[0]!.notch)],
  );
  const other = right && { band: rings[1]!.band, plan: right.plan };
  const panel = (which: PanelName): ChosenPanel =>
    stage(which, () => choosePanel(rings[0]!, which, heights[which], plan, other));
  const [deck, bottom] = [panel('deck'), panel('bottom')];
  const smooth = rings.map((ring) => ring.band);
  const edges = stage('edges', () =>
    ringsWithEdges(sidesOf(shape).map((side, i) => ({ ...side, smooth: smooth[i]! }))),
  );
  const [own, others] = sidesOf(shape).map((side, i) => ({
    ...standingOn(side),
    ring: rings[i]!.knots,
    edges: edges[i]!.knots,
  }));
  return {
    parts: { ...ringParts(shape, smooth, edges), deck: deck.panel, bottom: bottom.panel },
    knots: { ...own!, deck: deck.knots, bottom: bottom.knots, ...(others && { right: others }) },
    miss: {
      ring: Math.max(...rings.map((ring) => ring.miss)),
      deck: deck.miss,
      bottom: bottom.miss,
      edges: {
        cm: Math.max(...edges.map((q) => q.miss!.cm)),
        degrees: Math.max(...edges.map((q) => q.miss!.degrees)),
      },
    },
  };
}

/** The stored curves that the rail and each panel are made from, besides the outline. */
const CURVES_OF: Record<'rail' | PanelName, (b: CurvesBoard) => readonly unknown[]> = {
  // the deck falls by shares of the thickness
  deck: (b) => [b.rocker, b.deck, b.deckLines],
  // its channels are cut into it afterwards
  bottom: (b) => [b.rocker, b.bottomLines, b.contours?.filter((c) => c.kind !== 'channels')],
  rail: (b) => [b.rail, b.right?.rail, b.notch],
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

/** Whether a side's places mean on `side` what they did where they were chosen. */
const holds = (knots: SideKnots | undefined, side: SideShape | undefined): boolean =>
  knots?.segments === side?.plan.segments.length && knots?.notch === (side && side.notch !== null);

/**
 * `last`: an earlier draft on the same knots, whose parts are taken over where all they are made from is the same. The
 * channels come after it ({@link channelled}).
 */
function solved(
  board: CurvesBoard,
  shape: Shape,
  { channels: _, ...knots }: CurvesKnots,
  last: CurvesDraft | undefined,
  stage: Stage,
): Built {
  const { plan, section, heights, right } = shape;
  const before =
    last?.shape.plan === plan && last.shape.right?.plan === right?.plan ? last : undefined;
  const still = (of: keyof typeof CURVES_OF): boolean =>
    before !== undefined && same(CURVES_OF[of](before.board), CURVES_OF[of](board));
  const unmoved = { deck: still('deck'), bottom: still('bottom') };
  const was =
    before &&
    [before.parts.ring, before.parts.right].flatMap((q) => (q ? [q.smooth ?? q.band] : []));
  const shares = (places: readonly number[], side: SideShape): number[] => {
    const joints = jointsOf(side.plan);
    return places.map((c) => shareAt(joints, c));
  };
  const smooth = stage('ring', () => {
    if (was && unmoved.deck && unmoved.bottom && still('rail')) return was;
    const own = shares(knots.ring, shape);
    return right
      ? ringsOn([own, shares(knots.right!.ring, right)], shape, right)
      : [ringOn(own, section)];
  });
  const other = right && { band: smooth[1]!, length: right.plan.length };
  const panel = (which: PanelName): PanelOnRing =>
    stage(which, () =>
      before && was && unmoved[which] && was.every((q, i) => sameEdge(q, smooth[i]!, which))
        ? before.parts[which]
        : panelOn(
            smooth[0]!,
            which,
            heights[which],
            plan.length,
            { along: shares(knots[which].along, shape), across: knots[which].across },
            other,
          ),
    );
  const [deck, bottom] = [panel('deck'), panel('bottom')];
  const held = [knots.edges, ...(knots.right ? [knots.right.edges] : [])];
  const edges = stage('edges', () =>
    ringsWithEdges(
      sidesOf(shape).map((side, i) => ({ ...side, smooth: smooth[i]! })),
      held,
    ),
  );
  return {
    parts: { ...ringParts(shape, smooth, edges), deck, bottom },
    knots: {
      ...knots,
      edges: edges[0]!.knots,
      ...(knots.right && { right: { ...knots.right, edges: edges[1]!.knots } }),
    },
    miss: null,
  };
}

/** A surface with the channels of its board cut in, if it has any. `held`: their knots of an earlier build. */
function channelled(
  { plan, section, heights, channels, right }: Shape,
  { parts, knots, miss }: Built,
  held: ChannelKnots | undefined,
  stage: Stage,
): Built {
  // a board whose sides differ and that has channels is refused before its shape is read
  if (!channels || right) return { parts, knots, miss };
  const { ring, bottom } = parts;
  const { band, smooth = band } = ring;
  const uncut = {
    band,
    section,
    ring: smooth,
    bottom,
    height: heights.bottom,
    length: plan.length,
  };
  const set = stage('channels', () => channelParts(uncut, channels, held));
  return {
    parts: { ...parts, ring: { ...ring, over: set.over }, channels: set.bottom },
    knots: { ...knots, channels: set.knots },
    miss: miss && { ...miss, ...(set.miss !== null && { channels: set.miss }) },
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
  // said before anything is measured: the widths of the sets would otherwise be what is found wrong
  if (differs(board) && board.contours?.some((c) => c.kind === 'channels'))
    throw new Refused(
      'contours',
      'This version cannot build channels on a board whose two sides differ yet.',
    );
  const shape = shapeOf(board, last, stage);
  const { right } = shape;
  const uncut =
    held && holds(held, shape) && holds(held.right, right)
      ? solved(board, shape, held, last, stage)
      : chosen(shape, stage);
  const { parts, knots, miss } = channelled(shape, uncut, held?.channels, stage);
  const stretches = stretchesOf(shape.plan);
  const other = right && stretchesOf(right.plan);
  const ends = sidesOf(shape).map(({ samples }) => samples.x);
  const draft = {
    board,
    knots,
    shape,
    parts,
    stretches,
    faces: stage('faces', () => facesOf(parts, stretches, other)),
    start: Math.min(...ends.map((x) => Math.min(...x))),
    length: Math.max(...ends.map((x) => Math.max(...x))),
    outline: placesOn(parts.ring.band),
    ...(other && { right: { stretches: other, outline: placesOn(parts.right!.band) } }),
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
