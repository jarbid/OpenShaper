// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail bands of a board of curves as plain numbers and the words for them (docs/design/curves-exports.md): the
 * dialog's picture and the PDF are both made from this.
 */
import {
  drawBoard,
  planBands,
  type BandPlace,
  type BandsAsk,
  type Flat,
} from '@openshaper/board2/clean';
import type { CurvesSurface } from '@openshaper/board2/core';
import type { SheetBandPlace, SheetBands, SheetFlat } from '@openshaper/export/sheets';
import { fmtLen, lengthUnitByKey, type LengthUnitKey } from '../lengths';

// spelled out: the sheets' font has no degree sign
const degrees = (angle: number): string => `${Number(angle.toFixed(2))} deg`;

function placeOf(place: BandPlace, ask: BandsAsk, len: (cm: number) => string): SheetBandPlace {
  const { x, name, side, top, bottom, line, flats, tuck } = place;
  const flat = ({ angle, from, to, up, along, in: inward }: Flat, band: number): SheetFlat => ({
    band,
    from,
    to,
    ...(up !== undefined && { up }),
    in: inward,
    angle: degrees(angle),
    marks: [
      along === undefined ? `up ${len(up!)}` : `along band ${band - 1}: ${len(along)}`,
      `in ${len(inward)}`,
    ],
  });
  const all = [...flats.map((f, i) => flat(f, i + 1)), ...(tuck ? [flat(tuck, 0)] : [])];
  const into = [...flats, ...(tuck ? [tuck] : [])].flatMap((f, i) =>
    f.into === undefined
      ? []
      : [`${all[i]!.band ? `band ${all[i]!.band}` : 'the tuck'} by ${len(f.into)}`],
  );
  return {
    x,
    title: [...(name ? [name] : []), `${len(x)} from the tail`],
    side,
    top,
    bottom,
    line,
    flats: all,
    notes: [
      ...(into.length ? [`Cuts into the finished rail: ${into.join(', ')}.`] : []),
      ...(!tuck && typeof ask.by === 'string' ? ['No tuck: leave the bottom edge square.'] : []),
    ],
  };
}

const HOW: Readonly<Record<'least' | 'ladder', string>> = {
  least: 'angles that leave the least foam to blend',
  ladder: 'each angle half the one before',
};

export interface BandsLook {
  /** The set, for the PDF. */
  readonly set: SheetBands;
  /** The widest place: the picture, and the marks to start from by hand. */
  readonly widest: SheetBandPlace | null;
}

export function bandsOf(
  c: CurvesSurface,
  name: string,
  units: LengthUnitKey,
  ask: BandsAsk,
): BandsLook {
  const unit = lengthUnitByKey(units);
  const len = (cm: number): string => fmtLen(cm, unit);
  const plan = planBands(c, ask);
  const { by, bands, tuck } = ask;
  const cutting = plan.places.flatMap((p) =>
    [...p.flats, ...(p.tuck ? [p.tuck] : [])].some((f) => f.into !== undefined)
      ? [p.name || len(p.x)]
      : [],
  );
  return {
    set: {
      name,
      facts: [
        typeof by === 'string'
          ? `${bands} bands on the deck side, ${HOW[by]}. The tuck at ${degrees(tuck)}.`
          : `${bands} bands on the deck side, marked by hand: as typed at the widest place, and with the thickness elsewhere.`,
        'Angles are off the deck, for the tuck off the bottom. Up: from the bottom corner of the squared blank.',
        'In: from the corner, along the deck or for the tuck along the bottom. Along: from the deck mark of the band before, on its cut face.',
        `Plane band 1 first, then each in turn and the tuck last, then blend.${
          typeof by === 'string' ? ' A flat touches the finished rail and does not go past it.' : ''
        }`,
        ...plan.skipped.map((s) => `No marks at ${s.name || len(s.x)}: ${s.why}.`),
      ],
      warnings: cutting.length
        ? [
            `These marks cut into the finished rail at: ${cutting.join(', ')}. See those places’ pages.`,
          ]
        : [],
      outline: drawBoard(c).outline,
      places: plan.places.map((p) => placeOf(p, ask, len)),
    },
    widest: plan.widest && placeOf(plan.widest, ask, len),
  };
}
