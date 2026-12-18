// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Stage S2b (round n3) of docs/design/convert-decisions-1.md sections B4 and E: the swallow-shortboard solid built the
 * same own-corner way as the fish's (`ownSolid`: each fill on its own corner, W x2, least-squares column, one common ring
 * cut at both corners), read back by OpenCascade. The routine volume check is the owner's (section E): OpenCascade's mesh
 * volume at 0.5 mm linear deflection, relative error at most 5e-3 against geom's massProperties of the same B-rep. (The
 * one-off 2e-5 check at 0.0025 mm is not a gate here; `NOTCH_OWN_DEFL` can add deflections to this test's sweep.)
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm exec vitest run -c vitest.occt.config.ts src/study/notch-own-s2b.occt.test.ts
 *
 * WRITTEN BEFORE THE FIRST RUN (committed first).
 *
 * PREDICTION (A, from the fish: -2.59e-3 at 0.5 mm, -1.26e-3 at 0.25, linear in deflection):
 *  P1 one valid solid: geom's checkBrep ok; OpenCascade type solid, isValid true, 1 solid; an inside point inside, a far
 *     point outside. Topology as the fish's (8 faces, 18 edges, 12 vertices); a different count is reported, not a trip.
 *  P2 mesh volume at 0.5 mm within -1.5e-3 to -4e-3 of ours (the swallow has the same ring and a deeper notch than the
 *     fish; the mesh error is area times deflection over volume, so close to the fish's), and so inside 5e-3.
 * FALSIFIER (stop; report the numbers; tune nothing): not exactly one valid solid (checkBrep not ok, type not solid,
 * isValid false, solids not 1, inside not inside, outside inside), or |relative mesh volume error at 0.5 mm| above 5e-3.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkBrep, massProperties, surfacePoint, writeStep } from '@openshaper/geom';
import {
  ANGULAR_DEFLECTION,
  maxShapeTolerance,
  meshVolume,
  OcctKernel,
  withCheckpoint,
} from '@openshaper/geom/testing/occt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ownSolid } from './test-support/notch-own-solid';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const OUT = process.env.COMPILE_OUT ?? 'compile-out';
const NAME = process.env.NOTCH_OWN_S2B ?? 'swallow-shortboard';
const DEFLECTIONS = JSON.parse(process.env.NOTCH_OWN_DEFL ?? '[0.5]') as number[];
const GATE = 5e-3;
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

study('notch own corners, S2b: the swallow solid', () => {
  it('one valid solid, mesh volume at 0.5 mm', () => {
    const lines: string[] = [];
    const say = (l: string): void => {
      lines.push(l);
      console.log(l);
    };
    const { brep, deck, bottom, maxEnd } = ownSolid(NAME);
    const check = checkBrep(brep);
    const out = writeStep(brep, {
      fileUnit: 'mm',
      modelUnit: 'cm',
      pcurves: 'trimmedOnly',
      originatingSystem: 'OpenShaper',
      name: 'notch-own-s2b',
      timestamp: '2026-01-01T00:00:00',
    });
    const mp = massProperties(brep);
    const ours = mp.volume.value * 1000;
    const um = 0.5 * (deck.F.sN + deck.F.sT);
    const a = surfacePoint(deck.F.surface, um, 0.5);
    const b = surfacePoint(bottom.F.surface, um, 0.5);
    const inside = { x: 5 * (a.x + b.x), y: 0, z: 5 * (a.z + b.z) };
    const facts = withCheckpoint(kernel, () => {
      const shape = kernel.importStep(out.text);
      const body = kernel.getShapeType(shape) === 'solid' ? shape : null;
      const meshes = DEFLECTIONS.map((d) => {
        const m = kernel.tessellate(shape, {
          linearDeflection: d,
          angularDeflection: ANGULAR_DEFLECTION,
        });
        return { d, v: meshVolume(m.positions, m.indices), tri: m.indices.length / 3 };
      });
      return {
        type: kernel.getShapeType(shape),
        valid: kernel.isValid(shape),
        solids: kernel.subShapeCount(shape, 'solid'),
        faces: kernel.subShapeCount(shape, 'face'),
        edges: kernel.subShapeCount(shape, 'edge'),
        vertices: kernel.subShapeCount(shape, 'vertex'),
        grown: maxShapeTolerance(kernel.toBREP(shape)),
        inside: body ? kernel.containsPoint(body, inside) : null,
        outside: body ? kernel.containsPoint(body, { x: 1e4, y: 1e4, z: 1e4 }) : null,
        meshes,
      };
    });
    const valid =
      check.ok &&
      facts.type === 'solid' &&
      facts.valid &&
      facts.solids === 1 &&
      facts.inside === true &&
      facts.outside === false;
    say(`\n## ${NAME}`);
    say(
      `checkBrep ok ${check.ok}; max edge gap ${check.maxEdgeGap} cm; segment ends within ${e2(maxEnd)} cm`,
    );
    say(
      `OCCT: type ${facts.type}, valid ${facts.valid}, solids ${facts.solids}, faces ${facts.faces}, edges ${facts.edges}, vertices ${facts.vertices}, grown tolerance ${facts.grown}, inside ${facts.inside}, outside ${facts.outside}`,
    );
    say(`volume: ours ${ours.toFixed(3)} mm^3`);
    let volOk = true;
    for (const m of facts.meshes) {
      const rel = (m.v - ours) / ours;
      const gated = m.d === 0.5;
      if (gated && Math.abs(rel) > GATE) volOk = false;
      say(
        `mesh volume at ${m.d} mm: ${m.v.toFixed(3)} mm^3 (${m.tri} triangles), relative ${e2(rel)}${gated ? `; gate ${GATE}: ${Math.abs(rel) <= GATE ? 'met' : 'TRIP'}` : ' (not a gate)'}`,
      );
    }
    say(`VERDICT ${NAME}: ${valid && volOk ? 'holds' : 'TRIPS (see above)'}`);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'notch-own-s2b.md'), lines.join('\n') + '\n');
    expect(lines.length).toBeGreaterThan(0);
  }, 3_600_000);
});
