// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck and the bottom on the ring, their seams closed to `CLEAN_BUDGET.g1Degrees`.
 *
 * A panel meets the ring exactly in tangent plane at as many points of its foot as it has controls along it,
 * and nearly between them. How nearly is a matter of the knots, which the ring and both panels share: a span
 * of the ring whose seam angle is over the budget is halved and the panels are built again, at most
 * `PANELS.halvings` times a span. Knot insertion is exact, so the ring does not move, nor do the panels'
 * foot curves: only their resolution along the seam grows, and only where the seam asks for it.
 *
 * Before that, the spans beside each corner are cut to start short and widen ({@link gradedKnots}), so that a
 * panel can follow an authored deck that turns fast in its last few millimetres
 * (docs/design/clean-speed.md, section 4).
 */
import { refineKnotsSurface } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET, PANELS } from './budget';
import type { FillWhich } from './fills';
import type { Heights } from './heights';
import { seamSamples } from './seam';

export interface Panels {
  /** The ring's plus half, its knots refined where a seam asked for it: the same surface. */
  readonly band: NurbsSurface;
  readonly deck: Heights;
  readonly bottom: Heights;
}

/**
 * The knots to insert so that beside each corner the spans start short and widen: one that starts `d` from the
 * corner is no longer than `PANELS.endSpan` or `d`, whichever is more. `cm` turns s into distance.
 */
export function gradedKnots(
  knots: readonly number[],
  corners: readonly { readonly s: number; readonly inward: 1 | -1 }[],
  cm: number,
): number[] {
  const all = [...knots];
  const added: number[] = [];
  const least = PANELS.endSpan / cm;
  for (const { s, inward } of corners) {
    // distances from the corner, going in, as far as the other end
    const far = inward === 1 ? all.at(-1)! : all[0]!;
    const ds = all.map((k) => inward * (k - s)).filter((d) => d > 0);
    ds.sort((a, b) => a - b);
    let d = 0;
    for (const next of ds) {
      while (next - d > Math.max(least, d)) {
        const step = Math.max(least, d);
        // no sliver at the span's far end: what is left over is shared
        const at = next - d < 2 * step ? 0.5 * (d + next) : d + step;
        added.push(s + inward * at);
        all.push(s + inward * at);
        d = at;
      }
      d = next;
      if (inward * (far - s) <= d) break;
    }
  }
  return added.sort((a, b) => a - b);
}

/** The deck and the bottom on `band0` (module comment); `fill` builds one on a band. */
export function panelsOn(
  band0: NurbsSurface,
  corners: readonly (readonly [nose: number, tail: number])[],
  cm: number,
  fill: (which: FillWhich, band: NurbsSurface) => Heights,
): Panels {
  const graded = gradedKnots(
    [...new Set(band0.u.knots)],
    corners.flatMap(([nose, tail]) => [
      { s: nose, inward: 1 as const },
      { s: tail, inward: -1 as const },
    ]),
    cm,
  );
  let band = graded.length > 0 ? refineKnotsSurface(band0, 'u', graded) : band0;
  /** How often each span, by its start, has been halved. */
  let halved = new Map<number, number>();
  for (;;) {
    const deck = fill('deck', band);
    const bottom = fill('bottom', band);
    const knots = [...new Set(band.u.knots)];
    const over = new Set<number>();
    for (const F of [deck, bottom])
      for (const { s, degrees } of seamSamples(band, F))
        if (degrees > CLEAN_BUDGET.g1Degrees)
          over.add(knots.findIndex((_, i) => i + 2 >= knots.length || s < knots[i + 1]!));
    const insert: number[] = [];
    const next = new Map(halved);
    for (const i of over) {
      const n = (halved.get(knots[i]!) ?? 0) + 1;
      if (n > PANELS.halvings) continue;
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
