// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: S2's solid for one board (notch-own-s2.occt.test.ts builds the same thing inline): each fill on its own
 * corner, W x2 on one common ring, the least-squares column, the ring cut at both corners (notch-own-brep.ts).
 */
import type { Brep } from '@openshaper/geom';
import { boardRunOf } from './clean-run';
import type { BoardRun } from './clean-run';
import { brepOfSegments, notchedFaces } from './notch-own-brep';
import { ownCorner } from './notch-own';
import { notchFill, refineTail } from './notch-trim';
import type { NotchFill, Which } from './notch-trim';

export interface OwnSolid {
  readonly run: BoardRun;
  readonly brep: Brep;
  readonly deck: NotchFill;
  readonly bottom: NotchFill;
  readonly maxEnd: number;
}

export function ownSolid(name: string): OwnSolid {
  const run0 = boardRunOf(name);
  const own = { deck: ownCorner(run0, 'deck'), bottom: ownCorner(run0, 'bottom') };
  const band = refineTail(run0.band, Math.min(own.deck.s, own.bottom.s));
  const run = { ...run0, band };
  const fill = (which: Which): NotchFill => notchFill(run, which, own[which], 1, 'lsq');
  const deck = fill('deck');
  const bottom = fill('bottom');
  const { brep, maxEnd } = brepOfSegments(
    notchedFaces(
      band,
      deck.F.sN,
      { surface: deck.F.surface, sN: deck.F.sN, sT: deck.F.sT, tag: 'dk' },
      { surface: bottom.F.surface, sN: bottom.F.sN, sT: bottom.F.sT, tag: 'bt' },
    ),
  );
  return { run, brep, deck, bottom, maxEnd };
}
