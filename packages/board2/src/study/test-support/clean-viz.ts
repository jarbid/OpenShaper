// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: faces as compact grids for the 3D study page (the format of clean-patches' 'viz'
 * part): records `{k: 'face', board, name, group, nu, nv, box, pos}`, each face sampled on a
 * uniform grid of its own parameters, v fastest, as Int16 within the grid's own box, base64.
 * Shared by clean-ends.measure.test.ts's `viz` part (the rings) and
 * clean-heights.measure.test.ts's `vizfills` part (the rings and the Shortboard's fills).
 */
import { surfacePoint } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { ringFaces, runRing, stretchesOf } from './clean-ends';
import type { RingRun, StretchKind } from './clean-ends';

const b64 = (a: Int16Array): string =>
  Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');

/** `S` on a uniform grid, v fastest, as Int16 within the grid's own box (as clean-patches' `pack`). */
export function pack(S: NurbsSurface, nu: number, nv: number): { box: number[]; pos: string } {
  const [u0, u1] = S.u.domain;
  const [v0, v1] = S.v.domain;
  const P = new Float64Array(3 * nu * nv);
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const q = surfacePoint(S, u0 + ((u1 - u0) * i) / (nu - 1), v0 + ((v1 - v0) * j) / (nv - 1));
      P.set([q.x, q.y, q.z], 3 * (i * nv + j));
    }
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < P.length; k++) {
    lo[k % 3] = Math.min(lo[k % 3]!, P[k]!);
    hi[k % 3] = Math.max(hi[k % 3]!, P[k]!);
  }
  const box = [
    ...lo.map((x) => Math.floor(x * 1e6) / 1e6),
    ...hi.map((x) => Math.ceil(x * 1e6) / 1e6),
  ];
  const q = new Int16Array(P.length);
  for (let k = 0; k < P.length; k++) {
    const a = k % 3;
    q[k] = Math.round(((P[k]! - box[a]!) / Math.max(box[a + 3]! - box[a]!, 1e-9)) * 65535 - 32768);
  }
  return { box, pos: b64(q) };
}

const GROUP: Record<StretchKind, string> = {
  nose: 'nose',
  rail: 'rails',
  corner: 'wing tips',
  wall: 'walls',
  crotch: 'crotch',
};

/** The ring's face records of each board, built with `options`, and each board's stretch cuts; a board that fails gives an error record. */
export function ringVizRecords(
  boards: readonly string[],
  options: Omit<Parameters<typeof runRing>[0], 'board'>,
  runs: Readonly<Record<string, RingRun>> = {},
): { records: object[]; cuts: Record<string, number[]> } {
  const cuts: Record<string, number[]> = {};
  const records: object[] = [];
  for (const board of boards) {
    try {
      const r = runs[board] ?? runRing({ ...options, board } as Parameters<typeof runRing>[0]);
      const st = stretchesOf(r.half);
      cuts[board] = st.slice(0, -1).map((x) => x.s1);
      for (const F of ringFaces(r.ring.band, st)) {
        // odd v counts, so that the apex (v = 2) is a sampled row; more along a longer face
        const nu = Math.max(
          9,
          Math.min(400, Math.round(2000 * (F.s1 - F.s0) * (F.across ? 2 : 1))),
        );
        records.push({
          k: 'face',
          board,
          name: F.name,
          group: GROUP[F.kind],
          nu,
          nv: 21,
          ...pack(F.surface, nu, 21),
        });
      }
    } catch (e) {
      records.push({ k: 'error', board, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return { records, cuts };
}
