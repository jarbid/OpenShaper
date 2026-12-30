// SPDX-License-Identifier: GPL-3.0-or-later
/** What the conversion of an older board did to it (docs/design/old-boards.md, 5), said to its shaper. */
import type { ConversionReport } from '@openshaper/board2/convert/report';
import type { CurvesBoard } from '@openshaper/board2/core';
import { fmtLen, fmtSmallLen, fmtVol, type LengthUnit } from '../lengths';

const FOUND = {
  vee: 'the vee',
  concave: 'the concave',
  double: 'the double concave',
  channels: 'the channels',
  edge: 'the hard edge',
  notch: 'the notch in the tail',
} as const;

/** "a, b and c" */
const listed = (words: readonly string[]): string => new Intl.ListFormat('en-GB').format(words);

/** `board` as it was converted. The first sentences are all that most will want to know. */
export function conversionWords(
  report: ConversionReport,
  { length, fins, edges }: CurvesBoard,
  units: LengthUnit,
): { readonly short: readonly string[]; readonly details: readonly string[] } {
  const { most, typical, bottom, thickness, litres, found, channels, leftOut, flagged, points } = report; // prettier-ignore
  // a number and its unit stay on one line
  const whole = (text: string): string => text.replaceAll(' ', '\u00A0');
  const small = (cm: number): string => whole(fmtSmallLen(cm, units));
  /** From the end it is nearer to; the last centimetre is that end. */
  const place = (x: number): string => {
    const [cm, end] = 2 * x > length ? [length - x, 'nose'] : [x, 'tail'];
    return cm < 1 ? `at the ${end}` : `${small(cm)} from the ${end}`;
  };
  const where = `on the ${most.part} ${place(most.x)}`;
  const now = found.map((f) => (f === 'edge' && edges.length > 1 ? 'the hard edges' : FOUND[f]));
  const count = (fins?.fins ?? []).reduce((n, f) => n + (f.where === 'pair' ? 2 : 1), 0);
  return {
    short: [
      flagged.includes('board')
        ? `It does not match the old board everywhere: most of it is within ${small(typical)}, but it is ${small(most.cm)} off ${where}. Look at it there.`
        : `It matches the old board: most of it is within ${small(typical)}. The farthest off is ${small(most.cm)}, ${where}.`,
      ...(flagged.includes('bottom')
        ? [
            `The shape of its bottom is up to ${small(bottom.cm)} off, ${place(bottom.x)}. Look at it there.`,
          ]
        : []),
      ...(channels === undefined
        ? []
        : [
            `Its channels are straight now. They lie up to ${small(channels)} beside the old ones, which followed the outline.`,
          ]),
      ...(leftOut.length > 0 ? [`Left out: ${listed(leftOut)}.`] : []),
    ],
    details: [
      `Volume ${fmtVol(1000 * litres.before)} before, ${fmtVol(1000 * litres.after)} now. Thickness ${whole(fmtLen(thickness.before, units))} before, ${whole(fmtLen(thickness.after, units))} now.`,
      ...(now.length > 0 ? [`You can change by itself now: ${listed(now)}.`] : []),
      ...(count > 0 ? [`Its ${count === 1 ? 'fin' : `${count} fins`} came with it.`] : []),
      `Its curves have ${points} points, as few as keep it this near to the old board.`,
      'The old board is not changed. This one gets a file of its own when you save it.',
    ],
  };
}
