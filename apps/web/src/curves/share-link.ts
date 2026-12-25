// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A board as a link (docs/design/board-file.md): `/app#curves=v1.<payload>`, the payload being the board's file text,
 * gzipped and in base64url. It is in the fragment, which no browser sends to a server. A link can come from anyone,
 * so what it unpacks to is held to a file's limits and then checked like a file.
 */
import { shareOrigin } from '../share-origin';
import { BOARD_FILE_LIMITS, readBoardFile, writeBoardFile } from './engine';
import type { CurvesBoard } from '@openshaper/board2/core';

/** The longest link made or opened: many forums and chats cut longer ones. */
export const MOST_LINK = 50_000;

const ENVELOPE = 'v1.';
const DAMAGED = 'That share link is damaged or incomplete.';
const NO_CODEC = 'This browser is too old for share links. Update it, or use the board’s file.';

export const canShare = (): boolean =>
  typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

/** The bytes through a compression stream, or null: they come to more than `most`. */
async function through(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
  most: number,
): Promise<Uint8Array | null> {
  const reader = new ReadableStream<BufferSource>({
    start(source) {
      source.enqueue(bytes);
      source.close();
    },
  })
    .pipeThrough(stream)
    .getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    // stop here: a few bytes can unpack to gigabytes
    if (total > most) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

/** The link to a board, or null where it would be too long. */
export async function shareLink(name: string, board: CurvesBoard): Promise<string | null> {
  const text = new TextEncoder().encode(writeBoardFile(name, board));
  const packed = await through(text, new CompressionStream('gzip'), Infinity);
  let binary = '';
  for (const byte of packed!) binary += String.fromCharCode(byte);
  const payload = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const link = `${shareOrigin()}/app#curves=${ENVELOPE}${payload}`;
  return link.length > MOST_LINK ? null : link;
}

/** The board of a link's payload, or why not. */
export async function openLink(
  payload: string,
): Promise<{ ok: true; name: string; board: CurvesBoard } | { ok: false; why: string }> {
  const no = (why: string) => ({ ok: false, why }) as const;
  if (!canShare()) return no(NO_CODEC);
  if (payload.length > MOST_LINK) return no('That share link is too long to open.');
  if (/^v\d+\./.test(payload) && !payload.startsWith(ENVELOPE))
    return no('That link was made with a newer OpenShaper. Reload the page to get it.');
  const body = payload.slice(ENVELOPE.length);
  if (!payload.startsWith(ENVELOPE) || !/^[A-Za-z0-9_-]+$/.test(body)) return no(DAMAGED);
  let text: string;
  try {
    const binary = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const unpacked = await through(
      bytes,
      new DecompressionStream('gzip'),
      BOARD_FILE_LIMITS.characters,
    );
    if (!unpacked) return no('That shared board is too big to open.');
    text = new TextDecoder('utf-8', { fatal: true }).decode(unpacked);
  } catch {
    return no(DAMAGED);
  }
  const got = readBoardFile(text);
  if (!got.ok) return no(`That share link was not opened. ${got.why}`);
  return { ok: true, name: got.name.trim() || 'Shared board', board: got.board };
}
