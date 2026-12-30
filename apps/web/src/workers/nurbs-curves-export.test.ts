// SPDX-License-Identifier: GPL-3.0-or-later
import { writeFileSync } from 'node:fs';
import { shapeNumbers } from '@openshaper/board2/clean';
import { buildCurves } from '@openshaper/board2/core';
import type { Contour } from '@openshaper/board2/core';
import { box, halfSwallow, plank } from '../../../../packages/board2/src/core/test-support/boards';
import { STARTERS } from '@openshaper/board2/starters';
import { rockerRise } from '@openshaper/store/curves';
import { describe, expect, it } from 'vitest';
import { READER } from '../curves/engine';
import { fmtLen, lengthUnitByKey } from '../lengths';
import { lookAtBands, makeExport, sheetOf, type ExportJob } from './nurbs-curves-export';

const job = (name: string, more: Partial<ExportJob> = {}): ExportJob => ({
  kind: 'pdf',
  board: STARTERS.find((s) => s.name === name)!.board,
  name,
  units: 'mm',
  paper: 'a4',
  onePage: false,
  ...more,
});

const made = (j: ExportJob): { file: string; text: string } => {
  const out = makeExport(j);
  if (!out.ok) throw new Error(out.message);
  if (process.env.SHEETS_OUT)
    writeFileSync(
      `${process.env.SHEETS_OUT}/${j.onePage ? 'one-' : `${j.paper}-`}${out.file}`,
      out.data,
    );
  return {
    file: out.file,
    text: typeof out.data === 'string' ? out.data : new TextDecoder('latin1').decode(out.data),
  };
};

/** The polylines of a DXF: layer, whether closed, and the points in mm. */
function polylines(dxf: string) {
  const lines = dxf.split('\n');
  const out: { layer: string; closed: boolean; points: [number, number][] }[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const [code, value] = [lines[i]!, lines[i + 1]!];
    if (code !== '0') continue;
    if (value === 'POLYLINE')
      out.push({ layer: lines[i + 3]!, closed: lines[i + 7] === '1', points: [] });
    if (value === 'VERTEX')
      out[out.length - 1]!.points.push([Number(lines[i + 5]), Number(lines[i + 7])]);
  }
  return out;
}

it('draws each fin’s base and box: both sides in the DXF on a layer of their own, the left half on paper', () => {
  const fitted = job('Shortboard', { kind: 'dxf' });
  const { fins: _fins, ...bare } = fitted.board;
  const plain = { ...fitted, board: bare };
  const found = polylines(made(fitted).text).filter((p) => p.layer === 'FINS');
  // three fins in FCS II: each a base line and the closed outline of its box
  expect(found.map((p) => p.closed)).toEqual(Array(3).fill([false, true]).flat());
  const [left, right, middle] = [found[0]!, found[2]!, found[4]!];
  expect(right.points.map(([x, y]) => [x, -y])).toEqual(left.points);
  expect(middle.points.map(([, y]) => y)).toEqual([0, 0]);
  // the front fin is 10.9 in from the tail on a 5'11
  expect(left.points[0]![0]).toBeCloseTo(10.9 * 25.4, 8);
  const built = buildCurves(fitted.board);
  if (!built.ok) throw new Error(built.message);
  expect(sheetOf(built.value, fitted).fins.map((f) => f.side)).toEqual([1, -1, 0]);
  const paper = (j: ExportJob): string => made({ ...j, kind: 'pdf', onePage: true }).text;
  expect(paper(fitted).length).toBeGreaterThan(paper(plain).length);
});

it('draws the edges of the channels: on both sides in the DXF on a layer of their own, on the left half on paper', () => {
  const plain = job('Shortboard', { kind: 'dxf' });
  const set: Contour = {
    ...{ kind: 'channels', each: 2, profile: 'wedge', wall: 0.2, land: 0.25 },
    ...{ front: [0.05, 0.6], back: [0.05, 0.5], places: [0, 0, 0.2, 0.35] },
    depth: [
      [0, 0.5],
      [1, 0.5],
    ],
  };
  const contours = [...plain.board.contours!, set];
  const cut = { ...plain, board: { ...plain.board, contours } };
  const found = polylines(made(cut).text).filter((p) => p.layer === 'CHANNELS');
  expect(found).toHaveLength(8);
  for (let i = 0; i < 8; i += 2)
    expect(found[i + 1]!.points).toEqual(found[i]!.points.map(([x, y]) => [x, -y]));
  // they begin where the set does
  for (const { points } of found)
    expect(points[1]![0]).toBeCloseTo(10 * 0.35 * cut.board.length, 3);
  expect(made(plain).text).not.toContain('CHANNELS');

  const paper = (j: ExportJob): string => made({ ...j, kind: 'pdf' }).text;
  expect(paper(cut)).toContain('Edges of the channels');
  expect(paper(plain)).not.toContain('Edges of the channels');
});

const names = STARTERS.map((s) => s.name);

describe.each(names)('the files of the %s', (name) => {
  const { board } = STARTERS.find((s) => s.name === name)!;

  it('writes a DXF in mm with the whole outline closed, and a line for every cut', () => {
    const { text } = made(job(name, { kind: 'dxf' }));
    const found = polylines(text);
    const outline = found.find((p) => p.layer === 'OUTLINE')!;
    expect(outline.closed).toBe(true);
    const x = outline.points.map((p) => p[0]);
    const y = outline.points.map((p) => p[1]);
    expect(Math.max(...x)).toBeCloseTo(10 * board.length, 0);
    expect(Math.max(...y)).toBeCloseTo(-Math.min(...y), 3);
    expect(found.filter((p) => p.layer === 'ROCKER')).toHaveLength(1);
    expect(found.filter((p) => p.layer === 'DECK')).toHaveLength(1);
    expect(found.filter((p) => p.layer === 'SECTIONS').length).toBeGreaterThan(5);
  });

  it('writes templates on sheets and on one page', () => {
    for (const more of [{}, { paper: 'letter', units: 'in' }, { onePage: true }] as const) {
      const { text, file } = made(job(name, more));
      expect(file).toMatch(/-templates\.pdf$/);
      expect(text.startsWith('%PDF-')).toBe(true);
      expect(text).toContain('(100 mm)');
      expect(text).not.toContain('NaN');
    }
  });
});

it('writes the board as a solid of its name, dated now, with a body for each fin box, and as triangles', () => {
  const step = made(job('Mini Simmons', { kind: 'step' }));
  expect(step.file).toBe('mini-simmons.step');
  const solids = [...step.text.matchAll(/=MANIFOLD_SOLID_BREP\('([^']*)'/g)].map((m) => m[1]);
  expect(solids).toEqual(['Mini Simmons', 'Side left fin box', 'Side right fin box']);
  const date = /FILE_NAME\('[^']*','([^']*)'/.exec(step.text)![1]!;
  expect(date).toMatch(/^[\d-]{10}T[\d:]{8}$/);
  expect(Math.abs(Date.parse(`${date}Z`) - Date.now())).toBeLessThan(60_000);

  const stl = makeExport(job('Mini Simmons', { kind: 'stl' }));
  if (!stl.ok) throw new Error(stl.message);
  expect(stl.file).toBe('mini-simmons.stl');
  const bytes = stl.data as Uint8Array;
  expect(bytes.length).toBe(84 + 50 * new DataView(bytes.buffer).getUint32(80, true));
});

it("prints the ends' rocker as the Rocker panel has it", () => {
  for (const { name, board } of STARTERS) {
    const [tail, nose] = (['tail', 'nose'] as const).map((end) =>
      fmtLen(rockerRise(board, end, READER), lengthUnitByKey('mm')),
    );
    expect(made(job(name)).text).toContain(`Rocker: nose ${nose}, tail ${tail} `);
  }
});

it('has the rocker to cut on paper, and the finished bottom beside it only where a concave is planed in', () => {
  for (const { name, board } of STARTERS) {
    const concave = board.contours!.some((c) => c.kind === 'concave');
    expect(made(job(name)).text.includes('the finished bottom')).toBe(concave);
    const layers = polylines(made(job(name, { kind: 'dxf' })).text).map((p) => p.layer);
    expect(layers.includes('BOTTOM')).toBe(concave);
  }
  // what the templates say of a place, the spec sheet says too
  const words = { shaper: '', customer: '', note: '', date: '' };
  const spec = made(job('Shortboard', { kind: 'spec', spec: words })).text;
  const built = buildCurves(job('Shortboard').board);
  if (!built.ok) throw new Error(built.message);
  const { stations } = sheetOf(built.value, job('Shortboard'));
  expect(stations.length).toBeGreaterThan(5);
  for (const { side } of stations)
    for (const said of side.slice(1)) expect(spec).toContain(`(${said.replace(/^\w+ /, '')})`);
});

it('gives no rocker or thickness for a place behind a notch, and no thickness in its rounded end', () => {
  const built = buildCurves(STARTERS.find((s) => s.name === 'Fish')!.board);
  if (!built.ok) throw new Error(built.message);
  const { stations, cuts } = sheetOf(built.value, job('Fish', { every: 5 }));
  expect(stations.slice(0, 4).map((s) => s.side.length)).toEqual([0, 0, 2, 3]);
  expect(cuts[0]!.label).toContain('one tip of the tail');
});

it('keeps the words under a cut in the DXF clear of those under the next', () => {
  const lines = made(job('Longboard', { kind: 'dxf' })).text.split('\n');
  const texts = lines.flatMap((line, i) =>
    line === 'TEXT' ? [{ x: Number(lines[i + 4]), y: lines[i + 6], said: lines[i + 12]! }] : [],
  );
  expect(texts.length).toBeGreaterThan(10);
  // letters 12 mm high are less than 10 mm wide
  for (const { x, y, said } of texts)
    for (const other of texts)
      if (other.y === y && other.x > x) expect(other.x - x).toBeGreaterThan(10 * said.length);
});

it('draws the 100 mm ruler 100 mm long', () => {
  const { text } = made(job(names[0]!));
  const pt = (cm: number) => Math.round((cm * 72_000) / 2.54) / 1000;
  // the ruler's line, 2.4 cm up in the head of the first page
  expect(text).toContain(`0 ${pt(2.4)} m\n${pt(10)} ${pt(2.4)} l`);
});

it('writes the rail bands with the marks of the picture in them', () => {
  const asked = {
    ...job('Shortboard', { kind: 'bands' }),
    bands: { bands: 3, by: 'least' as const, tuck: 30, ends: 30 },
  };
  const look = lookAtBands({ ...asked, kind: 'bands-look', side: 'Left' });
  if (!look.ok || !look.widest) throw new Error('no picture');
  expect(look.widest.flats.map((f) => f.band)).toEqual([1, 2, 3, 0]);
  const { file, text: pdf } = made(asked);
  expect(file).toBe('shortboard-rail-bands.pdf');
  for (const mark of look.widest.flats[0]!.marks) expect(pdf).toContain(`(${mark})`);
  expect(pdf).toContain('NOT TO SCALE');
});

it('writes the spec sheet on one page with the numbers of the card', () => {
  const words = { shaper: 'José', customer: '', note: '', date: '2026-01-02' };
  const { file, text } = made(job('Shortboard', { kind: 'spec', units: 'in', spec: words }));
  expect(file).toBe('shortboard-spec.pdf');
  expect(text).toContain('/Count 1 ');
  expect(text).toContain('(Shaped by José)');
  const built = buildCurves(job('Shortboard').board);
  if (!built.ok) throw new Error(built.message);
  const card = shapeNumbers(built.value);
  const inches = lengthUnitByKey('in');
  // a foot in from the nose the table says what the card says
  const escaped = (s: string) => s.replace(/[\\()]/g, '\\$&');
  expect(text.split(`(${escaped(fmtLen(card.noseWidth, inches))})`).length).toBeGreaterThan(2);
});

it('names the long box of a fin that takes one, and of no other', () => {
  const spec = { shaper: '', customer: '', note: '', date: '' };
  const longboard = job('Longboard', { kind: 'spec', spec });
  const fins = { ...longboard.board.fins!, longBox: 'futures-10.75' as const };
  // the paper has its own letter for a half
  expect(made(longboard).text).toMatch(/long box US 10/);
  expect(made({ ...longboard, board: { ...longboard.board, fins } }).text).toMatch(
    /long box Futures 10/,
  );
  expect(made(job('Shortboard', { kind: 'spec', spec })).text).not.toContain('long box');
});

it('does not call a bellied bottom flat', () => {
  const flat = job('Longboard', {
    kind: 'spec',
    spec: { shaper: '', customer: '', note: '', date: '' },
  });
  const bottomLines = flat.board.bottomLines.map((line) => ({
    ...line,
    points: line.points.map(([x]) => [x, -0.2] as const),
  }));
  const { text } = made({ ...flat, board: { ...flat.board, contours: [], bottomLines } });
  expect(text).toContain('a shape of its own');
  expect(text).not.toContain('Flat: no concave');
});

it('says why a board that cannot be built gives no file', () => {
  const board = { ...STARTERS[0]!.board, length: -1 };
  const out = makeExport(job(names[0]!, { board }));
  expect(out.ok).toBe(false);
  expect(!out.ok && out.message.length).toBeGreaterThan(10);
});

describe('a board whose two sides differ: half a swallow beside half a round tail', () => {
  const half = (kind: ExportJob['kind'], more: Partial<ExportJob> = {}): ExportJob => ({
    ...job('Shortboard', { kind, ...more }),
    board: halfSwallow,
    name: 'Half',
  });
  const built = buildCurves(halfSwallow);
  if (!built.ok) throw new Error(built.message);
  const sheet = sheetOf(built.value, half('pdf'));
  const widest = (line: readonly number[]) => Math.max(...line.filter((_, i) => i % 2 === 1));
  /** Cuts so close together that some lie behind the crotch, where only one side reaches. */
  const CLOSE = { every: 1.5 };

  it('has an outline template for each side, and words for both', () => {
    expect(sheet.right!.outline).not.toEqual(sheet.outline);
    const [, both, left, right] = / ([\d.]+) mm wide, left ([\d.]+) mm, right ([\d.]+) mm/.exec(
      sheet.facts[0]!,
    )!;
    expect(Number(left) + Number(right)).toBeCloseTo(Number(both), 0);
    const text = made(half('pdf', { onePage: true })).text;
    for (const said of ['(LEFT)', '(RIGHT)', 'outline, LEFT half', 'outline, RIGHT half'])
      expect(text).toContain(said);
    expect(text.split('together at this mark')).toHaveLength(3);
    expect(text).not.toContain('NaN');
  });

  it('draws both sides in the DXF, and each cut whole with left on the left', () => {
    const found = polylines(made(half('dxf')).text);
    const y = found.find((p) => p.layer === 'OUTLINE')!.points.map((p) => p[1]);
    expect(Math.max(...y)).toBeCloseTo(10 * widest(sheet.outline), 3);
    expect(Math.min(...y)).toBeCloseTo(-10 * widest(sheet.right!.outline), 3);
    const cuts = found.filter((p) => p.layer === 'SECTIONS');
    expect(cuts).toHaveLength(sheet.cuts.length);
    sheet.cuts.forEach((cut, i) => {
      const xs = cuts[i]!.points.map((p) => p[0]);
      const out = (line: readonly number[]) =>
        10 * Math.max(0, ...line.filter((_, k) => k % 2 === 0));
      expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(
        out(cut.line) + out(cut.right!) - 1,
      );
    });
  });

  it('writes the spec sheet and both sides’ rail bands, one after the other', () => {
    const words = { shaper: '', customer: '', note: '', date: '' };
    expect(made(half('spec', { spec: words })).text).toMatch(/wide, left [\d.]+ mm, right/);
    const bands = { bands: 3, by: 'least' as const, tuck: 30, ends: 30 };
    const text = made(half('bands', { bands })).text;
    expect(text.indexOf('LEFT side - rail bands')).toBeGreaterThan(0);
    expect(text.indexOf('RIGHT side - rail bands')).toBeGreaterThan(
      text.indexOf('LEFT side - rail bands'),
    );
    const board = { ...plank({ outline: box(24, 14) }), right: { outline: box(17, 9) } };
    const look = (side: 'Left' | 'Right') => {
      const out = lookAtBands({
        kind: 'bands-look',
        board,
        name: 'x',
        units: 'mm',
        bands,
        side,
      });
      if (!out.ok) throw new Error(out.message);
      return out;
    };
    expect(look('Left').sides).toBe(true);
    expect(look('Left').widest!.side).toBeCloseTo(24, 1);
    expect(look('Right').widest!.side).toBeCloseTo(17, 1);
  });

  it('draws the one tip there is behind the crotch, and nothing of the side that does not reach', () => {
    const { cuts } = sheetOf(built.value, half('pdf', CLOSE));
    expect(cuts.some((c) => c.line.length === 0 || c.right!.length === 0)).toBe(true);
  });

  it.each(['pdf', 'dxf'] as const)('writes no place without a number into the %s', (kind) => {
    expect(made(half(kind, CLOSE)).text).not.toMatch(/NaN|Infinity/);
  });

  it('gives a fin of one side alone to that side’s template', () => {
    const { board } = job('Shortboard');
    const fins = { ...board.fins!, fins: [{ ...board.fins!.fins[0]!, where: 'right' as const }] };
    const one = buildCurves({ ...board, fins });
    if (!one.ok) throw new Error(one.message);
    const drawn = sheetOf(one.value, { ...job('Shortboard'), board: { ...board, fins } });
    expect(drawn.right!.outline).toEqual(drawn.outline);
    expect(drawn.fins.map((f) => f.side)).toEqual([-1]);
  });
});
