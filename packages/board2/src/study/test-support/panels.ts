// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: a rails board's deck and bottom panels built as exact B-spline surfaces from its
 * document (docs/design/compile-study.md, stage 2), with `@openshaper/geom`'s operations and the
 * study's B-spline products.
 *
 * A panel of one side is `S(t, v) = (X(v), W(v)·U(t, v), R(v) + T(v)·V(t, v))`: `t` runs across
 * the board along the station curves (0 at the stringer, 1 at the wall) and `v` along it, with
 * `x = X(v)` affine between the end stations. `U` and `V` are the station curves, made
 * compatible in `t` and blended along `v` either by a global interpolation of their control
 * points (`skinCurves`) or by the local C2 quintic of `trim/along.ts` applied to each control
 * coordinate (`hermiteQuintic`). `W`, `R` and `T` (half width, rocker, deck less rocker) are the
 * document's curves as functions of x. Those chains are parametric cubics whose x is not linear
 * in their parameter, so as functions of x they are not polynomial: here each is replaced by a
 * cubic B-spline interpolating it at `fitSamples + 1` even x, and that fit's error is reported
 * as its own number. Everything after that is exact: the products and sums are B-spline
 * arithmetic, not samples.
 */
import {
  clampedBasis,
  interpolateCurve,
  makeCompatible,
  makeCurve,
  makeSurface,
  skinCurves,
} from '@openshaper/geom';
import type { ClampedCurve, NurbsSurface } from '@openshaper/geom';
import { compileChain, funcEval } from '../../chain';
import { quinticAlong } from '../../trim/along';
import type { RailsBoard, StationCurves } from '../../trim/board';
import { chainCurve, hermiteQuintic, productCurve, sumCurves } from './bspline-ops';

/** How the station curves are blended along the board. */
export type Blend = 'skin' | 'quintic';

export interface PanelOptions {
  readonly blend: Blend;
  /** Re-time each station chain so its smooth knots are C1 (`chainCurve`). */
  readonly c1: boolean;
  /** Even intervals of the cubic interpolants of W, R and T between the end stations. */
  readonly fitSamples: number;
}

/** W, R and T of one side as cubic B-splines in v on [0, 1], and the stations' x range. */
export interface AlongFits {
  readonly x0: number;
  readonly x1: number;
  readonly W: ClampedCurve<1>;
  readonly R: ClampedCurve<1>;
  readonly T: ClampedCurve<1>;
}

/** The document's half width, rocker and deck less rocker at x, side plus. */
export function documentLaws(
  board: RailsBoard,
  halfWidth: (x: number) => number,
): { W: (x: number) => number; R: (x: number) => number; T: (x: number) => number } {
  const rocker = compileChain(board.rocker);
  const deck = compileChain(board.deck);
  const r = new Float64Array(3);
  const d = new Float64Array(3);
  return {
    W: halfWidth,
    R: (x) => {
      funcEval(rocker, x, r, 0);
      return r[0]!;
    },
    T: (x) => {
      funcEval(rocker, x, r, 0);
      funcEval(deck, x, d, 0);
      return d[0]! - r[0]!;
    },
  };
}

/** The cubic interpolants of W, R and T at `n + 1` even x over the stations. */
export function alongFits(
  board: RailsBoard,
  halfWidth: (x: number) => number,
  n: number,
): AlongFits {
  const xs = board.stations.map((s) => s.x);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const laws = documentLaws(board, halfWidth);
  const params = Float64Array.from({ length: n + 1 }, (_, i) => i / n);
  const fit = (f: (x: number) => number): ClampedCurve<1> =>
    interpolateCurve(
      Float64Array.from(params, (v) => f(x0 + v * (x1 - x0))),
      1,
      { degree: 3, params },
    ).curve;
  return { x0, x1, W: fit(laws.W), R: fit(laws.R), T: fit(laws.T) };
}

/** Control points per direction and the degrees of a surface. */
export interface NetSize {
  readonly across: number;
  readonly along: number;
  readonly degreeAcross: number;
  readonly degreeAlong: number;
}

export const netSize = (s: NurbsSurface): NetSize => ({
  across: s.u.count,
  along: s.v.count,
  degreeAcross: s.u.degree,
  degreeAlong: s.v.degree,
});

/** The control-point columns along v of the blended station curves: `U_j(v)` and `V_j(v)` for each control `j` across. */
function blendedColumns(
  xs: readonly number[],
  curves: readonly ClampedCurve<2>[],
  blend: Blend,
): { u: ClampedCurve<1>[]; v: ClampedCurve<1>[]; basis: ClampedCurve<2>['basis'] } {
  const { curves: compat } = makeCompatible(curves);
  const basis = compat[0]!.basis;
  const nt = basis.count;
  const K = xs.length;
  const x0 = xs[0]!;
  const L = xs[K - 1]! - x0;
  const u: ClampedCurve<1>[] = [];
  const v: ClampedCurve<1>[] = [];
  if (blend === 'skin') {
    const sections = compat.map(
      (c) =>
        makeCurve({
          dim: 3,
          basis: c.basis,
          points: Array.from({ length: nt * 3 }, (_, i) =>
            i % 3 === 2 ? 0 : c.cw[Math.floor(i / 3) * 3 + (i % 3)]!,
          ),
        }) as ClampedCurve<3>,
    );
    const params = xs.map((x) => (x - x0) / L);
    params[K - 1] = 1;
    const skin = skinCurves(sections, { degree: Math.min(3, K - 1), params }).surface;
    const nv = skin.v.count;
    for (let j = 0; j < nt; j++) {
      const pu: number[] = [];
      const pv: number[] = [];
      for (let i = 0; i < nv; i++) {
        const o = (j * nv + i) * 4;
        pu.push(skin.cw[o]! / skin.cw[o + 3]!);
        pv.push(skin.cw[o + 1]! / skin.cw[o + 3]!);
      }
      u.push(makeCurve({ dim: 1, basis: skin.v, points: pu }) as ClampedCurve<1>);
      v.push(makeCurve({ dim: 1, basis: skin.v, points: pv }) as ClampedCurve<1>);
    }
  } else {
    const width = 2 * nt;
    const q = new Float64Array(K * width);
    compat.forEach((c, k) => {
      for (let j = 0; j < nt; j++) {
        q[k * width + 2 * j] = c.cw[j * 3]!;
        q[k * width + 2 * j + 1] = c.cw[j * 3 + 1]!;
      }
    });
    const along = quinticAlong(Float64Array.from(xs), q, width);
    for (let j = 0; j < nt; j++) {
      u.push(hermiteQuintic(along, 2 * j));
      v.push(hermiteQuintic(along, 2 * j + 1));
    }
  }
  return { u, v, basis };
}

/** One panel (`which`) of the plus side, from the stations and the fits. */
export function buildPanel(
  board: RailsBoard,
  fits: AlongFits,
  which: keyof StationCurves,
  opts: PanelOptions,
): NurbsSurface {
  const stations = [...board.stations].sort((a, b) => a.x - b.x);
  const xs = stations.map((s) => s.x);
  const curves = stations.map((s) => chainCurve(s.plus[which], opts.c1));
  const cols = blendedColumns(xs, curves, opts.blend);
  const nt = cols.basis.count;
  const X = makeCurve({
    dim: 1,
    basis: clampedBasis(1, [0, 0, 1, 1]),
    points: [fits.x0, fits.x1],
  }) as ClampedCurve<1>;
  const ys = cols.u.map((c) => productCurve(fits.W, c));
  const zs = cols.v.map((c) => sumCurves([fits.R, productCurve(fits.T, c)]));
  const { curves: all } = makeCompatible([X, ...ys, ...zs]);
  const vb = all[0]!.basis;
  const nv = vb.count;
  const points = new Float64Array(nt * nv * 3);
  for (let j = 0; j < nt; j++) {
    for (let i = 0; i < nv; i++) {
      const o = (j * nv + i) * 3;
      points[o] = all[0]!.cw[2 * i]!;
      points[o + 1] = all[1 + j]!.cw[2 * i]!;
      points[o + 2] = all[1 + nt + j]!.cw[2 * i]!;
    }
  }
  return makeSurface({ u: cols.basis, v: vb, points });
}

/** Both panels of the plus side. */
export function buildPanels(
  board: RailsBoard,
  fits: AlongFits,
  opts: PanelOptions,
): { deck: NurbsSurface; bottom: NurbsSurface } {
  return {
    deck: buildPanel(board, fits, 'deck', opts),
    bottom: buildPanel(board, fits, 'bottom', opts),
  };
}
