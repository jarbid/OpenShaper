// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A file of a board of curves (docs/design/curves-exports.md): the board is built and checked here, and every file is
 * written from that finished surface.
 *
 * It carries the engine, so only its worker imports it, and the menu where there is no worker.
 */
import { drawBoard, heightAt, measureClean } from '@openshaper/board2/clean';
import { alongBoard, rangeOf } from '@openshaper/board2/core/curve';
import { buildCurves } from '@openshaper/board2/core';
import type { CurvesBoard, CurvesSurface } from '@openshaper/board2/core';
import {
  plotterTemplates,
  templatesDxf,
  tiledTemplates,
  type SheetBoard,
  type SheetPaper,
} from '@openshaper/export/sheets';
import { fmtLen, fmtVol, lengthUnitByKey, type LengthUnitKey } from '../lengths';

export type ExportKind = 'pdf' | 'dxf';

export interface ExportJob {
  readonly kind: ExportKind;
  readonly board: CurvesBoard;
  /** The board's name: on the templates, and of the file. */
  readonly name: string;
  readonly units: LengthUnitKey;
  readonly paper: SheetPaper;
  /** One long page for a plotter, in place of sheets. */
  readonly onePage: boolean;
  /** Cuts so far apart, cm; without it, at the places a shaper usually reads. */
  readonly every?: number;
}

export type ExportResult =
  | {
      readonly ok: true;
      readonly file: string;
      readonly mime: string;
      readonly data: Uint8Array | string;
    }
  | { readonly ok: false; readonly message: string };

/** The board's lines, and the words that go with them in the units on screen. */
export function sheetOf(c: CurvesSurface, { board, name, units, every }: ExportJob): SheetBoard {
  const unit = lengthUnitByKey(units);
  const len = (cm: number): string => fmtLen(cm, unit);
  const { outline, deck, bottom, widest, cuts, missed } = drawBoard(c, every);
  const length = outline[outline.length - 2]!;
  const level = Math.min(...bottom.filter((_, i) => i % 2 === 1));
  // the ends' rocker as the Rocker panel says it: the rocker line at the very end over its lowest point. The drawn
  // lines end on the widest line of the rail there, which is higher.
  const lowest = rangeOf(alongBoard(board.rocker, board.length)).least[1];
  const [tail, nose] = [c.rocker(0) - lowest, c.rocker(board.length) - lowest];
  let thick = 0;
  for (let i = 0; i < deck.length; i += 2)
    thick = Math.max(thick, deck[i + 1]! - heightAt(bottom, deck[i]!));
  const inches = unit.key === 'in' || unit.key === 'ftin';
  const [step, said] = inches ? [12 * 2.54, 12] : [25, 25];
  return {
    name,
    facts: [
      `Length ${len(length)}    Width ${len(2 * widest.y)}    Thickness ${len(thick)}    Volume ${fmtVol(measureClean(c).volume)}`,
      `Rocker: nose ${len(nose)}, tail ${len(tail)}    Widest ${len(widest.x)} from the tail`,
      ...(missed.length
        ? [
            `Not drawn, the board is in pieces across there: ${missed.map((m) => len(m.x)).join(', ')}`,
          ]
        : []),
    ],
    outline,
    deck,
    bottom,
    stations: cuts.map((cut) => {
      const at = cut.name || len(cut.x);
      const wide = halfWidth(cut.line);
      return {
        x: cut.x,
        half: wide,
        top: heightAt(deck, cut.x),
        outline: [at, `${len(wide)} half`],
        // behind a notch there is no board on the stringer
        side: cut.tip
          ? []
          : [
              at,
              `rocker ${len(heightAt(bottom, cut.x) - level)}`,
              `thick ${len(heightAt(deck, cut.x) - heightAt(bottom, cut.x))}`,
            ],
      };
    }),
    marks: Array.from({ length: Math.floor(length / step) }, (_, i) => ({
      x: (i + 1) * step,
      label: `${(i + 1) * said} ${inches ? 'in' : 'cm'}`,
    })),
    cuts: cuts.map((cut) => ({
      label: `${cut.name ? `${cut.name} - ` : ''}${len(cut.x)} from the tail - ${len(halfWidth(cut.line))} half width${
        cut.tip ? ' - one tip of the tail' : ''
      }`,
      base: cut.base,
      line: cut.line,
    })),
  };
}

const halfWidth = (line: readonly number[]): number =>
  Math.max(...line.filter((_, i) => i % 2 === 0));

interface Written {
  /** What follows the board's name. */
  readonly ends: string;
  readonly mime: string;
  readonly data: Uint8Array | string;
}

const WRITERS: Readonly<Record<ExportKind, (c: CurvesSurface, job: ExportJob) => Written>> = {
  pdf: (c, job) => ({
    ends: '-templates.pdf',
    mime: 'application/pdf',
    data: job.onePage
      ? plotterTemplates(sheetOf(c, job))
      : tiledTemplates(sheetOf(c, job), job.paper),
  }),
  dxf: (c, job) => ({ ends: '.dxf', mime: 'application/dxf', data: templatesDxf(sheetOf(c, job)) }),
};

const stemOf = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'board';

export function makeExport(job: ExportJob): ExportResult {
  try {
    const built = buildCurves(job.board);
    if (!built.ok) return { ok: false, message: built.message };
    const { ends, mime, data } = WRITERS[job.kind](built.value, job);
    return { ok: true, file: stemOf(job.name) + ends, mime, data };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
