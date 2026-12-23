// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The frame of the editor panel, the same whatever it shows: a heading that stays, and under it the controls, which scroll.
 *
 * Beside the drawing it fills what the specs leave of the right column, and its heading carries the button that folds the
 * column away (`PanelFold`). The design list already says what the board is of a step ("Tail", "Squash"), so the heading
 * says it only in the bottom sheet (`fluid`), where the list is a column of icons, and for what the list cannot know: the
 * zone of the rail that is chosen.
 */
import { Panel, PanelBody, PanelHeader, PanelTitle, cn } from '@openshaper/ui';
import { ChevronsRight } from 'lucide-react';
import { createContext, useContext, type ReactNode } from 'react';
import { HelpTooltip } from '../help-tips';

/** Folds the column the panel is in away, or null where it does not fold (the bottom sheet). */
export const PanelFold = createContext<(() => void) | null>(null);

export function StepPanel({
  name,
  title = name,
  what,
  chosen = false,
  back,
  fluid = false,
  children,
}: {
  /** What the panel is for, as the region's accessible name: "Tail panel". */
  name: string;
  /** What the heading says, where that is not the name. */
  title?: string;
  /** What the board is now of what the step chooses. */
  what?: string;
  /** `what` is a part of the board that is chosen (a rail's zone), not the board's choice: always shown. */
  chosen?: boolean;
  /** The way back from a part that is chosen to the step's own tools. The heading is then the part. */
  back?: { label: string; onBack: () => void };
  /** Fill the width it is given and scroll with it (the bottom sheet). */
  fluid?: boolean;
  children: ReactNode;
}) {
  const fold = useContext(PanelFold);
  return (
    <Panel
      role="region"
      aria-label={`${name} panel`}
      className={cn('flex w-full flex-col', fluid ? '' : 'min-h-0 flex-1')}
      data-testid="step-panel"
    >
      <PanelHeader className="min-h-11 shrink-0 gap-1 py-1 pl-3 pr-1">
        <PanelTitle className="flex min-w-0 flex-1 items-center gap-1.5">
          {back ? (
            <button
              type="button"
              onClick={back.onBack}
              className="-ml-1.5 shrink-0 rounded px-1.5 py-1 font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
            >
              ‹ {back.label}
            </button>
          ) : (
            <span className="shrink-0">{title}</span>
          )}
          {what !== undefined && (fluid || chosen) ? (
            <>
              {back ? null : (
                <span aria-hidden className="text-muted-foreground">
                  ›
                </span>
              )}
              <span
                className={cn('min-w-0 truncate', back ? '' : 'font-normal')}
                data-testid={chosen ? 'step-part' : 'step-what'}
              >
                {what}
              </span>
            </>
          ) : null}
        </PanelTitle>
        {fold && !fluid ? (
          <HelpTooltip label="Hide the panel" helpId="workspace:fold">
            <button
              type="button"
              aria-label="Hide the panel"
              onClick={fold}
              className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
            >
              <ChevronsRight aria-hidden className="size-4" />
            </button>
          </HelpTooltip>
        ) : null}
      </PanelHeader>
      <PanelBody className={cn('p-3', fluid ? '' : 'min-h-0 flex-1 overflow-y-auto')}>
        <div className="flex flex-col gap-3">{children}</div>
      </PanelBody>
    </Panel>
  );
}
