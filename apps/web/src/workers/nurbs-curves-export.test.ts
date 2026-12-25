// SPDX-License-Identifier: GPL-3.0-or-later
import { writeFileSync } from 'node:fs';
import { shapeNumbers } from '@openshaper/board2/clean';
import { buildCurves } from '@openshaper/board2/core';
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
  // three fins in FCS II: each a base line and two closed slots
  expect(found.map((p) => p.closed)).toEqual(Array(3).fill([false, true, true]).flat());
  const [left, right, middle] = [found[0]!, found[3]!, found[6]!];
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
  expect(solids).toEqual([
    'Mini Simmons',
    ...['left', 'right'].flatMap((side) =>
      ['front', 'back'].map((end) => `Side ${side} fin box, ${end}`),
    ),
  ]);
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
  const look = lookAtBands({ ...asked, kind: 'bands-look' });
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
