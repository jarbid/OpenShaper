// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Share video — a 12-second rolling-board reel of the current design, as an MP4 for
 * Instagram Reels and friends. The sibling of ShareDialog: the board name edits write back
 * through the same `setMeta` (to `model`, the field that names a board), so there is one
 * source of truth and the name stays on the board afterwards.
 *
 * The only choices are the name, the fin setup and the fin colour — fins are the one part of
 * a board a person routinely wants to dress differently from how they drew it.
 */
import {
  defaultFinConfig,
  FIN_SETUP_LABELS,
  FIN_SETUPS,
  type BezierBoard,
} from '@openshaper/kernel';
import type { BoardSpecs } from '@openshaper/store';
import { Select } from '@openshaper/ui';
import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { captureError, track } from './analytics';
import { markExport } from './session-metrics';
import type { BoardMeta } from './file-io';
import { exportReel, renderReelStill } from './share-video/export-reel';
import { reelSpecRows } from './share-video/reel-content';
import { ShareVideoPanel } from './share-video/ShareVideoPanel';

export interface ShareVideoDialogProps {
  board: BezierBoard;
  specs: BoardSpecs;
  meta: BoardMeta;
  /** The same setter the sidebar's Board info panel and ShareDialog use. */
  setMeta: Dispatch<SetStateAction<BoardMeta>>;
  /** The editor's fin colour, the starting point for the colour prompt. */
  finColor: string;
  /** The finished file was saved or handed to the share sheet. */
  onDone: () => void;
  onClose: () => void;
}

export function ShareVideoDialog({
  board,
  specs,
  meta,
  setMeta,
  finColor: editorFinColor,
  onDone,
  onClose,
}: ShareVideoDialogProps) {
  const [finSetup, setFinSetup] = useState(board.fins.setup);
  const [finColor, setFinColor] = useState(editorFinColor);

  // The board the video shows: the design itself, with the chosen fin setup in the design's
  // own fin system. Fins sit on the surface, they do not change it.
  const reelBoard = useMemo(
    () =>
      finSetup === board.fins.setup
        ? board
        : { ...board, fins: defaultFinConfig(finSetup, board.fins.system) },
    [board, finSetup],
  );

  const name = meta.model?.trim() ?? '';
  const rows = useMemo(() => reelSpecRows(specs, finSetup), [specs, finSetup]);

  const still = useCallback(() => renderReelStill(reelBoard, finColor), [reelBoard, finColor]);

  return (
    <ShareVideoPanel
      name={name}
      nameInput={{
        value: meta.model ?? '',
        placeholder: '—',
        onChange: (e) => {
          const model = e.target.value;
          setMeta((m) => ({ ...m, model }));
        },
      }}
      rows={rows}
      finColor={finColor}
      onFinColor={setFinColor}
      still={still}
      render={(opts) => exportReel({ ...opts, board: reelBoard, finColor })}
      // Count only — nothing from the board, its name or its dimensions (analytics.md).
      onOpened={() => track('share_video_opened')}
      // Why "opened" and "exported" can diverge: this device cannot encode at all.
      onUnsupported={() => track('share_video_unsupported')}
      onExported={() => {
        markExport();
        // Fixed-vocabulary choices only: never the name, the board or its dimensions.
        track('share_video_exported', {
          fin_setup: finSetup,
          fins_changed: finSetup !== board.fins.setup,
          fin_color_changed: finColor !== editorFinColor,
          named: name.length > 0,
        });
      }}
      onCancelled={() => track('share_video_cancelled')}
      onFailed={(e) => {
        track('share_video_failed');
        captureError('share_video_export', e);
      }}
      onDone={onDone}
      onClose={onClose}
    >
      <label className="block space-y-1">
        <span className="text-muted-foreground">Fins</span>
        <Select
          aria-label="Fin setup"
          className="w-full min-w-0 max-w-full"
          value={finSetup}
          onChange={(e) => setFinSetup(e.target.value as typeof finSetup)}
        >
          {FIN_SETUPS.map((s) => (
            <option key={s} value={s}>
              {FIN_SETUP_LABELS[s]}
              {s === board.fins.setup ? ' (your design)' : ''}
            </option>
          ))}
        </Select>
      </label>
    </ShareVideoPanel>
  );
}
