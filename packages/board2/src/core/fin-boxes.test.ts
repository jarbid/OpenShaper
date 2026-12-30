// SPDX-License-Identifier: GPL-3.0-or-later
/** Where the boxes of docs/design/fin-boxes.md lie along their fins, and how closely their arcs are drawn. */
import { expect, it } from 'vitest';
import { BOX_OUTLINE } from '../clean/budget';
import { boxesOf, figurePieces } from './fin-boxes';
import { boxOutline } from './fin-plan';
import type { Fin, FinSet } from './types';

const fin = (base: number, blade: Fin['blade'] = 'side') => ({ base, blade }) as Fin;
const set = (system: FinSet['system']): FinSet => ({ system, fins: [] });
/** How far the middle of each hole is in front of the back of the base, mm. */
const fromBack = (system: FinSet['system'], f: Fin): number[] =>
  boxesOf(set(system), f, false).map((b) => Math.round((b.along + f.base / 2) * 1000) / 100);

it('keeps a box by the back of its base up to 117 mm, and by the front beyond that', () => {
  expect(fromBack('fcs-ii', fin(11))).toEqual([68]);
  expect(fromBack('fcs-fusion', fin(11))).toEqual([63.5]);
  expect(fromBack('fcs-x2', fin(11))).toEqual([92.25, 34.75]);
  expect(fromBack('futures', fin(11))).toEqual([59.5]);
  // a keel 180 long: 117 behind its front takes the back's part
  expect(fromBack('fcs-ii', fin(18))).toEqual([68 + 180 - 117]);
  // a long box lies on the middle of the base, whatever the system
  for (const system of ['fcs-ii', 'futures', 'fcs-x2'] as const)
    expect(fromBack(system, fin(20, 'single'))).toEqual([100]);
  expect(boxesOf(set('glass-on'), fin(20, 'single'), false)).toEqual([]);
});

it('has the slots of the FCS II plug 6 mm from both its ends, 18.5 apart', () => {
  const [box] = boxesOf(set('fcs-ii'), fin(11), false);
  const ends = box!.slots.flatMap(({ along, figure }) => [
    along - figure.length / 2,
    along + figure.length / 2,
  ]);
  [0.35, 4.9, -4.9, -1.5].forEach((v, i) => expect(ends[i]).toBeCloseTo(v, 10));
});

it('draws an arc no further off than the budget says', () => {
  const figure = boxesOf(set('fcs-ii'), fin(11), false)[0]!.layers[0]!.figure;
  const drawn = boxOutline(figure, { x: 0, y: 0 }, { back: [0, 0], front: [1, 0] });
  const arcs = figurePieces(figure).filter((p) => 'r' in p);
  drawn.forEach((a, i) => {
    const b = drawn[(i + 1) % drawn.length]!;
    // the middle of a straight piece, from the arc it stands for: a long straight side is near none
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1) return;
    const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const off = arcs.map((p) => Math.abs(Math.hypot(x - p.centre[0], y - p.centre[1]) - p.r));
    expect(Math.min(...off)).toBeLessThanOrEqual(BOX_OUTLINE.drawn);
  });
});
