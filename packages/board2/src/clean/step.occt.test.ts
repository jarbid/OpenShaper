// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * OpenCascade reads the board's STEP file as it was meant: a valid closed solid for the board and one for each pocket,
 * with their names and volumes, every face and edge as it was written, and no gap that it had to close.
 */
import {
  maxShapeTolerance,
  meshVolume,
  OcctKernel,
  withCheckpoint,
} from '@openshaper/geom/testing/occt';
import type { ShapeHandle } from '@openshaper/geom/testing/occt';
import { beforeAll, expect, it } from 'vitest';
import { STARTERS } from '../starters';
import { POCKET_OUT } from './budget';
import { measureClean } from './measure';
import type { Pocket } from './pocket';
import { pocketSolid } from './pocket-solid';
import { solidOf } from './solid';
import { stepOf } from './step';
import { BOARDS, built } from './test-support/boards';

let kernel: OcctKernel;
beforeAll(async () => {
  kernel = await OcctKernel.init();
});

const slot: Pocket = {
  ...{ name: 'Boîtier d’aileron', shape: 'slot', length: 17, width: 1.3, depth: 2 },
  ...{ at: [20, 0, 1], along: [1, 0, 0], inward: [0, 0, 1] },
};
const plug: Pocket = { ...slot, name: 'Leash plug', shape: 'plug', length: 3, width: 3 };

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
  const high = 2 + POCKET_OUT;
  const sizes = [
    [volume, surfaceArea],
    [17 * 1.3 * high, 2 * (17 * 1.3 + 17 * high + 1.3 * high)],
    [Math.PI * 1.5 ** 2 * high, 2 * Math.PI * 1.5 * (1.5 + high)],
  ] as const;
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
