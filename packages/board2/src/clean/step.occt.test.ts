// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * OpenCascade reads the board's STEP file as it was meant: a valid closed solid for the board and one for each pocket,
 * with their names and volumes, every face and edge as it was written, and no gap that it had to close.
 */
import { massProperties } from '@openshaper/geom';
import {
  maxShapeTolerance,
  meshVolume,
  OcctKernel,
  withCheckpoint,
} from '@openshaper/geom/testing/occt';
import type { ShapeHandle } from '@openshaper/geom/testing/occt';
import { beforeAll, expect, it } from 'vitest';
import { boxesOf } from '../core/fin-boxes';
import type { Fin, FinSet } from '../core/types';
import { STARTERS } from '../starters';
import { POCKET_OUT } from './budget';
import { measureClean } from './measure';
import type { Pocket } from './pocket';
import { pocketSolid } from './pocket-solid';
import { solidOf } from './solid';
import { stepOf } from './step';
import { BOARDS, built } from './test-support/boards';
import { plank } from '../core/test-support/boards';

let kernel: OcctKernel;
beforeAll(async () => {
  kernel = await OcctKernel.init();
});

/** A box in two steps with round ends, and a waisted one. */
const slot: Pocket = {
  name: 'Boîtier d’aileron',
  ...{ at: [20, 0, 1], along: [1, 0, 0], inward: [0, 0, 1] },
  layers: [
    { figure: { length: 17, width: 3, corner: 1.5 }, depth: 0.2 },
    { figure: { length: 15, width: 1.3, corner: 0.65 }, depth: 2 },
  ],
};
const plug: Pocket = {
  ...slot,
  name: 'Plug',
  layers: [{ figure: { length: 11, width: 3.75, waist: 2.65, shoulder: 4.575 }, depth: 1.7 }],
};
/** cm³ and cm² of a body, by its own exact surfaces. */
const sizesOf = (p: Pocket): [number, number] => {
  const m = massProperties(pocketSolid(p));
  return [m.volume.value, m.area.value];
};

/** mm. */
const DEFLECTION = 0.25;

// the starting boards have no kind of face that the others lack, and each board takes a second or two
it.each(BOARDS.slice(STARTERS.length))('%s', (_, board) => {
  const surface = built(board);
  const name = "Zoë's 6'2";
  const text = stepOf(surface, { name, date: '2026-01-01T00:00:00', pockets: [slot, plug] });
  const bodies = [solidOf(surface), pocketSolid(slot), pocketSolid(plug)];
  // mm
  const uncertainty = Number(
    /UNCERTAINTY_MEASURE_WITH_UNIT\(LENGTH_MEASURE\((.*?)\)/.exec(text)![1],
  );
  expect(uncertainty).toBeCloseTo(1e-5, 12);

  withCheckpoint(kernel, () => {
    const shape = kernel.importStep(text);
    expect(kernel.isValid(shape)).toBe(true);
    const count = (kind: 'solid' | 'shell' | 'face' | 'edge' | 'vertex'): number =>
      kernel.subShapeCount(shape, kind);
    expect([count('solid'), count('shell')]).toEqual([3, 3]);
    for (const [kind, of] of [
      ['face', 'faces'],
      ['edge', 'edges'],
      ['vertex', 'vertices'],
    ] as const)
      expect(count(kind), kind).toBe(bodies.reduce((n, b) => n + b[of].length, 0));
    expect(maxShapeTolerance(kernel.toBREP(shape))).toBeLessThanOrEqual(uncertainty);
  });

  const doc = kernel.importXCAFFromSTEP(text);
  const parts = doc.getRoots().map((label) => doc.getLabelInfo(label));
  expect(parts.map((part) => part.name)).toEqual([name, slot.name, plug.name]);
  // cm and mm: its own triangles are within `DEFLECTION` of the surface, so their volume is within that times the area
  const { volume, surfaceArea } = measureClean(surface);
  const sizes = [[volume, surfaceArea], sizesOf(slot), sizesOf(plug)] as const;
  sizes.forEach(([cm3, cm2], i) => {
    const mesh = kernel.tessellate(parts[i]!.shapeHandle as ShapeHandle, {
      linearDeflection: DEFLECTION,
      angularDeflection: 0.2,
    });
    const off = Math.abs(meshVolume(mesh.positions, mesh.indices) - 1000 * cm3);
    expect(off).toBeLessThanOrEqual(100 * cm2 * DEFLECTION);
  });
  doc.close();
});

/** A fin of each kind of box, as far as the box goes: where its middle lies along the plank, cm. */
const HOLES = [
  ['fcs-ii', 'side', undefined, 20],
  ['fcs-fusion', 'side', undefined, 35],
  ['fcs-x2', 'side', undefined, 50],
  ['futures', 'side', undefined, 70],
  ['futures', 'single', undefined, 100],
  ['futures', 'single', 'futures-10.75', 140],
] as const;

it('cuts the boxes of every system out of a board with a flat bottom, and takes just what they hold inside it', () => {
  const pockets = HOLES.flatMap(([system, blade, longBox, x]) => {
    const set = { system, ...(longBox && { longBox }) } as FinSet;
    return boxesOf(set, { blade, base: 11 } as Fin, false).map(
      (box, i): Pocket => ({
        name: `${system} ${longBox ?? blade} ${i}`,
        ...{ at: [x + box.along, 0, 0], along: [1, 0, 0], inward: [0, 0, 1] },
        layers: box.layers,
      }),
    );
  });
  // cm³: each body less its mouth, which stands out of the bottom
  const held = pockets.reduce((sum, p) => {
    const [mouth] = p.layers;
    const one = sizesOf({ ...p, layers: [mouth!] })[0];
    return sum + sizesOf(p)[0] - (one * POCKET_OUT) / (mouth!.depth + POCKET_OUT);
  }, 0);
  const text = stepOf(built(plank()), { name: 'Plank', date: '2026-01-01T00:00:00', pockets });
  withCheckpoint(kernel, () => {
    const [hull, ...holes] = kernel.getSubShapes(kernel.importStep(text), 'solid');
    const cut = kernel.cutAll(hull!, holes);
    expect(kernel.isValid(cut)).toBe(true);
    expect(kernel.getSubShapes(cut, 'solid')).toHaveLength(1);
    // mm³; and cut out, the board is that much less: a volume of the whole board is good to some 2 in 100,000
    const taken = kernel.getVolume(hull!) - kernel.getVolume(cut);
    // cm³: what each box and the board share is just what the box holds under its mouth
    const shared = holes.reduce((sum, h) => sum + kernel.getVolume(kernel.common(hull!, h)), 0);
    expect(shared / 1000).toBeCloseTo(held, 6);
    expect(Math.abs(taken / 1000 - held)).toBeLessThan(5e-5 * measureClean(built(plank())).volume);
  });
}, 60_000);
