// SPDX-License-Identifier: GPL-3.0-or-later
/** The STL file as another program finds it: read back from its bytes, over the boards the solid is checked on. */
import { createScratch, surfaceEvalInto } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import type { CurvesSurface } from '../core/build';
import { DRAWING, STL_DETAIL, STL_STEP } from './budget';
import { measureClean } from './measure';
import { halfNet, panelTriangles, trianglesOf, undersideOf } from './mesh';
import { stlOf } from './stl';
import { BOARDS, built } from './test-support/boards';

/** Its corners, three numbers each, nine to a triangle; and which of them are the same, bit for bit. */
function read(file: Uint8Array): { corners: Float32Array; same: number[]; places: number } {
  const bytes = new DataView(file.buffer);
  const count = bytes.getUint32(80, true);
  expect(file.length).toBe(84 + 50 * count);
  const corners = new Float32Array(9 * count);
  const ids = new Map<string, number>();
  const same: number[] = [];
  for (let k = 0; k < 3 * count; k++) {
    const at = 84 + 50 * Math.floor(k / 3) + 12 * (1 + (k % 3));
    const bits = [0, 4, 8].map((q) => bytes.getUint32(at + q, true)).join();
    [0, 4, 8].forEach((q, i) => (corners[3 * k + i] = bytes.getFloat32(at + q, true)));
    if (!ids.has(bits)) ids.set(bits, ids.size);
    same.push(ids.get(bits)!);
  }
  return { corners, same, places: ids.size };
}

/** How many edges have not just one triangle each way, and Euler's number: 2 for one skin with no hole through it. */
function skinOf({ same, places }: ReturnType<typeof read>): { bad: number; euler: number } {
  const edges = new Map<number, number>();
  for (let t = 0; t < same.length; t += 3)
    for (let q = 0; q < 3; q++) {
      const [a, b] = [same[t + q]!, same[t + ((q + 1) % 3)]!];
      const k = a * places + b;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  let bad = 0;
  for (const [k, n] of edges) {
    const back = (k % places) * places + Math.floor(k / places);
    if (n !== 1 || edges.get(back) !== 1) bad++;
  }
  return { bad, euler: places - edges.size / 2 + same.length / 3 };
}

/** How far the surface is from the planes of the triangles at their middles and at their sides' middles, cm. */
function furthest(c: CurvesSurface): number {
  const net = halfNet(c, STL_DETAIL);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const p = new Float64Array(3);
  let most = 0;
  for (const [own, triangles] of [
    ...[net.ring, ...(net.right ? [net.right] : [])].map(
      (half) => [half, trianglesOf(half, true)] as const,
    ),
    ...[net.deck, ...undersideOf(net)].map((own) => [own, panelTriangles(own, true)] as const),
  ])
    // every seventh: a step that goes with no row or column
    for (let t = 0; t < triangles.length; t += 21) {
      const v = triangles.subarray(t, t + 3);
      const [a, b, d] = Array.from(v, (i) => own.pos.subarray(3 * i, 3 * i + 3));
      const [u, w] = [b!, d!].map((q) => [0, 1, 2].map((k) => q[k]! - a![k]!));
      const n = [
        u![1]! * w![2]! - u![2]! * w![1]!,
        u![2]! * w![0]! - u![0]! * w![2]!,
        u![0]! * w![1]! - u![1]! * w![0]!,
      ];
      const long = Math.hypot(...n);
      // a sliver at a panel's corner: it has no plane to speak of, and nothing is far from it
      if (long < 1e-6) continue;
      for (const share of [
        [1 / 3, 1 / 3, 1 / 3],
        [0.5, 0.5, 0],
        [0, 0.5, 0.5],
        [0.5, 0, 0.5],
      ]) {
        const [s, r] = [0, 1].map((k) =>
          share.reduce((sum, q, i) => sum + q * own.par[2 * v[i]! + k]!, 0),
        );
        // the rail over a channel takes the ring's place
        const over = own === net.ring ? c.parts.ring.over : undefined;
        const there = over?.find(({ surface: { u } }) => s! >= u.domain[0] && s! <= u.domain[1]);
        surfaceEvalInto((there ?? own).surface, s!, r!, 0, p, 0, sc);
        const off = n.reduce((sum, q, k) => sum + (q / long) * (p[k]! - a![k]!), 0);
        most = Math.max(most, Math.abs(off));
      }
    }
  return most;
}

describe.each(BOARDS)('the STL file of %s', (_, board) => {
  const surface = built(board);
  const file = stlOf(surface);
  const { corners, ...skin } = read(file);

  it('is one closed skin: every edge has two triangles, running opposite ways', () => {
    expect(skinOf({ corners, ...skin })).toEqual({ bad: 0, euler: 2 });
    // two corners are in one place or a step apart, so a program that joins corners by a hair finds no others to join
    expect(corners.every((q) => Number.isInteger(q / STL_STEP))).toBe(true);
  });

  it('is the board in mm, turned outward, within the width of a hair', () => {
    let volume = 0;
    for (let t = 0; t < corners.length; t += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = corners.subarray(t, t + 9);
      volume += ax! * (by! * cz! - bz! * cy!);
      volume += ay! * (bz! * cx! - bx! * cz!);
      volume += az! * (bx! * cy! - by! * cx!);
    }
    const x = corners.filter((_, i) => i % 3 === 0);
    const ends = [x.reduce((p, q) => Math.min(p, q)), x.reduce((p, q) => Math.max(p, q))];
    // mm: a swallow's tip may lie between two of the columns
    expect(Math.abs(ends[0]! - 10 * surface.start)).toBeLessThan(0.1);
    expect(Math.abs(ends[1]! - 10 * surface.length)).toBeLessThan(0.1);
    const { volume: exact, surfaceArea } = measureClean(surface);
    expect(furthest(surface)).toBeLessThan(DRAWING.chord);
    expect(Math.abs(volume / 6000 - exact)).toBeLessThan(DRAWING.chord * surfaceArea);
  });
});

// on each of these two lines across the board would all but meet beside a small corner, and the skin once folded there;
// the second is longer than the 4 m up to which the file has one step for all its numbers
it.each([
  ['Fish', 167.64, 'every corner', 0.34],
  ['Fish', 427, 'every corner', 0.31],
  ['Groveler', 300, 'every corner', 0.27],
  ['a pin', 200, 'the tail', 0.3],
])('%s of %s cm, %s of at most %s cm, is one closed skin', (name, length, where, most) => {
  const board = BOARDS.find(([n]) => n === name)![1];
  const points = board.outline.points.map((p) =>
    p.corner === undefined || (where === 'the tail' && p.at > 0)
      ? p
      : { ...p, corner: Math.min(p.corner, most) },
  );
  const surface = built({ ...board, length, outline: { ...board.outline, points } });
  expect(skinOf(read(stlOf(surface)))).toEqual({ bad: 0, euler: 2 });
});

it('does not begin as a text file does', () => {
  const words = new TextDecoder().decode(stlOf(built(BOARDS[0]![1])).subarray(0, 80));
  expect(words.trimEnd().startsWith('solid')).toBe(false);
});
