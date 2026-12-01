// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the nine boards of the rails tests as frozen files, `fixtures/<name>.board`, in the
 * text `railsToJson` writes. A test that needs a board reads one of these, so none needs a
 * BoardCAD file, the classic converter or the sections converter to have a board.
 * `fixtures.test.ts` holds each file to the board the converters make, byte for byte. Each call
 * returns the same object.
 */
import type { RailsBoard } from '@openshaper/board2';
import { reviveRails } from '@openshaper/board2';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

/** The four made boards, then the five starter templates, in the order the tests have always had them. */
export const MADE_NAMES = ['mirror', 'asymmetric', 'swallow', 'fish'] as const;
export const TEMPLATE_NAMES = [
  'fish-shortboard',
  'funboard',
  'longboard',
  'shortboard',
  'swallow-shortboard',
] as const;

/** The text of a fixture. */
export const fixtureText = (name: string): string =>
  readFileSync(join(DIR, `${name}.board`), 'utf8');

const cache = new Map<string, RailsBoard>();

/** A fixture as a rails board. */
export function fixtureBoard(name: string): RailsBoard {
  let b = cache.get(name);
  if (b === undefined) {
    const r = reviveRails(JSON.parse(fixtureText(name)));
    if (!r.ok) throw new Error(`${name}: ${r.issues.map((i) => i.message).join('; ')}`);
    b = r.value;
    cache.set(name, b);
  }
  return b;
}
