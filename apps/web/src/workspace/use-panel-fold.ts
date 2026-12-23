// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Whether the workspace's right column, the step's tools and the specs, is folded away. Remembered under a key of its own:
 * the tabbed layout's sidebar folds too, and a sidebar that was folded there is nobody asking for a workspace with no tools.
 */
import { useCallback, useState } from 'react';
import { readStored, writeStored } from '../persisted';

export const PANEL_FOLDED_KEY = 'bs.panelFolded';

export function usePanelFold(): readonly [folded: boolean, fold: (folded: boolean) => void] {
  const [folded, setFolded] = useState<boolean>(() =>
    readStored(PANEL_FOLDED_KEY, false, (v) => v === true),
  );
  const fold = useCallback((next: boolean) => {
    setFolded(next);
    writeStored(PANEL_FOLDED_KEY, next);
  }, []);
  return [folded, fold];
}
