// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The clean model's fills as faces of a STEP solid (docs/design/clean-corners-step.md): the
 * pebble (docs/design/clean-ends.md, section 4) as the six-face solid of docs/design/clean-ends.md
 * section 3: the ring's two rail faces, its nose face and its tail face (each joined with its
 * mirror across the stringer), and the deck fill and the bottom fill, each one untrimmed tensor
 * sheet over a rectangle (u, w). Each fill has four 180-degree corners on the ring's foot loop,
 * where its plan map is singular (x = a u - b w, y = c u w); the question is whether OpenCascade,
 * our STEP read-back reference, reads, validates, measures and meshes them. A study, run on demand:
 *
 *   COMPILE_STUDY=1 pnpm --filter @openshaper/board2 exec vitest run -c vitest.occt.config.ts src/study/clean-fills-step.occt.test.ts --disableConsoleIntercept
 *
 * Two fills: `default` (the committed one: ties built, with small fold regions at its corners) and
 * `plan` (`study: { ties: 'plan' }`: the plan map's exact controls with the authored height, fold-free
 * by an earlier measurement; for the pebble the heights are exactly flat, so G0 to the ring holds).
 * `FILLS_VARIANT=plan` (or `default`) runs one; `FILLS_FOLDS=0` leaves out the fold scan (about
 * 3.5 minutes a variant); `FILLS_SPANS` is K's span count (default 64). The plan fill takes 14 s
 * without the scan; the default fill about 11 minutes, for its 1.9 million triangles at 0.01 mm.
 *
 * Three read-backs of each solid, so a failure can be put down to its cause:
 * - route T: `writeStep` with `pcurves: 'trimmedOnly'` (the route the product's export takes), so
 *   OpenCascade rebuilds every edge's pcurves by projecting the 3D curve onto the surface;
 * - route B: `pathB` (geom's protocol): `writeStep` with exact straight pcurves on every edge use;
 * - route A: `pathA`: the same B-rep as OpenCascade's own BREP text, read with no healing.
 * The probes of the corners (OpenCascade's normal, its finite-difference cross product, a mesh and
 * its vertex normals, containment and projection near the corners) run on route T's read-back; the
 * corner vertices' mesh normals are read on route B's too, for the plan fill (`meshB`), to tell
 * what route T's projected pcurves do there from what the mesher does at the corner itself.
 *
 * Two more variants, opt-in (named by `FILLS_VARIANT`, never in a default run): `heights`, the same
 * pebble with the deck and the bottom the heights-only fill of test-support/clean-heights.ts
 * (`heightsOf` at its defaults, on clean-heights.measure.test.ts's device ring), and
 * `heights-shortboard`, the Shortboard's six-face solid (that file's ring and fills at the defaults
 * of its `vizfills` part; the rails, nose and tail are the ring's pieces the fills meet). They read
 * route T twice, with `pcurves: 'trimmedOnly'` (T) and with `'always'` (Ta), mesh routes B and A as
 * well, and print one `[ROW]` line per route: validity, tolerance, bytes, mesh, corner normals.
 * `FILLS_REFINE=off` builds their fills without the corner refinement (`heightsOf`'s `refine: 'off'`).
 */
import {
  checkBrep,
  curveLength,
  massProperties,
  surfaceArea,
  surfaceDerivatives,
  surfacePoint,
  writeStep,
} from '@openshaper/geom';
import type { Brep, NurbsSurface } from '@openshaper/geom';
import {
  ANGULAR_DEFLECTION,
  DEFLECTION_MM,
  maxShapeTolerance,
  meshVolume,
  meshVolumeCheck,
  OcctKernel,
  OUTSIDE_PROBE_MM,
  pathA,
  pathB,
  solidOf,
  unmatchedEdges,
  unmatchedFaces,
  withCheckpoint,
} from '@openshaper/geom/testing/occt';
import type { OcctSolid, ShapeHandle } from '@openshaper/geom/testing/occt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { studyBoard } from './test-support/boards';
import { RING_LINES, runRing } from './test-support/clean-ends';
import type { FillStudy } from './test-support/clean-fills';
import { heightsOf } from './test-support/clean-heights';
import type { Heights, HeightsOptions } from './test-support/clean-heights';
import { sectionOf } from './test-support/clean-native';
import { brepOf, mirrored } from './test-support/clean-patches';
import type { ElementFace } from './test-support/clean-patches';
import { PEBBLE, pebbleHalfLength, pebbleOracle, runPebble } from './test-support/clean-pebble';
import type { PebbleRun } from './test-support/clean-pebble';
import { foldGrid } from './test-support/clean-tips';

const study = describe.skipIf(process.env.COMPILE_STUDY !== '1');

let kernel: OcctKernel;
let mark = 0;
beforeAll(async () => {
  if (process.env.COMPILE_STUDY !== '1') return;
  kernel = await OcctKernel.init();
  mark = kernel.checkpoint();
});
afterAll(() => {
  if (process.env.COMPILE_STUDY === '1') kernel.releaseSince(mark);
});

// ---------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------

interface V3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a: V3, s: number): V3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: V3): number => Math.hypot(a.x, a.y, a.z);
const e2 = (x: number): string => (Number.isFinite(x) ? x.toExponential(2) : String(x));
const f4 = (x: number): string => (Number.isFinite(x) ? x.toFixed(4) : String(x));
const DEG = 180 / Math.PI;

/** What `f` returned, or why it threw (every probe of a possibly rejected corner is recorded, never allowed to abort the run). */
function attempt<T>(f: () => T): { ok: true; value: T } | { ok: false; error: string } {
  try {
    return { ok: true, value: f() };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

const lap = (): (() => number) => {
  const t0 = performance.now();
  return () => (performance.now() - t0) / 1000;
};

/** The vector as printed: its components, its length and whether any component is not a number. */
const show = (n: V3): string =>
  [n.x, n.y, n.z].some((c) => Number.isNaN(c))
    ? `NaN (${n.x}, ${n.y}, ${n.z})`
    : `(${f4(n.x)}, ${f4(n.y)}, ${f4(n.z)}) |n| ${e2(len(n))}`;

// ---------------------------------------------------------------------------------------------
// The six faces of the pebble
// ---------------------------------------------------------------------------------------------

/** The surfaces of the six faces: the ring's plus piece, its nose and tail faces (each joined with its mirror) and the two fills. */
interface SixParts {
  readonly mid: NurbsSurface;
  readonly nose: NurbsSurface;
  readonly tail: NurbsSurface;
  readonly deck: NurbsSurface;
  readonly bottom: NurbsSurface;
}

/** The six faces of a pebble run's committed fills. */
const sixFaces = (run: PebbleRun): ElementFace[] =>
  sixFacesOf({
    mid: run.deck.mid,
    nose: run.deck.nose,
    tail: run.deck.tail,
    deck: run.deck.surface,
    bottom: run.bottom.surface,
  });

/**
 * The pebble's six faces, ring first (a seam's 3D curve is the first face's boundary on it, so the
 * ring is the master of every ring-to-fill seam). The sides name the twelve seams:
 *
 * - ring pieces: u along the outline (nose to tail), v in [1, 3] from the deck foot (v0) to the
 *   bottom foot (v1). The plus rail runs u in [sN, sT]; its mirror has the same (u, v). The nose
 *   face is the nose stretch joined with its mirror (u from -sN, the minus side, to sN, the plus
 *   side); the tail face likewise (u from sT, the plus side, to 2 - sT, the minus side).
 * - fills: u as the plus rail's (sN to sT), w from the plus foot (0, side v0) to the minus foot
 *   (1, side v1); the side u = sN is the nose stretch's foot row, w = (sN - u) / (2 sN), and the
 *   side u = sT the tail stretch's, w = (u - sT) / (2 (1 - sT)).
 */
function sixFacesOf(parts: SixParts): ElementFace[] {
  const mid = parts.mid;
  return [
    {
      name: 'rail +',
      surface: mid,
      sides: { v0: 'deck +', v1: 'bottom +', u0: 'nose +', u1: 'tail +' },
    },
    {
      name: 'rail -',
      surface: mirrored(mid),
      sides: { v0: 'deck -', v1: 'bottom -', u0: 'nose -', u1: 'tail -' },
    },
    {
      name: 'nose',
      surface: parts.nose,
      sides: { v0: 'deck nose', v1: 'bottom nose', u0: 'nose -', u1: 'nose +' },
    },
    {
      name: 'tail',
      surface: parts.tail,
      sides: { v0: 'deck tail', v1: 'bottom tail', u0: 'tail +', u1: 'tail -' },
    },
    {
      name: 'deck',
      surface: parts.deck,
      sides: { v0: 'deck +', v1: 'deck -', u0: 'deck nose', u1: 'deck tail' },
    },
    {
      name: 'bottom',
      surface: parts.bottom,
      sides: { v0: 'bottom +', v1: 'bottom -', u0: 'bottom nose', u1: 'bottom tail' },
    },
  ];
}

/** The seams in the order `brepOf` makes its edges (first appearance, sides v0, u1, v1, u0 of each face). */
function seamNames(faces: readonly ElementFace[]): string[] {
  const names: string[] = [];
  for (const f of faces)
    for (const side of ['v0', 'u1', 'v1', 'u0'] as const)
      if (!names.includes(f.sides[side])) names.push(f.sides[side]);
  return names;
}

/** Whether two surfaces have the same net, to the last bit (the deck's and the bottom's ring pieces are one). */
const sameNet = (a: NurbsSurface, b: NurbsSurface): boolean =>
  a.cw.length === b.cw.length &&
  a.cw.every((x, i) => x === b.cw[i]) &&
  a.u.knots.every((x, i) => x === b.u.knots[i]) &&
  a.v.knots.every((x, i) => x === b.v.knots[i]);

// ---------------------------------------------------------------------------------------------
// OpenCascade-side probes
// ---------------------------------------------------------------------------------------------

/**
 * The read-back face that is each of our faces: same (u, v) bounds (to 1e-6) and the same point at
 * their centre (mm). `boundsDev` is OpenCascade's uv bounds less ours, per face: uMin, uMax, vMin, vMax.
 */
function matchFaces(
  k: OcctKernel,
  shape: ShapeHandle,
  b: Brep,
): { faces: (ShapeHandle | undefined)[]; boundsDev: number[][] } {
  const occt = k.getSubShapes(shape, 'face');
  const boundsDev: number[][] = [];
  const faces = b.faces.map((f, i) => {
    const [u0, u1] = f.surface.u.domain;
    const [v0, v1] = f.surface.v.domain;
    const um = 0.5 * (u0 + u1);
    const vm = 0.5 * (v0 + v1);
    const p = surfacePoint(f.surface, um, vm);
    return occt.find((of) => {
      const bd = k.uvBounds(of);
      const dev = [bd.uMin - u0, bd.uMax - u1, bd.vMin - v0, bd.vMax - v1];
      if (Math.max(...dev.map(Math.abs)) > 1e-6) return false;
      const q = k.pointOnSurface(of, um, vm);
      if (Math.hypot(q.x - 10 * p.x, q.y - 10 * p.y, q.z - 10 * p.z) > 1e-6) return false;
      boundsDev[i] = dev;
      return true;
    });
  });
  return { faces, boundsDev };
}

/**
 * The fold test on one read-back face: pairs of neighbouring grid samples whose normals (central
 * differences of OpenCascade's own surface points, mm) are more than 90 degrees apart, and the u
 * stretches where they lie (the fold test of `clean-patches-step.occt.test.ts`, kernel passed in).
 * Its v samples are cell centres, so the nearest is 1/482 of the range from an edge: it cannot see
 * a corner, and `skipped` (zero cross product) counts samples, not the corner.
 */
function readBackFolds(
  k: OcctKernel,
  face: ShapeHandle,
): { flips: number; skipped: number; at: string } {
  const b = k.uvBounds(face);
  const us = Array.from(foldGrid(), (t) => b.uMin + (b.uMax - b.uMin) * t);
  const NV = 241;
  const vs = Array.from({ length: NV }, (_, j) => b.vMin + ((b.vMax - b.vMin) * (j + 0.5)) / NV);
  const P = (u: number, v: number) => k.pointOnSurface(face, u, v);
  const nrm: (number[] | null)[] = [];
  let skipped = 0;
  for (const u of us) {
    const du = 1e-3 * Math.min(u - b.uMin, b.uMax - u, 1e-4) + 1e-12;
    for (const v of vs) {
      const dv = 1e-6 * (b.vMax - b.vMin);
      const a = P(u + du, v);
      const c = P(u - du, v);
      const e = P(u, v + dv);
      const f = P(u, v - dv);
      const su = [a.x - c.x, a.y - c.y, a.z - c.z];
      const sv = [e.x - f.x, e.y - f.y, e.z - f.z];
      const n = [
        su[1]! * sv[2]! - su[2]! * sv[1]!,
        su[2]! * sv[0]! - su[0]! * sv[2]!,
        su[0]! * sv[1]! - su[1]! * sv[0]!,
      ];
      const l = Math.hypot(n[0]!, n[1]!, n[2]!);
      if (!(l > 0)) {
        skipped++;
        nrm.push(null);
      } else nrm.push(n.map((x) => x / l));
    }
  }
  let flips = 0;
  const hit: number[] = [];
  const dt = (p: number[], q: number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
  for (let i = 0; i < us.length; i++)
    for (let j = 0; j < NV; j++) {
      const n = nrm[i * NV + j];
      if (!n) continue;
      const left = j > 0 ? nrm[i * NV + j - 1] : null;
      const prev = i > 0 ? nrm[(i - 1) * NV + j] : null;
      if ((left && dt(n, left) < 0) || (prev && dt(n, prev) < 0)) {
        flips++;
        hit.push((us[i]! - b.uMin) / (b.uMax - b.uMin));
      }
    }
  hit.sort((x, y) => x - y);
  const at =
    hit.length === 0 ? '-' : `${hit[0]!.toExponential(2)} to ${hit[hit.length - 1]!.toFixed(5)}`;
  return { flips, skipped, at };
}

/** A fill's four corners: their (u, w), the inward direction of each parameter, and a name. */
function fillCorners(S: NurbsSurface): {
  name: string;
  u: number;
  w: number;
  su: 1 | -1;
  sw: 1 | -1;
}[] {
  const [u0, u1] = S.u.domain;
  const [w0, w1] = S.v.domain;
  return [
    { name: 'nose +', u: u0, w: w0, su: 1, sw: 1 },
    { name: 'tail +', u: u1, w: w0, su: -1, sw: 1 },
    { name: 'nose -', u: u0, w: w1, su: 1, sw: -1 },
    { name: 'tail -', u: u1, w: w1, su: -1, sw: -1 },
  ];
}

/**
 * The eight fill corners as points (mm), the deck's then the bottom's, each in the order of {@link fillCorners},
 * with the fill's outward unit normal one step (1e-6 of the domain) in from the corner.
 */
function cornerPoints(b: Brep): { name: string; which: 'deck' | 'bottom'; p: V3; n: V3 }[] {
  const out: { name: string; which: 'deck' | 'bottom'; p: V3; n: V3 }[] = [];
  for (const [which, idx] of [
    ['deck', 4],
    ['bottom', 5],
  ] as const) {
    const S = b.faces[idx]!.surface;
    const sameSense = b.faces[idx]!.sameSense;
    const [u0, u1] = S.u.domain;
    const [w0, w1] = S.v.domain;
    for (const c of fillCorners(S)) {
      const q = surfacePoint(S, c.u, c.w);
      const d = surfaceDerivatives(
        S,
        c.u + c.su * 1e-6 * (u1 - u0),
        c.w + c.sw * 1e-6 * (w1 - w0),
        1,
      );
      const cr = cross(d.Su, d.Sv);
      out.push({
        name: `${which} ${c.name}`,
        which,
        p: { x: 10 * q.x, y: 10 * q.y, z: 10 * q.z },
        n: scale(cr, (sameSense ? 1 : -1) / len(cr)),
      });
    }
  }
  return out;
}

/**
 * What OpenCascade's `surfaceNormal` answers at each fill corner itself (the order of
 * {@link fillCorners}): `out` or `in` (a unit vector on our outward or inward side) with the angle
 * between its line and our outward limit normal's (one step in), `tiny (length)` when it is shorter
 * than 1e-3, `unusable` (NaN, or neither unit nor tiny) or `throws`.
 */
function cornerClass(
  k: OcctKernel,
  face: ShapeHandle,
  ours: NurbsSurface,
  sameSense: boolean,
): string[] {
  const [u0, u1] = ours.u.domain;
  const [w0, w1] = ours.v.domain;
  return fillCorners(ours).map((c) => {
    const d = surfaceDerivatives(
      ours,
      c.u + c.su * 1e-6 * (u1 - u0),
      c.w + c.sw * 1e-6 * (w1 - w0),
      1,
    );
    const cr = cross(d.Su, d.Sv);
    const ref = scale(cr, (sameSense ? 1 : -1) / len(cr));
    const n = attempt(() => k.surfaceNormal(face, c.u, c.w));
    if (!n.ok) return 'throws';
    const l = len(n.value);
    if (!(Math.abs(l - 1) < 1e-3)) return l < 1e-3 ? `tiny (${e2(l)})` : 'unusable';
    const cosine = dot(n.value, ref) / l;
    return `${cosine >= 0 ? 'out' : 'in'} ${(Math.acos(Math.min(1, Math.abs(cosine))) * DEG).toFixed(1)}deg`;
  });
}

/**
 * The surface point at (u, w) in mm, moved `depthCm` out of the solid along our outward normal there (read
 * one step, 1e-6 of the domain, in from a corner, where the cross product vanishes).
 */
function pointOffNormal(
  S: NurbsSurface,
  sameSense: boolean,
  u: number,
  w: number,
  depthCm: number,
): V3 {
  const [u0, u1] = S.u.domain;
  const [w0, w1] = S.v.domain;
  const eps = 1e-6;
  const uu = Math.min(Math.max(u, u0 + eps * (u1 - u0)), u1 - eps * (u1 - u0));
  const ww = Math.min(Math.max(w, w0 + eps * (w1 - w0)), w1 - eps * (w1 - w0));
  const d = surfaceDerivatives(S, uu, ww, 1);
  const cr = cross(d.Su, d.Sv);
  const n = scale(cr, (sameSense ? 1 : -1) / len(cr));
  const q = surfacePoint(S, u, w);
  return {
    x: 10 * (q.x + depthCm * n.x),
    y: 10 * (q.y + depthCm * n.y),
    z: 10 * (q.z + depthCm * n.z),
  };
}

/** The fractions of the domain, in from a corner along the parametric diagonal, at which the corner is read (0 is the corner). */
const IN_FROM = [0, 1e-3, 1e-2, 5e-2] as const;
/** The finite-difference step, as a fraction of the domain. */
const STEP = 1e-6;
/** The point inside the pebble the corner containment probes sit off the deck or bottom (cm; "0.01 cm inside"). */
const DEPTH_CM = 0.01;

/**
 * One fill read back: at each of its four corners and at 5 %, 1 % and 0.1 % of the domain in from it,
 * along the diagonal (module comment), OpenCascade's `surfaceNormal`, its un-normalised cross product
 * `Su x Sv` (mm^2 per unit parameter squared) by finite differences of `pointOnSurface` (central
 * inside the domain; one-sided, into the domain, at the corner), against geom's exact derivatives
 * of our surface at the same parameters. Returns the report lines.
 */
function cornerNormals(
  k: OcctKernel,
  face: ShapeHandle,
  ours: NurbsSurface,
  sameSense: boolean,
  label: string,
): string[] {
  const out: string[] = [];
  const b = k.uvBounds(face);
  const du = STEP * (b.uMax - b.uMin);
  const dw = STEP * (b.vMax - b.vMin);
  const P = (u: number, v: number): V3 => k.pointOnSurface(face, u, v);
  const [u0, u1] = ours.u.domain;
  const [w0, w1] = ours.v.domain;
  const exact = (u: number, w: number): { cross: V3; n: V3 } => {
    const d = surfaceDerivatives(ours, u, w, 1);
    const c = cross(d.Su, d.Sv);
    const l = len(c);
    // the outward unit normal (the B-rep's sense), NaN-safe at a singular point
    const n = l > 0 ? scale(c, (sameSense ? 1 : -1) / l) : { x: NaN, y: NaN, z: NaN };
    return { cross: scale(c, 100), n };
  };
  for (const c of fillCorners(ours)) {
    for (const f of IN_FROM) {
      const u = c.u + c.su * f * (u1 - u0);
      const w = c.w + c.sw * f * (w1 - w0);
      const here = P(u, w);
      let Su: V3;
      let Sv: V3;
      let kind: string;
      if (f === 0) {
        // one-sided, into the domain
        Su = scale(sub(P(u + c.su * du, w), here), 1 / (c.su * du));
        Sv = scale(sub(P(u, w + c.sw * dw), here), 1 / (c.sw * dw));
        kind = 'one-sided';
      } else {
        Su = scale(sub(P(u + du, w), P(u - du, w)), 1 / (2 * du));
        Sv = scale(sub(P(u, w + dw), P(u, w - dw)), 1 / (2 * dw));
        kind = 'central';
      }
      const occtCross = len(cross(Su, Sv));
      // our exact cross product at the point, and the outward unit normal there (at the corner itself, 1e-6 in from it)
      const ex = exact(u, w);
      const exLen = len(ex.cross);
      const ref =
        f === 0 ? exact(c.u + c.su * 1e-6 * (u1 - u0), c.w + c.sw * 1e-6 * (w1 - w0)).n : ex.n;
      const nrm = attempt(() => k.surfaceNormal(face, u, w));
      let nText: string;
      if (!nrm.ok) nText = `THROWS: ${nrm.error}`;
      else {
        const n = nrm.value;
        const l = len(n);
        const ang = Math.acos(Math.min(1, Math.abs(dot(n, ref)) / (l || 1))) * DEG;
        const same = dot(n, ref) >= 0 ? 'outward' : 'inward';
        nText = `${show(n)}, ${!(Math.abs(l - 1) < 1e-3) ? 'unusable (not a unit vector)' : `${ang.toFixed(4)} deg off ours, ${same}`}`;
      }
      out.push(
        `[CORNER] ${label} ${c.name} ${f === 0 ? 'at the corner' : `${f} in`}: OCCT normal ${nText}; |Su x Sv| OCCT ${e2(occtCross)} (${kind}) ours exact ${e2(exLen)}${f > 0 ? `; per unit in: OCCT ${e2(occtCross / f)} ours ${e2(exLen / f)}` : ''}`,
      );
    }
  }
  return out;
}

/** Fractions of the domain, in from a corner along the diagonal, at which only the sign of OpenCascade's normal is read. */
const NEAR = [1e-12, 1e-10, 1e-8, 1e-6, 1e-4] as const;

/**
 * Where OpenCascade's `surfaceNormal` stops following the surface as a corner is approached: at each
 * fill corner, for each of {@link NEAR} (and the corner itself), whether its normal points with
 * (`+`) or against (`-`) our outward normal there (our limit normal 1e-6 in from the corner for the
 * corner itself), `?` for a NaN, a vector that is not of unit length, or a throw, with the angle between the two lines when it is above 1e-3 degrees.
 */
function cornerSign(
  k: OcctKernel,
  face: ShapeHandle,
  ours: NurbsSurface,
  sameSense: boolean,
  label: string,
): string[] {
  const [u0, u1] = ours.u.domain;
  const [w0, w1] = ours.v.domain;
  const outward = (u: number, w: number): V3 => {
    const d = surfaceDerivatives(ours, u, w, 1);
    const c = cross(d.Su, d.Sv);
    return scale(c, (sameSense ? 1 : -1) / len(c));
  };
  return fillCorners(ours).map((c) => {
    const reads = [0, ...NEAR].map((f) => {
      const u = c.u + c.su * f * (u1 - u0);
      const w = c.w + c.sw * f * (w1 - w0);
      const ref =
        f === 0
          ? outward(c.u + c.su * 1e-6 * (u1 - u0), c.w + c.sw * 1e-6 * (w1 - w0))
          : outward(u, w);
      const n = attempt(() => k.surfaceNormal(face, u, w));
      if (!n.ok) return `${f === 0 ? 'corner' : f}: ? (throws)`;
      const l = len(n.value);
      if (!(Math.abs(l - 1) < 1e-3)) return `${f === 0 ? 'corner' : f}: ? (${show(n.value)})`;
      const d = dot(n.value, ref) / l;
      const ang = Math.acos(Math.min(1, Math.abs(d))) * DEG;
      return `${f === 0 ? 'corner' : f}: ${d >= 0 ? '+' : '-'}${ang > 1e-3 ? ` (${ang.toFixed(3)} deg)` : ''}`;
    });
    return `[SIGN] ${label} ${c.name}: sign of OCCT's normal against our outward normal: ${reads.join(', ')}`;
  });
}

/** The largest face tolerance in OpenCascade's BREP text (a `Fa` record's second number; `maxShapeTolerance` reads vertices and edges). */
function maxFaceTolerance(brep: string): number {
  const lines = brep.split('\n');
  let max = 0;
  for (let i = 0; i + 1 < lines.length; i++)
    if (lines[i] === 'Fa') {
      const tol = Number(lines[i + 1]!.trim().split(/\s+/)[1]);
      if (!Number.isFinite(tol))
        throw new Error(`tolerance line after Fa is not as expected: ${lines[i + 1]}`);
      max = Math.max(max, tol);
    }
  return max;
}

/** What a mesh report counts, for the table of the results. */
interface MeshSummary {
  readonly triangles: number;
  /** Seconds in the mesher. */
  readonly seconds: number;
  readonly areaMm2: number;
  readonly exactMm2: number;
  readonly zeroArea: number;
  /** Triangles whose own normal is against the mean of their vertex normals. */
  readonly inverted: number;
  /** Of those, the ones thinner (altitude) than `noiseMm`, eight float32 steps at the shape's largest coordinate: their orientation is rounding. */
  readonly invertedNoise: number;
  readonly noiseMm: number;
  readonly badNormals: number;
  /** Per fill corner: the fill's own mesh vertices there, and how many of their normals are against our outward one or not of unit length. */
  readonly corners: readonly {
    name: string;
    vertices: number;
    inward: number;
    unusable: number;
    /** Whether the fill's mesh vertex nearest the corner has a normal against our outward one, and its distance (mm). */
    nearestInward: boolean;
    nearestMm: number;
  }[];
}

/** The mesh of a read-back shape, face by face: counts, area, degenerate and inverted triangles, vertex normals at the fill corners. */
function meshReport(
  k: OcctKernel,
  shape: ShapeHandle,
  names: readonly string[],
  faces: readonly (ShapeHandle | undefined)[],
  surfaces: readonly NurbsSurface[],
  oursMm2: readonly number[],
  corners: readonly { name: string; which: string; p: V3; n: V3 }[],
  deflection: number,
): { lines: string[]; summary: MeshSummary } {
  const out: string[] = [];
  const tMesh = performance.now();
  const m = k.meshShape(shape, {
    linearDeflection: deflection,
    angularDeflection: ANGULAR_DEFLECTION,
  });
  const meshSeconds = (performance.now() - tMesh) / 1000;
  const g = m.faceGroups ?? new Int32Array(0);
  const groups = (m.faceCount ?? 0) | 0;
  out.push(
    `[MESH] deflection ${deflection} mm, angular ${ANGULAR_DEFLECTION}: ${m.triangleCount} triangles, ${m.vertexCount} vertices, ${groups} face groups; volume of the mesh ${meshVolume(m.positions, m.indices).toFixed(3)} mm3`,
  );
  const pos = m.positions;
  const nor = m.normals;
  const at = (i: number): V3 => ({ x: pos[3 * i]!, y: pos[3 * i + 1]!, z: pos[3 * i + 2]! });
  const nAt = (i: number): V3 => ({ x: nor[3 * i]!, y: nor[3 * i + 1]!, z: nor[3 * i + 2]! });
  // each mesh group is a face, in the shape's own order; a group is a range of the index array
  // (start and count in indices, three to a triangle)
  const order = k.getSubShapes(shape, 'face');
  const jOf = (gi: number): number => {
    const h = order[gi];
    return faces.findIndex((f) => f !== undefined && h !== undefined && k.isSame(f, h));
  };
  const nameOf = (gi: number): string => (jOf(gi) >= 0 ? names[jOf(gi)]! : `face ${gi}`);
  // a check on that order: each group's mean vertex against the mean of each of our faces on a grid
  const meanOf = (gi: number): V3 => {
    const seen = new Set<number>();
    for (let q = g[3 * gi]!; q < g[3 * gi]! + g[3 * gi + 1]!; q++) seen.add(m.indices[q]!);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const i of seen) {
      sx += pos[3 * i]!;
      sy += pos[3 * i + 1]!;
      sz += pos[3 * i + 2]!;
    }
    return { x: sx / seen.size, y: sy / seen.size, z: sz / seen.size };
  };
  const centroids = surfaces.map((S) => {
    const [u0, u1] = S.u.domain;
    const [v0, v1] = S.v.domain;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    const n = 9;
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++) {
        const q = surfacePoint(
          S,
          u0 + ((u1 - u0) * (a + 0.5)) / n,
          v0 + ((v1 - v0) * (b + 0.5)) / n,
        );
        sx += 10 * q.x;
        sy += 10 * q.y;
        sz += 10 * q.z;
      }
    return { x: sx / (n * n), y: sy / (n * n), z: sz / (n * n) };
  });
  const byCentroid = (gi: number): number => {
    const mu = meanOf(gi);
    let best = 0;
    for (let j = 1; j < centroids.length; j++)
      if (len(sub(centroids[j]!, mu)) < len(sub(centroids[best]!, mu))) best = j;
    return best;
  };
  let maxCoord = 0;
  for (let i = 0; i < pos.length; i++) maxCoord = Math.max(maxCoord, Math.abs(pos[i]!));
  const noiseMm = 8 * 2 ** -23 * maxCoord;
  let noiseAll = 0;
  let total = 0;
  let zeroAll = 0;
  let invertedAll = 0;
  let badAll = 0;
  for (let gi = 0; gi < groups; gi++) {
    const t0 = g[3 * gi]! / 3;
    const nt = g[3 * gi + 1]! / 3;
    let area = 0;
    let tiny = 0;
    let inverted = 0;
    let minArea = Infinity;
    let badNormals = 0;
    let noise = 0;
    const invX: number[] = [];
    for (let t = t0; t < t0 + nt; t++) {
      const ia = m.indices[3 * t]!;
      const ib = m.indices[3 * t + 1]!;
      const ic = m.indices[3 * t + 2]!;
      const a = at(ia);
      const b = at(ib);
      const c = at(ic);
      const cr = cross(sub(b, a), sub(c, a));
      const ar = 0.5 * len(cr);
      area += ar;
      minArea = Math.min(minArea, ar);
      if (ar < 1e-9) tiny++;
      const na = nAt(ia);
      const nb = nAt(ib);
      const nc = nAt(ic);
      const avg = { x: na.x + nb.x + nc.x, y: na.y + nb.y + nc.y, z: na.z + nb.z + nc.z };
      if (dot(cr, avg) < 0) {
        inverted++;
        const alt = (2 * ar) / Math.max(len(sub(b, a)), len(sub(c, b)), len(sub(a, c)));
        if (alt < noiseMm) noise++;
        else invX.push((a.x + b.x + c.x) / 3);
      }
      for (const v of [na, nb, nc]) if (!(len(v) > 0.5 && len(v) < 1.5)) badNormals++;
    }
    invX.sort((x, y) => x - y);
    const invAt =
      invX.length === 0
        ? 'none'
        : `${invX.length} at x ${invX[0]!.toFixed(1)} / ${invX[Math.floor(invX.length / 2)]!.toFixed(1)} / ${invX[invX.length - 1]!.toFixed(1)} mm (min / median / max)`;
    noiseAll += noise;
    total += area;
    zeroAll += tiny;
    invertedAll += inverted;
    badAll += badNormals;
    const exact = jOf(gi) >= 0 ? oursMm2[jOf(gi)]! : NaN;
    out.push(
      `[MESH] ${nameOf(gi)}${byCentroid(gi) === jOf(gi) ? '' : ` (NAME MISMATCH: by position it is ${names[byCentroid(gi)]})`}: ${nt} triangles, area ${area.toFixed(3)} mm2 against ours exact ${exact.toFixed(3)} (${e2((area - exact) / exact)}), smallest triangle ${e2(minArea)} mm2, ${tiny} of area below 1e-9 mm2, ${inverted} against their vertex normals (${noise} thinner than ${noiseMm.toFixed(4)} mm, float32 rounding; the others: ${invAt}), ${badNormals} vertex normals that are NaN or not near unit length`,
    );
  }
  out.push(`[MESH] total area ${total.toFixed(3)} mm2`);
  // the vertex normals at each fill corner, in every face's mesh that has a vertex there; the fill's
  // own are classed against our outward limit normal there (the table's count of flipped normals)
  const cornerSummary: MeshSummary['corners'][number][] = [];
  for (const c of corners) {
    const lines: string[] = [];
    let vertices = 0;
    let inward = 0;
    let unusable = 0;
    let nearest = Infinity;
    let nearestInward = false;
    for (let gi = 0; gi < groups; gi++) {
      const t0 = g[3 * gi]! / 3;
      const nt = g[3 * gi + 1]! / 3;
      const seen = new Set<number>();
      let incident = 0;
      let incidentTiny = 0;
      for (let t = t0; t < t0 + nt; t++) {
        const idx = [m.indices[3 * t]!, m.indices[3 * t + 1]!, m.indices[3 * t + 2]!];
        const mine = idx.filter((i) => len(sub(at(i), c.p)) < 2e-3);
        if (mine.length === 0) continue;
        for (const i of mine) seen.add(i);
        incident++;
        const [a, b, d] = idx.map(at) as [V3, V3, V3];
        if (0.5 * len(cross(sub(b, a), sub(d, a))) < 1e-9) incidentTiny++;
      }
      if (seen.size === 0) continue;
      const ns = [...seen].map((i) => show(nAt(i))).join(' | ');
      lines.push(
        `${nameOf(gi)}: ${seen.size} vertex(es), ${incident} triangle(s) of them ${incidentTiny} of zero area, normal ${ns}`,
      );
      if (nameOf(gi) === c.which)
        for (const i of seen) {
          const v = nAt(i);
          vertices++;
          const odd = !(len(v) > 0.5 && len(v) < 1.5);
          if (odd) unusable++;
          else if (dot(v, c.n) < 0) inward++;
          const dist = len(sub(at(i), c.p));
          if (dist < nearest) {
            nearest = dist;
            nearestInward = !odd && dot(v, c.n) < 0;
          }
        }
    }
    cornerSummary.push({
      name: c.name,
      vertices,
      inward,
      unusable,
      nearestInward,
      nearestMm: nearest,
    });
    out.push(
      `[MESHCORNER] ${c.name} at (${f4(c.p.x)}, ${f4(c.p.y)}, ${f4(c.p.z)}) mm: ${lines.length === 0 ? 'no mesh vertex within 2e-3 mm' : lines.join('; ')}${vertices > 0 ? ` [the fill's own: ${vertices} vertex(es), ${inward} with an inward normal, ${unusable} not of unit length]` : ''}`,
    );
  }
  return {
    lines: out,
    summary: {
      triangles: m.triangleCount,
      seconds: meshSeconds,
      areaMm2: total,
      exactMm2: oursMm2.reduce((x, y) => x + y, 0),
      zeroArea: zeroAll,
      inverted: invertedAll,
      invertedNoise: noiseAll,
      noiseMm,
      badNormals: badAll,
      corners: cornerSummary,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The study
// ---------------------------------------------------------------------------------------------

interface Variant {
  readonly name: string;
  readonly study?: FillStudy;
  /** The solid: the 20 x 8 x 0.8 cm pebble (default) or the Shortboard. */
  readonly solid?: 'pebble' | 'shortboard';
  /** The deck and the bottom: the committed fills (default) or the heights-only fill of clean-heights.ts. */
  readonly fills?: 'heights';
  /** Run only when `FILLS_VARIANT` names it: a default run is `default` and `plan`, as before. */
  readonly optIn?: boolean;
  /** Mesh route B's read-back too, for its corner vertices' normals (the default fill's 0.01 mm mesh takes 3.5 minutes, so not there). */
  readonly meshB: boolean;
}
const VARIANTS: readonly Variant[] = [
  { name: 'default', meshB: false },
  { name: 'plan', study: { ties: 'plan' }, meshB: true },
  { name: 'heights', fills: 'heights', optIn: true, meshB: true },
  { name: 'heights-shortboard', solid: 'shortboard', fills: 'heights', optIn: true, meshB: true },
];
const ONLY = process.env.FILLS_VARIANT;
const SPANS = Number(process.env.FILLS_SPANS ?? '64');
const FOLDS = process.env.FILLS_FOLDS !== '0';

/** The ring's device (clean-heights.measure.test.ts's `DEVICE`): the feet's tie G1, their tangent held. */
const DEVICE = { footTie: 'g1', footTangent: true } as const;
/** `FILLS_REFINE=off`: the heights fills on the ring's own U, without the corner refinement (a switch of `heightsOf`: what the refinement costs the read-back). */
const REFINE: Pick<HeightsOptions, 'refine'> =
  process.env.FILLS_REFINE === 'off' ? { refine: 'off' } : {};
const REFINE_NOTE = REFINE.refine === 'off' ? ', corner refinement off' : '';
/** The step of the authored panel's slope across the stringer (cm; the measure test's `LAW_DY`). */
const LAW_DY = 1e-4;

type Height = (x: number, y: number) => number;

/** The authored panel's gradient at the stringer (x, 0+): h_x central, h_y one-sided with a Richardson step (as clean-heights.measure.test.ts's). */
const lawGradient =
  (H: Height) =>
  (x: number): readonly [number, number] => {
    const e = LAW_DY;
    const d = (h: number): number => (H(x, h) - H(x, 0)) / h;
    return [(H(x + e, 0) - H(x - e, 0)) / (2 * e), 2 * d(e / 2) - d(e)];
  };

/** A solid to probe: its six faces and what it is measured against. */
interface Case {
  readonly name: string;
  readonly title: string;
  readonly faces: ElementFace[];
  readonly ringPiecesSame: boolean;
  /** The pebble's closed form (cm3, cm2) and plan area (cm2); the Shortboard has none and is measured against ours. */
  readonly oracle?: { readonly V: number; readonly S: number; readonly plan: number };
  /** The pebble run's own outward test of the deck and the bottom, against the B-rep's senses. */
  readonly senses?: { readonly deck: boolean; readonly bottom: boolean };
  /** A point inside the solid (mm) and its largest |coordinate| (cm). */
  readonly centre: V3;
  readonly extent: number;
}

/** The largest |coordinate| (cm) of the faces' control nets, rounded up. */
const extentOf = (faces: readonly ElementFace[]): number => {
  let m = 0;
  for (const f of faces) {
    const c = f.surface.cw;
    for (let k = 0; k + 3 < c.length; k += 4)
      m = Math.max(
        m,
        Math.abs(c[k]! / c[k + 3]!),
        Math.abs(c[k + 1]! / c[k + 3]!),
        Math.abs(c[k + 2]! / c[k + 3]!),
      );
  }
  return Math.ceil(m);
};

/** The six faces of a solid whose deck and bottom are heights fills (the ring pieces are the fills' own). */
function heightsSix(
  deck: Heights,
  bottom: Heights,
): { faces: ElementFace[]; ringPiecesSame: boolean } {
  expect(Math.abs(deck.sN - bottom.sN)).toBeLessThan(1e-12);
  expect(Math.abs(deck.sT - bottom.sT)).toBeLessThan(1e-12);
  return {
    faces: sixFacesOf({
      mid: deck.mid,
      nose: deck.nose,
      tail: deck.tail,
      deck: deck.surface,
      bottom: bottom.surface,
    }),
    ringPiecesSame:
      sameNet(deck.mid, bottom.mid) &&
      sameNet(deck.nose, bottom.nose) &&
      sameNet(deck.tail, bottom.tail),
  };
}

/** The pebble: the committed fills (as before) or, for `fills: 'heights'`, `heightsOf` on the device ring (clean-heights.measure.test.ts, `m3a`). */
function pebbleCase(variant: Variant): Case {
  const heights = variant.fills === 'heights';
  const run = runPebble(PEBBLE, {
    spans: SPANS,
    ...RING_LINES,
    ...(heights ? DEVICE : {}),
    ...(variant.study === undefined ? {} : { study: variant.study }),
  });
  let six: { faces: ElementFace[]; ringPiecesSame: boolean };
  if (heights) {
    const base: Omit<HeightsOptions, 'which' | 'height'> = {
      gs: RING_LINES.gs,
      halfLength: pebbleHalfLength(PEBBLE),
      across: () => [0, 0],
      ...REFINE,
    };
    const band = run.ring.band;
    const deck = heightsOf(band, run.O, { ...base, which: 'deck', height: () => PEBBLE.h });
    const bottom = heightsOf(band, run.O, { ...base, which: 'bottom', height: () => -PEBBLE.h });
    six = heightsSix(deck, bottom);
  } else {
    six = {
      faces: sixFaces(run),
      ringPiecesSame:
        sameNet(run.deck.mid, run.bottom.mid) &&
        sameNet(run.deck.nose, run.bottom.nose) &&
        sameNet(run.deck.tail, run.bottom.tail),
    };
  }
  const o = pebbleOracle(PEBBLE);
  const r = PEBBLE.width / 2;
  const sense = (name: string): boolean => run.faces.find((f) => f.name === name)!.sameSense;
  return {
    name: 'pebble',
    title: `pebble ${PEBBLE.length} x ${PEBBLE.width} h ${PEBBLE.h} cm, K ${SPANS} spans, seven lines${variant.fills === 'heights' ? REFINE_NOTE : ''}`,
    ...six,
    oracle: { V: o.V, S: o.S, plan: Math.PI * r * r + 2 * r * (PEBBLE.length - PEBBLE.width) },
    senses: { deck: sense('deck'), bottom: sense('bottom') },
    centre: { x: 10 * (0.5 * PEBBLE.length + PEBBLE.h), y: 0, z: 0 },
    extent: 12,
  };
}

/** The Shortboard: the device ring and the heights fills at their defaults, as clean-heights.measure.test.ts's `vizfills` builds them. */
function shortboardCase(): Case {
  const board = studyBoard('shortboard');
  const rr = runRing({ board: 'shortboard', ...RING_LINES, contours: 'lines', ...DEVICE });
  const sec = sectionOf(board, 0, Math.max(...rr.half.dense.x));
  const half = curveLength(rr.pb.O).value;
  const fill = (which: 'deck' | 'bottom'): Heights => {
    const H: Height = (x, y) => sec.height(which, x, y);
    return heightsOf(rr.ring.band, rr.pb.O, {
      which,
      gs: RING_LINES.gs,
      height: H,
      halfLength: half,
      across: lawGradient(H),
      ...REFINE,
    });
  };
  const deck = fill('deck');
  const bottom = fill('bottom');
  const six = heightsSix(deck, bottom);
  const um = 0.5 * (deck.sN + deck.sT);
  const a = surfacePoint(deck.surface, um, 0.5);
  const b = surfacePoint(bottom.surface, um, 0.5);
  return {
    name: 'shortboard',
    title: `Shortboard, device ring, seven lines, half outline ${half.toFixed(2)} cm${REFINE_NOTE}`,
    ...six,
    centre: { x: 5 * (a.x + b.x), y: 0, z: 5 * (a.z + b.z) },
    extent: extentOf(six.faces),
  };
}

/** One route's read-back as a line: the numbers the table of the results is made of. */
const rowLine = (route: string, r: Record<string, string>): string =>
  `[ROW] ${route}: ${Object.entries(r)
    .map(([k, v]) => `${k} ${v}`)
    .join('; ')}`;

/** A mesh report's counts as table fields. */
const meshFields = (m: MeshSummary): Record<string, string> => {
  const near = m.corners.filter((c) => c.nearestInward);
  const any = m.corners.filter((c) => c.inward > 0);
  const odd = m.corners.filter((c) => c.unusable > 0);
  const named = (cs: typeof near): string =>
    cs.length > 0 ? ` (${cs.map((c) => c.name).join(', ')})` : '';
  return {
    'mesh triangles': String(m.triangles),
    'mesh s': m.seconds.toFixed(1),
    'mesh area against exact': e2((m.areaMm2 - m.exactMm2) / m.exactMm2),
    'zero-area triangles': String(m.zeroArea),
    'triangles against their vertex normals': `${m.inverted} (${m.invertedNoise} thinner than ${m.noiseMm.toFixed(4)} mm, float32 rounding)`,
    'vertex normals NaN or not unit': String(m.badNormals),
    'fill corners whose nearest mesh vertex has an inward normal': `${near.length} of ${m.corners.length}${named(near)}`,
    'fill corners with any inward mesh normal within 2e-3 mm': `${any.length} of ${m.corners.length}${named(any)}`,
    'fill corners with a non-unit mesh normal': String(odd.length),
    'fill mesh vertices within 2e-3 mm of the corners': m.corners.map((c) => c.vertices).join(' '),
  };
};

study('clean fills: the pebble as a six-face STEP solid, read back by OpenCascade', () => {
  it.each(VARIANTS.filter((v) => (ONLY === undefined ? v.optIn !== true : ONLY === v.name)))(
    '$name fill: six faces written and read back',
    (variant) => {
      const L = (s: string): void => console.log(`[${variant.name}] ${s}`);
      const T = lap();
      // --- the solid -------------------------------------------------------------------------
      let lp = lap();
      const built = variant.solid === 'shortboard' ? shortboardCase() : pebbleCase(variant);
      const buildS = lp();
      const { faces, ringPiecesSame } = built;
      lp = lap();
      const brep = brepOf(faces);
      const check = checkBrep(brep);
      const brepS = lp();
      const names = seamNames(faces);
      L(`=== ${built.title}, ${variant.name} fill ===`);
      L(
        `build ${buildS.toFixed(1)} s (ring + fills); brepOf + checkBrep ${brepS.toFixed(1)} s; the deck's and the bottom's ring pieces are one net: ${ringPiecesSame}`,
      );
      L(
        `faces: ${faces.map((f) => `${f.name} ${f.surface.u.count}x${f.surface.v.count} u [${f.surface.u.domain.map((x) => x.toFixed(5)).join(', ')}] v [${f.surface.v.domain.map((x) => x.toFixed(2)).join(', ')}]`).join('; ')}`,
      );
      L(
        `checkBrep ok ${check.ok}; issues [${check.issues.map((i) => `${i.code}: ${i.message}`).join('; ')}]; V ${check.euler.V} E ${check.euler.E} F ${check.euler.F} L ${check.euler.L} S ${check.euler.S} genus ${check.euler.G} holds ${check.euler.holds}; max edge gap ${e2(check.maxEdgeGap)} cm; max vertex gap ${e2(check.maxVertexGap)} cm; signed volume ${check.signedVolume.toFixed(6)} cm3`,
      );
      L(
        `seam gaps (cm, max over the two coedges of each edge): ${names.map((n, i) => `${n} ${e2(check.edgeGaps[i]!)}`).join(', ')}`,
      );
      // --- our own numbers --------------------------------------------------------------------
      const mp = massProperties(brep);
      const o = built.oracle ?? { V: mp.volume.value, S: mp.area.value };
      const A = built.oracle?.plan;
      const refName = built.oracle === undefined ? 'ours exact' : 'the closed form';
      const areas = brep.faces.map((f) => surfaceArea(f.surface).value);
      L(
        `ours: volume ${mp.volume.value.toFixed(5)} cm3 against ${refName} ${o.V.toFixed(5)} (dV/V ${e2((mp.volume.value - o.V) / o.V)}); area ${mp.area.value.toFixed(5)} cm2 against ${o.S.toFixed(5)} (dS/S ${e2((mp.area.value - o.S) / o.S)})${A === undefined ? '' : `; each fill against the plan area ${A.toFixed(5)}: deck ${e2((areas[4]! - A) / A)}, bottom ${e2((areas[5]! - A) / A)}`}`,
      );
      L(
        `ours: face areas (cm2): ${faces.map((f, i) => `${f.name} ${areas[i]!.toFixed(5)}`).join(', ')}`,
      );
      expect(check.ok).toBe(true);
      if (built.senses !== undefined)
        L(
          `sameSense in the B-rep against the run's own outward test: deck ${brep.faces[4]!.sameSense} against ${built.senses.deck}, bottom ${brep.faces[5]!.sameSense} against ${built.senses.bottom}`,
        );

      const centre = built.centre;
      const solid: OcctSolid = {
        name: `${built.name} ${variant.name}`,
        volume: mp.volume.value,
        area: o.S,
        curved: o.S,
        inside: [0.1 * centre.x, 0.1 * centre.y, 0.1 * centre.z],
        extent: built.extent,
      };

      // --- routes T (trimmedOnly pcurves, mm) and Ta (the same solid with exact 'always' pcurves) ---
      const routesT: readonly (readonly [string, 'trimmedOnly' | 'always'])[] =
        variant.fills === 'heights'
          ? [
              ['T', 'trimmedOnly'],
              ['Ta', 'always'],
            ]
          : [['T', 'trimmedOnly']];
      for (const [tag, pcurves] of routesT) {
        // Ta's lines carry its tag (T's are as they always were)
        const Lr = (line: string): void =>
          L(
            tag === 'T'
              ? line
              : line
                  .replace(/^\[T\]/, `[${tag}]`)
                  .replace(/^\[(CORNER|SIGN|MESH|MESHCORNER|FOLD)\]/, `[${tag}:$1]`),
          );
        lp = lap();
        const written = writeStep(brep, {
          fileUnit: 'mm',
          modelUnit: 'cm',
          pcurves,
          originatingSystem: 'OpenShaper',
          name: 'clean-fills-study',
          timestamp: '2026-01-01T00:00:00',
        });
        const writeS = lp();
        Lr(
          `[T] STEP (${pcurves} pcurves, mm): ${written.text.length} bytes; ${written.stats.entities} entities; uncertainty ${e2(written.stats.uncertainty)} mm; max edge gap as written ${e2(written.stats.maxEdgeGap)} mm; write ${writeS.toFixed(2)} s`,
        );
        withCheckpoint(kernel, () => {
          const r: Record<string, string> = {};
          try {
            lp = lap();
            const imp = attempt(() => kernel.importStep(written.text));
            const importS = lp();
            if (!imp.ok) {
              r.importStep = `THROWS ${imp.error}`;
              Lr(`[T] importStep THROWS after ${importS.toFixed(2)} s: ${imp.error}`);
              return;
            }
            const shape = imp.value;
            const type = kernel.getShapeType(shape);
            lp = lap();
            const valid = attempt(() => kernel.isValid(shape));
            const validS = lp();
            const counts = {
              solids: kernel.subShapeCount(shape, 'solid'),
              shells: kernel.subShapeCount(shape, 'shell'),
              faces: kernel.subShapeCount(shape, 'face'),
              edges: kernel.subShapeCount(shape, 'edge'),
              vertices: kernel.subShapeCount(shape, 'vertex'),
            };
            const brepText = kernel.toBREP(shape);
            const grown = maxShapeTolerance(brepText);
            const grownFace = attempt(() => maxFaceTolerance(brepText));
            Object.assign(r, {
              importStep: `read back in ${importS.toFixed(2)} s`,
              type,
              valid: valid.ok ? String(valid.value) : `THROWS ${valid.error}`,
              'solids/shells/faces/edges/vertices': `${counts.solids}/${counts.shells}/${counts.faces}/${counts.edges}/${counts.vertices}`,
              'max vertex/edge tolerance mm': e2(grown),
              'declared mm': e2(written.stats.uncertainty),
              'max face tolerance mm': grownFace.ok ? e2(grownFace.value) : 'unread',
              'STEP bytes': String(written.text.length),
            });
            Lr(
              `[T] import ${importS.toFixed(2)} s: type ${type}; isValid ${valid.ok ? valid.value : `THROWS ${valid.error}`} (${validS.toFixed(2)} s); solids/shells/faces/edges/vertices ${counts.solids}/${counts.shells}/${counts.faces}/${counts.edges}/${counts.vertices}; max vertex/edge tolerance ${e2(grown)} mm against declared uncertainty ${e2(written.stats.uncertainty)} mm (${(grown / written.stats.uncertainty).toFixed(2)}x); max face tolerance ${grownFace.ok ? e2(grownFace.value) : `unread (${grownFace.error})`} mm`,
            );
            lp = lap();
            const gprop = attempt(() => kernel.getVolume(shape));
            const gArea = attempt(() => kernel.getSurfaceArea(shape));
            Lr(
              `[T] GProp (coarse on B-splines, 0.2 to 0.8 %): volume ${gprop.ok ? `${gprop.value.toFixed(2)} mm3 (against ${refName} ${(1000 * o.V).toFixed(2)}: ${e2((gprop.value - 1000 * o.V) / (1000 * o.V))}; against ours ${e2((gprop.value - 1000 * mp.volume.value) / (1000 * mp.volume.value))})` : `THROWS ${gprop.error}`}; area ${gArea.ok ? `${gArea.value.toFixed(2)} mm2 (against ${refName} ${(100 * o.S).toFixed(2)}: ${e2((gArea.value - 100 * o.S) / (100 * o.S))})` : `THROWS ${gArea.error}`} (${lp().toFixed(2)} s)`,
            );
            r[`GProp volume against ${refName}`] = gprop.ok
              ? e2((gprop.value - 1000 * o.V) / (1000 * o.V))
              : 'THROWS';
            r[`GProp area against ${refName}`] = gArea.ok
              ? e2((gArea.value - 100 * o.S) / (100 * o.S))
              : 'THROWS';
            const body = attempt(() => solidOf(kernel, shape));
            if (!body.ok) {
              r.solid = `no single solid: ${body.error}`;
              Lr(`[T] no single solid in the import: ${body.error}`);
              return;
            }
            // matching of the read-back faces to ours, and the pcurve-projection reading: uv bounds against ours
            const { faces: oc, boundsDev } = matchFaces(kernel, shape, brep);
            Lr(
              `[T] faces matched to ours by uv bounds and centre point: ${oc.map((f, i) => `${faces[i]!.name} ${f === undefined ? 'NOT FOUND' : `ok (uv bounds less ours: uMin ${e2(boundsDev[i]![0]!)}, uMax ${e2(boundsDev[i]![1]!)}, vMin ${e2(boundsDev[i]![2]!)}, vMax ${e2(boundsDev[i]![3]!)})`}`).join(', ')}`,
            );
            const edgeMiss = attempt(() => unmatchedEdges(kernel, shape, brep));
            const faceMiss = attempt(() => unmatchedFaces(kernel, shape, brep));
            Lr(
              `[T] encoding fidelity (B5, B6; 1e-6 mm, 1e-9 in parameter): our edges with no equal OCCT edge ${edgeMiss.ok ? JSON.stringify(edgeMiss.value) : `THROWS ${edgeMiss.error}`}; OCCT faces with no equal surface of ours ${faceMiss.ok ? faceMiss.value : `THROWS ${faceMiss.error}`}`,
            );
            lp = lap();
            const mv = attempt(() => meshVolumeCheck(kernel, shape, solid, 10 * check.maxEdgeGap));
            Lr(
              `[T] mesh volume (deflection ${DEFLECTION_MM} mm): ${mv.ok ? `${mv.value.volume.toFixed(2)} mm3 against ours exact ${mv.value.exact.toFixed(2)}: ${e2(mv.value.volume - mv.value.exact)} mm3 = ${e2((mv.value.volume - mv.value.exact) / mv.value.exact)} relative; bound ${e2(mv.value.bound)} mm3; against ${refName} ${e2((mv.value.volume - 1000 * o.V) / (1000 * o.V))}` : `THROWS ${mv.error}`} (${lp().toFixed(2)} s)`,
            );
            r['tessellate + volume s'] = lp().toFixed(2);
            r['mesh volume against ours exact'] = mv.ok
              ? e2((mv.value.volume - mv.value.exact) / mv.value.exact)
              : 'THROWS';
            // containment: the centre, the far outside, and the four corners of each fill
            lp = lap();
            const inside = attempt(() => kernel.containsPoint(body.value, centre));
            const outside = attempt(() =>
              kernel.containsPoint(body.value, {
                x: OUTSIDE_PROBE_MM,
                y: OUTSIDE_PROBE_MM,
                z: OUTSIDE_PROBE_MM,
              }),
            );
            Lr(
              `[T] containsPoint: centre ${inside.ok ? inside.value : `THROWS ${inside.error}`} (expect true); far outside ${outside.ok ? outside.value : `THROWS ${outside.error}`} (expect false)`,
            );
            for (const [which, idx, dir] of [
              ['deck', 4, -1],
              ['bottom', 5, 1],
            ] as const) {
              const S = brep.faces[idx]!.surface;
              const [u0, u1] = S.u.domain;
              const [w0, w1] = S.v.domain;
              const res: string[] = [];
              for (const c of fillCorners(S)) {
                for (const [tag, f] of [
                  ['corner', 0],
                  ['1e-3 in', 1e-3],
                ] as const) {
                  const q = surfacePoint(S, c.u + c.su * f * (u1 - u0), c.w + c.sw * f * (w1 - w0));
                  const P: V3 = { x: 10 * q.x, y: 10 * q.y, z: 10 * q.z };
                  // the surface point moved 0.01 cm into the solid (below the deck, above the bottom), and 0.01 cm out of it
                  const into = attempt(() =>
                    kernel.containsPoint(body.value, { ...P, z: P.z + dir * 10 * DEPTH_CM }),
                  );
                  const out = attempt(() =>
                    kernel.containsPoint(body.value, { ...P, z: P.z - dir * 10 * DEPTH_CM }),
                  );
                  res.push(
                    `${c.name} ${tag}: in ${into.ok ? into.value : `THROWS ${into.error}`} out ${out.ok ? out.value : `THROWS ${out.error}`}`,
                  );
                }
              }
              Lr(
                `[T] containsPoint ${which}, 0.01 cm into the solid (expect true) and 0.01 cm outside it (expect false), at each corner and 1e-3 of the domain in from it: ${res.join('; ')} (${lp().toFixed(2)} s)`,
              );
            }
            // projection near the corners: a surface point, 0.01 cm off, recovered by OCCT's own inverse
            for (const [which, idx, dir] of [
              ['deck', 4, -1],
              ['bottom', 5, 1],
            ] as const) {
              const S = brep.faces[idx]!.surface;
              const face = oc[idx];
              if (face === undefined) continue;
              const [u0, u1] = S.u.domain;
              const [w0, w1] = S.v.domain;
              const res: string[] = [];
              for (const c of fillCorners(S))
                for (const f of [0, 1e-3, 1e-2]) {
                  const u = c.u + c.su * f * (u1 - u0);
                  const w = c.w + c.sw * f * (w1 - w0);
                  const q = surfacePoint(S, u, w);
                  const P: V3 =
                    variant.solid === 'shortboard'
                      ? pointOffNormal(S, brep.faces[idx]!.sameSense, u, w, DEPTH_CM)
                      : { x: 10 * q.x, y: 10 * q.y, z: 10 * q.z - dir * 10 * DEPTH_CM };
                  const proj = attempt(() => kernel.projectPointOnFace(face, P));
                  const uvr = attempt(() => kernel.uvFromPoint(face, P));
                  res.push(
                    `${c.name} ${f === 0 ? 'corner' : `${f} in`}: distance ${proj.ok ? f4(len(sub(P, proj.value))) : `THROWS ${proj.error}`} mm (expect ${f4(10 * DEPTH_CM)}), uv off by ${uvr.ok ? `${e2(uvr.value.u - u)}, ${e2(uvr.value.v - w)}` : `THROWS ${uvr.error}`}`,
                  );
                }
              Lr(
                `[T] projection onto the ${which} fill of a point 0.01 cm off it: ${res.join('; ')}`,
              );
            }
            // the OCCT normal and cross product at the corners
            for (const [which, idx] of [
              ['deck', 4],
              ['bottom', 5],
            ] as const) {
              const face = oc[idx];
              if (face === undefined) {
                Lr(`[CORNER] ${which}: no matching read-back face`);
                continue;
              }
              lp = lap();
              const lines = attempt(() =>
                cornerNormals(
                  kernel,
                  face,
                  brep.faces[idx]!.surface,
                  brep.faces[idx]!.sameSense,
                  which,
                ),
              );
              if (lines.ok) for (const s of lines.value) Lr(s);
              else Lr(`[CORNER] ${which} THROWS ${lines.error}`);
              Lr(`[CORNER] ${which}: ${lp().toFixed(2)} s`);
              const signs = attempt(() =>
                cornerSign(
                  kernel,
                  face,
                  brep.faces[idx]!.surface,
                  brep.faces[idx]!.sameSense,
                  which,
                ),
              );
              if (signs.ok) for (const s of signs.value) Lr(s);
              else Lr(`[SIGN] ${which} THROWS ${signs.error}`);
              const cls = attempt(() =>
                cornerClass(kernel, face, brep.faces[idx]!.surface, brep.faces[idx]!.sameSense),
              );
              r[`${which} corner surfaceNormal (nose+ tail+ nose- tail-)`] = cls.ok
                ? cls.value.join(', ')
                : `THROWS ${cls.error}`;
            }
            // the mesh
            lp = lap();
            const mesh = attempt(() =>
              meshReport(
                kernel,
                shape,
                faces.map((f) => f.name),
                oc,
                brep.faces.map((f) => f.surface),
                areas.map((a) => 100 * a),
                cornerPoints(brep),
                DEFLECTION_MM,
              ),
            );
            if (mesh.ok) {
              for (const s of mesh.value.lines) Lr(s);
              Object.assign(r, meshFields(mesh.value.summary));
            } else {
              Lr(`[MESH] THROWS ${mesh.error}`);
              r.mesh = `THROWS ${mesh.error}`;
            }
            Lr(`[MESH] ${lp().toFixed(2)} s`);
            // the folds, face by face
            if (FOLDS && tag === 'T') {
              lp = lap();
              const res = oc.map((f, i) =>
                f === undefined
                  ? 'not found'
                  : (() => {
                      const t = lap();
                      const r2 = attempt(() => readBackFolds(kernel, f));
                      return r2.ok
                        ? `${faces[i]!.name}: ${r2.value.flips} flips (at u fraction ${r2.value.at}), ${r2.value.skipped} skipped (${t().toFixed(0)} s)`
                        : `${faces[i]!.name}: THROWS ${r2.error}`;
                    })(),
              );
              Lr(`[FOLD] read-back faces: ${res.join('; ')}; ${lp().toFixed(0)} s in all`);
            }
          } finally {
            L(rowLine(`${tag} (${pcurves} pcurves)`, r));
          }
        });
      }

      // --- route B: exact pcurves, geom's protocol ------------------------------------------
      lp = lap();
      const pb = attempt(() =>
        pathB(kernel, brep, solid, 'mm', { timestamp: '2026-01-01T00:00:00' }),
      );
      const rB: Record<string, string> = {};
      if (pb.ok) {
        const r2 = pb.value;
        Object.assign(rB, {
          importStep: 'read back inside pathB',
          type: r2.type,
          valid: String(r2.valid),
          'solids/shells/faces/edges/vertices': `${r2.solids}/${r2.shells}/${r2.faces}/${r2.edges}/${r2.vertices}`,
          'max vertex/edge tolerance mm': e2(r2.grownMm),
          'declared mm': e2(r2.declaredMm),
          'STEP bytes': String(r2.text.length),
          [`GProp volume against ${refName}`]: e2((r2.gpropVolume - 1000 * o.V) / (1000 * o.V)),
          'mesh volume against ours exact': e2((r2.mesh.volume - r2.mesh.exact) / r2.mesh.exact),
          'our edges unmatched': JSON.stringify(r2.unmatchedEdges),
          'OCCT faces unmatched': String(r2.unmatchedFaces),
        });
        L(
          `[B] pathB (exact pcurves, mm) ${lp().toFixed(2)} s: STEP ${r2.text.length} bytes, ${r2.stats.entities} entities, uncertainty ${e2(r2.stats.uncertainty)} mm; type ${r2.type} (shape ${r2.shapeType}); isValid ${r2.valid}; solids/shells/faces/edges/vertices ${r2.solids}/${r2.shells}/${r2.faces}/${r2.edges}/${r2.vertices}; max vertex/edge tolerance ${e2(r2.grownMm)} mm (${(r2.grownMm / r2.declaredMm).toFixed(2)}x the declared ${e2(r2.declaredMm)}); our edges unmatched ${JSON.stringify(r2.unmatchedEdges)}, OCCT faces unmatched ${r2.unmatchedFaces}; GProp volume ${r2.gpropVolume.toFixed(2)} mm3 (${e2((r2.gpropVolume - 1000 * o.V) / (1000 * o.V))} against ${refName}); mesh volume ${r2.mesh.volume.toFixed(2)} mm3 against ${r2.mesh.exact.toFixed(2)}: ${e2(r2.mesh.volume - r2.mesh.exact)} mm3, bound ${e2(r2.mesh.bound)}; contains centre ${r2.contains.inside} outside ${r2.contains.outside}`,
        );
      } else {
        L(`[B] pathB THROWS after ${lp().toFixed(2)} s: ${pb.error}`);
        rB.importStep = `THROWS ${pb.error}`;
      }
      if (pb.ok && variant.meshB) {
        // the corner vertices' mesh normals on the exact-pcurve read-back, to tell what route T's pcurves
        // put there from what the mesher does at the corner itself (route T's are the [MESHCORNER] lines)
        withCheckpoint(kernel, () => {
          lp = lap();
          const imp = attempt(() => kernel.importStep(pb.value.text));
          if (!imp.ok) {
            L(`[B] importStep of the written file THROWS: ${imp.error}`);
            return;
          }
          const { faces: ocB } = matchFaces(kernel, imp.value, brep);
          for (const [which, idx] of [
            ['deck', 4],
            ['bottom', 5],
          ] as const) {
            const face = ocB[idx];
            if (face === undefined) continue;
            const cls = attempt(() =>
              cornerClass(kernel, face, brep.faces[idx]!.surface, brep.faces[idx]!.sameSense),
            );
            rB[`${which} corner surfaceNormal (nose+ tail+ nose- tail-)`] = cls.ok
              ? cls.value.join(', ')
              : `THROWS ${cls.error}`;
          }
          const rep = attempt(() =>
            meshReport(
              kernel,
              imp.value,
              faces.map((f) => f.name),
              ocB,
              brep.faces.map((f) => f.surface),
              areas.map((a) => 100 * a),
              cornerPoints(brep),
              DEFLECTION_MM,
            ),
          );
          if (rep.ok) {
            // the default and plan variants print the corner lines only, as they always did
            for (const s of rep.value.lines)
              if (s.startsWith('[MESHCORNER]') || variant.fills === 'heights') L(`[B] ${s}`);
            Object.assign(rB, meshFields(rep.value.summary));
          } else L(`[B] mesh THROWS ${rep.error}`);
          L(`[B] mesh of the exact-pcurve read-back, corner vertices only: ${lp().toFixed(2)} s`);
        });
      }

      // --- route A: native BREP text, no healing --------------------------------------------
      lp = lap();
      const pa = attempt(() => pathA(kernel, brep, solid));
      const rA: Record<string, string> = {};
      if (pa.ok) {
        const r2 = pa.value;
        Object.assign(rA, {
          importStep: 'not used: fromBREP reads the native text, no healing',
          type: r2.type,
          valid: String(r2.valid),
          'solids/shells/faces/edges/vertices': `${r2.solids}/${r2.shells}/${r2.faces}/${r2.edges}/${r2.vertices}`,
          'max vertex/edge tolerance mm': e2(r2.grownMm),
          'tolerance written mm': e2(r2.tolerance),
          'BREP bytes': String(r2.text.length),
          [`GProp volume against ${refName}`]: e2((r2.gpropVolume - 1000 * o.V) / (1000 * o.V)),
          'mesh volume against ours exact': e2((r2.mesh.volume - r2.mesh.exact) / r2.mesh.exact),
        });
        L(
          `[A] pathA (native BREP, unhealed) ${lp().toFixed(2)} s: ${r2.text.length} bytes; tolerance written ${e2(r2.tolerance)} mm; type ${r2.type}; isValid ${r2.valid}; solids/shells/faces/edges/vertices ${r2.solids}/${r2.shells}/${r2.faces}/${r2.edges}/${r2.vertices}; max vertex/edge tolerance ${e2(r2.grownMm)} mm; GProp volume ${r2.gpropVolume.toFixed(2)} mm3; mesh volume ${r2.mesh.volume.toFixed(2)} mm3 against ${r2.mesh.exact.toFixed(2)}: ${e2(r2.mesh.volume - r2.mesh.exact)} mm3; contains centre ${r2.contains.inside} outside ${r2.contains.outside}; B7 GProp of our STEP in mm ${r2.b7.mm.toFixed(2)} and in cm ${r2.b7.cm.toFixed(2)} mm3`,
        );
      } else {
        L(`[A] pathA THROWS after ${lp().toFixed(2)} s: ${pa.error}`);
        rA.importStep = `THROWS ${pa.error}`;
      }
      if (pa.ok && variant.meshB) {
        withCheckpoint(kernel, () => {
          lp = lap();
          const shape = attempt(() => kernel.fromBREP(pa.value.text));
          if (!shape.ok) {
            L(`[A] fromBREP THROWS: ${shape.error}`);
            return;
          }
          const { faces: ocA } = matchFaces(kernel, shape.value, brep);
          for (const [which, idx] of [
            ['deck', 4],
            ['bottom', 5],
          ] as const) {
            const face = ocA[idx];
            if (face === undefined) continue;
            const cls = attempt(() =>
              cornerClass(kernel, face, brep.faces[idx]!.surface, brep.faces[idx]!.sameSense),
            );
            rA[`${which} corner surfaceNormal (nose+ tail+ nose- tail-)`] = cls.ok
              ? cls.value.join(', ')
              : `THROWS ${cls.error}`;
          }
          const rep = attempt(() =>
            meshReport(
              kernel,
              shape.value,
              faces.map((f) => f.name),
              ocA,
              brep.faces.map((f) => f.surface),
              areas.map((a) => 100 * a),
              cornerPoints(brep),
              DEFLECTION_MM,
            ),
          );
          if (rep.ok) {
            for (const s of rep.value.lines)
              if (s.startsWith('[MESHCORNER]') || s.startsWith('[MESH] total')) L(`[A] ${s}`);
            Object.assign(rA, meshFields(rep.value.summary));
          } else L(`[A] mesh THROWS ${rep.error}`);
          L(`[A] mesh of the native-BREP read-back: ${lp().toFixed(2)} s`);
        });
      }
      L(rowLine('B (pathB, exact pcurves)', rB));
      L(rowLine('A (native BREP text, unhealed)', rA));
      L(`total ${T().toFixed(0)} s`);
    },
    3_600_000,
  );
});
