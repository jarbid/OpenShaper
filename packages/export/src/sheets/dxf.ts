// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The same lines as a DXF for a cutter, in mm, as R12 polylines on named layers (docs/design/curves-exports.md):
 * the whole outline at the origin, the stringer's side view under it, and the half cuts in a row under that.
 */
import { BRAND_LINE } from '../brand';
import { dxfText } from '../dxf-text';
import type { SheetBoard } from './board';

const LAYERS = {
  OUTLINE: 7,
  STRINGER: 1,
  ROCKER: 5,
  BOTTOM: 2,
  DECK: 4,
  SECTIONS: 3,
  LABELS: 8,
  FINS: 6,
} as const;
type Layer = keyof typeof LAYERS;

/** Room between the drawings, mm. */
const GAP = 100;

const num = (mm: number): string => mm.toFixed(4);

export function templatesDxf(board: SheetBoard): string {
  const out: string[] = [];
  const at = (x: number, y: number, group = 0): void => {
    out.push(`${10 + group}`, num(x), `${20 + group}`, num(y), `${30 + group}`, '0.0');
  };
  /** `points` in cm, moved by (dx, dy) mm. */
  const polyline = (points: readonly number[], layer: Layer, dx = 0, dy = 0, closed = false) => {
    out.push('0', 'POLYLINE', '8', layer, '66', '1', '70', closed ? '1' : '0');
    for (let i = 0; i < points.length; i += 2) {
      out.push('0', 'VERTEX', '8', layer);
      at(10 * points[i]! + dx, 10 * points[i + 1]! + dy);
    }
    out.push('0', 'SEQEND', '8', layer);
  };
  const line = (x0: number, y0: number, x1: number, y1: number): void => {
    out.push('0', 'LINE', '8', 'STRINGER');
    at(x0, y0);
    at(x1, y1, 1);
  };
  const label = (x: number, y: number, words: string): void => {
    out.push('0', 'TEXT', '8', 'LABELS');
    at(x, y);
    out.push('40', '12', '1', dxfText(words));
  };

  out.push('999', dxfText(BRAND_LINE));
  out.push('0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009');
  out.push('9', '$INSUNITS', '70', '4', '9', '$MEASUREMENT', '70', '1', '0', 'ENDSEC');
  out.push('0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LTYPE', '70', '1');
  out.push(
    '0',
    'LTYPE',
    '2',
    'CONTINUOUS',
    '70',
    '0',
    '3',
    'Solid line',
    '72',
    '65',
    '73',
    '0',
    '40',
    '0.0',
  );
  out.push('0', 'ENDTAB', '0', 'TABLE', '2', 'LAYER', '70', `${Object.keys(LAYERS).length}`);
  for (const [name, color] of Object.entries(LAYERS))
    out.push('0', 'LAYER', '2', name, '70', '0', '62', `${color}`, '6', 'CONTINUOUS');
  out.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

  // the outline, both sides, closed: out along one and back along its mirror
  const { outline, deck, rocker, bottom } = board;
  const round = [...outline];
  for (let i = outline.length - 4; i >= 2; i -= 2) round.push(outline[i]!, -outline[i + 1]!);
  polyline(round, 'OUTLINE', 0, 0, true);
  for (const fin of board.fins) {
    polyline(fin.base, 'FINS');
    for (const box of fin.boxes) polyline(box, 'FINS', 0, 0, true);
  }
  line(10 * outline[0]!, 0, 10 * outline[outline.length - 2]!, 0);
  let wide = 0;
  for (let i = 1; i < outline.length; i += 2) wide = Math.max(wide, 10 * outline[i]!);

  const heights = (line: readonly number[]) =>
    line.filter((_, i) => i % 2 === 1).map((z) => 10 * z);
  const under = -wide - GAP - Math.max(...heights(deck));
  polyline(rocker, 'ROCKER', 0, under);
  if (bottom) polyline(bottom, 'BOTTOM', 0, under);
  polyline(deck, 'DECK', 0, under);
  label(0, under + Math.max(...heights(deck)) + 20, `${board.name} - rocker and deck`);

  const floor = under + Math.min(...heights(rocker)) - GAP;
  const tallest = Math.max(0, ...board.cuts.map((c) => Math.max(...heights(c.line)) - 10 * c.base));
  let x = 0;
  for (const cut of board.cuts) {
    const y = floor - tallest - 10 * cut.base;
    polyline(cut.line, 'SECTIONS', x, y);
    const z = heights(cut.line);
    line(x, y + Math.min(...z) - 10, x, y + Math.max(...z) + 10);
    // in one line it would run into the next cut's
    cut.label.forEach((words, i) => label(x, floor - tallest - 50 - 20 * i, words));
    let out = 0;
    for (let i = 0; i < cut.line.length; i += 2) out = Math.max(out, 10 * cut.line[i]!);
    x += Math.max(out, 300) + GAP;
  }

  out.push('0', 'ENDSEC', '0', 'EOF', '');
  return out.join('\n');
}
