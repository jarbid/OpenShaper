// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Sets of channels from the app's own lists on tails, beside a bevelled notch and at a wing where the rail over them once
 * could not be joined to the deck (docs/design/core-channels.md, 4.4).
 */
import { surfaceNormal, surfacePoint, type NurbsSurface, type Point3 } from '@openshaper/geom';
import { CLEAN_BUDGET } from '@openshaper/board2/clean/budget';
import { buildCurves } from '@openshaper/board2/core';
import { channelsIn, createCurvesStore, type CurvesState } from '@openshaper/store/curves';
import { expect, it } from 'vitest';
import { READER, STARTERS } from './engine';

type Choose = (s: CurvesState) => void;
type Tail = Parameters<CurvesState['chooseTail']>[0];
const tail =
  (id: Tail): Choose =>
  (s) =>
    s.chooseTail(id);
const bevelled =
  (id: Tail): Choose =>
  (s) => {
    s.chooseTail(id);
    s.chooseNotch('bevel');
  };

/** The plane of a surface at the deck's edge of the rail. */
function planeAt(S: NurbsSurface, s: number): Point3 {
  const found = surfaceNormal(S, s, 1);
  if (found.kind !== 'regular') throw new Error('no plane there');
  return found.n;
}
const across = (a: Point3, b: Point3): number =>
  Math.hypot(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);

it.each<[string, string, 'four' | 'six' | 'eight', Choose, number?]>([
  ['Mid length', 'a round tail', 'four', tail('round')],
  ['Mid length', 'a round tail', 'six', tail('round')],
  ['Mid length', 'a round tail', 'eight', tail('round')],
  ['Mid length', 'a rounded pin', 'four', tail('rounded-pin')],
  ['Mid length', 'a rounded pin', 'six', tail('rounded-pin')],
  ['Mid length', 'a rounded pin', 'eight', tail('rounded-pin')],
  ['Longboard', 'a rounded pin', 'eight', tail('rounded-pin')],
  ['Shortboard', 'a swallow with a bevelled notch', 'six', bevelled('swallow')],
  ['Shortboard', 'a swallow with a bevelled notch', 'eight', bevelled('swallow')],
  ['Shortboard', 'a fish with a bevelled notch', 'eight', bevelled('fish')],
  // the outer line leaves on the curve of the wing itself
  ['Shortboard', 'a wing', 'four', (s) => s.chooseWings('one'), 16.3],
])(
  'has the rail over them in the finished rail’s own planes: %s, %s, %s',
  (start, _, id, choose, out) => {
    const { board } = STARTERS.find((s) => s.name === start)!;
    const store = createCurvesStore({ name: start, board }, READER);
    choose(store.getState());
    store.getState().chooseChannels(id);
    if (out !== undefined) {
      const { i } = channelsIn(store.getState().board)!;
      for (const end of ['front', 'back'] as const) {
        store.getState().moveChannelPoint(i, end, 'outer', out);
        store.getState().moveChannelPoint(i, end, 'inner', out - 6);
      }
    }
    const built = buildCurves(store.getState().board);
    if (!built.ok) throw new Error(built.message);
    const { band, over } = built.value.parts.ring;
    expect(over!.length).toBeGreaterThan(0);
    for (const { surface } of over!) {
      const [from, to] = surface.u.domain;
      // places that share nothing with the knots nor with the ones the build looks at
      for (let k = 1; k <= 100; k++) {
        const s = from + (to - from) * ((k * Math.SQRT2) % 1);
        const [p, q] = [surfacePoint(surface, s, 1), surfacePoint(band, s, 1)];
        expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)).toBeLessThan(1e-12);
        const lean = Math.asin(Math.min(1, across(planeAt(surface, s), planeAt(band, s))));
        expect((lean * 180) / Math.PI).toBeLessThan(CLEAN_BUDGET.g1Degrees);
      }
    }
  },
);
