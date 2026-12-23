// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the main area says while the open board is read and the engine makes it its own. That is half a second, or on a first
 * visit over a slow line as long as the engine's code takes to arrive, so after a while it says what the wait is for.
 */
import { useEffect, useState } from 'react';

/** How long the wait is before it is explained, ms. */
export const EXPLAIN_AFTER = 2000;

export function OpeningBoard() {
  const [long, setLong] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLong(true), EXPLAIN_AFTER);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div
      role="status"
      className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center text-sm text-muted-foreground"
    >
      <p>Opening the board…</p>
      {long ? <p className="text-xs">A first visit also downloads the shaping engine.</p> : null}
    </div>
  );
}
