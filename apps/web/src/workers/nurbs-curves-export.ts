// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A file of a board of curves (docs/design/curves-exports.md): the board is built and checked here, and every file is
 * written from that finished surface.
 *
 * It carries the engine, so only its worker imports it, and the menu where there is no worker.
 */
import {
  drawBoard,
  heightAt,
  measuredNumbers,
  numbersAt,
  shapeNumbers,
  stepOf,
  stlOf,
  type BandsAsk,
} from '@openshaper/board2/clean';
import { boxOutline, buildCurves, planFins, sideOf, standFins } from '@openshaper/board2/core';
import { readOutline } from '@openshaper/board2/core/outline-reader';
import type { CurvesBoard, CurvesSurface } from '@openshaper/board2/core';
import {
  bandsPdf,
  plotterTemplates,
  specPdf,
  templatesDxf,
  tiledTemplates,
  type SheetBoard,
  type SheetPaper,
} from '@openshaper/export/sheets';
import { bandsOf, type BandsLook } from './nurbs-curves-bands';
import { sidesText, specOf, type SpecWords } from './nurbs-curves-spec';
import { fmtLen, fmtVol, lengthUnitByKey, type LengthUnitKey } from '../lengths';

export type ExportKind = 'pdf' | 'dxf' | 'bands' | 'spec' | 'step' | 'stl';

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
  /** For rail bands: how they are to be set out. */
  readonly bands?: BandsAsk;
  /** For the spec sheet: what the shaper says of it. */
  readonly spec?: SpecWords;
}

export type ExportResult =
  | {
      readonly ok: true;
      readonly file: string;
      readonly mime: string;
      readonly data: Uint8Array | string;
    }
  | { readonly ok: false; readonly message: string };

function finsOf(board: CurvesBoard): SheetBoard['fins'] {
  const { fins, length } = board;
  if (!fins) return [];
  const left = readOutline(sideOf(board, 'left').outline, length);
  const right = readOutline(sideOf(board, 'right').outline, length);
  return planFins(fins, length, (share, side) =>
    (side === 'right' ? right : left).outAt(share),
  ).map((plan) => ({
    side: plan.side,
    base: [...plan.back, ...plan.front],
    boxes: plan.boxes.map((box) => boxOutline(box, plan).flat()),
  }));
}

/** The board's lines, and the words that go with them in the units on screen. */
export function sheetOf(c: CurvesSurface, { board, name, units, every }: ExportJob): SheetBoard {
  const unit = lengthUnitByKey(units);
  const len = (cm: number): string => fmtLen(cm, unit);
  const { outline, right, deck, bottom, rocker, cuts, missed } = drawBoard(c, every);
  const read = numbersAt(
    c,
    cuts.map((cut) => cut.x),
  );
  // of all a bottom has, only a concave is planed out of the stringer
  const planed = board.contours?.some(
    ({ kind, depth }) => kind === 'concave' && depth.some(([, deep]) => deep > 0),
  );
  // the headline numbers are the screen's own, so that paper and screen say the same
  const sizes = shapeNumbers(c);
  const measured = measuredNumbers(c);
  // where the sides differ a tip may lie further on than the outline's end on the stringer
  const length = right ? sizes.length : outline[outline.length - 2]!;
  const inches = unit.key === 'in' || unit.key === 'ftin';
  const [step, said] = inches ? [12 * 2.54, 12] : [25, 25];
  // each side has a template of its own where its shape is not the mirror of the other's, or a fin is on one side only
  const two = !!right || !!board.fins?.fins.some((f) => f.where === 'left' || f.where === 'right');
  const stationsOf = (which: 'line' | 'right') =>
    cuts.map((cut, i) => {
      const at = cut.name || len(cut.x);
      const { thickness, rocker: rise } = read[i]!;
      const half = (which === 'right' && cut.right) || cut.line;
      const wide = half.length ? halfWidth(half) : 0;
      const of = right ? (which === 'right' ? 'right' : 'left') : 'half';
      return {
        x: cut.x,
        half: wide,
        top: heightAt(deck, cut.x),
        outline: half.length ? [at, `${len(wide)} ${of}`] : [],
        // behind a notch there is no board on the stringer, and just ahead of it only its rounded end
        side: cut.tip
          ? []
          : [
              at,
              `rocker ${len(rise)}`,
              ...(thickness === undefined ? [] : [`thick ${len(thickness)}`]),
            ],
      };
    });
  return {
    name,
    fins: finsOf(board),
    facts: [
      `Length ${len(sizes.length)}    ${
        right ? sidesText(sizes, { outline, right }, len) : `Width ${len(sizes.width)}`
      }    Thickness ${len(sizes.middleThickness)}    Volume ${fmtVol(measured.volume)}`,
      `Rocker: nose ${len(measured.noseRocker)}, tail ${len(measured.tailRocker)}    Widest ${len(sizes.widestAt)} from the tail`,
      ...(missed.length
        ? [
            `Not drawn, the board is in pieces across there: ${missed.map((m) => len(m.x)).join(', ')}`,
          ]
        : []),
    ],
    outline,
    ...(two && { right: { outline: right ?? outline, stations: stationsOf('right') } }),
    deck,
    rocker,
    ...(planed && { bottom }),
    stations: stationsOf('line'),
    marks: Array.from({ length: Math.floor(length / step) }, (_, i) => ({
      x: (i + 1) * step,
      label: `${(i + 1) * said} ${inches ? 'in' : 'cm'}`,
    })),
    cuts: cuts.map((cut) => ({
      label: [
        ...(cut.name ? [cut.name] : []),
        `${len(cut.x)} from the tail`,
        ...(cut.right
          ? (
              [
                ['left', cut.line],
                ['right', cut.right],
              ] as const
            ).flatMap(([of, half]) => (half.length ? [`${len(halfWidth(half))} ${of}`] : []))
          : [`${len(halfWidth(cut.line))} half width`]),
        ...(cut.tip ? ['one tip of the tail'] : []),
      ],
      base: cut.base,
      line: cut.line,
      ...(cut.right && { right: cut.right }),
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

const NO_CHANNEL_STEP =
  'STEP of a board with channels is not ready yet. Take the mesh (STL) for now.';

const WRITERS: Readonly<Record<ExportKind, (c: CurvesSurface, job: ExportJob) => Written>> = {
  pdf: (c, job) => ({
    ends: '-templates.pdf',
    mime: 'application/pdf',
    data: job.onePage
      ? plotterTemplates(sheetOf(c, job))
      : tiledTemplates(sheetOf(c, job), job.paper),
  }),
  dxf: (c, job) => ({ ends: '.dxf', mime: 'application/dxf', data: templatesDxf(sheetOf(c, job)) }),
  bands: (c, job) => ({
    ends: '-rail-bands.pdf',
    mime: 'application/pdf',
    data: bandsPdf(
      (c.parts.right ? (['Left', 'Right'] as const) : [undefined]).map(
        (side) => bandsOf(c, job.name, job.units, job.bands!, side).set,
      ),
      job.paper,
    ),
  }),
  spec: (c, job) => ({
    ends: '-spec.pdf',
    mime: 'application/pdf',
    data: specPdf(
      specOf(c, job.board, job.name, job.units, job.spec!, finsOf(job.board)),
      job.paper,
    ),
  }),
  step: (c, { name, board }) => {
    // no file is better than a wrong one
    if (board.contours?.some((c) => c.kind === 'channels')) throw new Error(NO_CHANNEL_STEP);
    return {
      ends: '.step',
      mime: 'model/step',
      data: stepOf(c, {
        name,
        date: new Date().toISOString().slice(0, 19),
        pockets: standFins(c).fins.flatMap((fin) => fin.pockets),
      }),
    };
  },
  stl: (c) => ({ ends: '.stl', mime: 'model/stl', data: stlOf(c) }),
};

const stemOf = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '') || 'board';

/** The last board built: the dialog asks for one board again and again. */
let last: { key: string; built: ReturnType<typeof buildCurves> } | null = null;
function build(board: CurvesBoard): ReturnType<typeof buildCurves> {
  const key = JSON.stringify(board);
  if (last?.key !== key) last = { key, built: buildCurves(board) };
  return last.built;
}

export function makeExport(job: ExportJob): ExportResult {
  try {
    const built = build(job.board);
    if (!built.ok) return { ok: false, message: built.message };
    const { ends, mime, data } = WRITERS[job.kind](built.value, job);
    return { ok: true, file: stemOf(job.name) + ends, mime, data };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

/** What the rail bands dialog shows before anything is made. */
export interface LookJob {
  readonly kind: 'bands-look';
  readonly board: CurvesBoard;
  readonly name: string;
  readonly units: LengthUnitKey;
  readonly bands: BandsAsk;
  /** The side to show, of a board whose sides differ. */
  readonly side: 'Left' | 'Right';
}
export type LookResult =
  | ({
      readonly ok: true;
      /** The sides differ: there is a side to choose. */
      readonly sides: boolean;
    } & Pick<BandsLook, 'widest'>)
  | { readonly ok: false; readonly message: string };

export function lookAtBands({ board, name, units, bands, side }: LookJob): LookResult {
  try {
    const built = build(board);
    if (!built.ok) return { ok: false, message: built.message };
    const sides = !!built.value.parts.right;
    const { widest } = bandsOf(built.value, name, units, bands, sides ? side : undefined);
    return { ok: true, sides, widest };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
