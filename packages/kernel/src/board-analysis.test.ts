// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONCAVE_ORACLE_CM } from './analysis-tolerances';
import { analyseMesh, validateMesh } from './surface-analysis';
import { tessellateBoard } from './tessellate';
import { parseBrdGeometry } from './test-support/brd-geometry';
import { board, getLength } from './board';
import { knotFromArray } from './knot';
import { crossSection } from './cross-section';
import { knot } from './knot';
import { splineFromKnots } from './bezier-spline';
import { polylineSpline, curvyBoard } from './test-support/synthetic-boards';
import { vec2 } from './vec2';

const here = dirname(fileURLToPath(import.meta.url));
const golden = resolve(here, '../../../docs/specs/golden');

describe('board meshes', () => {
  for (const name of ['shortboard', 'funboard', 'longboard']) {
    it(`${name}: closed, consistently wound, classified`, () => {
      const b = parseBrdGeometry(readFileSync(resolve(golden, `${name}.brd`), 'utf8'));
      const m = tessellateBoard(b, { targetFaceSize: 0.9, classify: true });
      const v = validateMesh(m);
      expect(v.boundaryEdges).toBe(0);
      expect(v.nonManifoldEdges).toBe(0);
      expect(v.inconsistentEdges).toBe(0);
      expect(m.tuckZ).toBeDefined();
      const a = analyseMesh(m);
      const finite = a.mean.filter((x) => Number.isFinite(x)).length;
      expect(finite).toBeGreaterThan(a.mean.length * 0.9);
    });
  }
  it('classify does not change positions or indices', () => {
    const b = curvyBoard();
    const plain = tessellateBoard(b, { targetFaceSize: 1 });
    const cls = tessellateBoard(b, { targetFaceSize: 1, classify: true });
    expect(Array.from(cls.positions)).toEqual(Array.from(plain.positions));
    expect(Array.from(cls.indices)).toEqual(Array.from(plain.indices));
  });
  it('flat-bottomed box board: concave depth is 0 everywhere on the bottom', () => {
    const w = 10;
    const t = 8;
    const sec = (pos: number) =>
      crossSection(
        pos,
        polylineSpline([
          [0, 0],
          [w, 0],
          [w, t],
          [0, t],
        ]),
      );
    const outline = polylineSpline([
      [0, w],
      [100, w],
    ]);
    const flat = polylineSpline([
      [0, 0],
      [100, 0],
    ]);
    const deck = polylineSpline([
      [0, t],
      [100, t],
    ]);
    const b = board(outline, flat, deck, [sec(0), sec(50), sec(100)], 'controlPoint');
    const m = tessellateBoard(b, { targetFaceSize: 1, classify: true });
    const a = analyseMesh(m);
    let seen = 0;
    for (let i = 0; i < a.concave.length; i++) {
      if (m.bottomWeight![i] === 1 && m.masked![i] === 0) {
        seen++;
        expect(Math.abs(a.concave[i]!)).toBeLessThan(CONCAVE_ORACLE_CM);
      }
    }
    expect(seen).toBeGreaterThan(50);
  });

  it('parabolic bottom matches the closed form depth = k (y² − yTuck²)', () => {
    // Bottom z = k y² (an exact cubic bezier); the profile reaches 45° at y = 1/(2k).
    const w = 10;
    const k = 0.1;
    const t = 20;
    const prof = () =>
      splineFromKnots([
        knot(vec2(0, 0), vec2(0, 0), vec2(w / 3, 0)),
        knot(vec2(w, k * w * w), vec2((2 * w) / 3, (k * w * w) / 3), vec2(w, k * w * w + 1)),
        knot(vec2(w, t), vec2(w, t - 1), vec2(w - 1, t)),
        knot(vec2(0, t), vec2(w / 2, t), vec2(0, t)),
      ]);
    const outline = polylineSpline([
      [0, w],
      [100, w],
    ]);
    const flat = polylineSpline([
      [0, 0],
      [100, 0],
    ]);
    const deck = polylineSpline([
      [0, t],
      [100, t],
    ]);
    const b = board(
      outline,
      flat,
      deck,
      [crossSection(0, prof()), crossSection(50, prof()), crossSection(100, prof())],
      'controlPoint',
    );
    const m = tessellateBoard(b, { targetFaceSize: 0.5, classify: true });
    const a = analyseMesh(m);
    const yT = 1 / (2 * k);
    let seen = 0;
    for (let i = 0; i < a.concave.length; i++) {
      const x = m.positions[i * 3]!;
      if (m.bottomWeight![i] !== 1 || x < 20 || x > 80) continue;
      const y = Math.abs(m.positions[i * 3 + 1]!);
      seen++;
      expect(Math.abs(a.concave[i]! - k * (y * y - yT * yT))).toBeLessThan(CONCAVE_ORACLE_CM);
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('swallow tail (cutout path): welded seams are not boundaries', () => {
    const shortboard = parseBrdGeometry(readFileSync(resolve(golden, 'shortboard.brd'), 'utf8'));
    const L = getLength(shortboard);
    const third = (ax: number, ay: number, bx: number, by: number): [number, number] => [
      ax + (bx - ax) / 3,
      ay + (by - ay) / 3,
    ];
    const outline = splineFromKnots([
      knotFromArray([18, 0, 18, 0, ...third(18, 0, 0, 9)], false, false),
      knotFromArray([0, 9, ...third(0, 9, 18, 0), ...third(0, 9, 90, 23.5)], false, false),
      knotFromArray([90, 23.5, ...third(90, 23.5, 0, 9), ...third(90, 23.5, L, 0)], false, false),
      knotFromArray([L, 0, ...third(L, 0, 90, 23.5), L, 0], false, false),
    ]);
    const b = board(
      outline,
      shortboard.bottom,
      shortboard.deck,
      shortboard.crossSections,
      shortboard.interpolationType,
      shortboard.fins,
    );
    const m = tessellateBoard(b, { targetFaceSize: 0.9, classify: true });
    const v = validateMesh(m);
    // The stringer seam and the notch walls weld shut: no open boundary anywhere.
    expect(v.boundaryEdges).toBe(0);
    // Known finding (docs/design/surface-analysis.md): the loft keeps zero-width sheets
    // at a collapsed tip, doubled across the two half-shells. They are the only
    // non-manifold / mis-wound edges, and they sit within 1 cm of a tip.
    const nearTip = (seg: Float32Array): boolean => {
      for (let i = 0; i < seg.length; i += 3) {
        if (seg[i]! > 1 && seg[i]! < getLength(b) - 1) return false;
      }
      return true;
    };
    expect(nearTip(v.nonManifoldSegments)).toBe(true);
    expect(nearTip(v.inconsistentSegments)).toBe(true);
    expect(m.masked!.some((x) => x === 1)).toBe(true);
  });
});
