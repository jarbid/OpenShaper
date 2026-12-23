// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Fine tune: the exact numbers of a design step, under its pick list. Shut until a shaper opens it, and one choice for every
 * step, so whoever works with the numbers finds them open wherever they go. It opens by itself for what was just chosen on
 * the board or the drawing (`reveal`), which is something to edit in here; that is not remembered.
 */
import { Disclosure } from '@openshaper/ui';
import { useState, type ReactNode } from 'react';
import { readStored, writeStored } from '../persisted';

export const FINE_TUNE_KEY = 'bs.fineTune';

export function FineTune({
  reveal = null,
  whileShut = null,
  children,
}: {
  /** What is chosen on the board, by any name of its own, or null: when it changes to something, the section opens. */
  reveal?: string | number | null;
  /** What stands above it while it is shut: the one thing in it that is wanted now. Open, it is in there and not twice. */
  whileShut?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState<boolean>(
    () => reveal !== null || readStored(FINE_TUNE_KEY, false, (v) => v === true),
  );
  const [revealed, setRevealed] = useState(reveal);
  if (reveal !== revealed) {
    setRevealed(reveal);
    if (reveal !== null) setOpen(true);
  }
  return (
    <>
      {open ? null : whileShut}
      <Disclosure
        title="Fine tune"
        headingLevel={3}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          writeStored(FINE_TUNE_KEY, next);
        }}
      >
        {children}
      </Disclosure>
    </>
  );
}
