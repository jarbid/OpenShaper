// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the pebble oracle of docs/design/clean-ends.md (section 4): a flat stadium K_in
 * thickened to +-h with fully round rails (band = tuck = h, apex 0.5, rho = sqrt 2 - 1, so the
 * rail's section is a circle) is K_in + ball(h), whose volume, area and rail curvature are
 * known in closed form (Steiner):
 *
 *   V = 2 h A + (pi / 2) h^2 P + (4 pi / 3) h^3,   S = 2 A + pi h P + 4 pi h^2,   kappa = 1 / h.
 *
 * It is built through the ring's and the fills' own code (`ringOf`, `fillOf`), entered at the
 * design: the outline O fitted on `K` to the exact outer stadium (K_in + disc h, tail at x = 0),
 * and the laws held at their exact constant values. The authored-data reader is not used: its
 * outline is a polyline fitted to `curveFit` (0.05 mm) and its width rule's soft minimum takes
 * the band to `(h^-p + (share lfs)^-p)^(-1/p)`, not h; either would set the error, not the ring.
 */
import { surfacePoint } from '@openshaper/geom';
import type { ClampedBasis, NurbsCurve, NurbsSurface } from '@openshaper/geom';
import { cubicKnots, fitOutline, LAW_NAMES } from './clean-curves';
import type { DenseOutline, LawName } from './clean-curves';
import { ringLayout, ringOf, RING_SKIRT, skirtPanel } from './clean-ends';
import type { ApexTie, Ring } from './clean-ends';
import { fillOf } from './clean-fills';
import type { Fill, FillStudy } from './clean-fills';
import { acrossOf, buildColumns, builderOf, controlsOf } from './clean-net';
import type { Design } from './clean-net';
import { mirrored } from './clean-patches';

/** A stadium K_in (its length and width, cm) and the half thickness h. */
export interface Pebble {
  readonly length: number;
  readonly width: number;
  readonly h: number;
}

/** The brief's pebble: K_in 20 x 8 cm, h 0.8 cm (outer 21.6 x 9.6 cm). */
export const PEBBLE: Pebble = { length: 20, width: 8, h: 0.8 };

/** The closed forms: volume, area, the rail's curvature across. */
export function pebbleOracle(p: Pebble): { V: number; S: number; kappa: number } {
  const r = p.width / 2;
  const ls = p.length - p.width;
  const A = Math.PI * r * r + 2 * r * ls;
  const P = 2 * Math.PI * r + 2 * ls;
  const h = p.h;
  return {
    V: 2 * h * A + (Math.PI / 2) * h * h * P + ((4 * Math.PI) / 3) * h ** 3,
    S: 2 * A + Math.PI * h * P + 4 * Math.PI * h * h,
    kappa: 1 / h,
  };
}

/** The signed distance from a point to the pebble's surface (K_in's spine is the segment on y = 0). */
export function pebbleDistance(p: Pebble, x: number, y: number, z: number): number {
  const r = p.width / 2;
  const R = r + p.h;
  const a = R;
  const b = R + p.length - p.width;
  const cx = Math.min(b, Math.max(a, x));
  const d2 = Math.hypot(x - cx, y) - r;
  return Math.hypot(Math.max(0, d2), z) - p.h;
}

/** The outer stadium's plus half as an exact dense outline, nose (s = 0) to tail (s = 1), by arc length. */
export function pebbleOutline(p: Pebble, spacing: number): DenseOutline {
  const R = p.width / 2 + p.h;
  const ls = p.length - p.width;
  const xn = R + ls;
  const q = (Math.PI * R) / 2;
  const L = 2 * q + ls;
  const n = Math.ceil(L / spacing);
  const s = new Float64Array(n + 1);
  const x = new Float64Array(n + 1);
  const y = new Float64Array(n + 1);
  for (let k = 0; k <= n; k++) {
    const t = (L * k) / n;
    s[k] = k / n;
    if (t <= q) {
      x[k] = xn + R * Math.cos(t / R);
      y[k] = R * Math.sin(t / R);
    } else if (t <= q + ls) {
      x[k] = xn - (t - q);
      y[k] = R;
    } else {
      const a = (t - q - ls) / R;
      x[k] = R - R * Math.sin(a);
      y[k] = R * Math.cos(a);
    }
  }
  y[0] = 0;
  y[n] = 0;
  const sAt = (): number => {
    throw new Error('pebbleOutline: sAt is not used');
  };
  return { s, x, y, sAt };
}

/** The half outline's length (cm). */
export const pebbleHalfLength = (p: Pebble): number =>
  Math.PI * (p.width / 2 + p.h) + p.length - p.width;

/** What a pebble run is built from: K's spans (uniform in s) and the ring's lines. */
export interface PebbleOptions {
  readonly spans: number;
  readonly gs: readonly number[];
  readonly railTs: readonly number[];
  readonly tuckTs: readonly number[];
  /** The dense outline's spacing (cm) the outline is fitted to (default 0.005). */
  readonly spacing?: number;
  /** The fills' measurement switches (omitted: the design). */
  readonly study?: FillStudy;
  /** The ring's feet's tie rows (`ringOf`'s `foot`; default the design's G2). */
  readonly footTie?: ApexTie;
  /** Hold the ring's feet's tangent to the authored conics' (`ringOf`'s `footTangent`). */
  readonly footTangent?: boolean;
}

export interface PebbleRun {
  readonly K: ClampedBasis;
  readonly O: NurbsCurve<2>;
  readonly ring: Ring;
  readonly deck: Fill;
  readonly bottom: Fill;
  /** The closed solid: the ring (plus, minus), the deck fill and the bottom fill, each with its sense against the outward normal. */
  readonly faces: readonly {
    readonly name: string;
    readonly surface: NurbsSurface;
    readonly sameSense: boolean;
  }[];
  readonly ms: number;
}

/** A pebble's ring and fills (module comment). */
export function runPebble(p: Pebble, o: PebbleOptions): PebbleRun {
  const t0 = performance.now();
  const K = cubicKnots(Array.from({ length: o.spans - 1 }, (_, k) => (k + 1) / o.spans));
  const O = fitOutline(pebbleOutline(p, o.spacing ?? 0.005), K);
  const n = K.count;
  const h = p.h;
  const value: Record<LawName, number> = {
    band: h,
    tuck: h,
    rhoD: Math.SQRT2 - 1,
    rhoT: Math.SQRT2 - 1,
    apex: 0.5,
    sigD: 0,
    sigB: 0,
    zqd: h,
    zqb: -h,
    zd: h,
    zr: -h,
  };
  const laws = Object.fromEntries(
    LAW_NAMES.map((name) => [name, new Float64Array(n).fill(value[name])]),
  ) as Record<LawName, Float64Array>;
  const design: Design = {
    K,
    O: controlsOf(O),
    laws,
    gs: o.gs,
    contours: {
      kind: 'lines',
      dropD: o.gs.map(() => new Float64Array(n)),
      riseB: o.gs.map(() => new Float64Array(n)),
    },
    railTs: o.railTs,
    tuckTs: o.tuckTs,
    panelAt: skirtPanel(RING_SKIRT),
  };
  // the net's across (only its sizes and the normals are read by the ring): the skirt, a quarter circle, the skirt
  const arc = (Math.PI * h) / 2;
  const breaks = [0, RING_SKIRT, RING_SKIRT + arc, RING_SKIRT + 2 * arc, 2 * RING_SKIRT + 2 * arc];
  const b = builderOf(design, acrossOf(breaks, o.gs, o.railTs, o.tuckTs));
  buildColumns(b);
  const ring = ringOf(
    b,
    ringLayout(o.gs, o.railTs, o.tuckTs),
    'scaled',
    'column',
    'g2',
    o.footTie,
    o.footTangent,
  );
  const halfLength = pebbleHalfLength(p);
  const deck = fillOf(ring.band, O, {
    which: 'deck',
    gs: o.gs,
    height: () => h,
    halfLength,
    study: o.study,
  });
  const bottom = fillOf(ring.band, O, {
    which: 'bottom',
    gs: o.gs,
    height: () => -h,
    halfLength,
    study: o.study,
  });
  const faces = [
    { name: 'ring +', surface: ring.band },
    { name: 'ring -', surface: mirrored(ring.band) },
    { name: 'deck', surface: deck.surface },
    { name: 'bottom', surface: bottom.surface },
  ].map((f) => ({ ...f, sameSense: outwardSense(p, f.surface) }));
  return { K, O, ring, deck, bottom, faces, ms: performance.now() - t0 };
}

/**
 * Whether a face's `Su x Sv` points out of the pebble: read at its parameter centre against the
 * pebble's own outward direction there (the gradient of {@link pebbleDistance}).
 */
function outwardSense(p: Pebble, S: NurbsSurface): boolean {
  const u = 0.5 * (S.u.domain[0] + S.u.domain[1]);
  const v = 0.5 * (S.v.domain[0] + S.v.domain[1]);
  const e = 1e-4;
  const at = (du: number, dv: number): [number, number, number] => {
    const q = surfacePoint(S, u + du, v + dv);
    return [q.x, q.y, q.z];
  };
  const P0 = at(0, 0);
  const Pu = at(e, 0);
  const Pv = at(0, e);
  const a = [Pu[0] - P0[0], Pu[1] - P0[1], Pu[2] - P0[2]];
  const b = [Pv[0] - P0[0], Pv[1] - P0[1], Pv[2] - P0[2]];
  const n = [
    a[1]! * b[2]! - a[2]! * b[1]!,
    a[2]! * b[0]! - a[0]! * b[2]!,
    a[0]! * b[1]! - a[1]! * b[0]!,
  ];
  const g = [0, 1, 2].map((k) => {
    const d = [0, 0, 0];
    d[k] = e;
    return (
      pebbleDistance(p, P0[0] + d[0]!, P0[1] + d[1]!, P0[2] + d[2]!) -
      pebbleDistance(p, P0[0] - d[0]!, P0[1] - d[1]!, P0[2] - d[2]!)
    );
  });
  return n[0]! * g[0]! + n[1]! * g[1]! + n[2]! * g[2]! > 0;
}
