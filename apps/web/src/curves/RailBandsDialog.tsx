// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail bands' dialog (docs/design/curves-exports.md): the widest section with its flats as they would be printed,
 * and under Fine tune how they are set out. The engine is in the export worker; this only draws what it says.
 */
import type { BandsAsk, HandMarks } from '@openshaper/board2/clean';
import type { CurvesBoard } from '@openshaper/board2/core';
import type { SheetBandPlace, SheetFlat, SheetPaper } from '@openshaper/export/sheets';
import { Button, Panel, PanelBody, PanelHeader, PanelTitle, Select } from '@openshaper/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FineTune } from '../components/fine-tune';
import { Modal } from '../components/modal';
import { NumField, type EditGroup } from '../components/num-field';
import { localizeLengths, type LengthUnit } from '../lengths';
import type { LookJob, LookResult } from '../workers/nurbs-curves-export';
import { Length, Named, Share } from './panel-parts';

/** What has been chosen, kept while the screen is open. */
export interface BandsChoice {
  readonly bands: number;
  readonly by: 'least' | 'ladder' | 'hand';
  readonly tuck: number;
  /** cm; 0 for the usual places. */
  readonly every: number;
  /** cm; null for the usual, which goes with the units. */
  readonly ends: number | null;
  readonly marks: HandMarks | null;
}

export const FIRST_CHOICE: BandsChoice = {
  bands: 3,
  by: 'least',
  tuck: 30,
  every: 0,
  ends: null,
  marks: null,
};

const BANDS_AT_MOST = 6;
const COLOURS = ['#4f7cff', '#2fae62', '#e05252', '#e08a1e', '#9b6bd1', '#1fa6b3'];
const TUCK_COLOUR = '#d0429c';
const colourOf = (band: number): string => (band === 0 ? TUCK_COLOUR : COLOURS[band - 1]!);
const nameOf = (band: number): string => (band === 0 ? 'Tuck' : `Band ${band}`);

/** A field of the dialog changes no board, so there is no edit to make one of. */
const NO_EDIT: EditGroup = { begin: () => {}, end: () => {} };

const inInches = (units: LengthUnit): boolean => units.key === 'in' || units.key === 'ftin';
const usualEnds = (units: LengthUnit): number => (inInches(units) ? 12 * 2.54 : 30);

export function askOf(choice: BandsChoice, units: LengthUnit): BandsAsk {
  const { bands, by, tuck, every, ends, marks } = choice;
  return {
    bands,
    by: by === 'hand' ? marks! : by,
    tuck,
    ends: ends ?? usualEnds(units),
    ...(every > 0 && { every }),
  };
}

/** Marks to start from by hand: those on screen; more bands than it has start half way on to the stringer. */
function marksFrom(place: SheetBandPlace | null, bands: number, marks: HandMarks | null) {
  const flats = place?.flats.filter((f) => f.band > 0) ?? [];
  const tuck = place?.flats.find((f) => f.band === 0);
  const deck = [...(marks?.deck ?? flats.map((f) => f.in))];
  while (deck.length < bands) deck.push(((deck[deck.length - 1] ?? 0) + (place?.side ?? 0)) / 2);
  if (marks) return { ...marks, deck };
  const first = flats[0];
  return {
    rail: first?.up && place ? first.up / (place.top - place.bottom) : 0.6,
    deck,
    tuckUp: tuck?.up ?? 0,
    tuckIn: tuck?.in ?? 0,
  };
}

/** The latest of what is asked, from one worker for as long as the dialog is open; null until the first answer. */
function useLook(job: LookJob | null): LookResult | null {
  const [look, setLook] = useState<LookResult | null>(null);
  const send = useRef<(job: LookJob) => void>(() => {});
  useEffect(() => {
    let open = true;
    if (typeof Worker === 'undefined') {
      send.current = (asked) =>
        void import('../workers/nurbs-curves-export').then(
          (m) => open && setLook(m.lookAtBands(asked)),
        );
      return () => void (open = false);
    }
    const worker = new Worker(
      new URL('../workers/nurbs-curves-export-worker.ts', import.meta.url),
      {
        type: 'module',
      },
    );
    // one at work at a time: of what is asked meanwhile only the last matters
    let busy = false;
    let waiting: LookJob | null = null;
    send.current = (asked) => {
      if (busy) waiting = asked;
      else {
        busy = true;
        worker.postMessage(asked);
      }
    };
    worker.onmessage = (e: MessageEvent<LookResult>) => {
      busy = false;
      setLook(e.data);
      const next = waiting;
      waiting = null;
      if (next) send.current(next);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      setLook({ ok: false, message: e.message || 'The exporter did not load.' });
    };
    return () => worker.terminate();
  }, []);
  useEffect(() => {
    if (job) send.current(job);
  }, [job]);
  return look;
}

export function RailBandsDialog({
  board,
  name,
  units,
  choice,
  paper,
  onChoice,
  onClose,
  onMake,
}: {
  board: CurvesBoard;
  name: string;
  units: LengthUnit;
  choice: BandsChoice;
  /** The paper the units speak of. */
  paper: SheetPaper;
  onChoice: (choice: BandsChoice) => void;
  onClose: () => void;
  onMake: (made: { paper: SheetPaper; bands: BandsAsk }) => void;
}) {
  const [sheets, setSheets] = useState(paper);
  const [side, setSide] = useState<LookJob['side']>('Left');
  const ask = useMemo(() => askOf(choice, units), [choice, units]);
  const job = useMemo<LookJob>(
    () => ({ kind: 'bands-look', board, name, units: units.key, bands: ask, side }),
    [board, name, units, ask, side],
  );
  const look = useLook(job);
  // the last good picture stays while something asked for is refused
  const [shown, setShown] = useState<SheetBandPlace | null>(null);
  if (look?.ok && look.widest !== shown) setShown(look.widest);
  // stays while a choice is refused, so that the other side can still be looked at
  const [sides, setSides] = useState(false);
  if (look?.ok && look.sides !== sides) setSides(look.sides);

  const set = (more: Partial<BandsChoice>) => onChoice({ ...choice, ...more });
  const setMarks = (more: Partial<HandMarks>) => set({ marks: { ...choice.marks!, ...more } });
  const distances = inInches(units)
    ? [
        [12 * 2.54, '12 in'],
        [6 * 2.54, '6 in'],
      ]
    : [
        [30, '30 cm'],
        [15, '15 cm'],
      ];
  return (
    // keys stay in the dialog, wherever the focus is in it: the screen behind nudges points with them
    <div onKeyDown={(e) => e.key !== 'Escape' && e.key !== 'Tab' && e.stopPropagation()}>
      <Modal
        name="curves-rail-bands"
        label="Rail bands"
        onClose={onClose}
        className="grid place-items-center p-4"
      >
        <Panel
          className="flex max-h-full w-full max-w-lg flex-col overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          <PanelHeader>
            <PanelTitle>Rail bands</PanelTitle>
          </PanelHeader>
          <PanelBody className="flex flex-col gap-3 text-sm">
            <p className="text-muted-foreground">
              The flats to plane into the squared blank before the rail is blended round: a table,
              and each place’s cross-section at full size.
            </p>
            {sides && (
              <label className="flex items-center justify-between gap-3">
                Side shown
                <Select value={side} onChange={(e) => setSide(e.target.value as LookJob['side'])}>
                  <option value="Left">Left</option>
                  <option value="Right">Right</option>
                </Select>
              </label>
            )}
            {shown ? <Picture place={shown} /> : <p role="status">Laying the flats…</p>}
            {sides && (
              <p className="text-muted-foreground">
                The two sides differ: the paper has the Left side first, then the Right.
              </p>
            )}
            {look && !look.ok && (
              <p role="alert" className="text-destructive">
                {localizeLengths(look.message, units)}
              </p>
            )}
            <label className="flex items-center justify-between gap-3">
              Paper
              <Select value={sheets} onChange={(e) => setSheets(e.target.value as SheetPaper)}>
                <option value="a4">A4 sheets</option>
                <option value="letter">US Letter sheets</option>
              </Select>
            </label>
            <FineTune>
              <div className="flex flex-col gap-2">
                <label className="flex items-center justify-between gap-3">
                  Bands on the deck side
                  <Select
                    value={choice.bands}
                    onChange={(e) => {
                      const bands = Number(e.target.value);
                      set({
                        bands,
                        ...(choice.marks && { marks: marksFrom(shown, bands, choice.marks) }),
                      });
                    }}
                  >
                    {Array.from({ length: BANDS_AT_MOST }, (_, i) => (
                      <option key={i} value={i + 1}>
                        {i + 1}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="flex items-center justify-between gap-3">
                  Angles
                  <Select
                    value={choice.by}
                    onChange={(e) => {
                      const by = e.target.value as BandsChoice['by'];
                      set({
                        by,
                        ...(by === 'hand' && {
                          marks: marksFrom(shown, choice.bands, choice.marks),
                        }),
                      });
                    }}
                  >
                    <option value="least">Least foam to blend</option>
                    <option value="ladder">45°, then halved each time</option>
                    <option value="hand" disabled={!shown}>
                      My own marks
                    </option>
                  </Select>
                </label>
                {choice.by === 'hand' ? (
                  <>
                    <p className="text-xs text-muted-foreground">
                      At the widest place; elsewhere they go with the thickness.
                    </p>
                    <Share
                      name="Mark on the rail, % of the thickness"
                      value={choice.marks!.rail}
                      edit={NO_EDIT}
                      onSet={(rail) => setMarks({ rail })}
                    />
                    {choice.marks!.deck.slice(0, choice.bands).map((mark, i) => (
                      <Length
                        key={i}
                        name={`Band ${i + 1}, in on the deck`}
                        value={mark}
                        units={units}
                        edit={NO_EDIT}
                        onSet={(cm) =>
                          setMarks({ deck: choice.marks!.deck.map((v, k) => (k === i ? cm : v)) })
                        }
                      />
                    ))}
                    <Length
                      name="Tuck, up the rail"
                      value={choice.marks!.tuckUp}
                      units={units}
                      edit={NO_EDIT}
                      onSet={(tuckUp) => setMarks({ tuckUp })}
                    />
                    <Length
                      name="Tuck, in on the bottom"
                      value={choice.marks!.tuckIn}
                      units={units}
                      edit={NO_EDIT}
                      onSet={(tuckIn) => setMarks({ tuckIn })}
                    />
                  </>
                ) : (
                  <Named name="Tuck angle, degrees">
                    <NumField
                      label="Tuck angle, degrees"
                      shown={String(choice.tuck)}
                      parse={(t) => Number(t.replace(',', '.').replace('°', '')) || null}
                      edit={NO_EDIT}
                      onCommit={(tuck) => set({ tuck })}
                    />
                  </Named>
                )}
                <label className="flex items-center justify-between gap-3">
                  Places
                  <Select
                    value={choice.every}
                    onChange={(e) => set({ every: Number(e.target.value) })}
                  >
                    <option value={0}>The usual ones</option>
                    {distances.map(([cm, words]) => (
                      <option key={words} value={cm}>
                        Every {words}
                      </option>
                    ))}
                  </Select>
                </label>
                <Length
                  name="Leave each end"
                  value={ask.ends}
                  units={units}
                  edit={NO_EDIT}
                  onSet={(ends) => set({ ends: Math.max(0, ends) })}
                />
              </div>
            </FineTune>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={!look?.ok}
                onClick={() => onMake({ paper: sheets, bands: ask })}
              >
                Make the PDF
              </Button>
            </div>
          </PanelBody>
        </Panel>
      </Modal>
    </div>
  );
}

/** The rail end of a section with its flats, the rail to the right; the words for each under it. */
function Picture({ place }: { place: SheetBandPlace }) {
  const { side, top, bottom, line, flats, title, notes } = place;
  const from = Math.max(0, side - Math.max(0, ...flats.map((f) => f.in)) - 2);
  const [wide, high] = [side - from + 1, top - bottom + 2];
  const points = (list: readonly number[]): string =>
    list.flatMap((v, i) => (i % 2 ? [] : [`${v},${-list[i + 1]!}`])).join(' ');
  const path = ({ from: a, to: b }: SheetFlat): string => points([...a, ...b]);
  return (
    <figure className="flex flex-col gap-1">
      <svg
        viewBox={`${from} ${-top - 1} ${wide} ${high}`}
        role="img"
        aria-label="The widest section with its flats"
        data-testid="rail-bands-picture"
        className="max-h-56 w-full overflow-hidden rounded-md border border-border"
        fill="none"
      >
        <polyline
          points={points([from, top, side, top, side, bottom, from, bottom])}
          stroke="currentColor"
          strokeOpacity={0.4}
          strokeDasharray="4 3"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points={points(line)}
          stroke="currentColor"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
        {flats.map((flat) => (
          <polyline
            key={flat.band}
            points={path(flat)}
            stroke={colourOf(flat.band)}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <figcaption className="flex flex-col text-xs tabular-nums">
        <span className="text-muted-foreground">{title.join(', ')}</span>
        {flats.map((flat) => (
          <span key={flat.band} style={{ color: colourOf(flat.band) }}>
            {nameOf(flat.band)}: {flat.angle}, {flat.marks.join(', ')}
          </span>
        ))}
        {notes.map((note) => (
          <span key={note}>{note}</span>
        ))}
      </figcaption>
    </figure>
  );
}
