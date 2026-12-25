// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The 1:1 button of a drawing, and matching the screen to it once. A browser does not know how big its pixels are: the
 * person holds a bank card to a box on the screen until the two are one size. What is kept, in this browser, is the
 * screen's own pixels in a cm, so that the browser's zoom does not spoil the match.
 */
import { CSS_PX_PER_CM } from '@openshaper/render2d/viewport';
import { Button, Panel, PanelBody, PanelHeader, PanelTitle } from '@openshaper/ui';
import { useState } from 'react';
import { Modal } from '../components/modal';
import { readStored, writeStored } from '../persisted';

export const SCREEN_KEY = 'bs.screenPxPerCm';
/** A bank card, cm (ISO/IEC 7810, ID-1). */
const CARD = { width: 8.56, height: 5.398 } as const;
/** The least and most a match may say, in the page's pixels: from a large television to a very fine phone. */
const RANGE = { min: 15, max: 100 } as const;
const STEP = 0.1;

/** The screen's own pixels in a cm, or null: it was never matched. */
const matched = (): number | null =>
  readStored<number | null>(SCREEN_KEY, null, (v) =>
    typeof v === 'number' && v > 0 && Number.isFinite(v) ? v : null,
  );

export function LifeSize({
  atLife,
  onShow,
}: {
  /** The drawing is at life size now. */
  atLife: boolean;
  /** Shows the drawing with this many of the page's pixels in a cm of the board. */
  onShow: (pxPerCm: number) => void;
}) {
  const [asking, setAsking] = useState<number | null>(null);
  const now = (): number => {
    const own = matched();
    return own === null ? CSS_PX_PER_CM : own / (window.devicePixelRatio || 1);
  };
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        aria-pressed={atLife}
        title="Life size"
        onClick={() => {
          onShow(now());
          if (matched() === null) setAsking(now());
        }}
      >
        1:1
      </Button>
      {atLife && (
        // under the row, clear of what the drawing says at its top
        <Button
          size="sm"
          variant="secondary"
          className="absolute right-0 top-10"
          onClick={() => setAsking(now())}
        >
          Match screen
        </Button>
      )}
      {asking !== null && (
        // keys stay in the dialog: the screen behind nudges points with them
        <div onKeyDown={(e) => e.key !== 'Escape' && e.key !== 'Tab' && e.stopPropagation()}>
          <Modal
            name="curves-screen"
            label="Match your screen"
            onClose={() => setAsking(null)}
            className="grid place-items-center p-4"
          >
            <Panel
              className="w-fit min-w-80 max-w-full overflow-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <PanelHeader>
                <PanelTitle>Match your screen</PanelTitle>
              </PanelHeader>
              <PanelBody className="flex flex-col items-start gap-3 text-sm">
                <p className="max-w-sm text-muted-foreground">
                  Hold a bank card against the box, and make the box as big as the card. Until then
                  life size is only near.
                </p>
                <div
                  data-testid="screen-card"
                  className="shrink-0 rounded-lg border-2 border-primary"
                  style={{ width: CARD.width * asking, height: CARD.height * asking }}
                />
                <input
                  type="range"
                  aria-label="Size of the box"
                  className="w-full"
                  min={RANGE.min}
                  max={RANGE.max}
                  step={STEP}
                  value={asking}
                  onChange={(e) => setAsking(Number(e.target.value))}
                />
                <div className="flex w-full justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      writeStored(SCREEN_KEY, asking * (window.devicePixelRatio || 1));
                      onShow(asking);
                      setAsking(null);
                    }}
                  >
                    It matches
                  </Button>
                </div>
              </PanelBody>
            </Panel>
          </Modal>
        </div>
      )}
    </>
  );
}
