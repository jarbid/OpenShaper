// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * S2 REDO (round n2). The owner approved the volume gate by OpenCascade's own mesh volume in place of GProp, with the
 * repo's mesh-oracle bound; the 2e-5 (0.002 %) target is NOT loosened. This test sweeps the mesh deflection and states
 * what the mesh oracle achieves against 2e-5, for the fish-shortboard solid (one valid solid is S2's first count and
 * held in n1; it is re-read here).
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run -c vitest.occt.config.ts src/study/notch-own-s2-redo.occt.test.ts
 *
 * WRITTEN BEFORE THE FIRST RUN. PREDICTION (A, from n1: -8.61e-5 at 0.01 mm, -4.71e-5 at 0.005 mm, ratio 1.83, near linear
 * in deflection): the mesh volume stays inside the repo's bound (curved area x deflection) at every deflection; the
 * relative difference to ours shrinks about linearly with deflection (-2.5e-5 at 0.0025, -1.3e-5 at 0.00125), so the
 * 2e-5 target is met only at a deflection of about 0.002 mm or finer, and NOT at the repo's 0.01 or at 0.005.
 * FALSIFIER (the owner's stop rule): the mesh oracle misses 2e-5 at the deflection the repo uses (0.01 mm) -> STOP,
 * report the sweep, the owner sets the volume bound; the swallow is then not run. A second falsifier: the difference
 * does not shrink with deflection (it plateaus above 2e-5), which would say the solid and our integral disagree.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { massProperties, surfaceArea, writeStep } from '@openshaper/geom';
import {
  ANGULAR_DEFLECTION,
  meshVolume,
  OcctKernel,
  withCheckpoint,
} from '@openshaper/geom/testing/occt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ownSolid } from './test-support/notch-own-solid';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const OUT = process.env.COMPILE_OUT ?? 'compile-out';
const NAMES = JSON.parse(process.env.NOTCH_OWN_S2 ?? '["fish-shortboard"]') as string[];
const DEFLECTIONS = JSON.parse(
  process.env.NOTCH_OWN_DEFL ?? '[0.02,0.01,0.005,0.0025,0.00125]',
) as number[];
const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));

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

study('notch own corners, S2 redo: volume by the mesh oracle', () => {
  it('mesh volume sweep against ours', () => {
    const lines: string[] = [];
    const say = (l: string): void => {
      lines.push(l);
      console.log(l);
    };
    for (const name of NAMES) {
      const { brep } = ownSolid(name);
      const out = writeStep(brep, {
        fileUnit: 'mm',
        modelUnit: 'cm',
        pcurves: 'trimmedOnly',
        originatingSystem: 'OpenShaper',
        name: 'notch-own-redo',
        timestamp: '2026-01-01T00:00:00',
      });
      const mp = massProperties(brep);
      const ours = mp.volume.value * 1000;
      const area = brep.faces.reduce((a, f) => a + surfaceArea(f.surface).value, 0);
      for (const deflection of DEFLECTIONS) {
        const r = withCheckpoint(kernel, () => {
          const shape = kernel.importStep(out.text);
          const m = kernel.tessellate(shape, {
            linearDeflection: deflection,
            angularDeflection: ANGULAR_DEFLECTION,
          });
          return {
            v: meshVolume(m.positions, m.indices),
            gprop: kernel.getVolume(shape),
            tri: m.indices.length / 3,
          };
        });
        const bound = area * 100 * deflection;
        say(
          `${name}: deflection ${deflection} mm: mesh volume ${r.v.toFixed(3)} mm^3 (${r.tri} triangles) against ours ${ours.toFixed(3)}: relative ${e2((r.v - ours) / ours)}; bound curved area x deflection ${e2(bound / ours)}; GProp relative ${e2((r.gprop - ours) / ours)}; ${Math.abs(r.v - ours) <= bound ? 'WITHIN the bound' : 'OUTSIDE the bound'}; ${Math.abs((r.v - ours) / ours) <= 2e-5 ? 'MEETS' : 'MISSES'} 2e-5`,
        );
      }
    }
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'notch-own-s2-redo.md'), lines.join('\n') + '\n');
    expect(lines.length).toBeGreaterThan(0);
  }, 3_600_000);
});
