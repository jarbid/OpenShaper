// SPDX-License-Identifier: GPL-3.0-or-later
/** The records of the older editor for a bottom's vees and hollows: what they lift it by, and the same as contours. */
import { CONVERSION, CURVES, CURVES_LIMITS } from '../clean/budget';
import type { Contour, Places } from '../core/types';
import { featureTerm, keyedEvaluator } from '../features';
import type { BottomFeature, ConcaveFeature, VeeFeature } from '../types';
import { contourOn } from './bottom';
import type { Shape } from './bottom';

export type BottomRecord = VeeFeature | ConcaveFeature;
export const isRecord = (f: BottomFeature): f is BottomRecord => f.enabled && f.kind !== 'channels';

/** How far a bottom is lifted `y` cm out from the stringer, and how steeply that grows. */
export type Relief = (y: number) => readonly [cm: number, slope: number];

/** What the records lift a bottom by, x cm from the tail, where half the board is `half` wide. */
export function reliefOf(records: readonly BottomRecord[]): (x: number, half: number) => Relief {
  const all = records.map((f) => ({ f, depth: keyedEvaluator(f.depth) }));
  const d = new Float64Array(3);
  const term = new Float64Array(6);
  return (x, half) => {
    const here = half > 0 ? all.map(({ f, depth }) => (depth(x, d, 0), { f, cm: d[0]! })) : [];
    return (y) => {
      let [cm, slope] = [0, 0];
      for (const r of here) {
        featureTerm(r.f, r.cm, 0, 0, y / half, half, 0, 0, term);
        cm += term[0]!;
        slope += term[2]! / half;
      }
      return [cm, slope];
    };
  };
}

const share = (v: number, least: number): number =>
  Number(Math.min(CURVES.reach, Math.max(least, v)).toFixed(3));

/** The shape across. The older ones are other formulas, nearly the new ones at these widths. */
function shapeOf(f: BottomRecord): Shape {
  const { keel, wide } = CONVERSION.records;
  const least = CURVES_LIMITS.contour;
  if (f.kind === 'vee') return { kind: 'vee', keel: share(keel * f.stringerRadius, least.keel) };
  if (f.layout === 'single') return { kind: 'concave', out: share(wide * f.width, least.wide) };
  // its hollows do not go over the stringer
  const out = Math.max(least.wide / 2, Math.min(f.centre, wide * f.width));
  const from = share(f.centre - out, 0);
  return { kind: 'double', from, to: share(from + 2 * out, 0) };
}

/** A record as a contour, or none where it has no depth. */
export function contourOf(f: BottomRecord, length: number): Contour[] {
  const { keys } = f.depth;
  const deepest = Math.max(...keys.map((k) => k.value));
  if (!(deepest > 0)) return [];
  const shape = shapeOf(f);
  // the usual one is one depth that comes in and goes: that is kept as it is
  const full = keys.filter((k) => k.value === deepest);
  const cm = [keys[0]!, full[0]!, full.at(-1)!, keys.at(-1)!].map((k) => k.s) as [number, number, number, number]; // prettier-ignore
  const { fade } = CURVES_LIMITS.contour;
  if (
    keys.length === full.length + 2 &&
    keys[0]!.value === 0 &&
    keys.at(-1)!.value === 0 &&
    keys.every((k) => !k.in && !k.out) &&
    Math.min(cm[1] - cm[0], cm[3] - cm[2]) >= fade
  )
    return [
      {
        ...shape,
        depth: [
          [0, deepest],
          [1, deepest],
        ],
        places: cm.map((x) => x / length) as unknown as Places,
      },
    ];
  const read = keyedEvaluator(f.depth);
  const d = new Float64Array(3);
  const n = Math.floor(length / CONVERSION.room);
  const at = Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
  const { kept } = CONVERSION.bottom;
  return [
    contourOn(
      shape,
      at.map((t) => (read(t * length, d, 0), { deep: d[0]!, near: kept, off: 0 })),
      at,
      length,
    ),
  ];
}
