// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The surface's knots, kept as numbers that move with the board (docs/design/core-design.md, 3.1). During a drag
 * they are held and only the surface's values are worked out again, so that a small move of a curve is a small
 * move of the surface.
 *
 * A knot is kept as its place between {@link Posts}: the number of the post before it, nose to tail, plus the share
 * of the way to the next. A whole number is a post itself, and a post that slides along the outline takes the knots
 * beside it with it. The ring's and the panels' posts are the outline's joints; a hard edge has its own (edges.ts).
 */
import { CURVES_LAYOUT } from '../clean/budget';
import type { Plan } from './outline';
import type { Refused } from './refuse';

/** What a panel's surface has beyond the ring's own knots. */
export interface PanelKnots {
  /** Along the board: places on the left outline, by its joints. */
  readonly along: readonly number[];
  /** Across it: from 0 at the left rail to 1/2 at the stringer, and the other half has the same; or to 1 at the right rail. */
  readonly across: readonly number[];
}

/** What the hard edges of one join add to the rail's knots. */
export interface EdgeKnots {
  /** How many posts they had: a notch can meet the same place along the board several times. */
  readonly posts: number;
  /** Added between them: places on the outline, by the edges' own posts. */
  readonly added: readonly number[];
}

/** The knots of one side's rail. */
export interface SideKnots {
  /** How many segments the outline had: places mean something only on an outline with as many. */
  readonly segments: number;
  /** Whether a cut into the tail has an edge of its own, which wants knots where the rail does not. */
  readonly notch: boolean;
  /** The ring's knots between the nose and the tail, the joints among them: places on the outline. */
  readonly ring: readonly number[];
  readonly edges: Readonly<Record<'deck' | 'bottom', EdgeKnots>>;
}

/** The knots the strips of a bottom with channels have besides those of their edges. */
export interface StripKnots {
  /** Along the board all have the same, */
  readonly along: readonly number[];
  /** and across each its own. */
  readonly across: readonly (readonly number[])[];
}

/** The knots that the pieces of the rail over one channel have besides the ring's own. */
export interface MouthKnots {
  /** Along each of them, from the channel's outer side to its inner one: shares of its way. */
  readonly along: readonly (readonly number[])[];
  /** Across all of them: the ring's v. */
  readonly across: readonly number[];
}

export interface ChannelKnots {
  /** How the set they were chosen for is made up. On another they mean nothing. */
  readonly of: string;
  readonly strips: StripKnots;
  /** One for each channel. `null`: the set ends before the tail. */
  readonly mouths: readonly MouthKnots[] | null;
}

export interface CurvesKnots extends SideKnots {
  readonly deck: PanelKnots;
  readonly bottom: PanelKnots;
  readonly channels?: ChannelKnots;
  /** The right side's own, where the two differ. */
  readonly right?: SideKnots;
}

/** Fixed places on the outline, as shares of its half: ascending, from 0 at the nose to 1 at the tail. */
export type Posts = readonly number[];

/** The outline's joints: where the ring's faces are cut, bit for bit (outline.ts, `stretchesOf`). */
export const jointsOf = (plan: Plan): Posts => [0, ...plan.segments.map((q) => q.l1 / plan.length)];

/** The share of the half outline at a place. A post's is the post, bit for bit. */
export function shareAt(posts: Posts, place: number): number {
  const i = Math.min(posts.length - 2, Math.floor(place));
  const [a, b] = [posts[i]!, posts[i + 1]!];
  return place === i + 1 ? b : a + (place - i) * (b - a);
}

/** The place at the share s of the half outline. */
export function placeAt(posts: Posts, s: number): number {
  let i = 0;
  while (i + 2 < posts.length && s >= posts[i + 1]!) i++;
  const [a, b] = [posts[i]!, posts[i + 1]!];
  return i + (s - a) / (b - a);
}

/** The knot among these that one at `s` would be one with: the two differ by rounding. */
export const sameKnot = (knots: readonly number[], s: number): number | undefined =>
  knots.find((k) => Math.abs(k - s) <= CURVES_LAYOUT.same);

/** A span between two knots, while the knots are being chosen. */
export interface Span {
  readonly from: number;
  readonly to: number;
  /** How many times it has been halved. */
  readonly halved: number;
  /** Whether the knot it starts at was added here, and is not one the panel has anyway. */
  readonly added: boolean;
}

/** The spans between neighbouring `breaks`; those among `added` count as added here. */
export const spansOf = (breaks: readonly number[], added: readonly number[] = []): Span[] =>
  breaks
    .slice(1)
    .map((to, i) => ({ from: breaks[i]!, to, halved: 0, added: added.includes(breaks[i]!) }));

/** The knots between the spans: all of them, or only the added ones. */
export const innerOf = (spans: readonly Span[]): number[] => spans.slice(1).map((q) => q.from);
export const addedOf = (spans: readonly Span[]): number[] =>
  spans.filter((q) => q.added).map((q) => q.from);

/** The marked spans halved. `stuck`: the refusal where a span may not be halved again. */
export function halve(
  spans: readonly Span[],
  marked: ReadonlySet<number>,
  stuck: (middle: number) => Refused,
): Span[] {
  return spans.flatMap((q, i) => {
    if (!marked.has(i)) return [q];
    const middle = 0.5 * (q.from + q.to);
    if (q.halved >= CURVES_LAYOUT.halvings) throw stuck(middle);
    const halved = q.halved + 1;
    return [
      { ...q, to: middle, halved },
      { from: middle, to: q.to, halved, added: true },
    ];
  });
}
