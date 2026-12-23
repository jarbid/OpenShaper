// SPDX-License-Identifier: GPL-3.0-or-later
/** Readings of a finished surface, for the new engine's tests and studies. */
import { createScratch, surfaceEvalInto, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import type { CurvesSurface } from '../build';
import { alongBoard, readerOf } from '../curve';

/**
 * The rail's widest line, read at `places` even places round a ring: how far it leans at worst, as a slope, and
 * by how much its curvature differs above and below, as a share. Square to the outline in plan.
 */
export function widestLine(ring: NurbsSurface, places = 601): { lean: number; jump: number } {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 2 });
  let [lean, jump] = [0, 0];
  for (let i = 0; i < places; i++) {
    const [above, below] = (['left', 'right'] as const).map((v) => {
      const d = new Float64Array(18);
      surfaceEvalInto(ring, i / (places - 1), 2, 2, d, 0, sc, { v });
      const l = Math.hypot(d[3]!, d[4]!);
      lean = Math.max(lean, Math.hypot(d[6]!, d[7]!) / Math.abs(d[8]!));
      return (d[15]! * d[4]! - d[16]! * d[3]!) / l / d[8]! ** 2;
    });
    jump = Math.max(jump, Math.abs(above! / below! - 1));
  }
  return { lean, jump };
}

/**
 * The deck and the bottom on the stringer against the stored centre lines, `inside` cm and more from both their ends:
 * at worst, how far they lie off them (cm), how far their slope is from the curve's (degrees) and how far their
 * curvature is (per cm).
 */
export function centreLines(
  { board, parts }: CurvesSurface,
  inside = 0,
  places = 1001,
): { off: number; lean: number; bend: number } {
  const sc = createScratch({ maxDegree: 3, maxDerivs: 2 });
  const d = new Float64Array(18);
  const z = new Float64Array(3);
  let [off, lean, bend] = [0, 0, 0];
  for (const [panel, curve] of [
    [parts.deck, board.deck],
    [parts.bottom, board.rocker],
  ] as const) {
    const read = readerOf(alongBoard(curve, board.length));
    const xAt = (s: number): number => surfacePoint(panel.surface, s, 0.5).x;
    const [tail, nose] = [xAt(panel.sT), xAt(panel.sN)];
    for (let i = 0; i < places; i++) {
      const s = panel.sN + ((panel.sT - panel.sN) * i) / (places - 1);
      surfaceEvalInto(panel.surface, s, 0.5, 2, d, 0, sc);
      if (d[0]! < tail + inside || d[0]! > nose - inside) continue;
      read(d[0]!, z);
      off = Math.max(off, Math.abs(d[2]! - z[0]!));
      const slope = d[5]! / d[3]!;
      lean = Math.max(lean, Math.abs(Math.atan(slope) - Math.atan(z[1]!)));
      // z as a function of x: its second derivative there
      const zxx = (d[11]! - slope * d[9]!) / d[3]! ** 2;
      const curvature = (first: number, second: number): number =>
        second / (1 + first * first) ** 1.5;
      bend = Math.max(bend, Math.abs(curvature(slope, zxx) - curvature(z[1]!, z[2]!)));
    }
  }
  return { off, lean: (lean * 180) / Math.PI, bend };
}
