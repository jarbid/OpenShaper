// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Export menu of the new engine's screen (docs/design/curves-exports.md). Each file is made in a worker of its own,
 * so the screen goes on; where there is no worker it is made on the page.
 */
import { Button, Panel, PanelBody, PanelHeader, PanelTitle, Select } from '@openshaper/ui';
import { lazy, Suspense, useImperativeHandle, useState, type Ref } from 'react';
import { useStore } from 'zustand';
import type { SheetPaper } from '@openshaper/export/sheets';
import { Modal } from '../components/modal';
import { localizeLengths, type LengthUnit } from '../lengths';
import { menuCommand, type Command } from '../CommandPalette';
import { MenuButton, MenuItemRow } from '../menu-button';
import { FIRST_CHOICE, RailBandsDialog } from './RailBandsDialog';
import { SpecDialog } from './SpecDialog';
import type { ExportJob, ExportKind, ExportResult } from '../workers/nurbs-curves-export';
import type { Desk } from './board-desk';
import type { FilmedBoard } from './ShareVideo';

// the video's muxer and fonts load when it is asked for
const ShareVideo = lazy(() => import('./ShareVideo'));

/** The entries of the menu; one with a `dialog` has something to choose first. */
const ENTRIES: readonly { kind: ExportKind; label: string; dialog?: boolean }[] = [
  { kind: 'pdf', label: 'Full-size paper templates (PDF)…', dialog: true },
  { kind: 'bands', label: 'Rail bands (PDF)…', dialog: true },
  { kind: 'spec', label: 'Spec sheet (PDF)…', dialog: true },
  { kind: 'dxf', label: 'Drawing for a cutter (DXF)' },
  { kind: 'step', label: 'Solid for CAD and CNC (STEP)' },
  { kind: 'stl', label: 'Mesh for a 3D printer (STL)' },
];

const SHARE_VIDEO = 'Share video…';

async function make(job: ExportJob): Promise<ExportResult> {
  if (typeof Worker === 'undefined')
    return (await import('../workers/nurbs-curves-export')).makeExport(job);
  const worker = new Worker(new URL('../workers/nurbs-curves-export-worker.ts', import.meta.url), {
    type: 'module',
  });
  return new Promise<ExportResult>((resolve) => {
    worker.onmessage = (e: MessageEvent<ExportResult>) => resolve(e.data);
    worker.onerror = (e) => {
      e.preventDefault();
      resolve({ ok: false, message: e.message || 'The exporter did not load.' });
    };
    worker.postMessage(job);
  }).finally(() => worker.terminate());
}

function save({ file, mime, data }: Extract<ExportResult, { ok: true }>): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // some browsers begin the download later than the click
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function ExportMenu({
  desk,
  units,
  video,
  canRename,
  offer,
}: {
  desk: Desk;
  units: LengthUnit;
  /** The board as it would be filmed now, or null: it is not all there yet. */
  video: FilmedBoard | null;
  canRename: boolean;
  /** Gives the command palette what this menu offers. */
  offer?: Ref<() => Command[]>;
}) {
  const { store } = desk;
  const channels = useStore(store, (s) => !!s.board.contours?.some((c) => c.kind === 'channels'));
  /** Why a file cannot be made of this board, or nothing. */
  const unready = (kind: ExportKind) =>
    kind === 'step' && channels
      ? {
          short: 'channels',
          reason: 'STEP of channels is being built. Take the mesh (STL) for now.',
        }
      : undefined;
  // the board as it was when the video was asked for
  const [filmed, setFilmed] = useState<FilmedBoard | null>(null);
  const [asking, setAsking] = useState<ExportKind | null>(null);
  const [bandsChoice, setBandsChoice] = useState(FIRST_CHOICE);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const run = async (kind: ExportKind, choices: Partial<ExportJob> = {}) => {
    const { board } = store.getState();
    // the desk's name: a board renamed since it was opened is exported under its new one
    const { name } = desk.view();
    setBusy(true);
    setRefused(null);
    const out = await make({
      kind,
      board,
      name,
      units: units.key,
      paper: usualPaper(units),
      onePage: false,
      ...choices,
    });
    setBusy(false);
    if (out.ok) save(out);
    else setRefused(out.message);
  };
  const choose = ({ kind, dialog }: (typeof ENTRIES)[number]) =>
    dialog ? setAsking(kind) : void run(kind);
  useImperativeHandle(offer, () => () => [
    ...ENTRIES.map((entry) => ({
      ...menuCommand('Export', entry.label, () => choose(entry)),
      disabled: busy || !!unready(entry.kind),
    })),
    { ...menuCommand('Export', SHARE_VIDEO, () => setFilmed(video)), disabled: !video },
  ]);

  return (
    <>
      <MenuButton
        label="Export"
        align="end"
        trigger={busy ? 'Making the file…' : 'Export'}
        data={{ 'data-testid': 'curves-export' }}
      >
        {ENTRIES.map((entry) => (
          <MenuItemRow
            role="menuitem"
            key={entry.kind}
            onSelect={() => choose(entry)}
            blocked={
              busy ? { short: 'busy', reason: 'A file is being made.' } : unready(entry.kind)
            }
          >
            {entry.label}
          </MenuItemRow>
        ))}
        <MenuItemRow
          role="menuitem"
          onSelect={() => setFilmed(video)}
          blocked={
            video ? undefined : { short: 'building', reason: 'The board is still being built.' }
          }
        >
          {SHARE_VIDEO}
        </MenuItemRow>
      </MenuButton>
      {refused !== null && (
        <p role="alert" className="order-last basis-full px-1.5 text-sm text-destructive">
          The file could not be made. {localizeLengths(refused, units)}
        </p>
      )}
      {filmed && (
        <Suspense fallback={null}>
          <ShareVideo
            desk={desk}
            board={filmed}
            canRename={canRename}
            onClose={() => setFilmed(null)}
          />
        </Suspense>
      )}
      {asking === 'pdf' && (
        <TemplatesDialog
          units={units}
          onClose={() => setAsking(null)}
          onMake={(choices) => {
            setAsking(null);
            void run('pdf', choices);
          }}
        />
      )}
      {asking === 'spec' && (
        <SpecDialog
          paper={usualPaper(units)}
          onClose={() => setAsking(null)}
          onMake={(choices) => {
            setAsking(null);
            void run('spec', choices);
          }}
        />
      )}
      {asking === 'bands' && (
        <RailBandsDialog
          board={store.getState().board}
          name={desk.view().name}
          units={units}
          paper={usualPaper(units)}
          choice={bandsChoice}
          onChoice={setBandsChoice}
          onClose={() => setAsking(null)}
          onMake={(choices) => {
            setAsking(null);
            void run('bands', choices);
          }}
        />
      )}
    </>
  );
}

const inInches = (units: LengthUnit): boolean => units.key === 'in' || units.key === 'ftin';
const usualPaper = (units: LengthUnit): SheetPaper => (inInches(units) ? 'letter' : 'a4');

function TemplatesDialog({
  units,
  onClose,
  onMake,
}: {
  units: LengthUnit;
  onClose: () => void;
  onMake: (choices: Pick<ExportJob, 'paper' | 'onePage' | 'every'>) => void;
}) {
  const [pages, setPages] = useState<SheetPaper | 'plotter'>(usualPaper(units));
  const [every, setEvery] = useState(0);
  const distances = inInches(units)
    ? [
        [12 * 2.54, '12 in'],
        [6 * 2.54, '6 in'],
      ]
    : [
        [30, '30 cm'],
        [15, '15 cm'],
      ];
  return (
    // keys stay in the dialog, wherever the focus is in it: the screen behind nudges points with them
    <div onKeyDown={(e) => e.key !== 'Escape' && e.key !== 'Tab' && e.stopPropagation()}>
      <Modal
        name="curves-templates"
        label="Paper templates"
        onClose={onClose}
        className="grid place-items-center p-4"
      >
        <Panel className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
          <PanelHeader>
            <PanelTitle>Paper templates</PanelTitle>
          </PanelHeader>
          <PanelBody className="flex flex-col gap-3 text-sm">
            <p className="text-muted-foreground">
              The outline, the rocker and the cross-sections at full size.
            </p>
            <label className="flex items-center justify-between gap-3">
              Paper
              <Select value={pages} onChange={(e) => setPages(e.target.value as SheetPaper)}>
                <option value="a4">A4 sheets</option>
                <option value="letter">US Letter sheets</option>
                <option value="plotter">One long page (plotter)</option>
              </Select>
            </label>
            <label className="flex items-center justify-between gap-3">
              Cross-sections
              <Select value={every} onChange={(e) => setEvery(Number(e.target.value))}>
                <option value={0}>At the usual places</option>
                {distances.map(([cm, words]) => (
                  <option key={words} value={cm}>
                    Every {words}
                  </option>
                ))}
              </Select>
            </label>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  onMake({
                    paper: pages === 'plotter' ? usualPaper(units) : pages,
                    onePage: pages === 'plotter',
                    ...(every > 0 && { every }),
                  })
                }
              >
                Make the PDF
              </Button>
            </div>
          </PanelBody>
        </Panel>
      </Modal>
    </div>
  );
}
