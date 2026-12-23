// SPDX-License-Identifier: GPL-3.0-or-later
/** The frame of every step's panel: the step's name, what the board is of it ("Tail › Squash"), and the controls. */
import { Panel, PanelBody, PanelHeader, PanelTitle } from '@openshaper/ui';
import type { ReactNode } from 'react';

export function StepPanel({
  name,
  title = name,
  what,
  fluid = false,
  children,
}: {
  /** The step, as the region's accessible name: "Tail panel". */
  name: string;
  /** What the heading says, where that is not the step's name. */
  title?: string;
  /** What the board is now of what the step chooses. */
  what?: string;
  /** Fill the width it is given (the bottom sheet) instead of the sidebar's own 20 rem. */
  fluid?: boolean;
  children: ReactNode;
}) {
  return (
    <Panel
      role="region"
      aria-label={`${name} panel`}
      className={fluid ? 'w-full' : 'w-80 shrink-0'}
      data-testid="step-panel"
    >
      <PanelHeader className="min-h-11 px-3 py-2">
        <PanelTitle className="flex items-center gap-1.5">
          {title}
          {what === undefined ? null : (
            <>
              <span aria-hidden className="text-muted-foreground">
                ›
              </span>
              <span className="min-w-0 truncate font-normal" data-testid="step-what">
                {what}
              </span>
            </>
          )}
        </PanelTitle>
      </PanelHeader>
      <PanelBody className="p-3">
        <div className="flex flex-col gap-3">{children}</div>
      </PanelBody>
    </Panel>
  );
}
