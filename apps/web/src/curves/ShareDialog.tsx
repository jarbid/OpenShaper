// SPDX-License-Identifier: GPL-3.0-or-later
/** "Share as a link…": the link, a button that copies it, and what is in it. There is nothing to choose. */
import type { CurvesBoard } from '@openshaper/board2/core';
import { Button, Input, Panel, PanelBody, PanelHeader, PanelTitle } from '@openshaper/ui';
import { useEffect, useRef, useState } from 'react';
import { Modal } from '../components/modal';
import { copyToClipboard } from '../share-origin';
import { canShare, shareLink } from './share-link';

export function ShareDialog({
  name,
  board,
  onClose,
}: {
  name: string;
  board: CurvesBoard;
  onClose: () => void;
}) {
  // undefined while it is made, null where it would be too long
  const [link, setLink] = useState<string | null | undefined>(undefined);
  const [copied, setCopied] = useState<boolean | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (canShare()) void shareLink(name, board).then(setLink);
  }, [name, board]);

  const copy = async () => {
    const done = await copyToClipboard(link!);
    setCopied(done);
    if (!done) field.current?.select();
  };

  return (
    <Modal
      name="share"
      label="Share as a link"
      onClose={onClose}
      className="flex items-center justify-center p-4"
    >
      {/* the link holds the board: it is kept out of analytics' recordings */}
      <Panel className="ph-no-capture w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <PanelHeader>
          <PanelTitle>Share as a link</PanelTitle>
        </PanelHeader>
        <PanelBody className="flex flex-col gap-3 text-sm">
          {!canShare() ? (
            <p>This browser is too old for share links. Save the board and send the file.</p>
          ) : link === null ? (
            <p>This board is too big for a link. Save it to a file and send the file.</p>
          ) : (
            <>
              <Input
                ref={field}
                aria-label="Link to this board"
                readOnly
                value={link ?? 'Making the link…'}
                onFocus={(e) => e.target.select()}
              />
              <p className="text-muted-foreground">
                The link holds this board and its name, not your picture to trace or your own name.
                Anyone who has it can see the board. Later changes are not in it.
              </p>
              <p role="status" className={copied === null ? 'sr-only' : undefined}>
                {copied === null ? '' : copied ? 'Copied.' : 'Copy the marked link yourself.'}
              </p>
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={onClose}>
              Close
            </Button>
            {link && (
              <Button size="sm" onClick={() => void copy()}>
                Copy link
              </Button>
            )}
          </div>
        </PanelBody>
      </Panel>
    </Modal>
  );
}
