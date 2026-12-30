// SPDX-License-Identifier: GPL-3.0-or-later
/** A file of each kind the new screen opens, through all that its worker does with it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseBrdFile, writeBoardJson } from '@openshaper/io';
import { expect, it } from 'vitest';
import { openOldBoard } from './old-boards';

const bytesOf = (path: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, '../../../..', path)));
const opened = async (name: string, content: BlobPart) => {
  const read = await openOldBoard(new File([content], name));
  if (!read.ok) throw new Error(read.why);
  return read;
};
const whyNot = async (name: string, content: BlobPart) => {
  const read = await openOldBoard(new File([content], name));
  return read.ok ? null : read.why;
};

it('opens a BoardCAD file, and the older editor’s own file of the same board', async () => {
  const brd = bytesOf('docs/specs/golden/shortboard.brd');
  const first = await opened('6-0.BRD', brd);
  expect([first.name, first.report.flagged]).toEqual(['', []]);
  expect(first.report.leftOut).toEqual(['the guide points']);

  const { board, referencePoints } = parseBrdFile(brd);
  const text = writeBoardJson(board, { model: 'Mine', surfer: 'Kim' }, referencePoints);
  const again = await opened('mine.board.json', text);
  expect(again.name).toBe('Mine');
  expect(again.board).toEqual(first.board);
  expect(again.report.leftOut).toEqual(['the names and notes in it', 'the guide points']);
});

it('opens a file of the older editor’s second engine', async () => {
  const path = 'packages/store/src/rails/test-support/fixtures/asymmetric.board';
  const { name, report } = await opened('two sides.board', bytesOf(path));
  expect(name).toBe('asymmetric');
  expect(report.leftOut).toEqual(['the right side’s own shape']);
});

const SHAPE3D = new TextDecoder().decode(
  bytesOf('packages/io/src/__fixtures__/synthetic-clean-6x22x2-75.s3dx'),
);

it('opens a Shape3D file, and says what of it it leaves out', async () => {
  const more =
    '<Calque3D><DeckBot>512</DeckBot><Actif>1</Actif></Calque3D>' +
    '<Nb_Boxes>1</Nb_Boxes><Box_0><Box><Name>Plug 0</Name><Style>4</Style></Box></Box_0>';
  const { name, report } = await opened('a.s3dx', SHAPE3D.replace('</Board>', `${more}</Board>`));
  expect(name).toBe('Synthetic Clean 6x22x2.75');
  expect(report.leftOut).toEqual([
    'a 3D layer on the deck',
    'the leash plug',
    'the names and notes in it',
  ]);
});

// each opens one file: converting a board is the slow part, and a slow machine has to do it within the time limit
const OLDER_SHAPE3D = SHAPE3D.replaceAll('curveDefTop2', 'Outline')
  .replaceAll('curveDefSide0', 'Bottom')
  .replaceAll('curveDefSide4', 'Deck');

it('opens a Shape3D file of the older kind', async () => {
  expect((await opened('a.s3d', OLDER_SHAPE3D)).board.length).toBeCloseTo(182.88);
});

it('says so when an older Shape3D file has no deck', async () => {
  const { report } = await opened('a.s3d', OLDER_SHAPE3D.replaceAll('Deck>', 'Top>'));
  expect(report.leftOut).toContain('the deck (the file has none, so this one is made up)');
});

type XY = readonly [x: number, y: number];
/** A made-up SurfCAD file: metres, the nose first. How it is laid out is written in packages/io/src/srf-reader.ts. */
function surfcad(): Uint8Array<ArrayBuffer> {
  const out: number[] = [];
  const skip = (n: number) => out.push(...Array<number>(n).fill(0));
  const floats = (...v: number[]) => out.push(...new Uint8Array(new Float32Array(v).buffer));
  const count = (n: number) => out.push(n, 0);
  out.push(...new TextEncoder().encode('1.0 Round board *made up@'));
  skip(11);
  floats(1.9, ...Array<number>(17).fill(0));
  skip(113);
  // each point of a curve with its handle towards the tail, and the one towards the nose
  const curve = (...points: readonly (readonly [at: XY, tail: XY, nose: XY])[]) => {
    count(points.length);
    for (const [at, tail, nose] of points) {
      floats(...at, 0);
      skip(12);
      floats(...tail, 0, ...nose, 0);
      skip(28);
    }
    skip(1);
  };
  const along = (nose: XY, tail: XY, ...[a, b]: readonly XY[]) =>
    curve([nose, a ?? nose, nose], [tail, tail, b ?? tail]);
  curve(
    [
      [0, 0],
      [0, 0.12],
      [0, 0],
    ],
    [
      [0.9, 0.24],
      [1.35, 0.24],
      [0.5, 0.24],
    ],
    [
      [1.9, 0],
      [1.9, 0],
      [1.9, 0.14],
    ],
  );
  // the rocker, a rail that is not read, the deck, and a concave that is not read
  along([0, 0.12], [1.9, 0.05], [0.5, 0], [1.5, 0]);
  along([0, 0], [1.9, 0]);
  along([0, 0.13], [1.9, 0.06], [0.5, 0.075], [1.5, 0.075]);
  along([0, 0], [1.9, 0]);
  const cuts = [0.3, 0.9, 1.6];
  const half = (z: number) => 0.24 * Math.sqrt(1 - ((z - 0.95) / 0.95) ** 2);
  // from the stringer to the rail and back, the deck's half of each cut and then the bottom's
  const cave = (z: number, ...[from, sets, comes, to]: readonly XY[]) => {
    skip(6);
    floats(...from!, z);
    skip(12);
    floats(...sets!, z);
    skip(40);
    floats(...comes!, z);
    skip(24);
    floats(...to!, z);
    skip(28);
  };
  count(cuts.length);
  for (const z of cuts) {
    const w = half(z);
    cave(z, [0, 0.06], [0.6 * w, 0.06], [w, 0.025], [w, 0.045]);
  }
  skip(1);
  count(cuts.length);
  for (const z of cuts) {
    const w = half(z);
    cave(z, [0, 0], [0.6 * w, 0], [w, 0.008], [w, 0.025]);
  }
  return new Uint8Array(out);
}

it('opens a SurfCAD file', async () => {
  const { name, board, report } = await opened('a.srf', surfcad());
  expect(name).toBe('Round board');
  expect(board.length).toBeCloseTo(190);
  expect(report.leftOut).toEqual(['the names and notes in it']);
});

it('says why it does not open a file', async () => {
  expect(await whyNot('a.brd', 'a circuit board')).toContain('not a surfboard');
  expect(await whyNot('a.board', '{"format":"openshaper","version":3}')).toContain('damaged');
  const locked = SHAPE3D.replace('</Board>', '<Protection>1</Protection></Board>');
  expect(await whyNot('a.s3dx', locked)).toContain('password-protected');
  // it can be read, but a board without a single cut is none
  expect(await whyNot('a.s3dx', SHAPE3D.replaceAll('Couples_', 'Cuts_'))).toContain(
    'cannot make this board',
  );
});
