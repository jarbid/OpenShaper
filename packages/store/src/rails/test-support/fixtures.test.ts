// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The frozen fixtures are exactly the boards the converters make today: this is their provenance.
 * It goes with `generated-boards.ts` when the classic converter does; the fixtures stay.
 */
import { railsToJson } from '@openshaper/board2';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MADE_NAMES, TEMPLATE_NAMES, fixtureBoard, fixtureText } from './fixtures';
import { generatedBoards } from './generated-boards';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

describe('the frozen rails fixtures', () => {
  it('are the nine boards, no more and no fewer', () => {
    const names = [...MADE_NAMES, ...TEMPLATE_NAMES];
    const files = readdirSync(DIR)
      .filter((f) => f.endsWith('.board'))
      .map((f) => f.replace(/\.board$/, ''));
    expect(files.sort()).toEqual([...names].sort());
    expect(generatedBoards.map(([n]) => n)).toEqual(names);
  });

  describe.each(generatedBoards)('%s', (name, make) => {
    it('is, byte for byte, the board the converters make', () => {
      expect(fixtureText(name)).toBe(railsToJson(make()));
    });

    it('revives to a board that writes back to the same text', () => {
      expect(railsToJson(fixtureBoard(name))).toBe(fixtureText(name));
    });
  });
});
