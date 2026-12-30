// SPDX-License-Identifier: GPL-3.0-or-later
import type { Contour } from '../core/types';

/** What the conversion of an old board did to it (docs/design/old-boards.md, 5). Lengths in cm. */

export type Part = 'deck' | 'bottom' | 'rail';

/** The same measure of the old board and of the new one. */
export interface BeforeAfter {
  readonly before: number;
  readonly after: number;
}

export interface ConversionReport {
  /** The farthest the two are apart anywhere, and where: `x` from the tail. */
  readonly most: { readonly cm: number; readonly x: number; readonly part: Part };
  /** What 95% of the surface is within. */
  readonly typical: number;
  /** The most the bottom's shape from rail to rail is off, and where. */
  readonly bottom: { readonly cm: number; readonly x: number };
  /** The finished thickness where it is greatest on the stringer. */
  readonly thickness: BeforeAfter;
  readonly litres: BeforeAfter;
  /** What was drawn into the old board's sections, or cut out of it, and is a shape of its own now. */
  readonly found: readonly (Contour['kind'] | 'edge' | 'notch')[];
  /** The most its channels, which are straight now, lie beside the old ones. */
  readonly channels?: number;
  /** What the new board does without, in a shaper's words: "2 channels". */
  readonly leftOut: readonly string[];
  /** Past what a conversion may be off: the whole of it, or the bottom's shape. */
  readonly flagged: readonly ('board' | 'bottom')[];
  /** How many points its curves have together. */
  readonly points: number;
}
