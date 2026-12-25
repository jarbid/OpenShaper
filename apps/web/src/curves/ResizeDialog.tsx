// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * File ▸ Resize: the length, width and thickness of the board, each by itself or all in proportion, with the litres it
 * gives before it is applied. A worker of its own builds and measures the size asked for; the board on screen is not
 * touched until Apply, which is one step to undo.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import { RESIZE_RANGE, resizeBoard, type CurvesStore, type Resize } from '@openshaper/store/curves';
import { Button, Panel, PanelBody, PanelHeader, PanelTitle } from '@openshaper/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../components/modal';
import { NumField } from '../components/num-field';
import { fmtLen, fmtVol, localizeLengths, NO_VALUE, parseLen, type LengthUnit } from '../lengths';
import { createCurvesDrawer, spawnCurvesWorker, type CurvesDrawer } from './drawer';
import { READER } from './engine';

const SIZES = [
  ['length', 'Length'],
  ['width', 'Width'],
  ['thickness', 'Thickness'],
] as const;
const AS_IT_IS: Resize = { length: 1, width: 1, thickness: 1 };
/** A field commits as it is left: there is no run of edits to make one of. */
const NO_GROUP = { begin: () => {}, end: () => {} };

interface Measured {
  readonly length: number;
  readonly width: number;
  readonly thickness: number;
  /** cm³. */
  readonly volume: number;
}

/** What a board measures, or why it cannot be; null until its worker has answered. */
function useMeasured(
  board: CurvesBoard,
): { board: CurvesBoard; measured: Measured | null; refused: string | null } | null {
  const [answer, setAnswer] = useState<ReturnType<typeof useMeasured>>(null);
  const drawer = useRef<CurvesDrawer | null>(null);
  useEffect(() => {
    const own = createCurvesDrawer(
      spawnCurvesWorker,
      ({ step, shape, volume, refused }) =>
        setAnswer({
          board: step.board,
          measured: shape && volume !== null ? { ...shape, volume } : null,
          refused,
        }),
      (message) => setAnswer((was) => was && { ...was, measured: null, refused: message }),
    );
    drawer.current = own;
    return () => {
      drawer.current = null;
      own.close();
    };
  }, []);
  useEffect(() => drawer.current?.draw({ board, done: true }), [board]);
  return answer?.board === board ? answer : null;
}

export function ResizeDialog({
  store,
  units,
  onClose,
}: {
  store: CurvesStore;
  units: LengthUnit;
  onClose: () => void;
}) {
  const [board] = useState(() => store.getState().board);
  const [by, setBy] = useState(AS_IT_IS);
  const [alike, setAlike] = useState(false);
  const sized = useMemo(() => resizeBoard(board, by, READER), [board, by]);
  // the first answer is of the board as it is
  const [was, setWas] = useState<Measured | null>(null);

  const outside = was
    ? SIZES.find(([key]) => {
        const to = was[key] * by[key];
        const { min, max } = RESIZE_RANGE[key];
        return by[key] !== 1 && (to < min || to > max);
      })
    : undefined;
  // a size out of range is not built: a mistyped one can be enormous
  const answer = useMeasured(outside ? board : sized);
  if (!was && sized === board && answer?.measured) setWas(answer.measured);
  const why = outside
    ? `The ${outside[0]} can be ${fmtLen(RESIZE_RANGE[outside[0]].min, units)} to ${fmtLen(RESIZE_RANGE[outside[0]].max, units)}.`
    : answer?.refused && localizeLengths(answer.refused, units);

  return (
    // keys stay in the dialog, wherever the focus is in it: the screen behind nudges points with them
    <div onKeyDown={(e) => e.key !== 'Escape' && e.key !== 'Tab' && e.stopPropagation()}>
      <Modal
        name="curves-resize"
        label="Resize"
        onClose={onClose}
        className="grid place-items-center p-4"
      >
        <Panel className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
          <PanelHeader>
            <PanelTitle>Resize</PanelTitle>
          </PanelHeader>
          <PanelBody className="flex flex-col gap-3 text-sm">
            {SIZES.map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-3">
                {label}
                <NumField
                  label={label}
                  className="[&_input]:w-24"
                  shown={was ? fmtLen(was[key] * by[key], units) : NO_VALUE}
                  parse={(text) => {
                    const cm = parseLen(text, units);
                    return was && cm !== null && cm > 0 ? cm : null;
                  }}
                  onCommit={(cm) => {
                    const factor = cm / was![key];
                    setBy(
                      alike
                        ? { length: factor, width: factor, thickness: factor }
                        : { ...by, [key]: factor },
                    );
                  }}
                  edit={NO_GROUP}
                />
              </div>
            ))}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={alike} onChange={(e) => setAlike(e.target.checked)} />
              Keep the proportions
            </label>
            <p className="flex justify-between gap-3" data-testid="resize-volume">
              Volume
              <span className="tabular-nums">
                {was ? fmtVol(was.volume) : NO_VALUE}
                {sized !== board &&
                  !outside &&
                  ` → ${answer?.measured ? fmtVol(answer.measured.volume) : '…'}`}
              </span>
            </p>
            {why && (
              <p role="alert" className="text-destructive">
                {why}
              </p>
            )}
            <p className="text-muted-foreground">
              Fins keep their own size. Undo brings the board back.
            </p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                size="sm"
                // only once the litres are shown: a field left by clicking here is measured first
                disabled={sized === board || Boolean(why) || !answer?.measured}
                onClick={() => {
                  store.getState().resize(by);
                  onClose();
                }}
              >
                Apply
              </Button>
            </div>
          </PanelBody>
        </Panel>
      </Modal>
    </div>
  );
}
