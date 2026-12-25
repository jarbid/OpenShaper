// SPDX-License-Identifier: GPL-3.0-or-later
/** Readings of a finished surface, for the new engine's tests and studies. */
import { createScratch, surfaceEvalInto, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { DISPLAY } from '../../clean/budget';
import type { Detail } from '../../clean/budget';
import { meshClean } from '../../clean/mesh';
import type { CurvesSurface, Shape } from '../build';
import { alongBoard, readerOf } from '../curve';

/**
 * The drawn skin of a board: how many of its edges do not have two triangles running opposite ways, and its Euler
 * number, which is 2 for a skin that is closed and has no holes through it.
 */
export function skinOf(
  c: CurvesSurface,
  detail: Detail = DISPLAY,
): { open: number; euler: number } {
  const m = meshClean(c, { detail });
  const ids = new Map<string, number>();
  const id = Array.from({ length: m.vertexCount }, (_, i) => {
    const key = [0, 1, 2].map((q) => m.positions[3 * i + q]! || 0).join(',');
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key)!;
  });
  const edges = new Map<number, number>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((q) => id[m.indices[t + q]!]!);
    for (let q = 0; q < 3; q++) {
      const [a, b] = [v[q]!, v[(q + 1) % 3]!];
      const k = Math.min(a, b) * ids.size + Math.max(a, b);
      edges.set(k, (edges.get(k) ?? 0) + (a < b ? 1 : -1));
    }
  }
  return {
    open: [...edges.values()].filter((n) => n !== 0).length,
    euler: ids.size - edges.size + m.indices.length / 3,
  };
}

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

/** The slope of a surface at (u, v) in the upright plane through a level direction: degrees up, going that way. */
function slopeAlong(
  surface: NurbsSurface,
  u: number,
  v: number,
  [nx, ny]: readonly [number, number],
): number {
  const d = new Float64Array(9);
  surfaceEvalInto(surface, u, v, 1, d, 0, createScratch({ maxDegree: 3, maxDerivs: 1 }));
  const a = d[4]! * d[8]! - d[5]! * d[7]!;
  const b = d[5]! * d[6]! - d[3]! * d[8]!;
  const c = d[3]! * d[7]! - d[4]! * d[6]!;
  return (Math.atan(-(a * nx + b * ny) / c) * 180) / Math.PI;
}

/**
 * A board's hard edges along one of the rail's joins, read off its surface at `places` places round the outline: the
 * angle between the panel's slope and the strip's, in the section's own plane, degrees, by its place from the tail.
 * `sharpest` is the most of it and `off` the most it is from the one rule 8 of section 2.1 asks for, which is worked
 * out here by itself. The edge of a cut comes in round the corner of its tip.
 */
export function edgeAngles(
  { board, parts }: CurvesSurface,
  { section, plan }: Pick<Shape, 'section' | 'plan'>,
  seam: 'deck' | 'bottom',
  places = 1001,
): {
  readonly angles: readonly { readonly x: number; readonly angle: number }[];
  readonly sharpest: number;
  readonly off: number;
} {
  const rise = (t: number): number => {
    const q = Math.min(1, Math.max(0, t));
    return q ** 3 * (6 * q * q - 15 * q + 10);
  };
  const hardAt = (at: number): number =>
    board.edges
      .filter((e) => e.seam === seam)
      .reduce((sum, { hard, places: [start, full, fade, end] }) => {
        const [come, gone] = [
          full === 0 ? 1 : rise((at - start) / (full - start)),
          fade === 1 ? 0 : rise((at - fade) / (end - fade)),
        ];
        return sum + hard * (come - gone);
      }, 0);
  const tip = board.notch && plan.segments[plan.segments.findIndex((q) => q.kind === 'wall') - 1]!;
  const own = seam === 'deck' ? (board.notch?.line ?? 0) : 1;
  const v = seam === 'deck' ? 1 : 3;
  const { band, smooth } = parts.ring;
  const angles: { x: number; angle: number }[] = [];
  let [sharpest, off] = [0, 0];
  for (let i = 0; i < places; i++) {
    const s = i / (places - 1);
    const q = section(s);
    const point = (k: number): readonly [number, number] => [
      q.controls[2 * k]!,
      q.controls[2 * k + 1]!,
    ];
    const [[width, edge], [beside, up], [, widest]] = [
      point(seam === 'deck' ? 0 : 10),
      point(seam === 'deck' ? 1 : 9),
      point(5),
    ];
    const slope = (up - edge) / (width - beside);
    const corner = edge + slope * width;
    const full = Math.atan((corner + (2 / 3) * (widest - corner) - edge) / width);
    const rail = hardAt(q.x / board.length);
    const cut = tip ? rise((s * plan.length - tip.l0) / (tip.l1 - tip.l0)) : 0;
    const hard = rail + cut * (own - rail);
    const asked = (hard * (full - Math.atan(slope)) * 180) / Math.PI;
    const out = [-q.nx, -q.ny] as const;
    const got = slopeAlong(band, s, v, out) - slopeAlong(smooth ?? band, s, v, out);
    angles.push({ x: q.x, angle: Math.abs(got) });
    sharpest = Math.max(sharpest, Math.abs(got));
    off = Math.max(off, Math.abs(got - asked));
  }
  return { angles, sharpest, off };
}
