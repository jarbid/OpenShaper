// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The view-only layout: a rails board is shown, and not edited, on a phone-sized screen
 * (`useViewOnlyLayout`): a portrait phone, a phone held sideways, a window dragged narrow or short.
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
 *
 * On a short screen (`compact`) height is what the board is short of, so the line moves up beside the
 * title and the rows sit closer: the board keeps the row the line had.
 */
import { Panel, PanelBody, PanelTitle, cn } from '@openshaper/ui';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ViewPaneHeader } from '../view-toolkit';
import { VIEW_ONLY_NOTE } from './view-only';

export interface ViewOnlyWorkspaceProps {
  /** The 3D board: the shell's `ThreeDPane`. */
  board: ReactNode;
  /** The 3D look controls (Look and Show), shown in the board's header. */
  looks: ReactNode;
  /** The board's specs (`ViewOnlySpecs`). */
  specs: ReactNode;
  /**
   * The screen is short (`useIsShortViewport`): a phone held sideways, or a window dragged short. The line
   * about editing sits beside the title and the rows are closer together.
   */
  compact?: boolean;
}

/**
 * The custom property the layout publishes on its root: the height of the area the board is drawn in, in
 * px. The specs' readout opens over that area, and reads this to stay inside it, so it never reaches the
 * header above (the Look and Show controls) whatever the screen's height is.
 */
export const BOARD_ROOM_VAR = '--os-board-room';

export function ViewOnlyWorkspace({
  board,
  looks,
  specs,
  compact = false,
}: ViewOnlyWorkspaceProps) {
  const root = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  // Keep the published height current as the area is resized: a turned phone, a dragged window.
  useLayoutEffect(() => {
    const host = root.current;
    const watched = area.current;
    if (!host || !watched || typeof ResizeObserver === 'undefined') return;
    // An area with no height yet publishes nothing, and the readout keeps its own bound
    const publish = () => {
      const room = watched.clientHeight;
      if (room > 0) host.style.setProperty(BOARD_ROOM_VAR, `${room}px`);
      else host.style.removeProperty(BOARD_ROOM_VAR);
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(watched);
    return () => {
      observer.disconnect();
      host.style.removeProperty(BOARD_ROOM_VAR);
    };
  }, []);

  const note = (
    <p className={cn('text-xs text-muted-foreground', !compact && 'shrink-0 text-center')}>
      {VIEW_ONLY_NOTE}
    </p>
  );
  return (
    <div
      ref={root}
      data-testid="view-only-layout"
      className={cn('flex h-full min-h-0 flex-col', compact ? 'gap-2' : 'gap-3')}
    >
      <Panel className="flex min-h-0 flex-1 flex-col">
        <ViewPaneHeader className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-baseline gap-3">
            <PanelTitle>3D</PanelTitle>
            {compact && note}
          </div>
          {looks}
        </ViewPaneHeader>
        <PanelBody ref={area} className="min-h-0 flex-1 p-0">
          {board}
        </PanelBody>
      </Panel>
      {specs}
      {!compact && note}
    </div>
  );
}
