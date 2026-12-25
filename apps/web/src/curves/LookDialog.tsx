// SPDX-License-Identifier: GPL-3.0-or-later
/** The colours of the drawings and their grid. A change shows at once and is kept in this browser. */
import { Button, Panel, PanelBody, PanelHeader, PanelTitle } from '@openshaper/ui';
import { useSyncExternalStore } from 'react';
import { Modal } from '../components/modal';
import { lookStore } from './paper';

const COLOURS = [
  ['line', 'Lines'],
  ['ghost', 'Board compared with'],
  ['grid', 'Grid'],
  ['fins', 'Fins'],
] as const;

export function LookDialog({ onClose }: { onClose: () => void }) {
  const look = useSyncExternalStore(lookStore.subscribe, lookStore.get);
  return (
    <Modal
      name="look"
      label="Colours and grid"
      onClose={onClose}
      className="flex items-center justify-center p-4"
    >
      <Panel className="w-full max-w-xs" onClick={(e) => e.stopPropagation()}>
        <PanelHeader>
          <PanelTitle>Colours and grid</PanelTitle>
        </PanelHeader>
        <PanelBody className="flex flex-col gap-3 text-sm">
          {COLOURS.map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-3">
              {label}
              <input
                type="color"
                value={look[key]}
                onChange={(e) => lookStore.set({ [key]: e.target.value })}
                className="h-8 w-12 cursor-pointer rounded border border-border bg-transparent p-0.5"
              />
            </label>
          ))}
          <label className="flex items-center justify-between gap-3">
            Show the grid
            <input
              type="checkbox"
              checked={look.gridOn}
              onChange={(e) => lookStore.set({ gridOn: e.target.checked })}
              className="size-4 accent-primary"
            />
          </label>
          <div className="flex justify-between gap-2">
            <Button size="sm" variant="secondary" onClick={lookStore.reset}>
              Put all back
            </Button>
            <Button size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </PanelBody>
      </Panel>
    </Modal>
  );
}
