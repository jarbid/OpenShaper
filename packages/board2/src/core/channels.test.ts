// SPDX-License-Identifier: GPL-3.0-or-later
import { gaussLegendre } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { channelsOf, outAt } from './channels';
import type { ChannelSet } from './channels';

/** Three channels that start 63 cm from the tail, are fully deep from 36 back, and run off it. */
const wedges: ChannelSet = {
  kind: 'channels',
  each: 3,
  front: [0.05, 0.6],
  back: [0.03, 0.4],
  land: 0.25,
  profile: 'wedge',
  wall: 0.2,
  depth: [
    [0, 0.5],
    [1, 0.5],
  ],
  places: [0, 0, 0.2, 0.35],
};
/** The set on a board 180 long whose line width is 20 everywhere. */
const channelsOn = (set: ChannelSet) =>
  channelsOf({ contours: [set], length: 180 }, (_, out) => out.set([20, 0]))!;
const read = (f: (x: number, y: number, out: Float64Array) => void, x: number, y: number) => {
  const out = new Float64Array(3);
  f(x, y, out);
  return out;
};

describe('a set of channels', () => {
  it('shares the room between its two lines evenly, all the way along', () => {
    const { lines, start, end } = channelsOn(wedges);
    expect(start).toBeCloseTo(63, 12);
    expect(end).toBeNull();
    const lips = lines.filter((q) => q.lip);
    expect(lips).toHaveLength(6);
    for (const x of [63, 40, 0, -1]) {
      const y = lips.map((q) => outAt(q, x));
      const wide = (y[5]! - y[0]!) / 3.5;
      y.forEach((q, i) =>
        expect(q - y[0]!).toBeCloseTo(wide * [0, 1, 1.25, 2.25, 2.5, 3.5][i]!, 12),
      );
    }
    // through the stored places, as shares of the line width where it starts
    expect(outAt(lips[0]!, 63)).toBeCloseTo(1, 12);
    expect(outAt(lips[5]!, 63)).toBeCloseTo(12, 12);
    expect(outAt(lips[5]!, 0)).toBeCloseTo(8, 12);
  });

  it('shares an edge between two channels with no flat between them', () => {
    const { lines, faces } = channelsOn({ ...wedges, land: 0 });
    expect(lines.map((q) => q.lip)).toEqual([true, false, true, false, true, false, true]);
    expect(faces.map((f) => f.inner)).toEqual([0, 1, 2, 3, 4, 5]);
    const y = lines.filter((q) => q.lip).map((q) => outAt(q, 20));
    for (const i of [1, 2]) expect(y[i + 1]! - y[i]!).toBeCloseTo(y[1]! - y[0]!, 12);
  });

  it.each([
    ['a wedge', { profile: 'wedge' }, 1 / 2],
    ['an arc', { profile: 'round' }, 2 / 3],
    ['a flat floor', { profile: 'flat' }, 1 - 0.2],
  ] as const)('is %s across, with its area and its whole depth', (_, change, share) => {
    const { lines, faces } = channelsOn({ ...wedges, ...change });
    const { nodes, weights } = gaussLegendre(2);
    // half way of coming in it is half as deep: 6t^5 - 15t^4 + 10t^3 at a half
    for (const [x, deep] of [
      [0, 0.5],
      [30, 0.5],
      [49.5, 0.25],
      [63, 0],
      [70, 0],
    ] as const) {
      let area = 0;
      let most = 0;
      for (const { inner, depth } of faces.filter((f) => f.channel === 1)) {
        const [a, b] = [outAt(lines[inner]!, x), outAt(lines[inner + 1]!, x)];
        nodes.forEach((n, i) => {
          const y = 0.5 * (a + b + n * (b - a));
          area += 0.5 * (b - a) * weights[i]! * read(depth, x, y)[0]!;
        });
        for (const y of [a, 0.5 * (a + b), b]) most = Math.max(most, read(depth, x, y)[0]!);
      }
      const lips = lines.filter((q) => q.lip);
      const wide = outAt(lips[3]!, x) - outAt(lips[2]!, x);
      expect(area).toBeCloseTo(share * deep * wide, 12);
      expect(most).toBeCloseTo(deep, 12);
    }
  });

  it.each(['wedge', 'round', 'flat'] as const)(
    'comes to nothing at the edges of a %s channel, has one floor where two faces meet, and its slopes',
    (profile) => {
      const depth = [
        [0, 0.3],
        [0.2, 0.6],
        [1, 0.4],
      ] as const;
      const { lines, faces, deepest } = channelsOn({ ...wedges, profile, depth });
      const h = 1e-5;
      for (const x of [5, 25, 45, 60])
        faces.forEach(({ inner, depth, channel }, i) => {
          const [a, b] = [outAt(lines[inner]!, x), outAt(lines[inner + 1]!, x)];
          for (const [y, line, beside] of [
            [a, lines[inner]!, faces[i - 1]],
            [b, lines[inner + 1]!, faces[i + 1]],
          ] as const) {
            const there = beside?.channel === channel ? read(beside.depth, x, y)[0]! : 0;
            expect(read(depth, x, y)[0]! - (line.lip ? 0 : there)).toBeCloseTo(0, 12);
            if (!line.lip) expect(read(deepest, x, NaN)[0]! - there).toBeCloseTo(0, 12);
          }
          const y = 0.3 * a + 0.7 * b;
          const [, along, across] = read(depth, x, y);
          const step = (dx: number, dy: number): number =>
            (read(depth, x + dx, y + dy)[0]! - read(depth, x - dx, y - dy)[0]!) / (2 * h);
          expect(along).toBeCloseTo(step(h, 0), 8);
          expect(across).toBeCloseTo(step(0, h), 8);
        });
    },
  );

  it('has no depth in front of its start, even where its lines cross', () => {
    const { lines, faces } = channelsOn({ ...wedges, front: [0.05, 0.25], back: [0.05, 0.6] });
    const x = 63 * (1 + 0.2 / 0.35);
    expect(outAt(lines.at(-1)!, x) - outAt(lines[0]!, x)).toBeCloseTo(0, 12);
    for (const { depth } of faces) expect([...read(depth, x, 1)]).toEqual([0, 0, 0]);
  });

  it('has its steep wall on the rail’s side', () => {
    const { faces, lines } = channelsOn(wedges);
    const [floor, wall] = faces;
    expect([floor!.name, wall!.name]).toEqual(['floor', 'outer wall']);
    const wide = (f: typeof floor): number =>
      outAt(lines[f!.inner + 1]!, 0) - outAt(lines[f!.inner]!, 0);
    expect(wide(wall) / wide(floor)).toBeCloseTo(0.2 / 0.8, 12);
  });
});
