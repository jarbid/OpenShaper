// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The worker's compute with the new engine: the mesh, the sections and the measures are its own surface's,
 * neither other engine runs for it or stands in for it, a surface is built once for a board's content, and a
 * board it refuses is a refusal with its reason.
 */
import * as board2 from '@openshaper/board2';
import { toAsymmetric } from '@openshaper/store/rails';
import type { RailsBoard } from '@openshaper/board2';
import * as clean from '@openshaper/board2/clean';
import { swallowBoard } from '@openshaper/board2/testing';
import { PATCH } from '@openshaper/render3d/patches';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openEdges } from '../test/mesh-closed';
import { templateRails } from '../test/template-rails';
import {
  exportDocument,
  measureDocument,
  meshDocument,
  meshTestBoard,
  probeDocument,
  resetCore,
} from './nurbs-core';
import { CLEAN_NO_EXPORT, type JobOptions } from './nurbs-protocol';

vi.mock('@openshaper/board2', async (original) => {
  const real = await original<typeof import('@openshaper/board2')>();
  return {
    ...real,
    buildRails: vi.fn(real.buildRails),
    buildBoard: vi.fn(real.buildBoard),
    meshRails: vi.fn(real.meshRails),
    meshBoard: vi.fn(real.meshBoard),
    probeRails: vi.fn(real.probeRails),
  };
});
vi.mock('@openshaper/board2/clean', async (original) => {
  const real = await original<typeof import('@openshaper/board2/clean')>();
  return { ...real, buildClean: vi.fn(real.buildClean) };
});

const OPTIONS: JobOptions = {
  curvature: true,
  deviation: false,
  reuseLadders: false,
  engine: 'clean',
};
/** As a document arrives in the worker: every object of it new. */
const arrived = <T>(doc: T): T => structuredClone(doc);

const previous = [
  board2.buildRails,
  board2.buildBoard,
  board2.meshRails,
  board2.meshBoard,
  board2.probeRails,
];
const expectNoOtherEngine = () => {
  for (const f of previous) expect(vi.mocked(f)).not.toHaveBeenCalled();
};

let shortboard: RailsBoard;
let fish: RailsBoard;
let asymmetric: RailsBoard;
beforeAll(async () => {
  shortboard = await templateRails('Shortboard');
  fish = await templateRails('Fish shortboard');
  asymmetric = toAsymmetric(shortboard);
}, 60_000);

beforeEach(() => {
  resetCore();
  vi.clearAllMocks();
});

describe('a job of the new engine', () => {
  it('is its surface: closed mesh, every part, curvature, sections and measures, and no other engine ran', () => {
    const out = meshDocument(arrived(shortboard), null, OPTIONS, undefined, [90]);
    if (!out.ok) throw new Error(out.error);
    expect(out.summary.engine).toBe('clean');
    expect(openEdges(out.mesh.positions, out.mesh.indices)).toBe(0);
    const parts = new Set(out.mesh.patch);
    // (this board's tail is round: it has no straight edge)
    for (const p of [PATCH.deck, PATCH.bottom, PATCH.rail, PATCH.corner])
      expect(parts.has(p), String(p)).toBe(true);
    // convex positive: the rail's apex bends with a radius of a few millimetres
    expect(Math.max(...out.mesh.curvature!.mean)).toBeGreaterThan(0.5);

    const { volume, planArea, surfaceArea, clean: own } = out.summary;
    expect(own!.seamDegrees).toBeLessThan(own!.seamBudget);
    expect(own!.builtMs).toBeGreaterThan(0);
    expect(measureDocument(arrived(shortboard), 'clean')).toEqual({
      ok: true,
      volume,
      planArea,
      surfaceArea,
      centreX: own!.centreX,
    });

    // the section starts and ends on the stringer and is as wide as the outline there
    const [probe] = out.probes;
    expect(probe!.fine!.plus[0]).toBeCloseTo(0, 6);
    const half = Math.max(...probe!.fine!.plus.filter((_, i) => i % 2 === 0));
    expect(half).toBeGreaterThan(23);
    expect(half).toBeLessThan(23.6);
    expect(probeDocument(arrived(shortboard), [90], 'clean')).toEqual({
      ok: true,
      probes: out.probes,
    });

    // one build for all of it
    expect(vi.mocked(clean.buildClean)).toHaveBeenCalledTimes(1);
    expectNoOtherEngine();
  });

  it('builds again for an edit of the hull, and not for a change of its name', () => {
    const run = (b: RailsBoard) => meshDocument(arrived(b), null, OPTIONS);
    const flat = { ...shortboard, corners: { ...shortboard.corners, nose: 1 } };
    run(shortboard);
    run({ ...shortboard, meta: { ...shortboard.meta, name: 'Another name' } });
    expect(vi.mocked(clean.buildClean)).toHaveBeenCalledTimes(1);
    run(flat);
    expect(vi.mocked(clean.buildClean)).toHaveBeenCalledTimes(2);
    run(shortboard); // undone: still at hand
    expect(vi.mocked(clean.buildClean)).toHaveBeenCalledTimes(2);
  });
});

describe('a fish', () => {
  it('is drawn, cut and measured from its own surface, the tail edge a part of its own', () => {
    const out = meshDocument(arrived(fish), null, OPTIONS);
    if (!out.ok) throw new Error(out.error);
    expect(out.mesh.patch!.includes(PATCH.tailEdge)).toBe(true);
    expect(out.summary.volume).toBeCloseTo(28_026, -2);
    // a section behind the notch's bottom goes round one tip, and never reaches the stringer
    const cut = probeDocument(arrived(fish), [3], 'clean');
    if (!cut.ok) throw new Error(cut.error);
    expect(Math.min(...cut.probes[0]!.plus.filter((_, i) => i % 2 === 0))).toBeGreaterThan(1);
    expect(vi.mocked(clean.buildClean)).toHaveBeenCalledTimes(1);
    expectNoOtherEngine();
  });
});

describe('a board the new engine refuses', () => {
  it('is a refusal with its reason, from every kind of request, and nothing stands in for it', () => {
    const out = meshDocument(arrived(asymmetric), null, OPTIONS);
    expect(out).toMatchObject({ ok: false, issues: [{ code: 'asymmetric', severity: 'error' }] });
    expect(probeDocument(arrived(asymmetric), [90], 'clean').ok).toBe(false);
    expect(measureDocument(arrived(asymmetric), 'clean').ok).toBe(false);
    expect(vi.mocked(clean.buildClean)).toHaveBeenCalledTimes(1);
    expectNoOtherEngine();
  });

  it('is so for a sections document and a test board too', () => {
    expect(meshDocument(swallowBoard(), null, OPTIONS).ok).toBe(false);
    expect(meshTestBoard('swallow', OPTIONS).ok).toBe(false);
    expectNoOtherEngine();
  });
});

it('writes no file', () => {
  const job = { format: 'stl', faceSize: 1, slug: 'board', engine: 'clean' } as const;
  expect(exportDocument(shortboard, job)).toEqual({ ok: false, error: CLEAN_NO_EXPORT });
  expectNoOtherEngine();
});
