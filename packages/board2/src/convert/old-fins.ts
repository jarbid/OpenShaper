// SPDX-License-Identifier: GPL-3.0-or-later
/** The older editor's fins as records of the new board: a pair is one record, and its place is the back of its base. */
import type { Fin, FinSet } from '../core/types';

/** A fin as the older editor stores it, lengths in cm and angles in degrees. */
export interface OldFin {
  /** 0 on the stringer, 1 or -1 beside it. */
  readonly side: -1 | 0 | 1;
  /** The back of its base from the tail, as if the fin had no toe. */
  readonly trailingFromTail: number;
  /** How far in from the outline the middle of its base is. */
  readonly insetFromRail: number;
  readonly base: number;
  readonly depth: number;
  readonly sweep: number;
  readonly toe: number;
  readonly cant: number;
  readonly foil: Fin['foil'];
  readonly profile?: 'thruster' | 'single' | 'noserider' | 'keel';
}

export interface OldFinSet {
  readonly system: FinSet['system'];
  readonly fins: readonly OldFin[];
}

const BLADE: Readonly<Record<NonNullable<OldFin['profile']>, Fin['blade']>> = {
  thruster: 'side',
  single: 'single',
  noserider: 'noserider',
  keel: 'keel',
};

/**
 * The fins of a board of this length, and what of them is left out. A pair is as its fin on the left is. `half`: half the
 * board's width, x cm from the tail.
 */
export function finsFrom(
  old: OldFinSet,
  length: number,
  half: (x: number) => number,
): { readonly set?: FinSet; readonly leftOut: readonly string[] } {
  const on = (side: OldFin['side']): readonly OldFin[] => old.fins.filter((f) => f.side === side);
  const [left, right] = [on(1), on(-1)];
  const blade = (f: OldFin) =>
    ({
      base: f.base,
      depth: f.depth,
      sweep: f.sweep,
      blade: BLADE[f.profile ?? 'thruster'],
      foil: f.foil,
    }) as const;
  const fins: Fin[] = [
    ...left.slice(0, right.length).map((f): Fin => {
      // it was turned about the middle of its base
      const middle = f.trailingFromTail + f.base / 2;
      const toe = (f.toe * Math.PI) / 180;
      const x = middle - (f.base / 2) * Math.cos(toe);
      const out = half(middle) - f.insetFromRail + (f.base / 2) * Math.sin(toe);
      return {
        where: 'pair',
        at: x / length,
        inset: Math.max(0, half(x) - out),
        toe: f.toe,
        cant: f.cant,
        ...blade(f),
      };
    }),
    ...on(0).map(
      (f): Fin => ({
        where: 'centre',
        at: f.trailingFromTail / length,
        inset: 0,
        toe: 0,
        cant: 0,
        ...blade(f),
      }),
    ),
  ];
  const odd = Math.abs(left.length - right.length);
  return {
    ...(fins.length > 0 && { set: { system: old.system, fins } }),
    leftOut:
      odd === 0 ? [] : [`${odd} ${odd === 1 ? 'fin' : 'fins'} with none across the stringer`],
  };
}
