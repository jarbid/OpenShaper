// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The spec sheet's dialog (docs/design/curves-exports.md): who shaped the board and for whom, if that is to be said.
 * The shaper's name is kept in this browser. Whom a board is for and the note are asked each time, so that one
 * customer's never go out on another's sheet.
 */
import type { SheetPaper } from '@openshaper/export/sheets';
import { Button, Input, Panel, PanelBody, PanelHeader, PanelTitle, Select } from '@openshaper/ui';
import { useState } from 'react';
import { Modal } from '../components/modal';
import { readStored, writeStored } from '../persisted';
import type { SpecWords } from '../workers/nurbs-curves-spec';

export const SHAPER_KEY = 'bs.curves.shaper';

const today = (): string => {
  const d = new Date();
  const two = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

export function SpecDialog({
  paper,
  onClose,
  onMake,
}: {
  /** The paper the units speak of. */
  paper: SheetPaper;
  onClose: () => void;
  onMake: (made: { paper: SheetPaper; spec: SpecWords }) => void;
}) {
  const [sheets, setSheets] = useState(paper);
  const [shaper, setShaper] = useState(() =>
    readStored(SHAPER_KEY, '', (v) => (typeof v === 'string' ? v : '')),
  );
  const [customer, setCustomer] = useState('');
  const [note, setNote] = useState('');
  const field = (label: string, value: string, set: (value: string) => void, most: number) => (
    <label className="flex items-center justify-between gap-3">
      {label}
      <Input
        value={value}
        maxLength={most}
        onChange={(e) => set(e.target.value)}
        className="h-8 w-60"
      />
    </label>
  );
  return (
    // keys stay in the dialog, wherever the focus is in it: the screen behind nudges points with them
    <div onKeyDown={(e) => e.key !== 'Escape' && e.key !== 'Tab' && e.stopPropagation()}>
      <Modal
        name="curves-spec"
        label="Spec sheet"
        onClose={onClose}
        className="grid place-items-center p-4"
      >
        <Panel className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
          <PanelHeader>
            <PanelTitle>Spec sheet</PanelTitle>
          </PanelHeader>
          <PanelBody className="flex flex-col gap-3 text-sm">
            <p className="text-muted-foreground">
              One page with the board’s drawings and numbers. Leave empty what you would rather not
              say.
            </p>
            {field('Shaped by', shaper, setShaper, 60)}
            {field('For', customer, setCustomer, 60)}
            {field('Note', note, setNote, 300)}
            <label className="flex items-center justify-between gap-3">
              Paper
              <Select value={sheets} onChange={(e) => setSheets(e.target.value as SheetPaper)}>
                <option value="a4">A4</option>
                <option value="letter">US Letter</option>
              </Select>
            </label>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  writeStored(SHAPER_KEY, shaper.trim());
                  onMake({
                    paper: sheets,
                    spec: {
                      shaper: shaper.trim(),
                      customer: customer.trim(),
                      note: note.trim(),
                      date: today(),
                    },
                  });
                }}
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
