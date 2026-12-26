/**
 * Volume from a board's three headline dimensions, for the volume calculator page.
 *
 * A surfboard fills only about half of the box its maximum length, width and
 * thickness describe; the shape factor is that fraction. Three factors here are
 * measured, not folklore: the exact volume of the bundled starter boards
 * (templates.ts) divided by their bounding box. `volume-estimate.test.ts`
 * recomputes them from the templates with the kernel's own volume integral, so
 * the published numbers cannot drift from the geometry they claim to come from.
 * The fish factor is an estimate and the page says so.
 */

export interface BoardType {
  key: string;
  label: string;
  /** Volume ÷ (length × max width × max thickness). */
  factor: number;
  /** Starter template the factor is measured on, if any (a BOARD_TEMPLATES name). */
  template?: string;
  /** Where the factor comes from, shown under the result. */
  basis: string;
}

export const BOARD_TYPES: BoardType[] = [
  {
    key: 'shortboard',
    label: 'Shortboard',
    factor: 0.52,
    template: 'Shortboard',
    basis: 'measured on the shortboard template: 6\'2" × 18½" × 2⅜", 27.4 L',
  },
  {
    key: 'fish',
    label: 'Fish / hybrid',
    factor: 0.56,
    basis: 'an estimate for wider-tailed, fuller outlines',
  },
  {
    key: 'midlength',
    label: 'Mid-length / funboard',
    factor: 0.54,
    template: 'Funboard',
    basis: 'measured on the funboard template: 7\'6" × 21½" × 2¾", 47.4 L',
  },
  {
    key: 'longboard',
    label: 'Longboard',
    factor: 0.55,
    template: 'Longboard',
    basis: 'measured on the longboard template: 9\'0" × 22¾" × 3", 66.1 L',
  },
];

/** Litres from length, max width and max thickness in centimetres. */
export const estimateLitres = (
  lengthCm: number,
  widthCm: number,
  thicknessCm: number,
  factor: number,
): number => (lengthCm * widthCm * thicknessCm * factor) / 1000;
