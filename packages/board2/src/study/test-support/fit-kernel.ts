// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the kernel's own smoothness on its analytic surface (docs/design/compile-study.md,
 * stage 6): the steps in normal angle and in curvature at the band edges, the apex, the
 * stringer, the rail keys and the panels' interior crease lines. These are what today's surface
 * already does at the places a G2 net must be smooth, so they are the baseline for "measured
 * smoothness", and the reason a G2 net must differ from the kernel there.
 *
 * Method: derivatives by central (or, at a key, one-sided) finite differences of the kernel's
 * own functions (`railStrips().point` at a place, `Panels.both`), with one Richardson step
 * (h and h / 2). Angles are in degrees, curvatures in 1/cm, both in the plane the step is
 * measured in: the section plane (loop normal, z) at a band edge and the apex; the plane
 * x = const at the stringer and across a panel; the plane along the strip at a key.
 */
import type { RailLawsAlong } from '../../trim/keys';
import type { RailPlace } from '../../trim/solid';
import type { Iso } from './fit-layout';
import type { Kernel } from './strip';

const DEG = 180 / Math.PI;

/** First and second derivative of `f` at `t` by central differences, one Richardson step. */
function d12(f: (t: number) => number, t: number, h: number): [number, number] {
  const c1 = (k: number): number => (f(t + k) - f(t - k)) / (2 * k);
  const c2 = (k: number): number => (f(t + k) - 2 * f(t) + f(t - k)) / (k * k);
  return [(4 * c1(h / 2) - c1(h)) / 3, (4 * c2(h / 2) - c2(h)) / 3];
}

/** Signed curvature and tangent angle (degrees) of a plane curve from its derivatives. */
const curv = (r1: number, z1: number, r2: number, z2: number): [number, number] => [
  (r1 * z2 - z1 * r2) / Math.pow(r1 * r1 + z1 * z1, 1.5),
  Math.atan2(z1, r1) * DEG,
];

export interface Step {
  /** Tangent (normal) angle step, degrees. */
  readonly angle: number;
  /** Curvature step, 1/cm. */
  readonly curvature: number;
  /** Curvature either side (1/cm), for scale. */
  readonly sides: readonly [number, number];
}

const p3 = new Float64Array(3);
const g6 = new Float64Array(6);
const r3 = new Float64Array(3);

/**
 * The band edge of `side` (0 deck, 1 tuck) at a sample: the panel's section, read outward
 * along the loop's normal, against the strip's conic at t = 0, both in the section plane.
 */
export function bandEdgeStep(k: Kernel, iso: Iso, side: 0 | 1): Step {
  const { place, section } = iso;
  const foot = side === 0 ? section.deck : section.tuck;
  const panels = k.mesh.panels;
  // the panel's height outward from the band edge: r = -(P - q) . n
  const panelZ = (r: number): number => {
    const x = foot.qx - r * place.nx;
    const y = foot.qy - r * place.ny;
    panels.both!(x, y, g6);
    let z = g6[side === 0 ? 0 : 3]!;
    if (side === 1 && panels.relief !== undefined) {
      panels.relief(x, y, r3);
      z += r3[0]!;
    }
    return z;
  };
  const h = 1e-3;
  const [pz1, pz2] = d12(panelZ, 0, h);
  const [kp, ap] = curv(1, pz1, 0, pz2);
  const conic =
    (c: 0 | 1) =>
    (t: number): number => {
      k.strips.point(place, section, side, t, p3);
      return c === 0 ? -((p3[0]! - foot.qx) * place.nx + (p3[1]! - foot.qy) * place.ny) : p3[2]!;
    };
  const ht = 1e-3;
  const [r1, r2] = d12(conic(0), 0, ht);
  const [z1, z2] = d12(conic(1), 0, ht);
  const [kc, ac] = curv(r1, z1, r2, z2);
  return { angle: Math.abs(ac - ap), curvature: Math.abs(kc - kp), sides: [kp, kc] };
}

/** The apex at a sample: the deck blend arriving (t -> 1) against the tuck leaving it (reversed). */
export function apexStep(k: Kernel, iso: Iso): Step {
  const { place, section } = iso;
  const coord =
    (side: 0 | 1, c: 0 | 1) =>
    (t: number): number => {
      k.strips.point(place, section, side, t, p3);
      return c === 0 ? -((p3[0]! - place.x) * place.nx + (p3[1]! - place.y) * place.ny) : p3[2]!;
    };
  const ht = 1e-3;
  const [dr1, dr2] = d12(coord(0, 0), 1, ht);
  const [dz1, dz2] = d12(coord(0, 1), 1, ht);
  const [tr1, tr2] = d12(coord(1, 0), 1, ht);
  const [tz1, tz2] = d12(coord(1, 1), 1, ht);
  const [kd, ad] = curv(dr1, dz1, dr2, dz2);
  // the tuck traversed from the apex towards its foot: first derivatives change sign
  const [kt, at] = curv(-tr1, -tz1, tr2, tz2);
  let da = Math.abs(ad - at);
  if (da > 180) da = 360 - da;
  return { angle: da, curvature: Math.abs(kd - kt), sides: [kd, kt] };
}

/** The stringer at x for panel `which` (0 deck, 1 bottom with its relief): y = 0+ against y = 0-. */
export function stringerStep(k: Kernel, which: 0 | 1, x: number): Step {
  const panels = k.mesh.panels;
  const z = (y: number): number => {
    panels.both!(x, y, g6);
    let v = g6[3 * which]!;
    if (which === 1 && panels.relief !== undefined) {
      panels.relief(x, y, r3);
      v += r3[0]!;
    }
    return v;
  };
  // one-sided derivatives at 0 from each side: evaluate the side's own branch
  const side = (sgn: number): [number, number] => {
    const f = (t: number): number => z(sgn * t);
    const e = 1e-3;
    // one-sided first and second differences on [0, 2e], Richardson in e
    const a1 = (k1: number): number => (-3 * f(0) + 4 * f(k1) - f(2 * k1)) / (2 * k1);
    const a2 = (k1: number): number => (f(0) - 2 * f(k1) + f(2 * k1)) / (k1 * k1);
    return [sgn * (2 * a1(e / 2) - a1(e)), 2 * a2(e / 2) - a2(e)];
  };
  const [p1, p2] = side(1);
  const [m1, m2] = side(-1);
  const [kp, ap] = curv(1, p1, 0, p2);
  const [km, am] = curv(1, m1, 0, m2);
  return { angle: Math.abs(ap - am), curvature: Math.abs(kp - km), sides: [km, kp] };
}

/**
 * The largest change of a panel's slope angle across the board (plane x = const) over `h` cm,
 * on [0, yEnd] at x: a crease line inside the panel shows as the whole of its angle step, a
 * smooth panel as its curvature times h. Returns the step (degrees) and where (y).
 */
export function panelCrease(
  k: Kernel,
  which: 0 | 1,
  x: number,
  yEnd: number,
  h: number,
): [number, number] {
  const panels = k.mesh.panels;
  const slope = (y: number): number => {
    panels.both!(x, y, g6);
    let s = g6[3 * which + 2]!;
    if (which === 1 && panels.relief !== undefined) {
      panels.relief(x, y, r3);
      s += r3[2]!;
    }
    return Math.atan(s) * DEG;
  };
  let best = 0;
  let at = 0;
  let prev = slope(0);
  for (let y = h; y <= yEnd; y += h) {
    const a = slope(y);
    if (Math.abs(a - prev) > best) {
      best = Math.abs(a - prev);
      at = y;
    }
    prev = a;
  }
  return [best, at];
}

/**
 * The rail at a key: the strip point at conic parameter `t` of `side`, as a function of x along
 * the plus side, with the outline from the built half width and the laws straight from the keys
 * (unlimited: in the body the kernel's limits move the strip by at most 0.014 mm, stage 1).
 * Returns the steps across the key x0 in the strip's tangent angle along x and in its normal
 * curvature along x.
 */
export function keyStep(k: Kernel, laws: RailLawsAlong, x0: number, side: 0 | 1, t: number): Step {
  const w = k.built.halfWidth[0];
  const rad = Math.PI / 180;
  const placeAt = (x: number): RailPlace => {
    const e = 1e-4;
    const dw = (w(x + e) - w(x - e)) / (2 * e);
    const len = Math.hypot(dw, 1);
    return {
      x,
      y: w(x),
      nx: dw / len,
      ny: -1 / len,
      deckWidth: laws.band(x),
      tuckWidth: laws.tuck(x),
      deckRho: laws.hardness(x),
      tuckRho: laws.tuckShape(x),
      apex: laws.apex(x),
      deckEdge: Math.tan(laws.deckEdge(x) * rad),
      bottomEdge: Math.tan(laws.bottomEdge(x) * rad),
    };
  };
  const P = (x: number, tt: number): Float64Array => {
    const pl = placeAt(x);
    const out = new Float64Array(3);
    k.strips.point(pl, k.strips.section(pl), side, tt, out);
    return out;
  };
  // one-sided first and second derivatives along x from each side of x0
  const oneSided = (sgn: number): [Float64Array, Float64Array] => {
    const d1 = new Float64Array(3);
    const d2 = new Float64Array(3);
    const at = (h: number): [Float64Array, Float64Array] => {
      const a = P(x0, t);
      const b = P(x0 + sgn * h, t);
      const c = P(x0 + 2 * sgn * h, t);
      const f1 = new Float64Array(3);
      const f2 = new Float64Array(3);
      for (let i = 0; i < 3; i++) {
        f1[i] = (sgn * (-3 * a[i]! + 4 * b[i]! - c[i]!)) / (2 * h);
        f2[i] = (a[i]! - 2 * b[i]! + c[i]!) / (h * h);
      }
      return [f1, f2];
    };
    const h = 0.02;
    const [a1, a2] = at(h);
    const [b1, b2] = at(h / 2);
    for (let i = 0; i < 3; i++) {
      d1[i] = 2 * b1[i]! - a1[i]!;
      d2[i] = 2 * b2[i]! - a2[i]!;
    }
    return [d1, d2];
  };
  const [l1, l2] = oneSided(-1);
  const [q1, q2] = oneSided(1);
  // the strip's normal at the key: along x cross across t
  const a = P(x0, Math.max(0, t - 1e-3));
  const b = P(x0, Math.min(1, t + 1e-3));
  const across = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
  const nx = l1[1]! * across[2]! - l1[2]! * across[1]!;
  const ny = l1[2]! * across[0]! - l1[0]! * across[2]!;
  const nz = l1[0]! * across[1]! - l1[1]! * across[0]!;
  const nl = Math.hypot(nx, ny, nz);
  const kn = (d1: Float64Array, d2: Float64Array): number =>
    (d2[0]! * nx + d2[1]! * ny + d2[2]! * nz) / nl / (d1[0]! ** 2 + d1[1]! ** 2 + d1[2]! ** 2);
  const ang = (u: Float64Array, v: Float64Array): number => {
    const c =
      (u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) /
      (Math.hypot(u[0]!, u[1]!, u[2]!) * Math.hypot(v[0]!, v[1]!, v[2]!));
    return Math.acos(Math.min(1, Math.max(-1, c))) * DEG;
  };
  const kl = kn(l1, l2);
  const kr = kn(q1, q2);
  return { angle: ang(l1, q1), curvature: Math.abs(kr - kl), sides: [kl, kr] };
}
