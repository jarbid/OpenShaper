// SPDX-License-Identifier: GPL-3.0-or-later
/** The older editor's fins as records of the new board: a pair is one record, and its place is the back of its base. */
import { CONVERSION } from '../clean/budget';
import type { Fin, FinSet, Side } from '../core/types';

/** A fin as the older editor stores it, lengths in cm and angles in degrees. */
export interface OldFin {
  /** 0 on the stringer, 1 on the left and -1 on the right. */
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

const NUMBERS = ['trailingFromTail', 'insetFromRail', 'base', 'depth', 'sweep', 'toe', 'cant'] as const; // prettier-ignore

/** Whether a fin on the left and one on the right are a pair. */
const areAlike = (a: OldFin, b: OldFin): boolean =>
  a.foil === b.foil &&
  a.profile === b.profile &&
  NUMBERS.every((n) => Math.abs(a[n] - b[n]) <= CONVERSION.pair);

/**
 * The fins of a board of this length. A pair is as its fin on the left is, and one with none like it on the other side stands
 * alone. `half`: how wide that side is, x cm from the tail.
 */
export function finsFrom(
  old: OldFinSet,
  length: number,
  half: (x: number, side: Side) => number,
): FinSet | undefined {
  const blade = (f: OldFin) =>
    ({
      base: f.base,
      depth: f.depth,
      sweep: f.sweep,
      blade: BLADE[f.profile ?? 'thruster'],
      foil: f.foil,
    }) as const;
  const beside = (where: Fin['where'], f: OldFin): Fin => {
    // it was turned about the middle of its base
    const middle = f.trailingFromTail + f.base / 2;
    const toe = (f.toe * Math.PI) / 180;
    const x = middle - (f.base / 2) * Math.cos(toe);
    const wide = (at: number): number => half(at, where === 'right' ? 'right' : 'left');
    const out = wide(middle) - f.insetFromRail + (f.base / 2) * Math.sin(toe);
    return {
      where,
      at: x / length,
      inset: Math.max(0, wide(x) - out),
      toe: f.toe,
      cant: f.cant,
      ...blade(f),
    };
  };
  const right = old.fins.filter((f) => f.side === -1);
  const onLeft = old.fins.flatMap((f): Fin[] => {
    if (f.side !== 1) return [];
    const k = right.findIndex((q) => areAlike(f, q));
    if (k >= 0) right.splice(k, 1);
    return [beside(k >= 0 ? 'pair' : 'left', f)];
  });
  const fins: Fin[] = [
    ...onLeft,
    ...right.map((f) => beside('right', f)),
    ...old.fins.flatMap((f): Fin[] =>
      f.side === 0
        ? [{ where: 'centre', at: f.trailingFromTail / length, inset: 0, toe: 0, cant: 0, ...blade(f) }] // prettier-ignore
        : [],
    ),
  ];
  return fins.length > 0 ? { system: old.system, fins } : undefined;
}
