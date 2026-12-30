// SPDX-License-Identifier: GPL-3.0-or-later
/** The frames of the new screen's panes. */
import { Panel, PanelBody, PanelHeader, PanelTitle } from '@openshaper/ui';
import type { ReactNode } from 'react';

/** What a pane shows, at the left, and what it offers, at the right. */
export function PaneHeader({
  title,
  wraps = false,
  children,
}: {
  title: string;
  /** The name may take two lines, to leave room for what is beside it. */
  wraps?: boolean;
  children?: ReactNode;
}) {
  return (
    <PanelHeader className="flex min-h-14 items-center justify-between gap-3 px-2">
      <PanelTitle className={wraps ? 'min-w-0' : 'shrink-0'}>{title}</PanelTitle>
      {children}
    </PanelHeader>
  );
}

/** The panel beside the drawing: a step's tools, which scroll under its name. */
export function ToolPanel({
  title,
  action,
  children,
}: {
  title: string;
  /** At the right of the name. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Panel
      role="region"
      aria-label={`${title} panel`}
      data-testid="step-panel"
      className="flex min-h-0 w-full flex-1 flex-col"
    >
      <PanelHeader className="flex min-h-11 shrink-0 items-center justify-between px-3 py-1">
        <PanelTitle>{title}</PanelTitle>
        {action}
      </PanelHeader>
      <PanelBody className="min-h-0 flex-1 overflow-y-auto p-3">
        <div className="flex flex-col gap-3">{children}</div>
      </PanelBody>
    </Panel>
  );
}
