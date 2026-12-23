// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Making a new board, for the New board gallery and the File menu: a starter template, as the rails board the
 * engine makes of it, at the size chosen and with the usual choices of its kind on it.
 *
 * The template is loaded from its chunk of its own and revived (board2's file code, loaded on demand), and the
 * conversion to a rails board runs in the NURBS worker. Only the scaling (`board-sizing.ts`) and the choices
 * (the design steps' own lists), which are a few milliseconds, are done here. Building and meshing the board is
 * the engine's job as ever, once it is open.
 */
import type { RailsBoard } from '@openshaper/board2';
import { withPresets } from '@openshaper/store/rails';
import { sizeRailsBoard } from './board-sizing';
import { boardTypeNamed, type BoardSize, type BoardType } from './board-types';
import { readSections } from './section-files';
import { NURBS_TEMPLATES } from './templates';

/**
 * The rails board of the starter template `type` is, made at `size` with the type's own choices. They go on last,
 * so that what is a size of its own (a fin, a rocker's height) is not scaled with the board. Rejects, with the
 * reason in the message, when the template cannot be loaded or the engine refuses it. The size is not held to the
 * type's ranges here: that is the caller's.
 */
export async function makeBoardOfType(type: BoardType, size: BoardSize): Promise<RailsBoard> {
  const template = NURBS_TEMPLATES.find((t) => t.name === type.name);
  if (template === undefined) throw new Error(`There is no ${type.name} template.`);
  let text: string;
  try {
    text = await template.load();
  } catch {
    // the template's chunk would not load: offline, or the app was just updated
    throw new Error(
      `The ${type.name} template could not be loaded (offline, or the app was just updated).`,
    );
  }
  const read = await readSections(JSON.parse(text) as unknown);
  if (!read.ok) throw new Error(read.error);
  const { createNurbsClient } = await import('./nurbs-client');
  const client = createNurbsClient();
  try {
    const made = await client.toRails(read.doc);
    if (!made.ok) throw new Error(made.error);
    return withPresets(sizeRailsBoard(made.board, size), type.presets);
  } finally {
    client.dispose();
  }
}

/** The starter board called `name`, at the size it is drawn at: what the File menu opens. */
export function makeStarterBoard(name: string): Promise<RailsBoard> {
  const type = boardTypeNamed(name);
  if (type === undefined) return Promise.reject(new Error(`There is no ${name} template.`));
  return makeBoardOfType(type, type.drawn);
}
