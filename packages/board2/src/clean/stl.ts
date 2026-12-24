// SPDX-License-Identifier: GPL-3.0-or-later
/** The board as a binary STL file in mm, for printers and mesh programs (docs/design/step-export.md). */
import { STL_DETAIL } from './budget';
import type { DrawnSurface } from './finish';
import { meshClean } from './mesh';

/** Bytes: the opening words, and what each triangle takes: a normal and three corners, and two that say nothing. */
const [OPENING, TRIANGLE] = [80, 50];

export function stlOf(surface: DrawnSurface): Uint8Array {
  const { positions, indices } = meshClean(surface, { detail: STL_DETAIL });
  // the file's own numbers. Adding 0 turns the -0 that the mirror leaves on the stringer into 0: there are programs
  // that take two corners for one only where all their bits are the same
  const mm = positions.map((cm) => 10 * cm + 0);
  const count = indices.length / 3;
  const out = new DataView(new ArrayBuffer(OPENING + 4 + TRIANGLE * count));
  // not "solid", with which an STL file of plain text begins
  const opening = new TextEncoder().encode('OpenShaper: a board as one closed skin, in mm');
  new Uint8Array(out.buffer).set(opening);
  out.setUint32(OPENING, count, true);
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const i = 3 * indices[3 * t + k]!;
      return mm.subarray(i, i + 3);
    });
    const [ux, uy, uz] = [b![0]! - a![0]!, b![1]! - a![1]!, b![2]! - a![2]!];
    const [vx, vy, vz] = [c![0]! - a![0]!, c![1]! - a![1]!, c![2]! - a![2]!];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    // a triangle too thin to have a normal says so with zeros
    const long = Math.hypot(...n) || 1;
    const numbers = [...n.map((q) => q / long), ...a!, ...b!, ...c!];
    numbers.forEach((q, k) => out.setFloat32(OPENING + 4 + TRIANGLE * t + 4 * k, q, true));
  }
  return new Uint8Array(out.buffer);
}
