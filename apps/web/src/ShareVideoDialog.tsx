// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Share video — a 12-second rolling-board reel of the current design, as an MP4 for
 * Instagram Reels and friends. The sibling of ShareDialog: same Modal + Panel shell, and the
 * board name edits write back through the same `setMeta` (to `model`, the field that names a
 * board), so there is one source of truth and the name stays on the board afterwards.
 *
 * The template is fixed on purpose (see `share-video/reel-content.ts`). The only choices are
 * the name, the fin setup and the fin colour — fins are the one part of a board a person
 * routinely wants to dress differently from how they drew it.
 *
 * Everything here shows board metadata, so the root carries `ph-no-capture` (analytics.ts).
 */
import {
  defaultFinConfig,
  FIN_SETUP_LABELS,
  FIN_SETUPS,
  type BezierBoard,
} from '@openshaper/kernel';
import type { BoardSpecs } from '@openshaper/store';
import { Button, Input, Panel, PanelBody, PanelHeader, PanelTitle, Select } from '@openshaper/ui';
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { captureError, track } from './analytics';
import { markExport } from './session-metrics';
import type { BoardMeta } from './file-io';
import { Modal } from './components/modal';
import {
  exportReel,
  reelEncoderSupport,
  renderReelStill,
  type ReelSupport,
} from './share-video/export-reel';
import {
  REEL,
  REEL_PREVIEW_SCALE,
  REEL_SETTLED_AT,
  reelFileName,
  reelSpecRows,
} from './share-video/reel-content';
import {
  drawReelBackground,
  drawReelText,
  loadReelFonts,
  planReelText,
} from './share-video/reel-draw';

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

type Phase =
  | { kind: 'idle' }
  | { kind: 'exporting'; stage: 'preparing' | 'rendering' | 'finishing'; fraction: number }
  | { kind: 'failed'; message: string };

/** CSS width of the preview; its backing store is `REEL_PREVIEW_SCALE` of the real frame. */
const PREVIEW_CSS_W = 216;

export function ShareVideoDialog({
  board,
  specs,
  meta,
  setMeta,
  finColor: editorFinColor,
  onDone,
  onClose,
}: ShareVideoDialogProps) {
  const [support, setSupport] = useState<ReelSupport | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [finSetup, setFinSetup] = useState(board.fins.setup);
  const [finColor, setFinColor] = useState(editorFinColor);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    // Count only — nothing from the board, its name or its dimensions (analytics.md).
    track('share_video_opened');
  }, []);

  useEffect(() => {
    let live = true;
    void reelEncoderSupport().then((s) => {
      if (!live) return;
      setSupport(s);
      // Why "opened" and "exported" can diverge: this device cannot encode at all.
      if (!s.ok) track('share_video_unsupported');
    });
    return () => {
      live = false;
    };
  }, []);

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

  // Preview: the 3D frame is rendered when the board or fin choices change; the text is
  // redrawn over it as the name is typed.
  const [still, setStill] = useState<HTMLCanvasElement | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const previewRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    void loadReelFonts().then(() => live && setFontsReady(true));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      renderReelStill(reelBoard, finColor).then(
        (c) => {
          if (!live) return;
          setStill(c);
          setPreviewError(null);
        },
        (e: unknown) => {
          if (!live) return;
          console.error('Share video preview failed', e);
          setStill(null);
          setPreviewError(e instanceof Error ? e.message : 'Could not draw the preview.');
        },
      );
    }, 150);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [reelBoard, finColor]);
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !fontsReady) return;
    // The layer is authored in real 1080×1920 units; scale the context, not the layout.
    const ctx = canvas.getContext('2d')!;
    ctx.save();
    ctx.scale(REEL_PREVIEW_SCALE, REEL_PREVIEW_SCALE);
    drawReelBackground(ctx);
    drawReelText(ctx, planReelText(ctx, name, rows), REEL_SETTLED_AT);
    ctx.restore();
    if (still) ctx.drawImage(still, 0, 0, canvas.width, canvas.height);
  }, [still, name, rows, fontsReady]);

  const exporting = phase.kind === 'exporting';
  useEffect(() => () => abortRef.current?.abort(), []);

  const start = async () => {
    const ctl = new AbortController();
    abortRef.current = ctl;
    setPhase({ kind: 'exporting', stage: 'preparing', fraction: 0 });
    try {
      const blob = await exportReel({
        board: reelBoard,
        name,
        rows,
        finColor,
        signal: ctl.signal,
        onStage: (stage) => setPhase({ kind: 'exporting', stage, fraction: 0 }),
        onProgress: (fraction) => setPhase({ kind: 'exporting', stage: 'rendering', fraction }),
      });
      const delivered = await deliver(blob, reelFileName(name));
      // A dismissed share sheet delivered nothing, so it is not an export.
      if (delivered) {
        markExport();
        // Fixed-vocabulary choices only: never the name, the board or its dimensions.
        track('share_video_exported', {
          fin_setup: finSetup,
          fins_changed: finSetup !== board.fins.setup,
          fin_color_changed: finColor !== editorFinColor,
          named: name.length > 0,
        });
      }
      onDone();
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        track('share_video_cancelled');
        setPhase({ kind: 'idle' });
      } else {
        console.error('Share video export failed', e);
        track('share_video_failed');
        captureError('share_video_export', e);
        setPhase({ kind: 'failed', message: (e as Error).message || 'Export failed.' });
      }
    }
  };

  return (
    <Modal
      name="share-video"
      label="Share video"
      onClose={exporting ? () => abortRef.current?.abort() : onClose}
      className="ph-no-capture grid place-items-center p-4"
    >
      <Panel
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <PanelHeader className="flex items-center justify-between">
          <PanelTitle>Share video</PanelTitle>
          <Button size="sm" variant="ghost" title="Close" onClick={onClose} disabled={exporting}>
            ✕
          </Button>
        </PanelHeader>

        <PanelBody className="space-y-4 text-sm">
          <div className="flex gap-4">
            <canvas
              ref={previewRef}
              width={Math.round(REEL.width * REEL_PREVIEW_SCALE)}
              height={Math.round(REEL.height * REEL_PREVIEW_SCALE)}
              style={{ width: PREVIEW_CSS_W }}
              className="h-auto shrink-0 self-start rounded border border-border bg-background"
              aria-label="Video preview"
              role="img"
            />
            <div className="min-w-0 flex-1 space-y-3">
              <label className="block space-y-1">
                <span className="text-muted-foreground">Board name</span>
                <Input
                  value={meta.model ?? ''}
                  placeholder="—"
                  aria-label="Board name"
                  disabled={exporting}
                  onChange={(e) => setMeta((m) => ({ ...m, model: e.target.value }))}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground">Fins</span>
                <Select
                  aria-label="Fin setup"
                  className="w-full min-w-0 max-w-full"
                  value={finSetup}
                  disabled={exporting}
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
              <label className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Fin colour</span>
                <input
                  type="color"
                  value={finColor}
                  disabled={exporting}
                  aria-label="Fin colour"
                  onChange={(e) => setFinColor(e.target.value)}
                  className="h-8 w-12 cursor-pointer rounded border border-border bg-transparent p-0.5"
                />
              </label>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            A 12-second, 1080×1920 reel with no sound, so you can add music in Instagram. Built here
            in your browser — nothing is uploaded.
          </p>

          {support && !support.ok && <p className="text-destructive">{support.reason}</p>}
          {previewError && (
            <p className="text-xs text-destructive">
              The preview could not be drawn on this device: {previewError}
            </p>
          )}
          {phase.kind === 'failed' && (
            <p className="text-destructive">Could not make the video: {phase.message}</p>
          )}
          {exporting && (
            <div className="space-y-1">
              <div
                role="progressbar"
                aria-label="Export progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(phase.fraction * 100)}
                className="h-2 overflow-hidden rounded bg-secondary"
              >
                <div
                  className="h-full bg-primary transition-[width]"
                  style={{ width: `${phase.fraction * 100}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {phase.stage === 'preparing' && 'Preparing the board…'}
                {phase.stage === 'rendering' && `Rendering… ${Math.round(phase.fraction * 100)}%`}
                {phase.stage === 'finishing' && 'Finishing the file…'}
              </p>
            </div>
          )}
        </PanelBody>

        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          {exporting ? (
            <Button size="sm" variant="ghost" onClick={() => abortRef.current?.abort()}>
              Cancel
            </Button>
          ) : (
            <>
              <Button size="sm" variant="ghost" onClick={onClose}>
                Close
              </Button>
              <Button size="sm" disabled={!support?.ok} onClick={() => void start()}>
                Export
              </Button>
            </>
          )}
        </div>
      </Panel>
    </Modal>
  );
}

/** Native share sheet on touch devices that can share files; a plain download otherwise.
 * Resolves false only when the share sheet was dismissed. */
async function deliver(blob: Blob, fileName: string): Promise<boolean> {
  const file = new File([blob], fileName, { type: 'video/mp4' });
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false; // they dismissed the sheet; that is an answer
      // Anything else: fall through to a download rather than lose the video.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
