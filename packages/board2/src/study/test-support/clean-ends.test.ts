// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The ring (clean-ends.ts, docs/design/clean-ends.md, section 3.1), structurally, on the
 * Shortboard: its layout against the paper's lines, its cuts (one surface split, so continuous
 * to rounding), the nose fillet joined across the stringer (its stringer column shared bit for
 * bit, the two halves mirror images, G2 there), and the tip columns square to the plane y = 0.
 * The stage's acceptance numbers are in `clean-ends.measure.test.ts`.
 */
import { boundaryContinuity, splitSurface, surfacePoint } from '@openshaper/geom';
import type { NurbsSurface, SurfaceEdge } from '@openshaper/geom';
import { beforeAll, describe, expect, it } from 'vitest';
import { joinMirror, RING_LINES, ringFaces, runRing, stretchesOf } from './clean-ends';
import type { RingFace, RingRun } from './clean-ends';

const OPTIONS = { ...RING_LINES, contours: 'lines' as const };

const DEG = 180 / Math.PI;

function seam(
  a: NurbsSurface,
  ea: SurfaceEdge,
  b: NurbsSurface,
  eb: SurfaceEdge,
): { gap: number; angle: number; curv: number } {
  // a mirrored face is turned the other way: the sense whose normals agree is the reading
  const [p, q] = [true, false].map((same) =>
    boundaryContinuity(
      { surface: a, edge: ea, sameSense: true },
      { surface: b, edge: eb, sameSense: same },
    ),
  ) as [ReturnType<typeof boundaryContinuity>, ReturnType<typeof boundaryContinuity>];
  if (q.rms.normalAngle < p.rms.normalAngle)
    return { gap: q.max.gap, angle: q.max.normalAngle * DEG, curv: q.max.curvatureMismatch };
  return { gap: p.max.gap, angle: p.max.normalAngle * DEG, curv: p.max.curvatureMismatch };
}

describe('the ring on the Shortboard (structure)', () => {
  let r: RingRun;
  let faces: RingFace[];
  // the fits and the ring's columns take ~7 s here and more on a shared runner: the hook's own budget
  beforeAll(() => {
    r = runRing({ ...OPTIONS, board: 'shortboard' });
    faces = ringFaces(r.ring.band, stretchesOf(r.half));
  }, 120_000);

  it("its layout holds the paper's lines, in order, and every column meets them", () => {
    const lay = r.ring.lay;
    expect(lay.lineV.length).toBe(r.pb.across.lines.length);
    expect([...lay.lineV].sort((a, b) => a - b)).toEqual(lay.lineV);
    expect(lay.around.map(([, s]) => lay.lineV[s])).toEqual([1, 2, 3]);
    expect(r.ring.residual).toBeLessThan(1e-7);
  });

  it("is cut at the loop's joints into the round tail's ring faces", () => {
    expect(faces.map((F) => F.name)).toEqual(['nose fillet', 'rail +', 'rail -']);
    const [nose, rail] = faces as [RingFace, RingFace];
    // the nose's flat and its arc, 0.8 cm of the 200.45 cm half
    expect(nose.s1).toBeCloseTo(0.8 / 200.45, 4);
    expect(rail.s0).toBe(nose.s1);
    expect(rail.surface.u.domain).toEqual([nose.s1, 1]);
    expect(nose.surface.u.domain).toEqual([-nose.s1, nose.s1]);
  });

  it('is continuous across the cut to rounding: one surface split', () => {
    const s = faces[1]!.s0;
    const [a, b] = splitSurface(r.ring.band, 'u', s);
    const c = seam(a, 'u1', b, 'u0');
    expect(c.gap).toBeLessThan(1e-12);
    expect(c.angle).toBeLessThan(1e-8);
    expect(c.curv).toBeLessThan(1e-8);
    // and the nose fillet's own edge is that cut's
    const n = seam(faces[0]!.surface, 'u1', faces[1]!.surface, 'u0');
    expect(n.gap).toBeLessThan(1e-12);
    expect(n.curv).toBeLessThan(1e-8);
  });

  it('meets the plane y = 0 square at both tips: column 1 is column 0 moved along y', () => {
    const N = r.ring.net;
    const nv = N.v.count;
    const nu = N.u.count;
    for (const [i0, i1] of [
      [0, 1],
      [nu - 1, nu - 2],
    ] as const)
      for (let j = 0; j < nv; j++) {
        const a = 4 * (i0 * nv + j);
        const b = 4 * (i1 * nv + j);
        expect(Math.abs(N.cw[a + 1]!)).toBeLessThan(1e-12);
        expect(Math.abs(N.cw[b]! - N.cw[a]!)).toBeLessThan(1e-12);
        expect(Math.abs(N.cw[b + 2]! - N.cw[a + 2]!)).toBeLessThan(1e-12);
      }
  });

  it('joins the nose fillet across the stringer: one column shared, mirror halves, G2', () => {
    const F = faces[0]!.surface;
    const P = splitSurface(r.ring.band, 'u', faces[0]!.s1)[0];
    const J = joinMirror(P, 'start');
    expect(J.u.count).toBe(2 * P.u.count - 1);
    const nv = P.v.count;
    // the shared column is the plus piece's first, bit for bit
    const mid = P.u.count - 1;
    for (let k = 0; k < 4 * nv; k++) expect(F.cw[4 * mid * nv + k]).toBe(P.cw[k]);
    for (const t of [0.1, 0.5, 0.9])
      for (const v of [1, 1.5, 2, 2.5, 3]) {
        const u = t * faces[0]!.s1;
        const p = surfacePoint(F, u, v);
        const q = surfacePoint(F, -u, v);
        expect(Math.hypot(p.x - q.x, p.y + q.y, p.z - q.z)).toBeLessThan(1e-12);
      }
    const [a, b] = splitSurface(F, 'u', 0);
    const m = seam(a, 'u1', b, 'u0');
    expect(m.gap).toBeLessThan(1e-12);
    expect(m.angle).toBeLessThan(1e-8);
    expect(m.curv).toBeLessThan(1e-9);
  });

  it('meets its mirror at the tail centre (the rail goes round the round tail)', () => {
    const [, plus, minus] = faces as [RingFace, RingFace, RingFace];
    const m = seam(plus.surface, 'u1', minus.surface, 'u1');
    expect(m.gap).toBeLessThan(1e-12);
    expect(m.angle).toBeLessThan(1e-8);
    expect(m.curv).toBeLessThan(1e-9);
  });
});
