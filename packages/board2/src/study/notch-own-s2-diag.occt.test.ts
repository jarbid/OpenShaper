// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Diagnostic after the S2 trip (notch-own-s2.occt.test.ts: one valid solid, but GProp -3.31e-4 off ours against the
 * 2e-5 gate). Measurement only; no stage depends on it and nothing is tuned. Which instrument is off? geom's own notes call
 * GProp "coarse on B-splines" (geom-core.md: a 1 % sanity check only; the board 0.2 to 2.2 % high elsewhere) and the repo's
 * accurate volume oracle is OpenCascade's own fine mesh (geom/testing/occt `meshVolumeCheck`: bound = curved area x
 * deflection, deflection 0.01 mm).
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run -c vitest.occt.config.ts src/study/notch-own-s2-diag.occt.test.ts
 *
 * WRITTEN BEFORE THE FIRST RUN. PREDICTION (A): OpenCascade's mesh volume of the read-back solid is within its bound of
 * ours (|mesh - ours| / ours under 5e-5), so the S2 trip is GProp's quadrature and not a defect of the solid. FALSIFIER:
 * the mesh volume differs from ours by more than the bound (then the solid itself disagrees with our integral: a face
 * sense or an uncut sliver; report and stop).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { massProperties, surfaceArea, writeStep } from '@openshaper/geom';
import {
  ANGULAR_DEFLECTION,
  DEFLECTION_MM,
  meshVolume,
  OcctKernel,
  withCheckpoint,
} from '@openshaper/geom/testing/occt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ownSolid } from './test-support/notch-own-solid';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const OUT = process.env.COMPILE_OUT ?? 'compile-out';
const NAMES = JSON.parse(process.env.NOTCH_OWN_S2 ?? '["fish-shortboard"]') as string[];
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

study('notch own corners, S2 diagnostic: the volume instrument', () => {
  it('mesh volume against ours', () => {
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
        name: 'notch-own-diag',
        timestamp: '2026-01-01T00:00:00',
      });
      const mp = massProperties(brep);
      const ours = mp.volume.value * 1000;
      const area = brep.faces.reduce((a, f) => a + surfaceArea(f.surface).value, 0);
      for (const deflection of [DEFLECTION_MM, DEFLECTION_MM / 2]) {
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
          `${name}: deflection ${deflection} mm: mesh volume ${r.v.toFixed(3)} mm^3 (${r.tri} triangles) against ours ${ours.toFixed(3)}: relative ${e2((r.v - ours) / ours)}; bound curved area x deflection ${e2(bound / ours)}; GProp relative ${e2((r.gprop - ours) / ours)}; ${Math.abs(r.v - ours) <= bound ? 'WITHIN the bound' : 'OUTSIDE the bound'}`,
        );
      }
    }
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'notch-own-s2-diag.md'), lines.join('\n') + '\n');
    expect(lines.length).toBeGreaterThan(0);
  }, 3_600_000);
});
