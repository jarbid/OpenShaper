// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { board } from './board';
import { crossSection } from './cross-section';
import { sectionLandmarks, shapingLines } from './shaping-lines';
import { curvyBoard, polylineSpline } from './test-support/synthetic-boards';

describe('sectionLandmarks', () => {
  it('a parabolic bottom + vertical rail: apex at the rail, tuck where the slope is 1', () => {
    const k = 0.1;
    const ys: number[] = [];
    const zs: number[] = [];
    for (let i = 0; i <= 100; i++) {
      const y = (10 * i) / 100;
      ys.push(y);
      zs.push(k * y * y);
    }
    for (let i = 1; i <= 50; i++) {
      ys.push(10);
      zs.push(10 + (10 * i) / 50);
    }
    for (let i = 1; i <= 50; i++) {
      ys.push(10 - (10 * i) / 50);
      zs.push(20);
    }
    const lm = sectionLandmarks(ys, zs);
    expect(lm.apex[0]).toBeCloseTo(10, 9);
    expect(lm.tuck[0]).toBeCloseTo(1 / (2 * k), 2);
    expect(lm.tuck[1]).toBeCloseTo(k * 25, 2);
    // Deck side: a flat deck meeting a vertical rail turns at the corner.
    expect(lm.deckEdge[0]).toBeGreaterThan(9.5);
    expect(lm.deckEdge[1]).toBeGreaterThan(18);
  });
});

describe('shapingLines on a board', () => {
  it('gives apex, deck edge and tuck for both rails, mirrored, on the surface', () => {
    const lines = shapingLines(curvyBoard(), { stations: 40 });
    const kinds = new Set(lines.map((l) => `${l.kind}:${l.side}`));
    for (const k of ['apex', 'deckEdge', 'tuck']) {
      expect(kinds.has(`${k}:left`) && kinds.has(`${k}:right`), k).toBe(true);
    }
    const apexR = lines.find((l) => l.kind === 'apex' && l.side === 'right')!;
    const apexL = lines.find((l) => l.kind === 'apex' && l.side === 'left')!;
    apexR.points.forEach((p, i) => {
      expect(apexL.points[i]!.y).toBeCloseTo(-p.y, 12);
      expect(p.y).toBeGreaterThan(0);
    });
    // The tuck lies below the apex, the deck edge above it.
    const tuck = lines.find((l) => l.kind === 'tuck' && l.side === 'right')!;
    const deck = lines.find((l) => l.kind === 'deckEdge' && l.side === 'right')!;
    const mid = Math.floor(apexR.points.length / 2);
    expect(tuck.points[mid]!.z).toBeLessThan(apexR.points[mid]!.z);
    expect(deck.points[mid]!.z).toBeGreaterThan(apexR.points[mid]!.z);
  });
  it('inset lines are plan parallels at the asked distance, one per rail', () => {
    const b = (() => {
      const w = 10;
      const sec = (p: number) =>
        crossSection(
          p,
          polylineSpline([
            [0, 0],
            [w, 0],
            [w, 6],
            [0, 6],
          ]),
        );
      return board(
        polylineSpline([
          [0, w],
          [100, w],
        ]),
        polylineSpline([
          [0, 0],
          [100, 0],
        ]),
        polylineSpline([
          [0, 6],
          [100, 6],
        ]),
        [sec(0), sec(50), sec(100)],
        'controlPoint',
      );
    })();
    const lines = shapingLines(b, { stations: 20, insets: [2] });
    const inset = lines.filter((l) => l.kind === 'inset');
    expect(inset).toHaveLength(2);
    for (const p of inset[0]!.points) expect(Math.abs(Math.abs(p.y) - 8)).toBeLessThan(1e-6);
  });
});
