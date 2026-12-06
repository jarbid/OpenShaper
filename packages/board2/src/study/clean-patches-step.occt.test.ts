// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The per-element board's STEP (docs/design/clean-patches.md, section 3): the Shortboard built
 * as ten faces (deck, bottom, two deck rails, two tucks, each cap above and below the outline),
 * each an untrimmed rectangle of its own sheet, assembled by `geom` (one edge per seam), written
 * by `geom`'s writer and read back by OpenCascade, as `clean-step.occt.test.ts` does for the one
 * net. A study, run on demand:
 *
 *   COMPILE_STUDY=1 pnpm --filter @openshaper/board2 exec vitest run -c vitest.occt.config.ts src/study/clean-patches-step.occt.test.ts --disableConsoleIntercept
 *
 * `PATCH_CUTS` (the cap seams' s, default `[0.05, 0.95]`), `PATCH_TIE` (`column` default, or `exact`) and `PATCH_METRIC` (`scaled` default, or
 * `parametric`) choose the body's construction. OpenCascade's validity check does not see a
 * surface folding over itself, so every read-back face also runs through a fold test of its
 * own on OpenCascade's own evaluation (as in `clean-step.occt.test.ts`).
 */
import { checkBrep, massProperties, surfacePoint, writeStep } from '@openshaper/geom';
import { maxShapeTolerance, OcctKernel, withCheckpoint } from '@openshaper/geom/testing/occt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runNative } from './test-support/clean-native';
import {
  brepOf,
  chainLayout,
  elementsOf,
  reducedCuts,
  reducedOf,
} from './test-support/clean-patches';
import type { ChainMetric, TieKind } from './test-support/clean-patches';
import { runProbe } from './test-support/clean-probe';
import { foldGrid } from './test-support/clean-tips';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');

let kernel: OcctKernel;
let mark = 0;
beforeAll(async () => {
  if (process.env.COMPILE_STUDY !== '1') return;
  kernel = await OcctKernel.init();
  mark = kernel.checkpoint();
});
afterAll(() => {
  if (process.env.COMPILE_STUDY === '1') kernel.releaseSince(mark);
});

/**
 * The fold test on one read-back face (module comment): pairs of neighbouring grid samples
 * whose normals (central differences of OpenCascade's own surface points, mm) are more than 90
 * degrees apart, and the u stretches where they lie.
 */
function readBackFolds(face: Parameters<OcctKernel['uvBounds']>[0]): {
  flips: number;
  skipped: number;
  at: string;
} {
  const b = kernel.uvBounds(face);
  const us = Array.from(foldGrid(), (t) => b.uMin + (b.uMax - b.uMin) * t);
  const NV = 241;
  const vs = Array.from({ length: NV }, (_, j) => b.vMin + ((b.vMax - b.vMin) * (j + 0.5)) / NV);
  const P = (u: number, v: number) => kernel.pointOnSurface(face, u, v);
  const nrm: (number[] | null)[] = [];
  let skipped = 0;
  for (const u of us) {
    const du = 1e-3 * Math.min(u - b.uMin, b.uMax - u, 1e-4) + 1e-12;
    for (const v of vs) {
      const dv = 1e-6 * (b.vMax - b.vMin);
      const a = P(u + du, v);
      const c = P(u - du, v);
      const e = P(u, v + dv);
      const f = P(u, v - dv);
      const su = [a.x - c.x, a.y - c.y, a.z - c.z];
      const sv = [e.x - f.x, e.y - f.y, e.z - f.z];
      const n = [
        su[1]! * sv[2]! - su[2]! * sv[1]!,
        su[2]! * sv[0]! - su[0]! * sv[2]!,
        su[0]! * sv[1]! - su[1]! * sv[0]!,
      ];
      const l = Math.hypot(n[0]!, n[1]!, n[2]!);
      if (!(l > 0)) {
        skipped++;
        nrm.push(null);
      } else nrm.push(n.map((x) => x / l));
    }
  }
  let flips = 0;
  const hit: number[] = [];
  const dot = (p: number[], q: number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
  for (let i = 0; i < us.length; i++)
    for (let j = 0; j < NV; j++) {
      const n = nrm[i * NV + j];
      if (!n) continue;
      const left = j > 0 ? nrm[i * NV + j - 1] : null;
      const prev = i > 0 ? nrm[(i - 1) * NV + j] : null;
      if ((left && dot(n, left) < 0) || (prev && dot(n, prev) < 0)) {
        flips++;
        hit.push((us[i]! - b.uMin) / (b.uMax - b.uMin));
      }
    }
  hit.sort((x, y) => x - y);
  const at =
    hit.length === 0 ? '-' : `${hit[0]!.toExponential(2)} to ${hit[hit.length - 1]!.toFixed(5)}`;
  return { flips, skipped, at };
}

study('clean patches: STEP of the per-element board', () => {
  it('shortboard: ten faces written and read back by OCCT', () => {
    const gs = [0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 0.95];
    const railTs = [0.25, 0.5, 0.75];
    const p = runProbe({
      board: 'shortboard',
      gs,
      railTs,
      tuckTs: railTs,
      k: 'outline',
      contours: 'lines',
    });
    const lay = chainLayout(gs, railTs, railTs);
    const kind = (process.env.PATCH_TIE ?? 'column') as TieKind;
    const metric = (process.env.PATCH_METRIC ?? 'scaled') as ChainMetric;
    const cuts = JSON.parse(process.env.PATCH_CUTS ?? '[0.05, 0.95]') as [number, number];
    const el = elementsOf(p.builder, lay, kind, metric, cuts);
    const k = p.k;
    const t0 = performance.now();
    const brep = brepOf(el.faces);
    const check = checkBrep(brep);
    const out = writeStep(brep, {
      fileUnit: 'mm',
      modelUnit: 'cm',
      pcurves: 'trimmedOnly',
      originatingSystem: 'OpenShaper',
      name: 'clean-patches-study',
      timestamp: '2026-01-01T00:00:00',
    });
    const writeMs = performance.now() - t0;
    const mp = massProperties(brep);
    const x = 0.5 * (k.built.xiMin + k.built.xiMax);
    const panels = k.mesh.panels;
    const inside = { x: 10 * x, y: 0, z: 10 * 0.5 * (panels.deck(x, 0) + panels.bottom(x, 0)) };
    const controls = el.faces.reduce((n, f) => n + f.surface.u.count * f.surface.v.count, 0);
    const facts = withCheckpoint(kernel, () => {
      const shape = kernel.importStep(out.text);
      const body = kernel.getShapeType(shape) === 'solid' ? shape : null;
      return {
        type: kernel.getShapeType(shape),
        valid: kernel.isValid(shape),
        solids: kernel.subShapeCount(shape, 'solid'),
        shells: kernel.subShapeCount(shape, 'shell'),
        faces: kernel.subShapeCount(shape, 'face'),
        edges: kernel.subShapeCount(shape, 'edge'),
        vertices: kernel.subShapeCount(shape, 'vertex'),
        grown: maxShapeTolerance(kernel.toBREP(shape)),
        gprop: kernel.getVolume(shape),
        inside: body ? kernel.containsPoint(body, inside) : null,
        outside: body ? kernel.containsPoint(body, { x: 1e4, y: 1e4, z: 1e4 }) : null,
        folds: kernel.getSubShapes(shape, 'face').map((f) => readBackFolds(f)),
      };
    });
    console.log(
      [
        `body ${kind} ties, ${metric} energy; faces: ${el.faces.map((f) => `${f.name} ${f.surface.u.count}x${f.surface.v.count}`).join(', ')}; ${controls} controls in the file`,
        `checkBrep ok ${check.ok}; max edge gap ${check.maxEdgeGap} cm; issues ${check.issues.map((i) => i.code).join(',')}`,
        `STEP: ${out.text.length} bytes; ${out.stats.entities} entities; uncertainty ${out.stats.uncertainty} mm; write ${writeMs.toFixed(0)} ms`,
        `our volume ${(mp.volume.value / 1000).toFixed(4)} L; OCCT GProp ${(facts.gprop / 1e6).toFixed(4)} L`,
        `OCCT: ${JSON.stringify(facts)}`,
      ].join('\n'),
    );
    expect(out.text.length).toBeGreaterThan(0);
  }, 900_000);
  it.each(['shortboard', 'fish-shortboard', 'swallow-shortboard'])(
    '%s on the native route: six faces (docs/design/clean-reduced.md) written and read back by OCCT',
    (board) => {
      const gs = [0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 0.95];
      const railTs = [0.25, 0.5, 0.75];
      const p = runNative({ board, gs, railTs, tuckTs: railTs, contours: 'lines' });
      const lay = chainLayout(gs, railTs, railTs);
      const cuts = reducedCuts(p, lay);
      const R = reducedOf(p.builder, lay, 'column', 'scaled', cuts);
      const brep = brepOf(R.faces);
      const check = checkBrep(brep);
      const out = writeStep(brep, {
        fileUnit: 'mm',
        modelUnit: 'cm',
        pcurves: 'trimmedOnly',
        originatingSystem: 'OpenShaper',
        name: 'clean-reduced-study',
        timestamp: '2026-01-01T00:00:00',
      });
      const mp = massProperties(brep);
      // a point inside: on the stringer, halfway between the deck's and the bottom's mid-body
      const [deckF, , bottomF] = R.faces.map((f) => f.surface);
      const um = 0.5 * (deckF!.u.domain[0] + deckF!.u.domain[1]);
      const top = surfacePoint(deckF!, um, 0.5);
      const bot = surfacePoint(bottomF!, um, 3.5);
      const inside = { x: 10 * top.x, y: 0, z: 10 * 0.5 * (top.z + bot.z) };
      const facts = withCheckpoint(kernel, () => {
        const shape = kernel.importStep(out.text);
        const body = kernel.getShapeType(shape) === 'solid' ? shape : null;
        return {
          type: kernel.getShapeType(shape),
          valid: kernel.isValid(shape),
          solids: kernel.subShapeCount(shape, 'solid'),
          faces: kernel.subShapeCount(shape, 'face'),
          edges: kernel.subShapeCount(shape, 'edge'),
          vertices: kernel.subShapeCount(shape, 'vertex'),
          grown: maxShapeTolerance(kernel.toBREP(shape)),
          gprop: kernel.getVolume(shape),
          inside: body ? kernel.containsPoint(body, inside) : null,
          outside: body ? kernel.containsPoint(body, { x: 1e4, y: 1e4, z: 1e4 }) : null,
          folds: kernel.getSubShapes(shape, 'face').map((f) => readBackFolds(f)),
        };
      });
      console.log(
        [
          `${board}: cuts ${cuts.map((c) => c.toFixed(4)).join(', ')}; faces ${R.faces.map((f) => `${f.name} ${f.surface.u.count}x${f.surface.v.count}`).join(', ')}`,
          `checkBrep ok ${check.ok}; max edge gap ${check.maxEdgeGap} cm; issues ${check.issues.map((i) => i.code).join(',')}`,
          `STEP: ${out.text.length} bytes; ${out.stats.entities} entities; uncertainty ${out.stats.uncertainty} mm`,
          `our volume ${(mp.volume.value / 1000).toFixed(6)} L; OCCT GProp ${(facts.gprop / 1e6).toFixed(6)} L`,
          `OCCT: ${JSON.stringify(facts)}`,
        ].join('\n'),
      );
      expect(check.ok).toBe(true);
      expect(facts.type).toBe('solid');
      expect(facts.valid).toBe(true);
      expect(facts.faces).toBe(6);
      expect(facts.edges).toBe(12);
      expect(facts.vertices).toBe(8);
      expect(facts.inside).toBe(true);
      expect(facts.outside).toBe(false);
    },
    900_000,
  );
});
