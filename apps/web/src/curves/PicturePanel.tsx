// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The picture to trace over, in the panel of its step: choosing it, showing it and taking it away, and in Fine tune how
 * it shows and placing it by two places a known way apart.
 */
import { Button } from '@openshaper/ui';
import { useRef, useState } from 'react';
import { useStore } from 'zustand';
import { NumField, type EditGroup } from '../components/num-field';
import type { LengthUnit } from '../lengths';
import { Length, Named } from './panel-parts';
import type { PictureView } from './picture-placing';
import type { Pictures } from './picture-store';

const WHERE: Readonly<Record<PictureView, string>> = {
  outline: 'under the outline',
  side: 'under the side view',
};
/** These numbers are of the picture, not of the board: undoing them is not the board's history. */
const NO_UNDO: EditGroup = { begin: () => {}, end: () => {} };
/** The most the small turn goes, degrees. */
const MOST_TURN = 15;
const check = 'flex items-center gap-2 text-sm pointer-coarse:min-h-11';

export function PicturePanel({ view, pictures }: { view: PictureView; pictures: Pictures }) {
  const picture = useStore(pictures, (s) => s.pictures[view]);
  const input = useRef<HTMLInputElement>(null);
  const { placeAgain, change, takeAway, choose } = pictures.getState();
  return (
    <section aria-label="Picture to trace" className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">Picture to trace</h3>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="picture-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void choose(view, file);
        }}
      />
      <Button size="sm" variant="secondary" onClick={() => input.current?.click()}>
        {picture ? 'Another picture' : 'Choose a picture'}
      </Button>
      {picture ? (
        <>
          <label className={check}>
            <input
              type="checkbox"
              checked={picture.shown}
              onChange={(e) => change(view, { shown: e.target.checked })}
              className="accent-[var(--primary)]"
            />
            Show it
          </label>
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => placeAgain(view)}>
              Place again
            </Button>
            <Button size="sm" variant="ghost" onClick={() => takeAway(view)}>
              Take away
            </Button>
          </div>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          A photo of a board to draw over, {WHERE[view]}. It stays in this browser.
        </p>
      )}
    </section>
  );
}

/** The picture's part of Fine tune; nothing without a picture. */
export function PictureFine({
  view,
  pictures,
  units,
}: {
  view: PictureView;
  pictures: Pictures;
  units: LengthUnit;
}) {
  const picture = useStore(pictures, (s) => s.pictures[view]);
  const placing = useStore(pictures, (s) => s.placing?.view === view);
  const [from, setFrom] = useState(0);
  const [distance, setDistance] = useState(100);
  if (!picture && !placing) return null;
  const { change, placeAgain } = pictures.getState();
  const turnTo = (turn: number) =>
    change(view, { turn: Math.max(-MOST_TURN, Math.min(MOST_TURN, turn)) });
  return (
    <section
      aria-label="Picture, fine tune"
      className="flex flex-col gap-2 border-t border-border pt-2"
    >
      {picture && (
        <>
          <label className="flex items-center justify-between gap-2 text-sm">
            <span>How strong it shows</span>
            <input
              type="range"
              min={10}
              max={100}
              value={Math.round(100 * picture.strength)}
              onChange={(e) => change(view, { strength: Number(e.target.value) / 100 }, false)}
              onPointerUp={() => change(view, {})}
              onBlur={() => change(view, {})}
              className="w-28 accent-[var(--primary)]"
            />
          </label>
          <label className={check}>
            <input
              type="checkbox"
              checked={picture.mirrored}
              onChange={(e) => change(view, { mirrored: e.target.checked })}
              className="accent-[var(--primary)]"
            />
            Mirrored
          </label>
          <Named name="Turned">
            <NumField
              label="Turned"
              shown={picture.turn.toFixed(1)}
              parse={(t) => {
                const n = Number(t.replace(',', '.').replace('°', ''));
                return t.trim() !== '' && Number.isFinite(n) ? n : null;
              }}
              suffix="°"
              edit={NO_UNDO}
              onCommit={turnTo}
              onStep={(dir, big) => turnTo(picture.turn + dir * (big ? 2 : 0.2))}
            />
          </Named>
        </>
      )}
      <p className="text-xs text-muted-foreground">
        A photo of part of a board: place it by two places a known way apart.
      </p>
      <Length
        name="First, from the tail"
        value={from}
        units={units}
        edit={NO_UNDO}
        onSet={setFrom}
      />
      <Length
        name="Distance apart"
        value={distance}
        units={units}
        edit={NO_UNDO}
        onSet={setDistance}
      />
      <Button
        size="sm"
        variant="secondary"
        disabled={!(distance > 0)}
        onClick={() => placeAgain(view, { from, distance })}
      >
        Tap the two places
      </Button>
    </section>
  );
}
