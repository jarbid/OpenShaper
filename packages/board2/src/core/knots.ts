// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The surface's knots, kept as numbers that move with the outline (docs/design/core-design.md, 3.1). During a
 * drag they are held and only the surface's values are worked out again, so that a small move of a curve is a
 * small move of the surface.
 *
 * A place on the outline is the number of its segment, nose to tail, plus the share of that segment run: a whole
 * number is a joint between two segments. A joint that slides along the outline takes the knots with it.
 */
import { CURVES_LAYOUT } from '../clean/budget';
import type { Plan } from './outline';
import type { Refused } from './refuse';

/** What a panel's surface has beyond the ring's own knots. */
export interface PanelKnots {
  /** Along the board: places on the outline. */
  readonly along: readonly number[];
  /** Across it: from 0 at the rail to 1/2 at the stringer. The other half has the same. */
  readonly across: readonly number[];
}

export interface CurvesKnots {
  /** How many segments the outline had: places mean something only on an outline with as many. */
  readonly segments: number;
  /** The ring's knots between the nose and the tail, the joints among them: places on the outline. */
  readonly ring: readonly number[];
  readonly deck: PanelKnots;
  readonly bottom: PanelKnots;
}

/** The share s of the half outline at a place. A joint's is bit for bit the one the ring's faces are cut at. */
export function shareAt(plan: Plan, place: number): number {
  const i = Math.min(plan.segments.length - 1, Math.floor(place));
  const { l0, l1 } = plan.segments[i]!;
  return (place === i + 1 ? l1 : l0 + (place - i) * (l1 - l0)) / plan.length;
}

/** The place at the share s of the half outline. */
export function placeAt(plan: Plan, s: number): number {
  const l = s * plan.length;
  let i = 0;
  while (i + 1 < plan.segments.length && l >= plan.segments[i]!.l1) i++;
  const { l0, l1 } = plan.segments[i]!;
  return i + (l - l0) / (l1 - l0);
}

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
