// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Characterization digests of today's rails engine as the worker answers it (slice 1b-0a of
 * docs/design/swap-inventory.md), over the nine frozen fixtures of the store's rails tests
 * (`packages/store/src/rails/test-support/fixtures`).
 *
 * Unlike `nurbs-core-rails.test.ts` (properties) this locks in what the engine produces TODAY, byte for
 * byte, so a slice that must change nothing (the reader boundary, the SurfaceModel adapter) can prove it
 * by digest and not by "the tests pass". A float array is hashed as its exact bytes (the Float32Array
 * or Float64Array buffer), never as rounded text, and stored as `<element count>:<sha-256>`; a scalar
 * is stored as its shortest exact text. Timings and the export's `ms` are not hashed, and the Date the
 * STEP header and any file stamp read is faked to one fixed instant, so a run is the same every time.
 *
 * Covered, per nine boards: `meshDocument` at draft (`reuseLadders`), view and settled (curvature), each
 * asked cold and again warm (the build reuses the last loop and laws by value; the two must be bit-equal):
 * issues, volume, plan and surface area, positions, normals, indices, patch ids, seams, curvature and its
 * scales. `probeDocument` at every station and at places between and beyond them (clamped to the ends),
 * 64-sample and fine sections, both sides, and the closed sections `projectRails` draws from them.
 * `measureDocument`. `exportDocument`: STL at 1 cm, DXF and DXF spline (7 sections), PDF 1:1 (A4 tiles, and
 * one page), STEP in mm: name, type, byte count and sha-256 of every file.
 * Not covered: timings and progress stages; the deviation from a classic board; the sections engine;
 * fins, ghost, other STEP units, PDF packaging and meta in the exports (no fixture holds a fin setup);
 * the raw k1 and k2 and `RailsMesh.coarsened` (the outcome carries neither); stale-job handling; pixels
 * (canvas and DOM hashes are slice 1b-0b). The projection and the 19 specs are in
 * `packages/store/src/rails/project.characterization.test.ts`.
 *
 * NEVER `vitest -u` in a refactor. A diff here is a behaviour change: revert the change, or record it as a
 * deliberate one (the engine swap legitimately changes meshes, curvature, seams, DXF and PDF section bytes
 * and STEP bytes, see section 5 of the inventory) and regenerate in that commit only.
 *
 * Exact-byte digests rest on the last bit of `Math.*`, which a Node (V8) update may change. They were
 * written on Node 22.23.5; `.node-version` and CI pin 22.23.3, and the two have not been compared. If the
 * first CI run differs in every row at once, suspect that and not the engine, and do not `vitest -u`:
 * compare the `.snap` entries first.
 *
 * Cost (4-core machine, idle): STEP is the only heavy row (about 12 s of 23 s), so it runs on all nine boards
 * only with `DIGESTS_FULL=1` (about 23 s); the default set, which `pnpm test` runs, does it on `STEP_DEFAULT`
 * (a mirror, a notched and the two-sided board) and every other row on all nine (about 14 s). A slice that
 * must leave the STEP bytes of the other six boards unchanged runs the full set.
 */
import { reviveRails, type RailsBoard } from '@openshaper/board2';
import { paperSizeById, type BoardPdf1to1Options } from '@openshaper/export';
import { projectRails, type RailsProjection } from '@openshaper/store/rails';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { slicesOfProbes } from '../rails-slices';
import {
  exportDocument,
  measureDocument,
  meshDocument,
  probeDocument,
  resetCore,
  type NurbsOutcome,
} from './nurbs-core';
import {
  DEFAULT_STL_FACE_SIZE,
  type ExportJob,
  type JobOptions,
  type SectionProbe,
} from './nurbs-protocol';

const FULL = process.env['DIGESTS_FULL'] === '1';

/** The nine boards of the zoo: the four made boards, then the five starter templates. */
const BOARD_NAMES = [
  'mirror',
  'asymmetric',
  'swallow',
  'fish',
  'fish-shortboard',
  'funboard',
  'longboard',
  'shortboard',
  'swallow-shortboard',
] as const;

/** The boards whose STEP runs in the default set: a mirror board, a notched one with a wing tail, and the two-sided one. */
const STEP_DEFAULT: readonly string[] = ['shortboard', 'swallow', 'asymmetric'];

const FIXTURES = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/store/src/rails/test-support/fixtures',
);

/** A fixture as a rails board (the store's `fixtureBoard`, read by path: the store does not export it). */
const fixture = (name: string): RailsBoard => {
  const r = reviveRails(JSON.parse(readFileSync(join(FIXTURES, `${name}.board`), 'utf8')));
  if (!r.ok) throw new Error(`${name}: ${r.issues.map((i) => i.message).join('; ')}`);
  return r.value;
};

// --- What a digest is -------------------------------------------------------------------------------

const sha = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const bytesOf = (a: ArrayBufferView): Uint8Array =>
  new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/** `<element count>:<sha-256 of the exact bytes>` of a typed array. */
const dig = (a: ArrayBufferView & { readonly length: number }): string =>
  `${a.length}:${sha(bytesOf(a))}`;

/** Several float lists as one digest: each list's length, then its doubles, so no boundary can move unseen. */
const digLists = (...lists: readonly (readonly number[] | null)[]): string => {
  const parts: Uint8Array[] = [];
  for (const l of lists) {
    parts.push(bytesOf(Float64Array.of(l === null ? -1 : l.length)));
    if (l !== null) parts.push(bytesOf(Float64Array.from(l)));
  }
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return `${lists.map((l) => (l === null ? '-' : l.length)).join('/')}:${sha(all)}`;
};

/** The sha-256 of a value's JSON text: every finite double as its shortest exact text. */
const jsonSha = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** A number as its exact shortest text (`String` round-trips every finite double; `-0` is kept apart). */
const num = (x: number): string => (Object.is(x, -0) ? '-0' : String(x));

const optional = <T, R>(v: T | null | undefined, f: (v: T) => R): R | null =>
  v == null ? null : f(v);

// --- The three mesh jobs the viewer asks of the worker ---------------------------------------------------------

/** The editing job (a drag): the draft mesh, no curvature. `reuseLadders` is what asks for draft quality. */
const DRAFT: JobOptions = { curvature: false, deviation: false, reuseLadders: true };
/** The view quality, no curvature. */
const VIEW: JobOptions = { curvature: false, deviation: false, reuseLadders: false };
/** The settled job: view quality with the exact curvature (what the viewer asks once an edit rests). */
const SETTLED: JobOptions = { curvature: true, deviation: false, reuseLadders: false };

const QUALITIES = { draft: DRAFT, view: VIEW, settled: SETTLED } as const;

/** What a mesh answer holds, every array as a digest; the timings are left out. */
const digestMesh = (out: NurbsOutcome): unknown => {
  if (!out.ok) return { ok: false, error: out.error, issues: out.issues };
  const { mesh: m, summary: s } = out;
  return {
    ok: true,
    issues: out.issues,
    summary: {
      source: s.source,
      engine: s.engine,
      conversion: s.conversion,
      stationFitError: num(s.stationFitError),
      clampedControls: s.clampedControls,
      blendOvershoot: num(s.blendOvershoot),
      volume: num(s.volume),
      planArea: num(s.planArea),
      surfaceArea: num(s.surfaceArea),
    },
    positions: dig(m.positions),
    normals: dig(m.normals),
    indices: dig(m.indices),
    patch: optional(m.patch, dig),
    seams: optional(m.seams, (q) => ({ bandEdges: q.bandEdges, positions: dig(q.positions) })),
    curvature: optional(m.curvature, (c) => ({
      mean: dig(c.mean),
      gaussian: dig(c.gaussian),
      minRadius: dig(c.minRadius),
      scale: {
        mean: num(c.scale.mean),
        gaussian: num(c.scale.gaussian),
        radius: c.scale.radius.map(num),
      },
    })),
    deviation: optional(m.deviation, dig),
    deviationRange: m.deviationRange,
    deviationNoData: m.deviationNoData,
    laddersReused: m.laddersReused,
    probes: out.probes.length,
  };
};

/** The places a scrub or a settled job asks sections at: every station, then places that are no station. */
const placesOf = (doc: RailsBoard): { readonly stations: number[]; readonly off: number[] } => {
  const stations = doc.stations.map((s) => s.x);
  const xs = doc.outline.plus.knots.map((k) => k.p[0]);
  const tail = Math.min(...xs);
  const nose = Math.max(...xs);
  const off = [
    tail - 1, // before the tail: clamped to the board's end
    tail + 2,
    ...stations.slice(1).map((x, i) => (x + stations[i]!) / 2),
    nose - 2,
    nose + 1, // past the nose: clamped
  ];
  return { stations, off };
};

const digestProbe = (p: SectionProbe): unknown => ({
  xi: num(p.xi),
  s64: digLists(p.plus, p.minus),
  fine: optional(p.fine, (f) => digLists(f.plus, f.minus)),
});

/** One export of the board as a list of its files, each as name, type and a digest of its bytes. */
const digestExport = (doc: RailsBoard, job: ExportJob): unknown => {
  const out = exportDocument(doc, job);
  if (!out.ok) return { ok: false, error: out.error };
  return out.files.map((f) => ({ name: f.name, type: f.type, bytes: dig(f.bytes) }));
};

/** The one-click jobs of `engine-export-job.ts`, with the dialogs' default choices written out. */
const PDF_OPTIONS: BoardPdf1to1Options = {
  units: 'cm',
  crossSectionCount: 7,
  halfOutline: true,
  halfSections: true,
  parts: { outline: true, rocker: true, crossSections: true, fins: true, calibration: true },
  tiling: {
    paper: paperSizeById('a4')!,
    orientation: 'auto',
    overlapCm: 1,
    cutMarks: true,
    labels: true,
  },
  packaging: 'combined',
};
const JOBS: Readonly<Record<string, ExportJob>> = {
  stl: { format: 'stl', faceSize: DEFAULT_STL_FACE_SIZE, slug: 'b' },
  dxf: { format: 'dxf', curveMode: 'polyline', crossSectionCount: 7, ghost: null, fins: [], slug: 'b' }, // prettier-ignore
  dxfSpline: { format: 'dxf', curveMode: 'spline', crossSectionCount: 7, ghost: null, fins: [], slug: 'b' }, // prettier-ignore
  pdf: { format: 'pdf-1to1', options: PDF_OPTIONS, fins: [], slug: 'b' },
  pdfOnePage: { format: 'pdf-1to1', options: {}, fins: [], slug: 'b' },
  step: { format: 'step', unit: 'mm', slug: 'b' },
};

// --- The rows ------------------------------------------------------------------------------------------

// The STEP header and any stamp read the Date: one instant, so the bytes are the same on every run.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-02T03:04:05Z'));
});
afterAll(() => vi.useRealTimers());

it('has exactly the nine fixtures of the zoo', () => {
  const found = readdirSync(FIXTURES)
    .filter((f) => f.endsWith('.board'))
    .map((f) => f.slice(0, -'.board'.length))
    .sort();
  expect(found).toEqual([...BOARD_NAMES].sort());
});

describe.each(BOARD_NAMES)('%s', (name) => {
  it('meshes at draft, view and settled quality', () => {
    const doc = fixture(name);
    const { stations, off } = placesOf(doc);
    const places = [...stations, ...off];
    resetCore();
    const probed = probeDocument(doc, places);
    if (!probed.ok) throw new Error(probed.error);
    const digests: Record<string, unknown> = {};
    for (const [quality, options] of Object.entries(QUALITIES)) {
      // cold, as the first request of a session; and again warm, as the next one (the build reuses the
      // last build's loop and laws by value): the two must not differ by a bit
      resetCore();
      const first = meshDocument(doc, null, options, undefined, places);
      const cold = digestMesh(first);
      const warm = digestMesh(meshDocument(doc, null, options, undefined, places));
      expect(warm).toEqual(cold);
      // the sections a mesh job carries (the viewer feeds them to the slice panes) are the probe job's, to the bit
      if (first.ok) expect(first.probes).toEqual(probed.probes);
      digests[quality] = cold;
    }
    expect(digests).toMatchSnapshot();
  });

  it('probes every station and places between and beyond them, at 64 and fine samples', () => {
    const doc = fixture(name);
    const { stations, off } = placesOf(doc);
    resetCore();
    const out = probeDocument(doc, [...stations, ...off]);
    if (!out.ok) {
      expect({ ok: false, error: out.error }).toMatchSnapshot();
      return;
    }
    const warm = probeDocument(doc, [...stations, ...off]);
    expect(warm).toEqual(out);
    expect({
      stations: stations.map(num),
      off: off.map(num),
      stationProbes: out.probes.slice(0, stations.length).map(digestProbe),
      offProbes: out.probes.slice(stations.length).map(digestProbe),
    }).toMatchSnapshot();
  });

  it('feeds the station probes to the projection: the closed sections the slice panes draw', () => {
    const doc = fixture(name);
    const { stations } = placesOf(doc);
    resetCore();
    const out = probeDocument(doc, stations);
    if (!out.ok) throw new Error(out.error);
    // the app's path: the answer's sections become the store's slices, and the projection reads them
    const p = projectRails(doc, slicesOfProbes(doc, out.probes));
    const closed = (h: { readonly crossSections: RailsProjection['crossSections'] }) =>
      h.crossSections.map((c) => ({ position: num(c.position), knots: c.spline.knots.length, spline: jsonSha(c.spline.knots) })); // prettier-ignore
    expect({ plus: closed(p), minus: p.minus ? closed(p.minus) : null }).toMatchSnapshot();
  });

  it('measures volume, plan area, surface area and the volume centre', () => {
    const doc = fixture(name);
    resetCore();
    const out = measureDocument(doc);
    expect(measureDocument(doc)).toEqual(out);
    expect(
      out.ok
        ? {
            ok: true,
            volume: num(out.volume),
            planArea: num(out.planArea),
            surfaceArea: num(out.surfaceArea),
            centreX: num(out.centreX),
          }
        : { ok: false, error: out.error },
    ).toMatchSnapshot();
  });

  it('exports STL, DXF, DXF spline and PDF', () => {
    const doc = fixture(name);
    resetCore();
    const digests: Record<string, unknown> = {};
    for (const key of ['stl', 'dxf', 'dxfSpline', 'pdfOnePage', 'pdf'] as const) {
      digests[key] = digestExport(doc, JOBS[key]!);
    }
    expect(digests).toMatchSnapshot();
  });

  it.skipIf(!FULL && !STEP_DEFAULT.includes(name))(
    'exports STEP',
    () => {
      const doc = fixture(name);
      resetCore();
      expect(digestExport(doc, JOBS['step']!)).toMatchSnapshot();
    },
    120_000,
  );
});
