// SPDX-License-Identifier: GPL-3.0-or-later
import { type ReactNode, useMemo } from 'react';
import type { BezierBoard } from '@openshaper/kernel';
import { graphicsPlanRect } from '@openshaper/render3d/graphics';
import { Button, Panel, PanelBody } from '@openshaper/ui';
import type { LengthUnit } from './format';
import { GraphicsCanvas } from './GraphicsCanvas';
import { GraphicsDesigner } from './GraphicsDesigner';
import { graphicsStore, useGraphics } from './graphics-store';
import { ViewPaneHeader } from './view-toolkit';

/**
 * The Graphics layout: the designer on the left, the flat deck/bottom canvas in the middle
 * and the live 3D board on the right. The flat canvas is for precise work; the 3D view shows
 * the same design on the shaped board as it is edited.
 */
export function GraphicsView({
  board,
  units,
  length,
  threeDPane,
}: {
  board: BezierBoard;
  units: LengthUnit;
  length: number;
  /** The shared 3D pane element, so the layouts cannot drift apart. */
  threeDPane: ReactNode;
}) {
  const { design, side, tool } = useGraphics();
  const rect = useMemo(() => graphicsPlanRect(board), [board]);
  return (
    <div className="flex h-full min-h-0 gap-3" data-testid="graphics-view">
      <GraphicsDesigner units={units} length={length} rect={rect} />
      <Panel className="flex min-w-0 flex-1 flex-col">
        <ViewPaneHeader className="flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <span className="font-medium">Graphics</span>
            <span className="text-xs text-muted-foreground">flat view</span>
          </div>
          <div className="flex items-center gap-1">
            {(['deck', 'bottom'] as const).map((s) => (
              <Button
                key={s}
                size="sm"
                variant={side === s ? 'secondary' : 'ghost'}
                aria-pressed={side === s}
                onClick={() => graphicsStore.setSide(s)}
              >
                {s === 'deck' ? 'Deck' : 'Bottom'}
              </Button>
            ))}
            <span className="mx-1 h-4 w-px bg-border" />
            <Button
              size="sm"
              variant={tool === 'select' ? 'secondary' : 'ghost'}
              aria-pressed={tool === 'select'}
              onClick={() => graphicsStore.setTool('select')}
              title="Select and move decals"
            >
              Select
            </Button>
            <Button
              size="sm"
              variant={tool === 'pinline' ? 'secondary' : 'ghost'}
              aria-pressed={tool === 'pinline'}
              onClick={() => graphicsStore.setTool('pinline')}
              title="Draw a pinstripe: click points, double-click to finish"
            >
              Pinline
            </Button>
          </div>
        </ViewPaneHeader>
        <PanelBody className="min-h-0 flex-1 p-2">
          <GraphicsCanvas board={board} design={design} length={length} />
        </PanelBody>
      </Panel>
      <Panel className="flex min-w-0 flex-1 flex-col">
        <ViewPaneHeader>
          <span className="font-medium">3D</span>
        </ViewPaneHeader>
        <PanelBody className="min-h-0 flex-1 p-0">{threeDPane}</PanelBody>
      </Panel>
    </div>
  );
}
