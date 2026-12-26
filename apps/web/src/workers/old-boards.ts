// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The file of a board of the older editor, BoardCAD, Shape3D or SurfCAD, read by the older readers and converted
 * (docs/design/old-boards.md). The new screen has no other way into the older engine
 * (`apps/web/tools/curves-boundary.test.ts`).
 */
import { readKernel } from '@openshaper/board2/classic';
import { convert, readDocument } from '@openshaper/board2/convert';
import {
  decodeXmlBytes,
  parseBrdFile,
  parseS3d,
  parseS3dx,
  parseSrf,
  readBoardText,
  readS3dLayers,
  type ImportWarning,
} from '@openshaper/io';
import type { OldFileRead } from '../curves/old-files';

const UNREADABLE = 'It is damaged, or it is not a surfboard.';
const NOT_MADE = 'The new editor cannot make this board. The normal editor can still open it.';

interface Read {
  readonly name: unknown;
  readonly old: Parameters<typeof convert>[0];
  /** What else is written on the board: its shaper, its surfer, remarks. */
  readonly notes: readonly unknown[];
  readonly guides?: readonly unknown[];
  readonly warnings?: readonly ImportWarning[];
}

function read(data: ArrayBuffer, kind: string | undefined): Read | null {
  const bytes = new Uint8Array(data);
  switch (kind) {
    case 'brd': {
      const { board, metadata: m, referencePoints: guides, warnings } = parseBrdFile(bytes);
      const notes = [m.designer, m.surfer, m.comments];
      return { name: m.model, old: readKernel(board), notes, guides, warnings };
    }
    case 's3d':
    case 's3dx': {
      const parse = kind === 's3d' ? parseS3d : parseS3dx;
      const text = decodeXmlBytes(bytes);
      const { board, metadata: m, warnings } = parse(text);
      const notes = [m?.designer, m?.comments];
      return { name: m?.model, old: readKernel(board, readS3dLayers(text)), notes, warnings };
    }
    case 'srf': {
      const { board, model, comments, warnings } = parseSrf(data);
      return { name: model, old: readKernel(board), notes: [comments], warnings };
    }
    default: {
      const text = readBoardText(new TextDecoder().decode(bytes));
      if (text.kind === 'classic') {
        const { board, metadata: m, referencePoints: guides, warnings } = text;
        const notes = [m?.designer, m?.surfer, m?.comments];
        return { name: m?.model, old: readKernel(board), notes, guides, warnings };
      }
      const document = readDocument(text.json);
      if (!document) return null;
      const { name, author, comment, extra } = document.meta;
      const { surfer } = (extra ?? {}) as { surfer?: unknown };
      return { name, old: document.old, notes: [author, surfer, comment] };
    }
  }
}

/** What the older readers say they did without or made up, in a shaper's words. The rest they say does not touch the shape. */
const SAID: readonly (readonly [RegExp, (n: number) => string])[] = [
  [/^Box /, (n) => (n === 1 ? 'the leash plug' : `${n} plugs`)],
  [
    /^(Cross-section|<Couples)/,
    (n) => `${n} ${n === 1 ? 'cut' : 'cuts'} with no shape in the file`,
  ],
  [/rail line/, () => 'the outline (the file has none, so its rail line stands in)'],
  [/synthetic deck/, () => 'the deck (the file has none, so this one is made up)'],
];

const leftOutBy = ({ notes, guides, warnings = [] }: Read): string[] => [
  ...SAID.flatMap(([said, words]) => {
    const n = warnings.filter((w) => said.test(w.message)).length;
    return n > 0 ? [words(n)] : [];
  }),
  ...(notes.some((n) => typeof n === 'string' && n.trim()) ? ['the names and notes in it'] : []),
  ...(guides?.length ? ['the guide points'] : []),
];

export async function openOldBoard(file: File): Promise<OldFileRead> {
  // for what goes wrong without words of its own
  let why = UNREADABLE;
  try {
    const kind = /\.(brd|s3dx?|srf)$/i.exec(file.name)?.[1]?.toLowerCase();
    const got = read(await file.arrayBuffer(), kind);
    if (!got) return { ok: false, why };
    why = NOT_MADE;
    const made = convert(got.old);
    if (!made.ok) return { ok: false, why: made.message };
    const { board, report } = made;
    const leftOut = [...report.leftOut, ...leftOutBy(got)];
    return { ok: true, name: String(got.name ?? ''), board, report: { ...report, leftOut } };
  } catch (e) {
    console.error('An older board could not be opened.', e);
    // the one refusal of the older readers that is in a shaper's words
    const locked = e instanceof Error && e.message.includes('password-protected');
    return { ok: false, why: locked ? e.message : why };
  }
}
