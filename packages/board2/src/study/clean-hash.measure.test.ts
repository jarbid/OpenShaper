// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A fingerprint of the clean model's surfaces, for a refactor of the study that must leave them
 * unchanged: per board, the sha256 of the Float64 control arrays (`cw`) and of the knot vectors of the
 * ring band and of the deck and bottom fills, built as clean-family.measure.test.ts builds them (the
 * device ring, the fills at their defaults). One line per object, to hash.txt in COMPILE_OUT (or the
 * console). A study, run on demand:
 *
 *   COMPILE_STUDY=1 COMPILE_OUT=<dir> [CLEAN_HASH='["shortboard","funboard","longboard"]'] \
 *     pnpm --filter @openshaper/board2 exec vitest run src/study/clean-hash.measure.test.ts
 */
import { createHash } from 'node:crypto';
import { curveLength } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { it } from 'vitest';
import { studyBoard } from './test-support/boards';
import { RING_LINES, runRing } from './test-support/clean-ends';
import { DEVICE, emit, study } from './test-support/clean-gates';
import { lawGradient } from './test-support/clean-gates-authored';
import { heightsOf } from './test-support/clean-heights';
import { GROW } from './test-support/clean-knots';
import { sectionOf } from './test-support/clean-native';

const NAMES = JSON.parse(
  process.env.CLEAN_HASH ?? '["shortboard","funboard","longboard"]',
) as string[];

const sha = (a: ArrayLike<number>): string =>
  createHash('sha256').update(Float64Array.from(a)).digest('hex');

study('the clean model: sha256 of the control arrays', () => {
  for (const name of NAMES)
    it(`${name}: the ring band, the deck fill, the bottom fill`, () => {
      const rr = runRing({ board: name, ...RING_LINES, contours: 'lines', ...DEVICE, ...GROW });
      const sec = sectionOf(studyBoard(name), 0, Math.max(...rr.half.dense.x));
      const half = curveLength(rr.pb.O).value;
      const band = rr.ring.band;
      const objects: [string, NurbsSurface][] = [['ring band', band]];
      for (const which of ['deck', 'bottom'] as const) {
        const height = (x: number, y: number): number => sec.height(which, x, y);
        const fill = heightsOf(band, rr.pb.O, {
          which,
          gs: RING_LINES.gs,
          height,
          halfLength: half,
          across: lawGradient(height),
        });
        objects.push([`${which} fill`, fill.surface]);
      }
      for (const [what, S] of objects)
        emit(
          'hash.txt',
          `${name} ${what}: ${S.u.count} x ${S.v.count} controls; cw sha256 ${sha(S.cw)}; knots sha256 ${sha([...S.u.knots, ...S.v.knots])}`,
        );
    }, 600_000);
});
