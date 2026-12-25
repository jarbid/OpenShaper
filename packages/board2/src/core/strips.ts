// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The bottom from the front of a set of channels on (docs/design/core-channels.md, 4.1 to 4.3).
 *
 * The bottom without channels is cut across in front of the set. Behind the cut it is made of strips that run along the
 * board, each between two neighbouring lines of the set: one over the stringer, the channels' faces, the flats between
 * them, and beside the rail the outer band. They end where the board does. Where the set ends before the tail they end on
 * a second cut, and the bottom goes on behind it as it was.
 *
 * A strip's u runs from the cut in front (0) to its other end (1), and its v from the line further out (0) to the one
 * nearer the stringer (1), as the bottom's own do. All strips have the same knots along the board, and where two of them
 * meet they have one curve. In plan a strip runs straight from the one end to the other. The outer band has the ring's
 * edge for a side, so it is made as the bottom is: spread evenly between its sides, and eased into its ends.
 */
import {
  boundaryCurve,
  clampedBasis,
  createScratch,
  curveEvalInto,
  isoCurve,
  makeCurve,
  normalizeDomain,
  refineKnots,
  reverseCurve,
  subCurve,
} from '@openshaper/geom';
import type { ClampedBasis, ClampedCurve, NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET, CURVES_LAYOUT, CURVES_LIMITS } from '../clean/budget';
import type { PanelOnRing } from '../clean/finish';
import { joinSamples } from '../clean/seam';
import type { Join, LineOn } from '../clean/seam';
import { faceIn, outAt } from './channels';
import type { ChannelFace, ChannelLine, Channels } from './channels';
import { breaksOf, ease, turnsOf } from './curve';
import type { HeightAt } from './heights';
import { addedOf, halve, sameKnot, spansOf } from './knots';
import {
  controlsOf,
  mean,
  offOf,
  evenly,
  onKnots,
  riseOn,
  spanAt,
  splinesOn,
  surfaceBetween,
  together,
} from './patch';
import { endOf } from './panel';
import type { Edge, PlanRow, Rise } from './patch';
import { atLeast, placeOf, Refused } from './refuse';
import { rootOf } from './root';

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 1 });

/** The board without the set. */
export interface Uncut {
  /** The rail ring without its hard edges, */
  readonly ring: NurbsSurface;
  /** the bottom on it, */
  readonly bottom: PanelOnRing;
  /** and that one's exact heights. */
  readonly height: HeightAt;
  /** The half outline's length, cm. */
  readonly length: number;
}

/** A cut across the bottom. */
export interface Cut {
  /** Its place along the bottom, */
  readonly u: number;
  /** its curve, from the one rail to the other, */
  readonly curve: ClampedCurve<3>;
  /** and the w at which each line goes over it, from the stringer out. */
  readonly at: readonly number[];
}

/** Where a set runs off the board. */
export interface RunOff {
  /** Where each line ends on the ring, s, from the stringer out, */
  readonly exits: readonly number[];
  /** and the mouth of each face, from its outer line to its inner one. */
  readonly mouths: readonly ClampedCurve<3>[];
}

/** The knots the strips have besides those of their edges: along the board all the same, and across each its own. */
export interface StripKnots {
  readonly along: readonly number[];
  readonly across: readonly (readonly number[])[];
}

/** An end of a strip: its curve, from the line further out to the one nearer the stringer, and what lies beyond it. */
interface End {
  readonly curve: ClampedCurve<3>;
  readonly rise: Rise;
  /** The surface that goes on smoothly from here. `null`: past a mouth none does. */
  readonly smooth: LineOn | null;
}

export interface Strip {
  /** The face of a channel that it is. `null`: it is the bottom as it is without them. */
  readonly face: ChannelFace | null;
  readonly surface: NurbsSurface;
}

/** A strip as it is to be. */
interface Planned extends Pick<Strip, 'face'> {
  /** Its exact heights. */
  readonly height: HeightAt;
  /** On the cut in front, and at its other end. */
  readonly ends: readonly [End, End];
}

/** What the strips are made from, whatever their knots. */
export interface StripPlan {
  readonly front: Cut;
  /** `null`: the set runs off the tail. */
  readonly back: Cut | null;
  /** The outer band's side is the ring's edge, from the cut in front as far as s = `corner`. */
  readonly corner: number;
  readonly side: ClampedCurve<3>;
  readonly beside: LineOn;
  /** How long that is, cm. */
  readonly long: number;
  /** From the stringer out: the one over it, the faces and the flats, and the outer band. */
  readonly strips: readonly Planned[];
}

const refused = (message: string, at: number): Refused => new Refused('contours', message, at);
const tooWide = (x: number): Refused =>
  refused(
    'The channels are wider than the bottom where they start. Bring their outer line in, or start them nearer the middle.',
    x,
  );

const between = (a: number, b: number, t: number): number => a + t * (b - a);

/** How heights rise at (x, y) over the plan direction (dx, dy). */
function slopeOf(height: HeightAt, x: number, y: number, dx: number, dy: number): number {
  const d = new Float64Array(3);
  height(x, y, d);
  return d[1]! * dx + d[2]! * dy;
}

type Point = readonly [x: number, y: number, z: number];

const pointOn = (c: ClampedCurve<3>, t: number): Point => {
  const d = new Float64Array(3);
  curveEvalInto(c, t, 0, d, 0, SCRATCH);
  return [d[0]!, d[1]!, d[2]!];
};

/** The cross line of the bottom at u. A line that does not go over it counts as on its edge, or as on the stringer. */
function crossLine({ surface }: PanelOnRing, u: number, lines: readonly ChannelLine[]): Cut {
  const curve = isoCurve(surface, 'u', u) as ClampedCurve<3>;
  const at = lines.map((line) => {
    /** How far it is outside the line. */
    const outside = (w: number): number => {
      const [x, y] = pointOn(curve, w);
      return y - outAt(line, x);
    };
    if (outside(0) <= 0) return 0;
    return outside(0.5) >= 0 ? 0.5 : rootOf(outside, 0, 0.5);
  });
  return { u, curve, at };
}

/**
 * The cross line nearest to x that lies wholly in front of it, or wholly behind, as far as the set reaches across.
 * `null`: there is none behind the place `from`.
 */
function cutAt(
  { bottom }: Uncut,
  { lines }: Channels,
  x: number,
  side: 'in front' | 'behind',
  from: number,
): Cut | null {
  const outer = [lines[0]!, lines[lines.length - 1]!];
  /** By how much it lies clear of x, cm. */
  const clear = (u: number): number => {
    const { curve, at } = crossLine(bottom, u, outer);
    const [inner, out] = [at[0]!, at[1]!];
    const points = Float64Array.from({ length: curve.basis.count }, (_, k) => curve.cw[4 * k]!);
    const turns = turnsOf(makeCurve({ dim: 1, basis: curve.basis, points }));
    const xs = [out, ...turns.filter((w) => w > out && w < inner), inner].map(
      (w) => pointOn(curve, w)[0],
    );
    return side === 'in front' ? Math.min(...xs) - x : x - Math.max(...xs);
  };
  const [first, last] = [clear(from), clear(bottom.sT)];
  if (first > 0 === last > 0) return null;
  const u = rootOf(clear, from, bottom.sT);
  return crossLine(bottom, sameKnot(breaksOf(bottom.surface.u as ClampedBasis), u) ?? u, lines);
}

/** Where the ring's foot goes over a line between two of its places, s. */
export function crossingsOf(
  foot: ClampedCurve<3>,
  line: ChannelLine,
  from: number,
  to: number,
): number[] {
  const points = Float64Array.from(
    { length: foot.basis.count },
    (_, k) => foot.cw[4 * k + 1]! - outAt(line, foot.cw[4 * k]!),
  );
  const off = makeCurve({ dim: 1, basis: foot.basis, points });
  const d = new Float64Array(1);
  const outside = (s: number): number => {
    curveEvalInto(off, s, 0, d, 0, SCRATCH);
    return d[0]!;
  };
  // between two of its turns it only rises or only falls
  const at = [from, ...turnsOf(off).filter((s) => s > from && s < to), to];
  return at
    .slice(1)
    .flatMap((b, k) =>
      outside(at[k]!) > 0 === outside(b) > 0 ? [] : [rootOf(outside, at[k]!, b)],
    );
}

/** The cuts of a set: in front of it, and behind it if it ends before the tail. */
export function cutsOf(board: Uncut, channels: Channels): Pick<StripPlan, 'front' | 'back'> {
  const { start, end, lines } = channels;
  const outer = lines[lines.length - 1]!;
  /** Whether the outer band is wide enough on a cut. */
  const room = ({ curve }: Cut): boolean => {
    const [x, y] = pointOn(curve, 0);
    return atLeast(y - outAt(outer, x), CURVES_LIMITS.channels.flat);
  };
  const front = cutAt(board, channels, start, 'in front', board.bottom.sN);
  if (!front)
    throw refused(
      'The channels start too near the end of the board. Start them nearer the middle.',
      start,
    );
  if (!room(front)) throw tooWide(start);
  if (end === null) return { front, back: null };
  const back = cutAt(board, channels, end, 'behind', front.u);
  if (!back)
    throw refused(
      'The channels end too near the tail. Let them run off it, or end them further from it.',
      end,
    );
  const foot = boundaryCurve(board.ring, 'v1') as ClampedCurve<3>;
  const [leaves] = crossingsOf(foot, outer, front.u, back.u);
  if (leaves !== undefined || !room(back)) {
    const x = leaves === undefined ? end : pointOn(foot, leaves)[0];
    throw refused(
      `The channels leave the board ${placeOf(x)}, in front of where they end. Let them run off the tail, or bring their outer line in.`,
      x,
    );
  }
  return { front, back };
}

/** How far in an end of the outer band is eased: the further its controls stand off a straight line, the further. */
function reachOf(points: Float64Array): number {
  const [x, y] = [points[0]!, points[1]!];
  const [dx, dy] = [points[points.length - 3]! - x, points[points.length - 2]! - y];
  const off = Array.from({ length: points.length / 3 }, (_, j) =>
    Math.abs((points[3 * j]! - x) * dy - (points[3 * j + 1]! - y) * dx),
  );
  return Math.max(
    CURVES_LAYOUT.blend,
    (CURVES_LAYOUT.ease * Math.max(...off)) / Math.hypot(dx, dy),
  );
}

/** Lays the strips out. `off`: where the set runs off the board. */
export function planStrips(
  { ring, bottom, height, length }: Uncut,
  { lines, faces }: Channels,
  { front, back }: Pick<StripPlan, 'front' | 'back'>,
  off: RunOff | null,
): StripPlan {
  const foot = boundaryCurve(ring, 'v1') as ClampedCurve<3>;
  const last = lines.length - 1;
  // the bottom's own corner, or in front of where the outermost line leaves the board
  const corner =
    back?.u ?? Math.min(bottom.sT, off!.exits[last]! - CLEAN_BUDGET.cornerZone / length);
  if (!(corner > front.u)) throw tooWide(pointOn(front.curve, 0)[0]);

  /** An end where the strip goes on smoothly as another surface. */
  const endOn = (curve: ClampedCurve<3>, smooth: LineOn): End => ({
    curve,
    smooth,
    rise: (t, dx, dy) => riseOn(smooth.surface, ...smooth.at(t), dx, dy),
  });
  const onCut = ({ u, curve }: Cut, a: number, b: number): End =>
    endOn(normalizeDomain(subCurve(curve, a, b)), {
      surface: bottom.surface,
      at: (t) => [u, between(a, b, t)],
    });
  const onRing = (a: number, b: number): LineOn => ({
    surface: ring,
    at: (t) => [between(a, b, t), bottom.vFoot],
  });
  const onFoot = (a: number, b: number): End =>
    endOn(normalizeDomain(subCurve(foot, a, b)), onRing(a, b));
  const onMouth = (mouth: ClampedCurve<3>, floor: HeightAt): End => {
    const curve = normalizeDomain(mouth);
    return {
      curve,
      smooth: null,
      rise: (t, dx, dy) => {
        const [x, y] = pointOn(curve, t);
        return slopeOf(floor, x, y, dx, dy);
      },
    };
  };
  const over = (cut: Cut): End => onCut(cut, cut.at[0]!, 1 - cut.at[0]!);
  const overTail = (exit: number): End => {
    const half = reverseCurve(subCurve(foot, exit, 1));
    return endOn(endOf([half, half], [1, 1]).edge, onRing(exit, 2 - exit));
  };

  return {
    front,
    back,
    corner,
    side: normalizeDomain(subCurve(foot, front.u, corner)),
    beside: onRing(front.u, corner),
    long: (corner - front.u) * length,
    strips: [
      { face: null, height, ends: [over(front), back ? over(back) : overTail(off!.exits[0]!)] },
      // between line i and the next one, or the rail
      ...lines.map((_, i): Planned => {
        const f = faces.findIndex((q) => q.inner === i);
        const face = faces[f] ?? null;
        const floor = face ? faceIn(height, face) : height;
        const [first, end] = [front, back].map(
          (cut) => cut && onCut(cut, cut.at[i + 1] ?? 0, cut.at[i]!),
        );
        const { exits, mouths } = off ?? {};
        return {
          face,
          height: floor,
          ends: [
            first!,
            end ??
              (face ? onMouth(mouths![f]!, floor) : onFoot(exits![i + 1] ?? corner, exits![i]!)),
          ],
        };
      }),
    ],
  };
}

/** A strip's knots across: those of its two ends, and the added ones. `even`: its second half is the mirror of its first. */
function knotsAcross(
  ends: Planned['ends'],
  added: readonly number[],
  even: boolean,
): readonly number[] {
  const own = even ? [0, 1, 0.5] : [0, 1];
  const all = together([...own, ...ends.flatMap((q) => breaksOf(q.curve.basis)), ...added]);
  return even ? evenly(all) : all;
}

/** The strips on these knots. */
export function stripsOn(plan: StripPlan, { along, across }: StripKnots): Strip[] {
  const { strips, side, beside, long } = plan;
  const own = breaksOf(side.basis);
  const added = along.filter((t) => sameKnot(own, t) === undefined);
  const outside = added.length > 0 ? refineKnots(side, added) : side;
  const U = outside.basis;
  const run = Array.from({ length: U.count }, (_, i) => mean(U, i));
  const last = strips.length - 1;

  /** The line on the outer side of strip `i`: straight in plan, and through its exact heights. */
  const splines = splinesOn(U);
  const lines = strips.slice(0, last).map(({ height, ends }, i) => {
    const [a, b] = ends.map(({ curve }) => pointOn(curve, 0)) as [Point, Point];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const at = (t: number): readonly [x: number, y: number] => [a[0] + t * dx, a[1] + t * dy];
    /** At an end it lies in the plane that a strip beside it goes on in, if one of the two does. */
    const rise = (e: 0 | 1): number => {
      const next = strips[i + 1]!.ends[e];
      return next.smooth ? next.rise(1, dx, dy) : ends[e].rise(0, dx, dy);
    };
    const d = new Float64Array(3);
    const z = splines.solve(
      [a[2], rise(0)],
      splines.at.map((t) => {
        height(...at(t), d);
        return d[0]!;
      }),
      [b[2], rise(1)],
    );
    return { at, points: Float64Array.from(run.flatMap((t, k) => [...at(t), z[k]!])) };
  });
  const onLine = (i: number, height: HeightAt): Edge => ({
    points: lines[i]!.points,
    rise: (t, dx, dy) => slopeOf(height, ...lines[i]!.at(t), dx, dy),
  });
  const onRail: Edge = {
    points: controlsOf(outside),
    rise: (t, dx, dy) => riseOn(beside.surface, ...beside.at(t), dx, dy),
  };

  return strips.map(({ face, height, ends }, i) => {
    const ws = knotsAcross(ends, across[i] ?? [], i === 0);
    const [first, end] = ends.map(({ curve, rise }) => ({ points: onKnots(curve, ws), rise })) as [
      Edge,
      Edge,
    ];
    const rows =
      i < last
        ? run.map((t): PlanRow => ({ left: [1 - t, t], bow: [0, 0] }))
        : run.map(
            (t): PlanRow => ({
              left: [
                1 - ease((t * long) / reachOf(first.points)),
                1 - ease(((1 - t) * long) / reachOf(end.points)),
              ],
              bow: [0, 0],
            }),
          );
    const outer = i < last ? onLine(i, height) : onRail;
    return {
      face,
      surface: surfaceBetween(
        U,
        clampedBasis(3, [0, 0, 0, ...ws, 1, 1, 1]),
        i === 0 ? [outer] : [outer, onLine(i - 1, height)],
        [first, end],
        rows,
        height,
      ),
    };
  });
}

/** Where a strip meets another surface smoothly, and which of its knots are on that edge. */
interface StripJoin extends Join {
  readonly strip: number;
  readonly way: 'along' | 'across';
}

/** Where the strips meet the bottom and the rail smoothly. */
export function joinsOf(plan: StripPlan, strips: readonly Strip[]): StripJoin[] {
  const last = strips.length - 1;
  // where the band's side turns into its end it has no corner in plan
  const ends = strips.flatMap(({ surface }, strip) => {
    const knots = breaksOf(surface.v as ClampedBasis).filter((w) => strip > 0 || w <= 0.5);
    return ([0, 1] as const).flatMap((u): StripJoin[] => {
      const { smooth } = plan.strips[strip]!.ends[u];
      if (!smooth) return [];
      const corner = u === 1 && strip === last && !plan.back ? { corner: 0 } : {};
      const line: LineOn = { surface, at: (t) => [u, t] };
      return [{ strip, way: 'across', on: [line, smooth], knots, ...corner }];
    });
  });
  const { surface } = strips[last]!;
  return [
    ...ends,
    {
      strip: last,
      way: 'along',
      on: [{ surface, at: (t) => [t, 0] }, plan.beside],
      knots: breaksOf(surface.u as ClampedBasis),
      ...(plan.back ? {} : { corner: 1 }),
    },
  ];
}

/** The strips with the knots of their edges, and more wherever one is off by more than the budget. */
export function chooseStrips(plan: StripPlan): {
  readonly strips: readonly Strip[];
  readonly knots: StripKnots;
  /** The most they are off the exact heights, cm. */
  readonly miss: number;
} {
  const last = plan.strips.length - 1;
  let rows = spansOf(breaksOf(plan.side.basis));
  let columns = plan.strips.map(({ ends }, i) =>
    spansOf(knotsAcross(ends, [], i === 0).filter((w) => i > 0 || w <= 0.5)),
  );
  const stuck = (x: number): Refused =>
    new Refused(
      'detail',
      `The channels change too suddenly ${placeOf(x)}. Spread the change over a longer stretch.`,
      x,
    );
  for (;;) {
    const knots = { along: addedOf(rows), across: columns.map(addedOf) };
    const strips = stripsOn(plan, knots);
    const asked = strips.map(({ surface }, i) =>
      offOf(surface, plan.strips[i]!.height, [i < last, true], i === 0),
    );
    const along = new Set(asked.flatMap((q) => [...q.along]));
    for (const { strip, way, ...join } of joinsOf(plan, strips))
      for (const { s, degrees } of joinSamples(join))
        if (degrees > CLEAN_BUDGET.g1Degrees)
          (way === 'along' ? along : asked[strip]!.across).add(spanAt(join.knots, s));
    if (along.size === 0 && asked.every((q) => q.across.size === 0))
      return { strips, knots, miss: Math.max(...asked.map((q) => q.miss)) };
    rows = halve(rows, along, (t) => stuck(pointOn(plan.side, t)[0]));
    columns = columns.map((spans, i) =>
      halve(spans, asked[i]!.across, (w) => stuck(pointOn(plan.strips[i]!.ends[1].curve, w)[0])),
    );
  }
}
