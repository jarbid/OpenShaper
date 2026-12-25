// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the kernel's rail strip as it is built, and the candidate exact strip it is
 * compared with (docs/design/compile-study.md, stage 1).
 *
 * The kernel's strip at a loop sample is the conic of `railStrips` in the plane square to the
 * outline, on the panels held to the least thickness, from the rail laws `railLaws` makes. The
 * candidate is the same conic built in the plane x = const of the board (a section), from the
 * rail's numbers read straight off the keys (no limit by the local feature size, no soft
 * minimum, no clamps), with the panel's slope across the board (dz/dy) as its tangent, and a
 * bottom feature (relief) taken as part of the bottom panel the tuck starts on rather than faded
 * along the tuck. Every
 * step of the candidate is polynomial or rational in quantities that are B-splines along x once
 * the panels are (the study's derivation), so it is the nearest strip that can be exact.
 */
import type { RailsBoard } from '../../trim/board';
import { railsAlong } from '../../trim/keys';
import type { RailLawsAlong } from '../../trim/keys';
import { buildRails, trimMeshOf } from '../../trim/native';
import type { BuiltRails } from '../../trim/native';
import { TRIM } from '../../params';
import { railPlace, railStrips } from '../../trim/solid';
import type { Panels, RailPlace, RailStrips, TrimMesh } from '../../trim/solid';
import { triangleIndex } from '../../convert/distance';
import type { TriangleIndex } from '../../convert/distance';

/** A board as the kernel builds it, with its view mesh as the reference surface. */
export interface Kernel {
  readonly board: RailsBoard;
  readonly built: BuiltRails;
  readonly mesh: TrimMesh;
  readonly strips: RailStrips;
  /** The view mesh's triangles: strip rows exact at the loop samples, linear between. */
  readonly index: TriangleIndex;
  /** The board's length (the outline's x range). */
  readonly length: number;
  readonly plus: RailLawsAlong;
  readonly minus: RailLawsAlong;
}

/** Cell side (cm) of the triangle index: about the strips' width, so a query reads few cells. */
export const INDEX_CELL = 1;

/**
 * A board as the kernel builds it. With `index` false the view mesh's triangle index is not
 * built (it is only for distances to the mesh) and reading it throws.
 */
export function kernelOf(board: RailsBoard, index = true): Kernel {
  const r = buildRails(board);
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  const built = r.value;
  const mesh = trimMeshOf(built);
  const plus = railsAlong(board.rails.plus);
  const minus = board.rails.minus !== undefined ? railsAlong(board.rails.minus) : plus;
  return {
    board,
    built,
    mesh,
    strips: railStrips(mesh.panels),
    index: index
      ? triangleIndex(mesh.positions, mesh.indices, INDEX_CELL)
      : {
          distance: () => {
            throw new Error('kernelOf: built without its triangle index');
          },
        },
    length: built.xiMax - built.xiMin,
    plus,
    minus,
  };
}

/** The rail's numbers at loop sample `i` straight from the keys (the side by the sign of y), as a place. */
export function rawPlace(k: Kernel, i: number): RailPlace {
  const loop = k.mesh.loop;
  const l = loop.y[i]! >= 0 ? k.plus : k.minus;
  const x = loop.x[i]!;
  const rad = Math.PI / 180;
  return {
    x,
    y: loop.y[i]!,
    nx: loop.nx[i]!,
    ny: loop.ny[i]!,
    deckWidth: l.band(x),
    tuckWidth: l.tuck(x),
    deckRho: l.hardness(x),
    tuckRho: l.tuckShape(x),
    apex: l.apex(x),
    deckEdge: Math.tan(l.deckEdge(x) * rad),
    bottomEdge: Math.tan(l.bottomEdge(x) * rad),
  };
}

/** The kernel's strip points at `place` (side 0 deck blend, 1 tuck), at `steps + 1` even t, into `[x, y, z, …]`. */
export function kernelStrip(
  strips: RailStrips,
  place: RailPlace,
  side: 0 | 1,
  steps: number,
): Float64Array {
  const section = strips.section(place);
  const out = new Float64Array(3 * (steps + 1));
  const p = new Float64Array(3);
  for (let j = 0; j <= steps; j++) {
    strips.point(place, section, side, j / steps, p);
    out.set(p, 3 * j);
  }
  return out;
}

/** One side of the candidate's section at x: the band edge, its tangent height on the wall, the panel's slope. */
interface Foot {
  readonly y: number;
  readonly z: number;
  readonly tangent: number;
}

/**
 * The candidate strip in the plane x = `x` on the side of `sign`, with its wall at `|wall|` from
 * the stringer, from the rail numbers `l` reads at x: band and tuck measured across the board
 * (in y), the shoulder on the panel's own tangent across the board, the apex between the two
 * tangent heights, the conic of weight `rho / (1 - rho)`. `widthScale` multiplies both widths
 * (1 / cos of the outline's angle reads them square to the outline, as the kernel does, which is
 * not polynomial: a diagnostic only). `steps + 1` points per side into
 * `[x, y, z, …]`, deck blend then tuck. `null` where a band is wider than the half width.
 */
export function sectionStrip(
  panels: Panels,
  l: RailLawsAlong,
  x: number,
  wall: number,
  sign: 1 | -1,
  steps: number,
  widthScale = 1,
): { deck: Float64Array; tuck: Float64Array } | null {
  const both = panels.both;
  if (both === undefined) throw new Error('sectionStrip needs panels with `both`');
  const g = new Float64Array(6);
  const lift = new Float64Array(3);
  const relief = panels.relief;
  const foot = (width: number, which: 0 | 1): Foot | null => {
    const y = wall - width;
    if (!(y >= 0)) return null;
    both(x, sign * y, g);
    let z = g[3 * which]!;
    // the slope outward, across the board
    let slope = sign * g[3 * which + 2]!;
    // a bottom feature is part of the bottom panel the tuck starts on, height and slope
    if (which === 1 && relief !== undefined) {
      relief(x, sign * y, lift);
      z += lift[0]!;
      slope += sign * lift[2]!;
    }
    return { y, z, tangent: z + width * slope };
  };
  const rad = Math.PI / 180;
  const band = widthScale * l.band(x);
  const tuck = widthScale * l.tuck(x);
  const d = foot(band, 0);
  const b = foot(tuck, 1);
  if (d === null || b === null) return null;
  const za = b.tangent + l.apex(x) * (d.tangent - b.tangent);
  const conic = (f: Foot, shoulder: number, rho: number): Float64Array => {
    const w = rho / (1 - rho);
    const out = new Float64Array(3 * (steps + 1));
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const s = 1 - t;
      const den = s * s + 2 * w * s * t + t * t;
      const k0 = (s * s) / den;
      const k1 = (2 * w * s * t) / den;
      const k2 = (t * t) / den;
      out[3 * j] = x;
      out[3 * j + 1] = sign * (k0 * f.y + (k1 + k2) * wall);
      out[3 * j + 2] = k0 * f.z + k1 * shoulder + k2 * za;
    }
    return out;
  };
  return {
    deck: conic(d, d.tangent - band * Math.tan(l.deckEdge(x) * rad), l.hardness(x)),
    tuck: conic(b, b.tangent + tuck * Math.tan(l.bottomEdge(x) * rad), l.tuckShape(x)),
  };
}

/** Squared distance from (py, pz) to the polyline `[x, y, z, …]` read in its (y, z) plane. */
export function inPlaneDistance(py: number, pz: number, c: Float64Array): number {
  let best = Infinity;
  for (let j = 0; j + 5 < c.length; j += 3) {
    const ay = c[j + 1]!;
    const az = c[j + 2]!;
    const ey = c[j + 4]! - ay;
    const ez = c[j + 5]! - az;
    const ee = ey * ey + ez * ez;
    const f = ee > 0 ? Math.min(1, Math.max(0, ((py - ay) * ey + (pz - az) * ez) / ee)) : 0;
    const d = (py - ay - f * ey) ** 2 + (pz - az - f * ez) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** The place of loop sample `i` with the kernel's own (limited) laws. */
export const builtPlace = (k: Kernel, i: number): RailPlace =>
  railPlace(k.mesh.loop, k.built.laws, i);

/** Which of the kernel's limits are active at a place built from the keys, against the built laws. */
export interface LimitFlags {
  /** The band or tuck the kernel builds differs from the key's by more than `LIMIT_SLACK`. */
  readonly width: boolean;
  /** Of those, the hard cap at `bandHard` of the local feature size, and the floor `bandMin`. */
  readonly hard: boolean;
  readonly floor: boolean;
  readonly rho: boolean;
  readonly apex: boolean;
  /** The wall was opened to `wallMin`. */
  readonly wall: boolean;
}

/** A law counts as changed by a limit beyond this (cm or plain number): well under a mesh's rounding. */
export const LIMIT_SLACK = 1e-6;

export function limitFlags(k: Kernel, i: number): LimitFlags {
  const raw = rawPlace(k, i);
  const b = builtPlace(k, i);
  const lfs = k.mesh.loop.lfs[i]!;
  const diff = (a: number, c: number): boolean => Math.abs(a - c) > LIMIT_SLACK;
  const s = k.strips.section(b);
  return {
    width: diff(raw.deckWidth, b.deckWidth) || diff(raw.tuckWidth, b.tuckWidth),
    hard:
      Math.abs(b.deckWidth - TRIM.bandHard * lfs) <= LIMIT_SLACK ||
      Math.abs(b.tuckWidth - TRIM.bandHard * lfs) <= LIMIT_SLACK,
    floor: b.deckWidth <= TRIM.bandMin + LIMIT_SLACK || b.tuckWidth <= TRIM.bandMin + LIMIT_SLACK,
    rho: diff(raw.deckRho, b.deckRho) || diff(raw.tuckRho, b.tuckRho),
    apex: diff(raw.apex, b.apex),
    wall: s.deck.tangent - s.tuck.tangent <= TRIM.wallMin + LIMIT_SLACK,
  };
}
