// SPDX-License-Identifier: GPL-3.0-or-later
/** A `.board` document of the older editor, whichever of its two kinds, read for the conversion. */
import { reviveBoardDoc } from '../doc';
import { convertSections } from '../trim/convert';
import { docModel, reviveRails } from '../trim/doc';
import type { BoardMeta } from '../types';
import type { OldBoard } from './old-board';
import { readRails } from './rails-board';

export interface ReadDocument {
  /** Its name, and what else is written on it. */
  readonly meta: BoardMeta;
  readonly old: OldBoard;
}

/**
 * `json`: the file's text, parsed. A board of sections becomes one of rails first, as in the older editor itself. Null: the
 * older editor could not open it either.
 */
export function readDocument(json: unknown): ReadDocument | null {
  const board = docModel(json) === 'rails' ? reviveRails(json) : railsOfSections(json);
  return board.ok ? { meta: board.value.meta, old: readRails(board.value) } : null;
}

function railsOfSections(json: unknown): ReturnType<typeof reviveRails> {
  const doc = reviveBoardDoc(json);
  if (!doc.ok) return doc;
  const made = convertSections(doc.value);
  return made.ok ? { ...made, value: made.value.board } : made;
}
