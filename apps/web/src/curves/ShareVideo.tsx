// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Share video on the new screen: the dialog of `share-video/`, filming the board as the 3D view has it, with its own
 * numbers. Another fin setup is chosen in the Fins step, not here.
 */
import type { BoardSurface } from '@openshaper/render3d/looks';
import {
  createSurfaceReel,
  REEL_FIN_COLOR,
  type FinShape,
} from '@openshaper/render3d/reel-surface';
import { FIN_CHOICES, readFins, type CurvesStore } from '@openshaper/store/curves';
import { useCallback, useMemo, useState } from 'react';
import { specRows } from '../share-video/reel-template';
import { encodeReel, reelStill, type OpenReel } from '../share-video/reel-video';
import { ShareVideoPanel } from '../share-video/ShareVideoPanel';
import type { Numbers } from './BoardNumbers';
import type { Desk } from './board-desk';

/** A board that is ready to be filmed: drawn, with its volume. */
export interface FilmedBoard {
  readonly surface: BoardSurface;
  readonly fins: readonly FinShape[];
  readonly numbers: Numbers & { readonly volume: number };
}

/** The fins in words: the usual setup the board has by their count and kind, or that they are the shaper's own. */
const finWords = (board: ReturnType<CurvesStore['getState']>['board']): string => {
  const { id } = readFins(board);
  return FIN_CHOICES.find((c) => c.id === id)?.label ?? 'Own setup';
};

export default function ShareVideo({
  desk,
  board: filmed,
  canRename,
  onClose,
}: {
  desk: Desk;
  board: FilmedBoard;
  /** Not on a phone, which only looks at boards. */
  canRename: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState(() => desk.store.getState().name);
  const [finColor, setFinColor] = useState(REEL_FIN_COLOR);
  const rows = useMemo(() => {
    const { length, width, middleThickness, volume } = filmed.numbers;
    return specRows(
      { length, maxWidth: width, thickness: middleThickness, volume },
      finWords(desk.store.getState().board),
    );
  }, [desk, filmed]);
  const open = useCallback<OpenReel>(
    (frame) =>
      createSurfaceReel({ ...frame, surface: filmed.surface, fins: filmed.fins, finColor }),
    [filmed, finColor],
  );
  const still = useCallback(() => reelStill(open), [open]);
  /** The name goes on the board when the field is left, and what was not taken goes back. */
  const take = () => {
    desk.rename(name);
    setName(desk.store.getState().name);
  };

  return (
    // keys stay in the dialog: the screen behind nudges points with them
    <div onKeyDown={(e) => e.key !== 'Escape' && e.key !== 'Tab' && e.stopPropagation()}>
      <ShareVideoPanel
        name={name.trim()}
        nameInput={{
          value: name,
          readOnly: !canRename,
          onChange: (e) => setName(e.target.value),
          onBlur: take,
        }}
        rows={rows}
        finColor={finColor}
        onFinColor={setFinColor}
        still={still}
        render={(opts) => encodeReel(open, opts)}
        onDone={() => {
          if (canRename) take();
          onClose();
        }}
        onClose={() => {
          if (canRename) take();
          onClose();
        }}
      />
    </div>
  );
}
