// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * One board's run, built once, and what a gate table reads off it: the ring (the device ring, as every
 * table here is read on), the authored section, the plan loop, today's 1/8 view mesh by rays and the
 * ring's own heights over the plan (the last two on first use, once), the table's row sink and its
 * grouping (the Shortboard's own, `vizGroups`). Moved out of clean-family.measure.test.ts so that
 * clean-sweep.measure.test.ts builds the ring and the rays once per board and reads many settings of the
 * fills; the rows themselves are clean-rows.ts.
 */
import { curveLength } from '@openshaper/geom';
import { TRIM } from '../../params';
import { railsAlong } from '../../trim/keys';
import { lawsFromKeys } from '../../trim/rails';
import { buildLoop } from '../../trim/loop';
import { loopDefOf } from '../../trim/outline';
import { buildTrimMesh } from '../../trim/solid';
import { studyBoard } from './boards';
import { planLoopOf } from './clean-contain';
import { RING_LINES, runRing } from './clean-ends';
import { GROW } from './clean-knots';
import type { RingRun } from './clean-ends';
import { DEVICE, seamsOf } from './clean-gates';
import type { GateRow, Seam } from './clean-gates';
import { heightOver, lawGradient, rayCaster } from './clean-gates-authored';
import type { Height } from './clean-gates-authored';
import type { Heights, HeightsOptions } from './clean-heights';
import { sectionOf } from './clean-native';
import { kernelOf } from './strip';

/** The finest of round 5's view meshes, whose rays read the thickness beside the authored panels. */
export const MESH = 8;

export const msgOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The half width (cm) of a dense outline at x0: the largest y where it crosses x = x0. */
export function widthAt(
  d: { readonly x: ArrayLike<number>; readonly y: ArrayLike<number> },
  x0: number,
): number {
  let w = 0;
  for (let j = 1; j < d.x.length; j++) {
    const [xa, xb] = [d.x[j - 1]!, d.x[j]!];
    if ((xa - x0) * (xb - x0) <= 0 && xa !== xb)
      w = Math.max(w, d.y[j - 1]! + ((x0 - xa) / (xb - xa)) * (d.y[j]! - d.y[j - 1]!));
  }
  return w;
}

/** A table's rows, and the two ways a measurement lands in them: a row, or an exception kept as data. */
export interface Sink {
  readonly rows: GateRow[];
  readonly row: (name: string, value: string, budget: string, met: boolean | null) => void;
  readonly attempt: (label: string, fn: () => void) => void;
}

export function sinkOf(rows: GateRow[]): Sink {
  const row = (name: string, value: string, budget: string, met: boolean | null): void => {
    rows.push({ name, value, budget, met });
  };
  // a measurement that throws is data: its row says so, the others go on
  const attempt = (label: string, fn: () => void): void => {
    try {
      fn();
    } catch (e) {
      row(label, `EXCEPTION: ${msgOf(e)}`, '-', null);
    }
  };
  return { rows, row, attempt };
}

/** The seams of a fill, read once per fill. */
export type SeamsFor = (F: Heights) => Seam[];

export function seamsCacheOf(): SeamsFor {
  const cache = new Map<Heights, Seam[]>();
  return (F) => {
    let s = cache.get(F);
    if (s === undefined) cache.set(F, (s = seamsOf(F)));
    return s;
  };
}

/** Today's 1/MESH view mesh, as vertical rays; `error` when it could not be built. */
export interface Rays {
  readonly caster: ReturnType<typeof rayCaster> | null;
  readonly ms: number;
  readonly error: string | null;
}

type Board = ReturnType<typeof studyBoard>;

function raysOf(board: Board): Rays {
  const t0 = performance.now();
  try {
    const K = kernelOf(board, false);
    const plus = railsAlong(board.rails.plus);
    const minus = board.rails.minus !== undefined ? railsAlong(board.rails.minus) : plus;
    const l = buildLoop(loopDefOf(board.outline, board.corners), {
      spacingMax: TRIM.spacingMax / MESH,
    });
    const fine = buildTrimMesh(
      l,
      lawsFromKeys(l, plus, minus),
      K.built.panels,
      TRIM.viewGrid / MESH,
      { deckRows: TRIM.deckRows * MESH, tuckRows: TRIM.tuckRows * MESH },
    );
    return {
      caster: rayCaster(fine.positions, fine.indices),
      ms: performance.now() - t0,
      error: null,
    };
  } catch (e) {
    return { caster: null, ms: performance.now() - t0, error: msgOf(e) };
  }
}

type Which = 'deck' | 'bottom';

/** One board's ring and what every setting of its fills is read against. */
export interface BoardRun {
  readonly name: string;
  readonly board: Board;
  readonly rr: RingRun;
  readonly sec: ReturnType<typeof sectionOf>;
  /** The nose tip's x (cm). */
  readonly to: number;
  /** The half outline's length (cm): s to cm. */
  readonly half: number;
  readonly loop: ReturnType<typeof planLoopOf>;
  readonly band: RingRun['ring']['band'];
  readonly heightOf: (which: Which) => Height;
  /** A fill's options at the defaults: no blend, no refine. */
  readonly base: (which: Which) => HeightsOptions;
  /** Today's 1/MESH mesh's rays, built on first use. */
  readonly rays: () => Rays;
  /** The ring's own height over a plan point, deck and bottom, built on first use. */
  readonly ringHeights: () => {
    readonly top: ReturnType<typeof heightOver>;
    readonly bottom: ReturnType<typeof heightOver>;
  };
}

/** The ring and the authored section of a board; `afterRing` sees the ring as soon as it is built. */
export function boardRunOf(name: string, afterRing?: (rr: RingRun) => void): BoardRun {
  const board = studyBoard(name);
  const rr = runRing({ board: name, ...RING_LINES, contours: 'lines', ...DEVICE, ...GROW });
  afterRing?.(rr);
  const to = Math.max(...rr.half.dense.x);
  const sec = sectionOf(board, 0, to);
  const half = curveLength(rr.pb.O).value;
  const loop = planLoopOf(board);
  const band = rr.ring.band;
  const heightOf =
    (which: Which): Height =>
    (x, y) =>
      sec.height(which, x, y);
  const base = (which: Which): HeightsOptions => ({
    which,
    gs: RING_LINES.gs,
    height: heightOf(which),
    halfLength: half,
    across: lawGradient(heightOf(which)),
  });
  let rays: Rays | undefined;
  let ring: ReturnType<BoardRun['ringHeights']> | undefined;
  return {
    name,
    board,
    rr,
    sec,
    to,
    half,
    loop,
    band,
    heightOf,
    base,
    rays: () => (rays ??= raysOf(board)),
    ringHeights: () =>
      (ring ??= {
        top: heightOver(band, [0, 1, 1, 2], 2000, 40),
        bottom: heightOver(band, [0, 1, 2, 3], 2000, 40),
      }),
  };
}

/**
 * The Shortboard's gate table (clean-heights.measure.test.ts, part `vizfills`) in its own grouping:
 * the combined rows count once (folds, containment, G0, the stringer), the side-seam G1 is the plus
 * side's four ends, the thickness is read inside both fills at x 0.1 to 3 and 1 mm in, and ring only
 * at x 0.1 and 1 mm in. This table's minus-side ends and its ring-only readings at x 0.5 to 3 are extras.
 */
export function vizGroups(rows: readonly GateRow[]): { name: string; met: boolean | null }[] {
  const sides = ['deck', 'bottom'] as const;
  const groups: [string, RegExp][] = [
    ['folds', /folds/],
    ['containment', /containment/],
    ['G0', /G0 along the foot/],
    ['closure', /solid closure/],
    ...sides.flatMap((w): [string, RegExp][] => [
      [`${w} G1 nose +`, new RegExp(`^${w} side-seam G1 outside cornerZone, nose \\+`)],
      [`${w} G1 tail +`, new RegExp(`^${w} side-seam G1 outside cornerZone, tail \\+`)],
    ]),
    ['stringer', /stringer G1/],
    ['deck body', /^deck body/],
    ['bottom body', /^bottom body/],
    ...sides.flatMap((w): [string, RegExp][] => [
      [`${w} E6 tail`, new RegExp(`^${w} E6 tail`)],
      [`${w} E6 nose`, new RegExp(`^${w} E6 nose stations`)],
      [`${w} E6 nose tip`, new RegExp(`^${w} E6 nose tip`)],
    ]),
    ...[0.1, 0.5, 1, 2, 3].map((x): [string, RegExp] => [
      `thickness x ${x}`,
      new RegExp(`tail x ${x}, inside both fills`),
    ]),
    ['thickness 1 mm', /1 mm in along the tail, inside both fills/],
    ['ring only x 0.1', /tail x 0\.1, ring only/],
    ['ring only 1 mm', /1 mm in along the tail, ring only/],
  ];
  return groups.map(([name, re]) => {
    const judged = rows.filter((r) => re.test(r.name) && r.met !== null);
    return { name, met: judged.length === 0 ? null : judged.every((r) => r.met === true) };
  });
}
