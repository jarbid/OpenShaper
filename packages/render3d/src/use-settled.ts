// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState } from 'react';

/**
 * `value`, but only once it has stopped changing for `ms`. Lets one-shot, GPU-heavy
 * work (the baked contact shadow) wait out a control-point drag instead of redoing
 * itself on every move. The first value passes straight through.
 */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (Object.is(settled, value)) return;
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms, settled]);
  return settled;
}
