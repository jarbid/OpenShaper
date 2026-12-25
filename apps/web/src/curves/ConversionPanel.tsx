// SPDX-License-Identifier: GPL-3.0-or-later
/** What was done to an older board to open it here: shown once, where the step's tools are, until it is kept or closed. */
import type { ConversionReport } from '@openshaper/board2/convert/report';
import type { CurvesBoard } from '@openshaper/board2/core';
import { Button } from '@openshaper/ui';
import type { LengthUnit } from '../lengths';
import { conversionWords } from './conversion-words';
import { ToolPanel } from './parts';

export function ConversionPanel({
  report,
  board,
  units,
  onKeep,
  onClose,
}: {
  report: ConversionReport;
  /** As it was converted. */
  board: CurvesBoard;
  units: LengthUnit;
  onKeep: () => void;
  /** Back to the board that was there before. */
  onClose: () => void;
}) {
  const { short, details } = conversionWords(report, board, units);
  return (
    // on a phone over the drawing, so that the board above it is seen
    <aside
      aria-label="Older board"
      data-testid="conversion"
      className="flex min-h-0 w-72 shrink-0 flex-col max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-30 max-sm:max-h-[55dvh] max-sm:w-auto max-sm:p-2"
    >
      <ToolPanel title="Your older board">
        <div role="status" className="flex flex-col gap-2 text-sm">
          {short.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-primary pointer-coarse:py-2.5">
            Show the details
          </summary>
          <ul className="flex flex-col gap-2 pt-2">
            {details.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </details>
        <div className="flex gap-2">
          <Button size="sm" onClick={onKeep}>
            Keep it
          </Button>
          <Button size="sm" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Close brings back the board that was here before.
        </p>
      </ToolPanel>
    </aside>
  );
}
