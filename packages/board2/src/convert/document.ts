// SPDX-License-Identifier: GPL-3.0-or-later
/** A `.board` document of the older editor, whichever of its two kinds, read for the conversion. */
import { reviveBoardDoc } from '../doc';
import type { Board2Issue } from '../types';
import { convertSections } from '../trim/convert';
import { docModel, reviveRails } from '../trim/doc';
import type { OldBoard } from './old-board';
import { readRails } from './rails-board';

export type ReadDocument =
  | { readonly ok: true; readonly name: string; readonly old: OldBoard }
  | { readonly ok: false; readonly message: string };

/** `json`: the file's text, parsed. A board of sections becomes one of rails first, as in the older editor itself. */
export function readDocument(json: unknown): ReadDocument {
  const no = (issues: readonly Board2Issue[]) =>
    ({ ok: false, message: issues.find((i) => i.severity === 'error')!.message }) as const;
  const rails = docModel(json) === 'rails' ? reviveRails(json) : undefined;
  if (rails)
    return rails.ok
      ? { ok: true, name: rails.value.meta.name, old: readRails(rails.value) }
      : no(rails.issues);
  const doc = reviveBoardDoc(json);
  if (!doc.ok) return no(doc.issues);
  const made = convertSections(doc.value);
  if (!made.ok) return no(made.issues);
  const { board } = made.value;
  return { ok: true, name: board.meta.name, old: readRails(board) };
}
