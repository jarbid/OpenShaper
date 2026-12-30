// SPDX-License-Identifier: GPL-3.0-or-later
import { getLength, getWidthAtPos, resolveFins } from '@openshaper/kernel';
import type { FinSpec } from '@openshaper/kernel';
import { expect, it } from 'vitest';
import { boxesOf } from '../core/fin-boxes';
import { planFins } from '../core/fin-plan';
import { GOLDENS } from '../test-support/classic-samples';
import { finsFrom } from './old-fins';

const fin = (side: FinSpec['side'], trailingFromTail: number): FinSpec => ({
  side,
  trailingFromTail,
  insetFromRail: side && 3,
  base: 11,
  depth: 11.5,
  sweep: 5,
  toe: side && 4,
  cant: side && 6,
  foil: '80/20',
  profile: 'thruster',
});

it('stands every fin where the older editor drew it, on its own side', () => {
  const board = GOLDENS[0]!.load();
  const length = getLength(board);
  const half = (x: number): number => getWidthAtPos(board, x) / 2;
  // two alike, though not in the same order on the two sides, one with none like it, one deeper than its partner, a centre fin
  const fins = [fin(1, 12), fin(1, 28), fin(-1, 28), { ...fin(-1, 12), depth: 9 }, fin(0, 5)];
  const old = resolveFins(board, { setup: '5-fin', system: 'futures', symmetrical: false, fins });
  const set = finsFrom({ system: 'futures', fins }, length, half)!;
  expect(set.fins.map((f) => [f.where, f.depth])).toEqual([
    ['left', 11.5],
    ['pair', 11.5],
    ['right', 9],
    ['centre', 11.5],
  ]);
  const places = (all: readonly (readonly [number, number, number, number])[]) =>
    all.map((p) => p.map((v) => v.toFixed(6)).join(' ')).sort();
  const now = planFins(set, length, (share) => half(share * length));
  // y is plus on the left
  expect(now.find((f) => f.name.includes('left'))!.back[1]).toBeGreaterThan(0);
  expect(places(now.map(({ back, front }) => [...back, ...front]))).toEqual(
    places(old.map(({ baseLine: { aft, fore } }) => [aft.x, aft.y, fore.x, fore.y])),
  );
});

it('reads a fin on the right by the outline of the right side', () => {
  const old = { system: 'futures' as const, fins: [fin(-1, 12)] };
  // the left one runs straight on, the right one gets wider
  const right = (x: number): number => 10 + x / 2;
  expect(finsFrom(old, 180, (x, side) => (side === 'right' ? right(x) : 20))).toEqual(
    finsFrom(old, 180, right),
  );
});

it('keeps the fin system of an old board, and its single fin takes the usual long box', () => {
  const single = { ...fin(0, 10), profile: 'single' as const };
  for (const system of ['fcs-ii', 'fcs-x2', 'futures', 'glass-on'] as const) {
    const set = finsFrom({ system, fins: [fin(1, 28), fin(-1, 28), single] }, 180, () => 20)!;
    expect(set.system).toBe(system);
    const [pair, centre] = set.fins.map((f) => boxesOf(set, f, false));
    if (system === 'glass-on') expect([pair, centre]).toEqual([[], []]);
    else {
      // two round plugs for the first FCS; the US box is 10.5 in long
      expect(pair).toHaveLength(system === 'fcs-x2' ? 2 : 1);
      expect(centre![0]!.layers[0]!.figure.length).toBeCloseTo(26.67, 2);
    }
  }
});
