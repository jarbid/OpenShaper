// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The clean-model probe's STEP (docs/design/clean-model.md, section 9): the Shortboard's net,
 * built exactly from its design curves, and its mirror, written by `geom`'s writer with no fit
 * and read back by OpenCascade, as `fit-step.occt.test.ts` does for the fitted net. A study, run
 * on demand:
 *
 *   COMPILE_STUDY=1 pnpm --filter @openshaper/board2 exec vitest run -c vitest.occt.config.ts src/study/clean-step.occt.test.ts
 *
 * Two faces (the plus net and its mirror) sharing four edges: both stringers and both tip
 * crossings. The net's patches are its knot-bounded sub-rectangles; they are not split here.
 */
import {
  boundaryCurve,
  checkBrep,
  clampedBasis,
  makeBrep,
  makeCurve,
  massProperties,
  orientBrep,
  surfacePoint,
  transformSurface,
  writeStep,
} from '@openshaper/geom';
import type { BrepCoedge, BrepFace, ClampedCurve, NurbsSurface } from '@openshaper/geom';
import { maxShapeTolerance, OcctKernel, withCheckpoint } from '@openshaper/geom/testing/occt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runProbe } from './test-support/clean-probe';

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

/** A straight pcurve from `a` to `b` over the edge curve's domain [t0, t1]. */
function pline(a: [number, number], b: [number, number], t0: number, t1: number): ClampedCurve<2> {
  return makeCurve({
    basis: clampedBasis(1, [t0, t0, t1, t1]),
    points: [a[0], a[1], b[0], b[1]],
    dim: 2,
  }) as ClampedCurve<2>;
}

/** The closed solid of a half net and its mirror in y = 0 (module comment). */
function mirroredSolid(S: NurbsSurface) {
  const M: readonly [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ] = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0];
  const Sm = transformSurface(S, M);
  const vEnd = S.v.domain[1];
  const p = (u: number, v: number) => surfacePoint(S, u, v);
  const vertices = [p(0, 0), p(1, 0), p(1, vEnd), p(0, vEnd)].map((point) => ({
    point: { ...point, y: 0 },
  }));
  const c = (e: 'u0' | 'u1' | 'v0' | 'v1') => boundaryCurve(S, e) as ClampedCurve<3>;
  // deck stringer 0 -> 1, tail 1 -> 2, bottom stringer 3 -> 2, nose 0 -> 3
  const edges = [
    { curve: c('v0'), start: 0, end: 1 },
    { curve: c('u1'), start: 1, end: 2 },
    { curve: c('v1'), start: 3, end: 2 },
    { curve: c('u0'), start: 0, end: 3 },
  ];
  const pc = [
    pline([0, 0], [1, 0], 0, 1),
    pline([1, 0], [1, vEnd], 0, vEnd),
    pline([0, vEnd], [1, vEnd], 0, 1),
    pline([0, 0], [0, vEnd], 0, vEnd),
  ];
  const co = (edge: number, sense: boolean): BrepCoedge => ({
    edge,
    sense,
    pcurve: pc[edge]!,
    master: 'curve3d',
  });
  const plus: BrepFace = {
    surface: S,
    sameSense: true,
    outer: { coedges: [co(0, true), co(1, true), co(2, false), co(3, false)] },
    holes: [],
  };
  // the mirror reverses handedness: its loop runs the other way round in (u, v) for a coherent
  // shell, which is clockwise, so its outward side is -Su x Sv
  const minus: BrepFace = {
    surface: Sm,
    sameSense: false,
    outer: { coedges: [co(3, true), co(2, true), co(1, false), co(0, false)] },
    holes: [],
  };
  const made = makeBrep({
    vertices,
    edges,
    faces: [plus, minus],
    shells: [{ faces: [0, 1], closed: true }],
    solids: [{ outer: 0 }],
  });
  if (!made.ok) throw new Error(made.issues.map((i) => i.message).join('; '));
  return orientBrep(made.value);
}

study('clean model: STEP from the constructed net', () => {
  it('shortboard: written and read back by OCCT', () => {
    const p = runProbe({
      board: 'shortboard',
      gs: JSON.parse(process.env.CLEAN_GS ?? '[0.25, 0.5, 0.75]') as number[],
      railTs: [0.25, 0.5, 0.75],
      tuckTs: [0.25, 0.5, 0.75],
      k: 'outline',
      contours: (process.env.CLEAN_CONTOURS ?? 'stations') as 'stations' | 'lines',
    });
    const S = p.net;
    const k = p.k;
    const t0 = performance.now();
    const brep = mirroredSolid(S);
    const check = checkBrep(brep);
    const out = writeStep(brep, {
      fileUnit: 'mm',
      modelUnit: 'cm',
      pcurves: 'trimmedOnly',
      originatingSystem: 'OpenShaper',
      name: 'clean-study',
      timestamp: '2026-01-01T00:00:00',
    });
    const writeMs = performance.now() - t0;
    const mp = massProperties(brep);
    const x = 0.5 * (k.built.xiMin + k.built.xiMax);
    const panels = k.mesh.panels;
    const inside = { x: 10 * x, y: 0, z: 10 * 0.5 * (panels.deck(x, 0) + panels.bottom(x, 0)) };
    const facts = withCheckpoint(kernel, () => {
      const shape = kernel.importStep(out.text);
      const body = kernel.getShapeType(shape) === 'solid' ? shape : null;
      return {
        type: kernel.getShapeType(shape),
        valid: kernel.isValid(shape),
        solids: kernel.subShapeCount(shape, 'solid'),
        shells: kernel.subShapeCount(shape, 'shell'),
        faces: kernel.subShapeCount(shape, 'face'),
        edges: kernel.subShapeCount(shape, 'edge'),
        vertices: kernel.subShapeCount(shape, 'vertex'),
        grown: maxShapeTolerance(kernel.toBREP(shape)),
        gprop: kernel.getVolume(shape),
        inside: body ? kernel.containsPoint(body, inside) : null,
        outside: body ? kernel.containsPoint(body, { x: 1e4, y: 1e4, z: 1e4 }) : null,
      };
    });
    console.log(
      [
        `net: ${S.u.count * S.v.count} controls per half (${2 * S.u.count * S.v.count} in the file), ${S.u.count} x ${S.v.count}`,
        `checkBrep ok ${check.ok}; max edge gap ${check.maxEdgeGap} cm; issues ${check.issues.map((i) => i.code).join(',')}`,
        `STEP: ${out.text.length} bytes; ${out.stats.entities} entities; uncertainty ${out.stats.uncertainty} mm; write ${writeMs.toFixed(0)} ms`,
        `our volume ${(mp.volume.value / 1000).toFixed(4)} L; OCCT GProp ${(facts.gprop / 1e6).toFixed(4)} L`,
        `OCCT: ${JSON.stringify(facts)}`,
      ].join('\n'),
    );
    expect(out.text.length).toBeGreaterThan(0);
  }, 600_000);
});
