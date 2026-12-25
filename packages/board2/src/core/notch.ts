// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The edge of a cut into the tail, a swallow's, a fish's or a bat's (docs/design/core-notch-edges.md, 3 and 4): the
 * rail's own section with other numbers, which it goes over to behind the tip. They are read by the place along the
 * outline, because the rail beside a cut is as far from the tail as the cut is.
 */
import { DEFAULT_TOLERANCES } from '@openshaper/geom';
import { CURVES, CURVES_LIMITS } from '../clean/budget';
import { RAIL_LIMITS } from '../defaults';
import { ease } from './curve';
import type { PanelName } from './heights';
import { planPoint } from './outline';
import type { Plan } from './outline';
import { atLeast, Refused } from './refuse';
import type { OutlineSamples } from './room';
import type { RailAsked } from './section';
import type { NotchEdge, OutlineCurve } from './types';

/** Whether the tail is cut inward up to its first corner. */
export function isCut({ points, parts }: OutlineCurve, length: number): boolean {
  if (parts[0] !== 'tail') return false;
  const tip = points.findIndex((p, i) => i > 0 && p.corner !== undefined);
  const deepest = Math.max(...points.slice(0, tip).map((p) => p.at));
  return atLeast((deepest - points[tip]!.at) * length, CURVES_LIMITS.cut);
}

/**
 * Throws {@link Refused} where the tail is not cut on either side, or a number is out of its range: the rail's own ranges.
 */
export function checkNotch(
  { reach: [tips, middle], hardness, line, upright }: NotchEdge,
  sides: readonly OutlineCurve[],
  length: number,
): void {
  if (!sides.some((o) => isCut(o, length)))
    throw new Refused(
      'notch',
      "This tail has no notch. Take the notch's edge off, or cut a swallow or a fish.",
    );
  for (const [name, value, [low, high]] of [
    ['width at the tips', tips, RAIL_LIMITS.band],
    ['width in the middle', middle, RAIL_LIMITS.band],
    ['fullness', hardness, RAIL_LIMITS.hardness],
    ['deck line', line, [0, 1]],
    ['upright edge', upright, RAIL_LIMITS.apex],
  ] as const)
    if (!(value >= low && value <= high))
      throw new Refused('notch', `The notch's ${name} must be between ${low} and ${high}.`);
}

/** A cut into the tail, by its places along the half outline, cm from the nose. */
export interface Cut {
  /** The arc of the tip's corner: the rail runs up to it, and the cut goes on behind it. */
  readonly tip: readonly [from: number, to: number];
  /** Where it is deepest: on the stringer, or beside it where the middle is a tip again, as on a bat tail. */
  readonly deepest: number;
  /** Where it ends: on the stringer, or at the arc of the tip in the middle. */
  readonly end: number;
}

const { newtonMaxIter } = DEFAULT_TOLERANCES;

/** The cut of a tail that has one. */
export function cutOf(plan: Plan, { l, x }: OutlineSamples): Cut {
  const wall = plan.segments.findIndex((q) => q.kind === 'wall');
  const { l0: from, l1: to } = plan.segments[wall - 1]!;
  const last = plan.segments[plan.segments.length - 1]!;
  if (last.kind !== 'corner') return { tip: [from, to], deepest: plan.length, end: plan.length };
  const end = last.l0;
  let far = l.indexOf(to);
  for (let i = far; l[i]! < end; i++) if (x[i]! > x[far]!) far = i;
  // it turns back there, between the samples beside that one: where two segments meet there are two of them
  let [a, b] = [l[far - 1]!, l[far + 2]!];
  const p = planPoint();
  for (let n = 0; n < 2 * newtonMaxIter; n++) {
    const middle = 0.5 * (a + b);
    plan.at(middle, p);
    if (p.tx > 0) a = middle;
    else b = middle;
  }
  return { tip: [from, to], deepest: 0.5 * (a + b), end };
}

/** How deep in the cut a place is: 0 beside its tips, 1 where it is deepest. */
const deepAt = ({ tip, deepest, end }: Cut, l: number): number =>
  l <= deepest ? ease((l - tip[1]) / (deepest - tip[1])) : ease((end - l) / (end - deepest));

/** The share of the room that the slope may take. */
const shareOf = (deep: number): number =>
  CURVES.room.share + deep * (CURVES.notch.share - CURVES.room.share);

/** How fast the room may grow along the outline, per cm: faster on the cut, once it has left the tip behind. */
export const gradeOn =
  ({ tip }: Cut) =>
  (l: number): number =>
    CURVES.room.grade +
    ease((l - tip[1]) / CURVES.notch.opens) * (CURVES.notch.grade - CURVES.room.grade);

/** The width that has room at a place of the cut, and how deep in it that is. */
export interface Fit {
  readonly deep: number;
  readonly width: number;
}

/** What has room in the deeper half of the cut. Nearer to its tips a width is narrowed, as a rail's is. */
export function fitsIn(cut: Cut, { l }: OutlineSamples, room: (l: number) => number): Fit[] {
  const [first, last] = [0.5 * (cut.tip[1] + cut.deepest), 0.5 * (cut.deepest + cut.end)];
  return [first, ...l.filter((at) => at > first && at < last), last].map((at) => {
    const deep = deepAt(cut, at);
    return { deep, width: shareOf(deep) * room(at) };
  });
}

/** The widest line of its own kind that has room, for the two widths asked for: it goes from the one to the other by `deep`. */
export function fitted(
  [tips, middle]: NotchEdge['reach'],
  fits: readonly Fit[],
): NotchEdge['reach'] {
  const beside = Math.min(tips, ...fits.map((f) => f.width));
  return [beside, Math.min(middle, ...fits.map((f) => beside + (f.width - beside) / f.deep))];
}

/** The edge of a board's cut. */
export interface Notch {
  /** The arc of the tip, as shares of the half outline: there its hard lines come in. */
  readonly tip: readonly [from: number, to: number];
  /** How hard its joins are. */
  readonly hard: Readonly<Record<PanelName, number>>;
  /** The two widths of its slope that have room. */
  readonly reach: NotchEdge['reach'];
  /** How much the rail's own width and each of these two have to say at s, of 1 in all, in how far in the slope starts. */
  readonly shares: (s: number) => Readonly<Record<'rail' | 'tips' | 'middle', number>>;
  /** What the rail is asked to be at the share s of the half outline, with the cut's edge taken into it. */
  readonly on: (s: number, rail: RailAsked) => RailAsked;
}

const mix = (a: number, b: number, t: number): number => (1 - t) * a + t * b;

export function notchOn(
  edge: NotchEdge,
  cut: Cut,
  fits: readonly Fit[],
  { length }: Pick<Plan, 'length'>,
): Notch {
  const [from, to] = cut.tip;
  const reach = fitted(edge.reach, fits);
  const hard = { deck: edge.line, bottom: 1 };
  const goes = Math.min(CURVES.notch.goes, cut.deepest - to);
  // The hard lines come in round the tip. The rest waits for the cut: on the tip's small arc the edges of the deck and
  // the bottom hardly move, and a width that shrank there would fold them.
  const roundAt = (l: number): number => ease((l - from) / (to - from));
  const alongAt = (l: number): number => ease((l - to) / goes);
  const shares: Notch['shares'] = (s) => {
    const [along, deep] = [alongAt(s * length), deepAt(cut, s * length)];
    return { rail: 1 - along, tips: along * (1 - deep), middle: along * deep };
  };
  return {
    tip: [from / length, to / length],
    hard,
    reach,
    shares,
    on(s, rail) {
      const l = s * length;
      const [round, along, deep] = [roundAt(l), alongAt(l), deepAt(cut, l)];
      const width = shares(s);
      return {
        band: width.rail * rail.band + width.tips * reach[0] + width.middle * reach[1],
        hardness: mix(rail.hardness, edge.hardness, along),
        tuck: mix(rail.tuck, CURVES.notch.tuck, along),
        tuckShape: mix(rail.tuckShape, CURVES.edge.shape, along),
        apex: mix(rail.apex, edge.upright, along),
        share: shareOf(deep),
        hard: {
          deck: mix(rail.hard.deck, hard.deck, round),
          bottom: mix(rail.hard.bottom, hard.bottom, round),
        },
      };
    },
  };
}
