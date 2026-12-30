// SPDX-License-Identifier: GPL-3.0-or-later
/** What the board's STEP file says. That a CAD program reads it is `step.occt.test.ts`. */
import { expect, it } from 'vitest';
import { buildCurves } from '../core/build';
import { shortboard } from '../core/test-support/boards';
import type { Pocket } from './pocket';
import { stepOf } from './step';

const built = buildCurves(shortboard);
if (!built.ok) throw new Error(built.message);
const box: Pocket = {
  name: 'Rear fin box',
  ...{ at: [20, 0, 1], along: [1, 0, 0], inward: [0, 0, 1] },
  layers: [{ figure: { length: 17, width: 1.3, corner: 0.65 }, depth: 2 }],
};
const plug: Pocket = {
  ...box,
  name: 'Leash plug',
  layers: [{ figure: { length: 3, width: 3, corner: 1.5 }, depth: 2 }],
};
const text = stepOf(built.value, {
  name: "Jo's 6'2",
  date: '2026-01-02T03:04:05',
  pockets: [box, box, plug],
});

const namesOn = (entity: string): string[] =>
  [...text.matchAll(new RegExp(`=${entity}\\('((?:[^']|'')*)'`, 'g'))].map((m) => m[1]!);

it('has the board and each pocket as a part and a solid with its name, no two the same', () => {
  const names = ["Jo''s 6''2", 'Rear fin box', 'Rear fin box 2', 'Leash plug'];
  expect(namesOn('PRODUCT')).toEqual(names);
  expect(namesOn('MANIFOLD_SOLID_BREP')).toEqual(names);
});

it('has a name on every face', () => {
  // two sides and two quarters at each end; the round one is four quarters
  const slot = ['Mouth', 'Floor', ...Array<string>(6).fill('Wall')];
  const round = ['Mouth', 'Floor', ...Array<string>(4).fill('Wall')];
  expect(namesOn('ADVANCED_FACE')).toEqual([
    ...['Deck', 'Bottom', 'Nose fillet', 'Rail left', 'Rail right'],
    ...['Corner fillet left', 'Corner fillet right', 'Tail edge'],
    ...[...slot, ...slot, ...round],
  ]);
});

it('is in mm, and says when it was made and with which program, but nobody by name', () => {
  expect(text).toContain('SI_UNIT(.MILLI.,.METRE.)');
  expect(text.split('\n').find((l) => l.startsWith('FILE_NAME'))).toBe(
    "FILE_NAME('Jo''s 6''2.step','2026-01-02T03:04:05',(''),(''),'OpenShaper geom','OpenShaper','');",
  );
});
