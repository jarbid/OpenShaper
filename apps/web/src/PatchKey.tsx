// SPDX-License-Identifier: GPL-3.0-or-later
import type { RailZones } from '@openshaper/render3d/patches';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { patchKeyEntries } from './patch-text';
import { readStored, writeStored } from './persisted';
import { useIsPhone, useIsShortViewport } from './useMediaQuery';

/** Where the key remembers whether it is open. */
export const PATCH_KEY_STORAGE = 'bs.patchKey';

const LIST_ID = 'patch-key-list';

/** What the person chose, or null while they have not (nothing stored, or something that is not a choice). */
const chosenOpen = (): boolean | null =>
  readStored<boolean | null>(PATCH_KEY_STORAGE, null, (v) => (typeof v === 'boolean' ? v : null));

/**
 * The key to the Patches look: a swatch and a name for each part of the board, along the bottom
 * edge of the 3D pane where it leaves the board clear. Its right end stops short of the view cube
 * and its flip button (the pane's own controls sit in that corner), it wraps onto more lines in a
 * narrow pane, and one click folds it to a single button; whether it is open is remembered.
 * Until the person has chosen, it is open, and folded on a short screen (`useIsShortViewport`): there
 * it would cover the board (two lines of it hide half of a 142px-high view). A screen that turns short,
 * or stops being short, takes it along, so a phone turned sideways does not keep it open. Where the pane
 * `shares` the screen with a drawing it is that small on every phone, so there it starts folded on them all.
 *
 * The box takes the pointer only where it is drawn, so orbiting or tapping the board past it
 * still reaches the canvas. It is memoised on `zones` (the view's own, stable between edits), so a
 * drag does not render it.
 */
export const PatchKey = memo(function PatchKey({
  zones,
  shares = false,
}: {
  zones: RailZones;
  shares?: boolean;
}) {
  const [short, phone] = [useIsShortViewport(), useIsPhone()];
  const small = shares ? phone : short;
  const [open, setOpen] = useState(() => chosenOpen() ?? !small);
  // Synced during render, as the sheet is when the screen turns short, so the turned screen never paints
  // with the key as it was. A choice the person made stands.
  const [wasSmall, setWasSmall] = useState(small);
  if (small !== wasSmall) {
    setWasSmall(small);
    if (chosenOpen() === null) setOpen(!small);
  }
  const entries = useMemo(() => patchKeyEntries(zones), [zones]);
  const toggle = () => {
    setOpen(!open);
    writeStored(PATCH_KEY_STORAGE, !open);
  };
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div
      data-testid="patch-key"
      className="pointer-events-none absolute bottom-2 left-2 right-28 z-[2] flex text-xs"
    >
      <div className="pointer-events-auto flex max-w-full items-start gap-2 rounded-md border border-border bg-card/90 px-2 py-1 text-card-foreground shadow-lg">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={LIST_ID}
          aria-label={open ? 'Hide the key to the patches' : 'Show the key to the patches'}
          onClick={toggle}
          // under a finger it is 44px and reaches past the key's edge, which stays as small as it is
          className="flex shrink-0 items-center gap-0.5 rounded-sm text-muted-foreground hover:text-foreground pointer-coarse:-my-3.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        >
          <Chevron aria-hidden className="size-3.5" />
          Key
        </button>
        {open && (
          <ul id={LIST_ID} className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5">
            {entries.map((entry) => (
              <li key={entry.id} className="flex items-center gap-1.5 whitespace-nowrap">
                <span
                  aria-hidden="true"
                  className="inline-block size-3 shrink-0 rounded-sm border border-foreground/25"
                  style={{ backgroundColor: entry.color }}
                />
                {entry.label}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
});
