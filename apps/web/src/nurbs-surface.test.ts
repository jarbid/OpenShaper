// SPDX-License-Identifier: GPL-3.0-or-later
/** The marks on the new engine's surface: a seam past its limit is pointed out on both sides, and no other is. */
import { describe, expect, it } from 'vitest';
import { surfaceOf } from './nurbs-surface';
import type { NurbsModel } from './nurbs-viewer';
import type { CleanReadout } from './workers/nurbs-protocol';

const model = (clean?: Partial<CleanReadout>): NurbsModel =>
  ({
    board: null,
    mesh: { positions: new Float32Array(9), normals: new Float32Array(9), indices: [0, 1, 2] },
    summary: clean ? { clean: { seamBudget: 0.05, seamAt: [213, 12, 4], ...clean } } : {},
  }) as unknown as NurbsModel;

describe('surfaceOf', () => {
  it('marks a seam past its limit, on each side of the board', () => {
    expect(surfaceOf(model({ seamDegrees: 0.067 })).marks).toEqual([
      [213, 12, 4],
      [213, -12, 4],
    ]);
  });
  it('marks nothing on a seam inside it, or on another engine’s surface', () => {
    expect(surfaceOf(model({ seamDegrees: 0.05 })).marks).toEqual([]);
    expect(surfaceOf(model()).marks).toEqual([]);
  });
});
