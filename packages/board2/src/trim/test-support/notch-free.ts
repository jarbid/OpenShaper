// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The same board with its notch filled in: a standard tail whose outline runs straight from
 * (0, 0) to each tip. `halfWidthOf` fills a notch in, so the outline test compares it with the
 * chord function of this twin, which does not see inside a notch.
 */
import type { BoardDoc } from '../../types';
import { filledOutline } from '../outline';

export function notchFreeTwin(doc: BoardDoc): BoardDoc {
  if (doc.tail.kind !== 'notched') return doc;
  return { ...doc, tail: { kind: 'standard' }, outline: filledOutline(doc.outline) };
}
