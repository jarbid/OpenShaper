// SPDX-License-Identifier: GPL-3.0-or-later
import type { BoardMesh } from '@openshaper/kernel';
import { BufferAttribute, BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ANALYSIS } from './analysis-settings';
import { attachFieldAttributes, resolveRange, robustExtent, sampleField } from './analysis';

const meshWithFields = (n: number): BoardMesh => ({
  positions: new Float32Array(n * 3),
  normals: new Float32Array(n * 3),
  indices: new Uint32Array([0, 1, 2]),
  analysis: {
    mean: Float32Array.from({ length: n }, (_, i) => (i === 0 ? NaN : i * 0.01)),
    gaussian: new Float32Array(n),
    maxCurvature: new Float32Array(n),
    slope: new Float32Array(n),
    concave: Float32Array.from({ length: n }, (_, i) => (i === 1 ? NaN : 0)),
    medianEdge: 1,
  },
});

describe('attachFieldAttributes', () => {
  it('adds attributes to the same geometry, NaN → 0 with a validity flag', () => {
    const n = 4;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    const before = g.getAttribute('position');
    expect(attachFieldAttributes(g, meshWithFields(n))).toBe(true);
    expect(g.getAttribute('position')).toBe(before); // untouched: no rebuild
    expect(g.getAttribute('aMean')!.getX(0)).toBe(0);
    expect(g.getAttribute('aValid')!.getX(0)).toBe(0);
    expect(g.getAttribute('aValid')!.getX(2)).toBe(1);
    expect(g.getAttribute('aValid')!.getY(1)).toBe(0);
  });
  it('refuses a mesh of another size', () => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
    expect(attachFieldAttributes(g, meshWithFields(4))).toBe(false);
  });
});

describe('ranges', () => {
  it('auto extent is a robust percentile, ignoring NaN and a lone spike', () => {
    const v = Float32Array.from({ length: 1000 }, (_, i) => (i === 7 ? NaN : i === 9 ? 1e6 : 1));
    expect(robustExtent(v, true)).toBe(1);
  });
  it('manual curvature range is a radius: extent = 1 / r', () => {
    const r = resolveRange(
      {
        ...DEFAULT_ANALYSIS,
        rangeAuto: false,
        range: { ...DEFAULT_ANALYSIS.range, curvature: 20 },
      },
      'curvature',
      null,
    );
    expect(r.extent).toBeCloseTo(0.05, 12);
    expect(r.diverging).toBe(true);
  });
  it('the max-magnitude channel is sequential; slope too', () => {
    expect(
      resolveRange({ ...DEFAULT_ANALYSIS, curvatureChannel: 'max' }, 'curvature', null).diverging,
    ).toBe(false);
    expect(resolveRange(DEFAULT_ANALYSIS, 'slope', null).diverging).toBe(false);
    expect(resolveRange(DEFAULT_ANALYSIS, 'concave', null).diverging).toBe(true);
  });
});

describe('sampleField', () => {
  it('interpolates barycentrically; a masked corner makes it NaN', () => {
    const v = Float32Array.from([0, 2, 4, NaN]);
    expect(sampleField(v, [0, 1, 2], [0.5, 0.25, 0.25])).toBeCloseTo(1.5, 12);
    expect(Number.isNaN(sampleField(v, [0, 1, 3], [1, 0, 0]))).toBe(true);
  });
});
