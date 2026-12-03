// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: today's board read through today's engine (docs/design/clean-patches.md, section 6,
 * and docs/design/clean-native.md): the route that built the clean model's first probes. Its
 * laws and contour drops are read off the engine's loop, rail laws and lofted panels at the
 * loop's samples, so everything it hands the fit carries the engine's own limiter and loft.
 * The native route (`clean-native.ts`) reads none of this; this file stays as the comparison
 * (what today's engine says about the same board) and as the source the earlier studies were
 * measured on.
 */
import { PANEL_ALONG_Y } from './clean-net';
import type { PanelAt } from './clean-net';
import { LAW_NAMES } from './clean-curves';
import type { LawName, Today } from './clean-curves';
import { isoOf } from './fit-layout';
import type { HalfLayout } from './fit-layout';
import type { Kernel } from './strip';

const lerp = (a: number, b: number, f: number): number => a + (b - a) * f;

/**
 * Today's values at every sample of `layout`'s half and at the tail's crossing. `gs` are the
 * interior contour fractions at which the panels' drops are read.
 */
export function todayAlong(
  layout: HalfLayout,
  k: Kernel,
  gs: readonly number[],
  sOf: (x: number, y: number, s: number) => number = (_x, _y, s) => s,
  panelAt: PanelAt = PANEL_ALONG_Y,
): Today {
  const panels = k.mesh.panels;
  const out = new Float64Array(6);
  const lift = new Float64Array(3);
  const deckAt = (x: number, y: number): number => {
    panels.both!(x, y, out);
    return out[0]!;
  };
  const bottomAt = (x: number, y: number): number => {
    panels.both!(x, y, out);
    let z = out[3]!;
    if (panels.relief !== undefined) {
      panels.relief(x, y, lift);
      z += lift[0]!;
    }
    return z;
  };
  interface Row {
    s: number;
    sample: number;
    ox: number;
    oy: number;
    law: number[];
    qd: [number, number];
    qb: [number, number];
  }
  // a panel line's plan point at a sample, by the rule the net uses at a column; the normal is
  // the unit vector from the outline point to the edge point
  const xy: [number, number] = [0, 0];
  const placeAt = (q: readonly [number, number], o: readonly [number, number], g: number) => {
    const l = Math.hypot(q[0] - o[0], q[1] - o[1]);
    panelAt(q[0], q[1], (q[0] - o[0]) / l, (q[1] - o[1]) / l, g, xy);
    return xy;
  };
  const deckLine = (r: Row, g: number): number => {
    const [x, y] = placeAt(r.qd, [r.ox, r.oy], g);
    return deckAt(x, y);
  };
  const bottomLine = (r: Row, g: number): number => {
    const [x, y] = placeAt(r.qb, [r.ox, r.oy], g);
    return bottomAt(x, y);
  };
  const rowOf = (i: number, s: number): Row => {
    const { place, section } = isoOf(k, i);
    const d = section.deck;
    const b = section.tuck;
    return {
      s,
      sample: i,
      ox: place.x,
      oy: place.y,
      law: [
        place.deckWidth,
        place.tuckWidth,
        place.deckRho,
        place.tuckRho,
        place.apex,
        (d.tangent - d.z) / place.deckWidth,
        (b.tangent - b.z) / place.tuckWidth,
        d.z,
        b.z,
        0,
        0,
      ],
      qd: [d.qx, d.qy],
      qb: [b.qx, b.qy],
    };
  };
  const stringers = (r: Row): Row => {
    r.law[9] = deckLine(r, 0);
    r.law[10] = bottomLine(r, 0);
    return r;
  };
  const rows: Row[] = layout.samples.map((i) => {
    const r = stringers(rowOf(i, 0));
    r.s = i === 0 ? 0 : sOf(r.ox, r.oy, layout.sOf.get(i)!);
    return r;
  });
  // the tail's crossing, between samples a (plus side) and b (minus side) at fraction f
  const [a, bIdx, f] = layout.tailBetween;
  const ra = rowOf(a, 1);
  const rb = rowOf(bIdx, 1);
  const end: Row = {
    s: 1,
    sample: -1,
    ox: lerp(ra.ox, rb.ox, f),
    oy: 0,
    law: ra.law.map((v, j) => lerp(v, rb.law[j]!, f)),
    qd: [lerp(ra.qd[0], rb.qd[0], f), 0],
    qb: [lerp(ra.qb[0], rb.qb[0], f), 0],
  };
  // at a tip the band edges meet the stringer: their heights are the stringers'
  stringers(end);
  end.law[7] = end.law[9]!;
  end.law[8] = end.law[10]!;
  rows.push(end);
  const col = (fn: (r: Row) => number): Float64Array => Float64Array.from(rows, fn);
  const laws = Object.fromEntries(
    LAW_NAMES.map((name, j) => [name, col((r) => r.law[j]!)]),
  ) as Record<LawName, Float64Array>;
  const dropD = gs.map((g) => Float64Array.from(rows, (r) => r.law[9]! - deckLine(r, g)));
  const riseB = gs.map((g) => Float64Array.from(rows, (r) => bottomLine(r, g) - r.law[10]!));
  return {
    s: col((r) => r.s),
    sample: Int32Array.from(rows, (r) => r.sample),
    ox: col((r) => r.ox),
    oy: col((r) => r.oy),
    laws,
    qd: [col((r) => r.qd[0]), col((r) => r.qd[1])],
    qb: [col((r) => r.qb[0]), col((r) => r.qb[1])],
    dropD,
    riseB,
    gs,
  };
}

/**
 * The stations' contour, as the normalised drop at each fraction `g` of the way to the band
 * edge, read at each station from today's panel (the panel at a station's x is the station's own
 * curve), with the band edge's half width there found on the plus half's band edge.
 */
export function stationDrops(
  t: Today,
  k: Kernel,
  which: 'deck' | 'bottom',
  gs: readonly number[],
): { xs: number[]; drops: number[][] } {
  const panels = k.mesh.panels;
  const out = new Float64Array(6);
  const lift = new Float64Array(3);
  const z = (x: number, y: number): number => {
    panels.both!(x, y, out);
    if (which === 'deck') return out[0]!;
    let v = out[3]!;
    if (panels.relief !== undefined) {
      panels.relief(x, y, lift);
      v += lift[0]!;
    }
    return v;
  };
  const [qx, qy] = which === 'deck' ? t.qd : t.qb;
  const xs = k.board.stations.map((st) => st.x);
  const drops = xs.map((x) => {
    // the band edge's y at this x, on the stretch where the foot's x runs down past it
    let y = NaN;
    for (let e = 0; e + 1 < t.s.length; e++) {
      const a = qx[e]!;
      const b = qx[e + 1]!;
      if ((a - x) * (b - x) <= 0 && a !== b) {
        y = lerp(qy[e]!, qy[e + 1]!, (x - a) / (b - a));
        break;
      }
    }
    const z0 = z(x, 0);
    const z1 = z(x, y);
    return gs.map((g) => (z0 - z(x, g * y)) / (z0 - z1));
  });
  return { xs, drops };
}
