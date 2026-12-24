// SPDX-License-Identifier: GPL-3.0-or-later
/** The board as a binary STL file in mm, for printers and mesh programs (docs/design/step-export.md). */
import { STL_DETAIL, STL_STEP } from './budget';
import type { DrawnSurface } from './finish';
import { meshClean } from './mesh';

/** Bytes: the opening words, and what each triangle takes: a normal and three corners, and two that say nothing. */
const [OPENING, TRIANGLE] = [80, 50];

export function stlOf(surface: DrawnSurface): Uint8Array {
  const { positions, indices } = meshClean(surface, { detail: STL_DETAIL });
  // the file's own numbers. Adding 0 turns the -0 that the mirror leaves on the stringer into 0: there are programs
  // that take two corners for one only where all their bits are the same
  const mm = positions.map((cm) => Math.round((10 * cm) / STL_STEP) * STL_STEP + 0);
  const same = (a: number, b: number): boolean => [0, 1, 2].every((q) => mm[a + q] === mm[b + q]);
  // where a rail ends in a point its lines come closer together than these can tell. A triangle with two corners in one
  // place is a line there, along which its neighbours meet without it
  const triangles = Array.from({ length: indices.length / 3 }, (_, t) =>
    [0, 1, 2].map((k) => 3 * indices[3 * t + k]!),
  ).filter(([a, b, c]) => !same(a!, b!) && !same(b!, c!) && !same(c!, a!));
  const count = triangles.length;
  const out = new DataView(new ArrayBuffer(OPENING + 4 + TRIANGLE * count));
  // not "solid", with which an STL file of plain text begins
  const opening = new TextEncoder().encode('OpenShaper: a board as one closed skin, in mm');
  new Uint8Array(out.buffer).set(opening);
  out.setUint32(OPENING, count, true);
  triangles.forEach((at, t) => {
    const [a, b, c] = at.map((i) => mm.subarray(i, i + 3));
    const [ux, uy, uz] = [b![0]! - a![0]!, b![1]! - a![1]!, b![2]! - a![2]!];
    const [vx, vy, vz] = [c![0]! - a![0]!, c![1]! - a![1]!, c![2]! - a![2]!];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    // a triangle too thin to have a normal says so with zeros
    const long = Math.hypot(...n) || 1;
    const numbers = [...n.map((q) => q / long), ...a!, ...b!, ...c!];
    numbers.forEach((q, k) => out.setFloat32(OPENING + 4 + TRIANGLE * t + 4 * k, q, true));
  });
  return new Uint8Array(out.buffer);
}
