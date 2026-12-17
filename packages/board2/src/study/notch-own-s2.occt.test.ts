// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Stage S2 of docs/design/convert-decisions-1.md section B4: does OpenCascade build the solid when each fill sits on its
 * OWN corner? The fish-shortboard first, the swallow-shortboard only if the fish holds. Deck and bottom are S1's fills
 * (own corner at -135 degrees, W x2, least-squares column) on one common ring (the band refined from the lower corner on,
 * exact); the ring is cut at both corners into rail +/-, strip +/- (between the two corners), nose and tail, the fills are
 * not cut, and their sides carry a vertex where the ring's cuts meet them (test-support/notch-own-brep.ts). Written to
 * STEP by geom (`pcurves: 'trimmedOnly'`) and read back by OpenCascade, as clean-patches-step.occt.test.ts does. A study:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> pnpm --filter @openshaper/board2 exec vitest run -c vitest.occt.config.ts src/study/notch-own-s2.occt.test.ts
 *
 * WRITTEN BEFORE THE FIRST RUN (committed first).
 *
 * PREDICTIONS (A, before any run).
 *  P1 One valid solid: geom's checkBrep ok; OpenCascade reads type solid, isValid true, 1 solid, 8 faces, 18 edges,
 *     12 vertices (Euler: 12 - 18 + 8 = 2; vertices at the nose, cut 1 and cut 2, four on each); a point between the deck
 *     and the bottom at mid-body is inside, a far point outside. Edges can be split by vertices without cutting a face,
 *     so the owner's "provided OpenCascade builds the solid" holds.
 *  P2 Volume: OpenCascade's GProp against geom's massProperties of the same B-rep, relative difference 1e-7 to 1e-5.
 *  P3 The grown tolerance after read-back (maxShapeTolerance) stays at or under 1e-3 mm (the edges are shared controls,
 *     the fills' edge columns equal the ring's feet to 1e-13 cm).
 *
 * FALSIFIER (stop; report the numbers; tune nothing): not one valid solid (checkBrep not ok, OpenCascade's type not
 * solid, isValid false, solids not 1, the inside point not inside or the outside point inside), or the volume more than
 * 0.002 % (2e-5) off ours. If OpenCascade refuses, the owner's recorded fallback is a minimax shared-s rule (an Opus
 * note, not written here).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkBrep, massProperties, surfacePoint, writeStep } from '@openshaper/geom';
import { maxShapeTolerance, OcctKernel, withCheckpoint } from '@openshaper/geom/testing/occt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boardRunOf } from './test-support/clean-run';
import { notchedFaces, brepOfSegments } from './test-support/notch-own-brep';
import { ownCorner } from './test-support/notch-own';
import { notchFill, refineTail } from './test-support/notch-trim';
import type { Which } from './test-support/notch-trim';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');
const OUT = process.env.COMPILE_OUT ?? 'compile-out';
const NAMES = JSON.parse(
  process.env.NOTCH_OWN_S2 ?? '["fish-shortboard","swallow-shortboard"]',
) as string[];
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

study('notch own corners, S2: OpenCascade solid', () => {
  it('fish first, swallow if the fish holds', () => {
    const lines: string[] = [];
    const say = (l: string): void => {
      lines.push(l);
      console.log(l);
    };
    let held = true;
    for (const name of NAMES) {
      if (!held) {
        say(`\n## ${name}: not run (an earlier board tripped the falsifier)`);
        continue;
      }
      const run0 = boardRunOf(name);
      const own = { deck: ownCorner(run0, 'deck'), bottom: ownCorner(run0, 'bottom') };
      // one common ring: the band refined from the lower corner on (exact), then W x1 on it
      const band = refineTail(run0.band, Math.min(own.deck.s, own.bottom.s));
      const run = { ...run0, band };
      const fill = (which: Which) => notchFill(run, which, own[which], 1, 'lsq');
      const deck = fill('deck');
      const bottom = fill('bottom');
      const { brep, maxEnd } = brepOfSegments(
        notchedFaces(
          band,
          deck.F.sN,
          { surface: deck.F.surface, sN: deck.F.sN, sT: deck.F.sT, tag: 'dk' },
          { surface: bottom.F.surface, sN: bottom.F.sN, sT: bottom.F.sT, tag: 'bt' },
        ),
      );
      const check = checkBrep(brep);
      const out = writeStep(brep, {
        fileUnit: 'mm',
        modelUnit: 'cm',
        pcurves: 'trimmedOnly',
        originatingSystem: 'OpenShaper',
        name: 'notch-own-study',
        timestamp: '2026-01-01T00:00:00',
      });
      const mp = massProperties(brep);
      const um = 0.5 * (deck.F.sN + deck.F.sT);
      const a = surfacePoint(deck.F.surface, um, 0.5);
      const b = surfacePoint(bottom.F.surface, um, 0.5);
      const inside = { x: 5 * (a.x + b.x), y: 0, z: 5 * (a.z + b.z) };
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
        };
      });
      const ours = mp.volume.value * 1000; // cm^3 to mm^3
      const rel = (facts.gprop - ours) / ours;
      const ok =
        check.ok &&
        facts.type === 'solid' &&
        facts.valid &&
        facts.solids === 1 &&
        facts.inside === true &&
        facts.outside === false &&
        Math.abs(rel) <= 2e-5;
      held &&= ok;
      say(
        `\n## ${name}: own corners deck s ${own.deck.s.toFixed(5)}, bottom s ${own.bottom.s.toFixed(5)}`,
      );
      say(
        `checkBrep ok ${check.ok}; max edge gap ${check.maxEdgeGap} cm; issues ${check.issues.map((i) => i.code).join(',')}; segment ends within ${e2(maxEnd)} cm of their edge's ends`,
      );
      say(
        `STEP: ${out.text.length} bytes; ${out.stats.entities} entities; uncertainty ${out.stats.uncertainty} mm`,
      );
      say(
        `volume: ours ${ours.toFixed(3)} mm^3 (${(mp.volume.value / 1000).toFixed(6)} L); OpenCascade GProp ${facts.gprop.toFixed(3)} mm^3; relative ${e2(rel)} (limit 2e-5)`,
      );
      say(`OCCT: ${JSON.stringify(facts)}`);
      say(
        `VERDICT ${name}: ${ok ? 'holds: one valid solid, volume within 0.002 %' : 'TRIPS (see above)'}`,
      );
    }
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'notch-own-s2.md'), lines.join('\n') + '\n');
    expect(lines.length).toBeGreaterThan(0);
  }, 3_600_000);
});
