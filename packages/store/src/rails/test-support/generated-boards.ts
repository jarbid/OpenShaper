// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the nine boards of the rails tests built the way they were made before they were
 * frozen as the files in `fixtures/`. Four come from the section store's test documents: the golden
 * BoardCAD shortboard read through the classic converter (`mirror`), and an asymmetric board, a
 * swallow and a fish. Five are the starter templates (`apps/web/src/templates/*.board`). Each is
 * converted by `convertSections`, as the app converts a sections file it opens.
 *
 * Only `fixtures.test.ts` reads this: it holds each fixture to the board built here, byte for
 * byte. Delete this file when the classic converter goes; the fixtures stay.
 */
import type { RailsBoard } from '@openshaper/board2';
import { convertSections, reviveBoardDoc } from '@openshaper/board2';
import { asymmetricBoard, fishBoard, swallowBoard } from '@openshaper/board2/testing';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goldenDoc } from '../../sections/test-support/docs';

const TEMPLATES = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../apps/web/src/templates',
);

const cache = new Map<string, RailsBoard>();

function converted(name: string, make: () => Parameters<typeof convertSections>[0]): RailsBoard {
  let b = cache.get(name);
  if (b === undefined) {
    const r = convertSections(make());
    if (!r.ok) throw new Error(`${name}: ${r.issues.map((i) => i.message).join('; ')}`);
    b = r.value.board;
    cache.set(name, b);
  }
  return b;
}

function template(file: string): Parameters<typeof convertSections>[0] {
  const read = reviveBoardDoc(JSON.parse(readFileSync(join(TEMPLATES, file), 'utf8')));
  if (!read.ok) throw new Error(`${file}: ${read.issues.map((i) => i.message).join('; ')}`);
  return read.value;
}

/** The nine boards by name, in the order the tests have always had them: the made boards, then the templates. */
export const generatedBoards: readonly [string, () => RailsBoard][] = [
  ['mirror', () => converted('mirror', () => goldenDoc('shortboard'))],
  ['asymmetric', () => converted('asymmetric', asymmetricBoard)],
  ['swallow', () => converted('swallow', swallowBoard)],
  ['fish', () => converted('fish', fishBoard)],
  ...readdirSync(TEMPLATES)
    .filter((f) => f.endsWith('.board'))
    .sort()
    .map((f): [string, () => RailsBoard] => {
      const name = f.replace(/\.board$/, '');
      return [name, () => converted(name, () => template(f))];
    }),
];
