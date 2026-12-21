// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck and the bottom of a notched tail: a swallow, a fish, a crescent (docs/design/clean-notch.md).
 *
 * The ring runs round the notch, and a panel's tail edge is the ring's own foot from one tip round the
 * walls and the crotch to the other. Nothing is trimmed. Three things differ from a plain tail:
 *
 * - **The corner** ({@link notchCorner}). Each panel ends its side where its own foot heads `NOTCH.heading`,
 *   for the last time before the notch.
 * - **The blend.** The panel's lines ease into the notch over `NOTCH.blend` notch depths, never less than a
 *   plain tail's `FILL_BLEND`.
 * - **The ring's knots** ({@link notchPanels}). A span along the notch whose seam angle is over
 *   `CLEAN_BUDGET.g1Degrees` is halved, and the panels built again. Knot insertion is exact, so the ring
 *   does not move and the panels' plan does not either: only their resolution along the edge grows.
 */
import { createScratch, refineKnotsSurface, surfaceEvalInto, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET, NOTCH } from './budget';
import { FILL_BLEND } from './fills';
import type { FillWhich } from './fills';
import type { Heights, HeightsOptions } from './heights';
import type { Stretch } from './ring';
import { seamSamples } from './seam';

/** Whether a half outline ends in a notch: a crotch on the stringer, or a wall that does not cross it. */
export const isNotched = (stretches: readonly Stretch[]): boolean =>
  stretches.some((s) => s.kind === 'crotch' || (s.kind === 'wall' && s.s1 < 1));

const FOOT: Record<FillWhich, number> = { deck: 1, bottom: 3 };

/** Samples per span of the ring's knots when the corner is looked for. */
const CORNER_SAMPLES = 8;
/** Halvings of the bracket: past rounding. */
const BISECTIONS = 60;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The s of a panel's tail corner: the last point of the ring's foot `vFoot`, nose to notch, that heads
 * `NOTCH.heading` in plan. The foot heads along the board on the rail and straight across at the crotch, and
 * turns continuously between, so there is one.
 */
export function notchCorner(band: NurbsSurface, vFoot: number): number {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(9);
  // positive where the foot has turned past the heading, toward the notch
  const past = (s: number): number => {
    surfaceEvalInto(band, s, vFoot, 1, d, 0, sc);
    return wrap(Math.atan2(d[4]!, d[3]!) - NOTCH.heading);
  };
  const knots = [...new Set(band.u.knots)];
  let hi = 1;
  for (let k = knots.length - 2; k >= 0; k--)
    for (let q = CORNER_SAMPLES - 1; q >= 0; q--) {
      const s = knots[k]! + ((knots[k + 1]! - knots[k]!) * q) / CORNER_SAMPLES;
      if (past(s) > 0) {
        hi = s;
        continue;
      }
      let lo = s;
      for (let i = 0; i < BISECTIONS; i++) {
        const m = 0.5 * (lo + hi);
        if (past(m) > 0) hi = m;
        else lo = m;
      }
      return 0.5 * (lo + hi);
    }
  throw new Error('the tail notch has no tips');
}

export interface NotchPanels {
  /** The ring's plus half, its knots refined along the notch: the same surface. */
  readonly band: NurbsSurface;
  readonly deck: Heights;
  readonly bottom: Heights;
}

/** The deck and the bottom on `band` (module comment); `fill` builds one on a band. */
export function notchPanels(
  band0: NurbsSurface,
  fill: (
    which: FillWhich,
    band: NurbsSurface,
    tail: Pick<HeightsOptions, 'tailCorner' | 'tailBlend'>,
  ) => Heights,
): NotchPanels {
  const tailOf = (which: FillWhich): { tailCorner: number; tailBlend: number } => {
    const v = FOOT[which];
    const s = notchCorner(band0, v);
    const depth = surfacePoint(band0, 1, v).x - surfacePoint(band0, s, v).x;
    return { tailCorner: s, tailBlend: Math.max(FILL_BLEND, NOTCH.blend * depth) };
  };
  const tail = { deck: tailOf('deck'), bottom: tailOf('bottom') };
  let band = band0;
  /** How often each span, by its start, has been halved. */
  let halved = new Map<number, number>();
  for (;;) {
    const deck = fill('deck', band, tail.deck);
    const bottom = fill('bottom', band, tail.bottom);
    const knots = [...new Set(band.u.knots)];
    const over = new Set<number>();
    for (const F of [deck, bottom])
      for (const { s, degrees } of seamSamples(band, F, F.sT))
        if (degrees > CLEAN_BUDGET.g1Degrees)
          over.add(knots.findIndex((_, i) => i + 2 >= knots.length || s < knots[i + 1]!));
    const insert: number[] = [];
    const next = new Map(halved);
    for (const i of over) {
      const n = (halved.get(knots[i]!) ?? 0) + 1;
      if (n > NOTCH.halvings) continue;
      const mid = 0.5 * (knots[i]! + knots[i + 1]!);
      insert.push(mid);
      next.set(knots[i]!, n).set(mid, n);
    }
    if (insert.length === 0) return { band, deck, bottom };
    halved = next;
    band = refineKnotsSurface(
      band,
      'u',
      insert.sort((a, b) => a - b),
    );
  }
}
