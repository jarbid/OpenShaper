// SPDX-License-Identifier: GPL-3.0-or-later
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BOARD_FILE_LIMITS, STARTERS } from './engine';
import { MOST_LINK, openLink, shareLink } from './share-link';

const { board } = STARTERS[0]!;
const payloadOf = (link: string) => link.slice(link.indexOf('#curves=') + '#curves='.length);
const pack = (bytes: string | Buffer) => `v1.${gzipSync(bytes).toString('base64url')}`;
const why = async (payload: string) => {
  const got = await openLink(payload);
  return got.ok ? '' : got.why;
};

describe('a board as a link', () => {
  it('comes back as it was, in a link that any browser takes', async () => {
    for (const starter of STARTERS) {
      const link = (await shareLink('Tom’s 6’0 ✓', starter.board))!;
      expect(link).toContain('/app#curves=v1.');
      expect(payloadOf(link)).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
      expect(link.length).toBeLessThan(5_000);
      expect(await openLink(payloadOf(link))).toEqual({
        ok: true,
        name: 'Tom’s 6’0 ✓',
        board: starter.board,
      });
    }
  });

  it('makes no link that is too long', async () => {
    // points that do not pack: every number another
    const rocker = Array.from({ length: 3000 }, (_, i) => [i / 2999, Math.sin(i) * 100] as const);
    expect(await shareLink('Big', { ...board, rocker })).toBeNull();
  });

  it('says why a bad link is not opened', async () => {
    const good = payloadOf((await shareLink('Mine', board))!);
    for (const payload of [
      '',
      'v1.',
      'board',
      'v1.!!!',
      good.slice(0, good.length / 2),
      pack(Buffer.from([0xff, 0xfe])),
    ])
      expect(await why(payload)).toMatch(/damaged/);
    expect(await why(`v2.${good.slice(3)}`)).toMatch(/newer OpenShaper/);
    expect(await why(`v1.${'A'.repeat(MOST_LINK)}`)).toMatch(/too long/);
    // a few bytes that unpack past what a file may hold
    expect(await why(pack(' '.repeat(BOARD_FILE_LIMITS.characters + 1)))).toMatch(/too big/);
    // held to a file's rules, the older editor's link included
    expect(await why(pack('{"format":"openshaper","version":2}'))).toMatch(/older editor/);
    expect(await why(pack('{}'))).toMatch(/not an OpenShaper board/);
  });
});
