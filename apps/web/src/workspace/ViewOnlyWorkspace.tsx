// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The view-only layout: a rails board is shown, and not edited, on a screen too narrow for the
 * workspace (`useViewOnlyLayout`).
 *
 * ```
 * +----------------------------------+
 * | 3D                  Look   Show  |
 * |                                  |
 * |      the board, in 3D            |
 * |                                  |
 * +----------------------------------+
 * | 6'0" x 19" x 2 3/8" . 28.6L  [mm]|   the specs, opened by a tap
 * +----------------------------------+
 *   Editing needs a larger screen.
 * ```
 *
 * It is the workspace's board pane and its Look and Show controls, the board's specs, and one line that
 * says why there is no more. It has no design list, no drawing, no panel and no sheet, and a tap on the
 * board chooses nothing. Like `RailsWorkspace` it builds none of that itself: the shell gives it the 3D
 * pane, its controls and the specs, already made, so the pane is made once and the same one is shown
 * here as there.
 */
import { Panel, PanelBody, PanelTitle } from '@openshaper/ui';
import type { ReactNode } from 'react';
import { ViewPaneHeader } from '../view-toolkit';
import { VIEW_ONLY_NOTE } from './view-only';

export interface ViewOnlyWorkspaceProps {
  /** The 3D board: the shell's `ThreeDPane`. */
  board: ReactNode;
  /** The 3D look controls (Look and Show), shown in the board's header. */
  looks: ReactNode;
  /** The board's specs (`ViewOnlySpecs`). */
  specs: ReactNode;
}

export function ViewOnlyWorkspace({ board, looks, specs }: ViewOnlyWorkspaceProps) {
  return (
    <div data-testid="view-only-layout" className="flex h-full min-h-0 flex-col gap-3">
      <Panel className="flex min-h-0 flex-1 flex-col">
        <ViewPaneHeader className="flex items-center justify-between gap-3">
          <PanelTitle>3D</PanelTitle>
          {looks}
        </ViewPaneHeader>
        <PanelBody className="min-h-0 flex-1 p-0">{board}</PanelBody>
      </Panel>
      {specs}
      <p className="shrink-0 text-center text-xs text-muted-foreground">{VIEW_ONLY_NOTE}</p>
    </div>
  );
}
