// SPDX-License-Identifier: GPL-3.0-or-later
import { analyseMesh, tessellateBoard, validateMesh } from '@openshaper/kernel';
import { parseBrd } from '@openshaper/io';
import { DEFAULT_ANALYSIS } from '@openshaper/render3d/analysis-settings';
import { describe, expect, it } from 'vitest';
import { BOARD_TEMPLATES } from './templates';
import { sanitizeAnalysis, sanitizeShapingLines } from './view-state';

describe('sanitizeAnalysis', () => {
  it('unknown values fall back to defaults field by field', () => {
    const a = sanitizeAnalysis({
      mode: 'bogus',
      opacity: 400,
      curvatureChannel: 'x',
      rangeAuto: 'yes',
      range: { curvature: NaN, slope: 500 },
      contour: { slope: -5 },
      zebra: { direction: 'diag', periodDeg: 1, frame: 'view' },
      validity: 1,
    });
    expect(a.mode).toBe('none');
    expect(a.opacity).toBe(100);
    expect(a.curvatureChannel).toBe('mean');
    expect(a.rangeAuto).toBe(true);
    expect(a.range.curvature).toBe(DEFAULT_ANALYSIS.range.curvature);
    expect(a.range.slope).toBe(90);
    expect(a.contour.slope).toBe(0);
    expect(a.zebra).toEqual({ direction: 'horizontal', periodDeg: 2, frame: 'view' });
    expect(a.validity).toBe(false);
  });
  it('keeps valid settings and upgrades a legacy mode string', () => {
    expect(sanitizeAnalysis('concave').mode).toBe('concave');
    expect(sanitizeAnalysis('nonsense')).toEqual(DEFAULT_ANALYSIS);
    expect(sanitizeAnalysis(undefined)).toEqual(DEFAULT_ANALYSIS);
    const s = { ...DEFAULT_ANALYSIS, mode: 'slope' as const, opacity: 40, validity: true };
    expect(sanitizeAnalysis(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
});

describe('every shipped template', () => {
  for (const t of BOARD_TEMPLATES) {
    it(`${t.name}: closed, consistently wound, analysable`, () => {
      const board = parseBrd(t.brd).board;
      expect(board.crossSections.length).toBeGreaterThanOrEqual(3);
      const mesh = tessellateBoard(board, { targetFaceSize: 0.9, classify: true });
      const v = validateMesh(mesh);
      expect([v.boundaryEdges, v.nonManifoldEdges, v.inconsistentEdges]).toEqual([0, 0, 0]);
      const a = analyseMesh(mesh);
      expect(a.mean.filter(Number.isFinite).length).toBeGreaterThan(a.mean.length * 0.9);
    });
  }
});

describe('sanitizeShapingLines', () => {
  it('drops bad insets and unknown rails, keeps good ones', () => {
    const l = sanitizeShapingLines({
      apex: true,
      deckEdge: 3,
      inset: [2, -1, NaN, 'x', 99, 3.5],
      rails: 'middle',
    });
    expect(l).toMatchObject({ apex: true, deckEdge: false, inset: [2, 3.5], rails: 'both' });
    expect(sanitizeShapingLines(null).inset).toEqual([]);
  });
});
