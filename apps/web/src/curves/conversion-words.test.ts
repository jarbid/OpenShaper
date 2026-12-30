// SPDX-License-Identifier: GPL-3.0-or-later
import type { ConversionReport } from '@openshaper/board2/convert/report';
import { expect, it } from 'vitest';
import { lengthUnitByKey } from '../lengths';
import { conversionWords } from './conversion-words';
import { STARTERS } from './engine';

const board = { ...STARTERS[0]!.board, length: 180 };
const report: ConversionReport = {
  most: { cm: 0.2413, x: 172.96, part: 'rail' },
  typical: 0.0634,
  bottom: { cm: 0.0376, x: 30.7 },
  thickness: { before: 6.241, after: 6.252 },
  litres: { before: 27.44, after: 27.51 },
  found: ['concave', 'edge'],
  leftOut: [],
  flagged: [],
  points: 32,
};

/** Without the spaces that keep a number and its unit together. */
const said = (of: ConversionReport, unit: 'mm' | 'in') => {
  const { short, details } = conversionWords(of, board, lengthUnitByKey(unit));
  const plain = (text: string) => text.replaceAll('\u00A0', ' ');
  return { short: short.map(plain), details: details.map(plain) };
};

it('says in the unit on screen how near the converted board is, and what it has now', () => {
  expect(said(report, 'mm')).toEqual({
    short: [
      'It matches the old board: most of it is within 0.63 mm. The farthest off is 2.4 mm, on the rail 70 mm from the nose.',
    ],
    details: [
      'Volume 27.4L before, 27.5L now. Thickness 62.4 mm before, 62.5 mm now.',
      'You can change by itself now: the concave and the hard edge.',
      'Its 3 fins came with it.',
      'Its curves have 32 points, as few as keep it this near to the old board.',
      'The old board is not changed. This one gets a file of its own when you save it.',
    ],
  });
  expect(said(report, 'in').short[0]).toContain('within 0.025 in. The farthest off is 0.095 in');
});

it('says first what does not match and what is left out', () => {
  const far: ConversionReport = {
    ...report,
    most: { cm: 0.62, x: 0.4, part: 'deck' },
    bottom: { cm: 0.126, x: 18.5 },
    channels: 1.24,
    leftOut: ['2 channels', 'the right side’s own shape', 'the guide points'],
    flagged: ['board', 'bottom'],
  };
  expect(said(far, 'mm').short).toEqual([
    'It does not match the old board everywhere: most of it is within 0.63 mm, but it is 6.2 mm off on the deck at the tail. Look at it there.',
    'The shape of its bottom is up to 1.3 mm off, 190 mm from the tail. Look at it there.',
    'Its channels are straight now. They lie up to 12 mm beside the old ones, which followed the outline.',
    'Left out: 2 channels, the right side’s own shape and the guide points.',
  ]);
});
