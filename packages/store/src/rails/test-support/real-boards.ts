// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: every board the project ships or makes, as rails boards: the made boards of
 * `boards.ts` and the five starter templates, each read from its frozen fixture (`fixtures/`).
 * Each call returns the same object.
 */
import type { RailsBoard } from '@openshaper/board2';
import { railsBoards } from './boards';
import { TEMPLATE_NAMES, fixtureBoard } from './fixtures';

/** The starter templates, by file name without its extension. */
export const templateBoards: readonly [string, () => RailsBoard][] = TEMPLATE_NAMES.map(
  (name): [string, () => RailsBoard] => [name, () => fixtureBoard(name)],
);

/** The made boards and the starter templates: nine boards, mirror and asymmetric, with and without a notch. */
export const everyBoard: readonly [string, () => RailsBoard][] = [
  ...railsBoards,
  ...templateBoards,
];
