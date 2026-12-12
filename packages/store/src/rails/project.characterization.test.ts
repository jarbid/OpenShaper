// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Characterization digests of the rails projection as the editor reads it today (slice 1b-0a of
 * docs/design/swap-inventory.md), over the nine frozen fixtures: `projectRails`' splines (the outline,
 * rocker and deck, the stand-in closed sections, each station's bottom and deck curve, the fin
 * configuration and, on an asymmetric board, the minus half), the fins `resolveFins` places on it (the
 * fixtures hold none, so a thruster and a single fin are put on each) and the 19 `BoardSpecs` fields
 * `selectSpecs` reads from it. Not covered: the four integrals (volume, litres, area, centre of mass), the
 * volume distribution and apex overlays of the classic specs worker, a spline's derived Bezier pieces
 * (functions of its knots, pinned by the kernel's own characterization), memo identity (`project.test.ts`).
 * The slices a probe answer feeds back into the projection are pinned in
 * `apps/web/src/workers/nurbs-core-rails.characterization.test.ts`, next to the engine that makes them.
 *
 * Unlike `project.test.ts` (properties) this locks in what the projection gives TODAY, byte for byte, so
 * the reader-boundary slices that re-point sizing, station curves, slice navigation and the readouts at a
 * `DocReadings` can prove "the same numbers" by digest. A spline is stored as `<knot count>:<sha-256 of
 * the exact bytes of its knots' doubles>`, a scalar as its shortest exact text (`String` round-trips every
 * finite double).
 *
 * NEVER `vitest -u` in a refactor. A diff here is a behaviour change: revert the change, or record it as a
 * deliberate one and regenerate in that commit only.
 *
 * Exact-byte digests rest on the last bit of `Math.*`, which a Node (V8) update may change. They were
 * written on Node 22.23.5; `.node-version` and CI pin 22.23.3, and the two have not been compared. If the
 * first CI run differs in every row at once, suspect that and not the engine, and do not `vitest -u`:
 * compare the `.snap` entries first.
 */
import { defaultFinConfig, resolveFins, type Spline } from '@openshaper/kernel';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { selectSpecs } from '../selectors';
import type { StationHalf } from '../edits';
import { projectRails } from './project';
import { MADE_NAMES, TEMPLATE_NAMES, fixtureBoard } from './test-support/fixtures';

const sha = (a: Float64Array): string =>
  createHash('sha256')
    .update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength))
    .digest('hex');

/** A number as its exact shortest text (`-0` kept apart from `0`). */
const num = (x: number): string => (Object.is(x, -0) ? '-0' : String(x));

/** `<knot count>:<sha-256>` of every knot's end, both handles, flags and locks, as doubles. */
const splineDigest = (s: Spline): string => {
  const v: number[] = [];
  for (const k of s.knots) {
    v.push(k.end.x, k.end.y, k.tangentToPrev.x, k.tangentToPrev.y);
    v.push(k.tangentToNext.x, k.tangentToNext.y, k.continuous ? 1 : 0, k.other ? 1 : 0);
    const { prev, next } = k.lock ?? {};
    v.push(prev ? 1 : 0, prev?.x ?? 0, prev?.y ?? 0, next ? 1 : 0, next?.x ?? 0, next?.y ?? 0);
  }
  return `${s.knots.length}:${sha(Float64Array.from(v))}`;
};

const jsonDigest = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** One half of a projection: its three lines, its closed sections and its stations' curves. */
const halfDigest = (h: StationHalf): unknown => ({
  outline: splineDigest(h.outline),
  bottom: splineDigest(h.bottom),
  deck: splineDigest(h.deck),
  interpolationType: h.interpolationType,
  fins: jsonDigest(h.fins),
  crossSections: h.crossSections.map((c) => ({
    position: num(c.position),
    spline: splineDigest(c.spline),
  })),
  stationCurves: h.stationCurves.map((e) => ({
    w: num(e.w),
    T: num(e.T),
    bottom: splineDigest(e.bottom),
    deck: splineDigest(e.deck),
  })),
});

describe.each([...MADE_NAMES, ...TEMPLATE_NAMES])('the projection of %s', (name) => {
  it('gives the lines, the stand-in closed sections and the stations curves, and the minus half', () => {
    const p = projectRails(fixtureBoard(name));
    expect({ ...(halfDigest(p) as object), minus: p.minus ? halfDigest(p.minus) : null }).toMatchSnapshot(); // prettier-ignore
  });

  it('places a thruster and a single fin on it (no fixture holds a fin setup of its own)', () => {
    const p = projectRails(fixtureBoard(name));
    expect({
      thruster: jsonDigest(resolveFins(p, defaultFinConfig('thruster', 'fcs-ii'))),
      single: jsonDigest(resolveFins(p, defaultFinConfig('single', 'glass-on'))),
    }).toMatchSnapshot();
  });

  it('reads the 19 specs of the projection (the four integrals are not taken from it)', () => {
    const specs = selectSpecs(projectRails(fixtureBoard(name)), false);
    expect(
      Object.fromEntries(Object.entries(specs).map(([k, v]) => [k, num(v)])),
    ).toMatchSnapshot();
  });
});
