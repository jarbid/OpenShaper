// SPDX-License-Identifier: GPL-3.0-or-later
/** The 3D layers of a Shape3D board: what is cut out of its deck or its bottom, or laid on it, besides their own curves. */
import { getLength, valueAt } from '@openshaper/kernel';
import type { BezierBoard, Spline } from '@openshaper/kernel';
import { CONVERSION } from '../clean/budget';

/** A layer as its file has it: `S3dLayer` in packages/io says what each of these is. */
export interface Layer {
  readonly face: 'deck' | 'bottom';
  readonly sides: 'both' | 'left' | 'right';
  readonly outer?: Spline;
  readonly inner?: Spline;
  readonly middle?: Spline;
}

/** Places along a layer at which it is compared with its board. */
const PLACES = 20;

/** What a layer is to a shaper, such as a "hollow" "in the bottom". */
function kindOf(
  board: BezierBoard,
  { face, outer, inner, middle }: Layer,
): readonly [thing: string, where: string] {
  if (outer && inner) return ['channel', `in the ${face}`];
  if (!outer || !middle) return ['3D layer', `on the ${face}`];
  const ends = outer.knots.map((k) => k.end.x);
  const from = Math.max(0, Math.min(...ends));
  const to = Math.min(getLength(board), Math.max(...ends));
  // how far it goes into the foam on the stringer, as a share of all there is
  const into = Array.from({ length: PLACES }, (_, i) => {
    const x = from + ((i + 0.5) / PLACES) * (to - from);
    const [deck, bottom, z] = [board.deck, board.bottom, middle].map((s) => valueAt(s, x)) as [
      number,
      number,
      number,
    ];
    return (face === 'deck' ? deck - z : z - bottom) / (deck - bottom);
  });
  if (into.every((share) => share > 1))
    return ['cut', `through the ${from < CONVERSION.room ? 'tail' : 'board'}`];
  return into.reduce((sum, share) => sum + share) > 0
    ? ['hollow', `in the ${face}`]
    : ['raised part', `on the ${face}`];
}

/** What the layers of a board are to a shaper: "a hollow in the bottom", "2 channels in the bottom". */
export function namesOf(board: BezierBoard, layers: readonly Layer[]): string[] {
  const count = new Map<string, readonly [n: number, one: string]>();
  for (const layer of layers) {
    const [thing, where] = kindOf(board, layer);
    const many = `${thing}s ${where}`;
    const n = layer.inner && layer.sides === 'both' ? 2 : 1;
    count.set(many, [n + (count.get(many)?.[0] ?? 0), `a ${thing} ${where}`]);
  }
  return Array.from(count, ([many, [n, one]]) => (n === 1 ? one : `${n} ${many}`));
}
