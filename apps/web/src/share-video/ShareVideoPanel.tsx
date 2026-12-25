// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The share video dialog, for a board of either editor: the preview, the name, the fin colour and the export. The
 * template is fixed on purpose (see `reel-template.ts`).
 *
 * Everything here shows board metadata, so the root carries `ph-no-capture` (analytics.ts).
 */
import { Button, Input, Panel, PanelBody, PanelHeader, PanelTitle } from '@openshaper/ui';
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Modal } from '../components/modal';
import {
  reelFileName,
  REEL,
  REEL_PREVIEW_SCALE,
  REEL_SETTLED_AT,
  type ReelSpecRow,
} from './reel-template';
import { drawReelBackground, drawReelText, loadReelFonts, planReelText } from './reel-draw';
import { reelEncoderSupport, type EncodeReelOptions, type ReelSupport } from './reel-video';

type Phase =
  | { kind: 'idle' }
  | { kind: 'exporting'; stage: 'preparing' | 'rendering' | 'finishing'; fraction: number }
  | { kind: 'failed'; message: string };

/** CSS width of the preview; its backing store is `REEL_PREVIEW_SCALE` of the real frame. */
const PREVIEW_CSS_W = 216;

export interface ShareVideoPanelProps {
  /** The name as the frame says it. */
  name: string;
  /** The field it is typed in. */
  nameInput: InputHTMLAttributes<HTMLInputElement>;
  rows: readonly ReelSpecRow[];
  finColor: string;
  onFinColor: (color: string) => void;
  /** A frame of the board alone; a new function draws the preview again. */
  still: () => Promise<HTMLCanvasElement>;
  render: (opts: EncodeReelOptions) => Promise<Blob>;
  /** Between the name and the fin colour. */
  children?: ReactNode;
  onOpened?: () => void;
  onUnsupported?: () => void;
  onExported?: () => void;
  onCancelled?: () => void;
  onFailed?: (error: unknown) => void;
  /** The finished file was saved or handed to the share sheet, or the sheet was dismissed. */
  onDone: () => void;
  onClose: () => void;
}

export function ShareVideoPanel({
  name,
  nameInput,
  rows,
  finColor,
  onFinColor,
  still: drawStill,
  render,
  children,
  onOpened,
  onUnsupported,
  onExported,
  onCancelled,
  onFailed,
  onDone,
  onClose,
}: ShareVideoPanelProps) {
  const [support, setSupport] = useState<ReelSupport | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const abortRef = useRef<AbortController | null>(null);

  // read once: they say what was opened
  const opened = useRef({ onOpened, onUnsupported });
  useEffect(() => opened.current.onOpened?.(), []);

  useEffect(() => {
    let live = true;
    void reelEncoderSupport().then((s) => {
      if (!live) return;
      setSupport(s);
      if (!s.ok) opened.current.onUnsupported?.();
    });
    return () => {
      live = false;
    };
  }, []);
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
      drawStill().then(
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
  }, [drawStill]);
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
      const blob = await render({
        name,
        rows,
        signal: ctl.signal,
        onStage: (stage) => setPhase({ kind: 'exporting', stage, fraction: 0 }),
        onProgress: (fraction) => setPhase({ kind: 'exporting', stage: 'rendering', fraction }),
      });
      const delivered = await deliver(blob, reelFileName(name));
      // A dismissed share sheet delivered nothing, so it is not an export.
      if (delivered) onExported?.();
      onDone();
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        onCancelled?.();
        setPhase({ kind: 'idle' });
      } else {
        console.error('Share video export failed', e);
        onFailed?.(e);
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
                <Input {...nameInput} aria-label="Board name" disabled={exporting} />
              </label>
              <fieldset disabled={exporting} className="min-w-0">
                {children}
              </fieldset>
              <label className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Fin colour</span>
                <input
                  type="color"
                  value={finColor}
                  disabled={exporting}
                  aria-label="Fin colour"
                  onChange={(e) => onFinColor(e.target.value)}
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
