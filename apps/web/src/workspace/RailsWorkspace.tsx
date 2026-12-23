// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The workspace: the layout a rails board is edited in, in place of the tabbed views.
 *
 * ```
 * +----------+----------------------------------+--------------+
 * | the      |  the board in 3D (look controls) |  the editor: |
 * | design   |                                  |  the tools   |
 * | steps    |----------------------------------|  of the step |
 * |          |  the drawing for the chosen step |--------------|
 * | Build    |                                  |  the specs   |
 * +----------+----------------------------------+--------------+
 * ```
 *
 * The left is the workflow, the right is one editor for whatever is chosen there, and the specs are always under it. Only
 * the editor scrolls. The right column folds away to a strip with the headline, which gives its room to the board; below
 * `lg` the shell's bottom sheet holds both in its place.
 *
 * It owns the layout and what follows from the step: it holds the step and chooses it when the board is tapped. It builds
 * nothing of the editor: the shell gives it the 3D pane, its controls, the function that makes the drawing for a step, the
 * editor panel and the specs, already made. None of them is rendered by anything that depends on the step but the drawing,
 * so a step change re-renders the list, the drawing and the panel's own content and nothing else, and the 3D pane never
 * remounts (it is in the same place in the tree whatever the step and whatever the tier).
 */
import { Panel, PanelBody, PanelTitle } from '@openshaper/ui';
import { ChevronsLeft } from 'lucide-react';
import { useCallback, type ReactNode } from 'react';
import { HelpTooltip } from '../help-tips';
import { ViewPaneHeader } from '../view-toolkit';
import { DesignList } from './DesignList';
import { SplitPane } from './SplitPane';
import { PanelFold } from './StepPanel';
import type { StepId } from './steps';
import { useTapChoosesStep } from './tap-step';
import { openBuild, useBuildOpen, useWorkspaceStep } from './use-step';

export interface RailsWorkspaceProps {
  /** The 3D board: the shell's `ThreeDPane`. */
  board: ReactNode;
  /** The 3D look controls, shown in the board's header. */
  looks: ReactNode;
  /** The drawing for a design step. */
  drawingFor: (step: StepId) => ReactNode;
  /** The editor panel (`StepPanelSlot`). Absent below `lg`, where the shell's bottom sheet holds it and the specs. */
  panel?: ReactNode;
  /** The specs under it (`SpecsBox`). */
  specs?: ReactNode;
  /** The board in one line, for the strip that is left when the column is folded away. */
  headline: string;
  folded: boolean;
  onFold: (folded: boolean) => void;
  /** What the board is made of, under Build's name in the list. */
  buildChoice: string;
  /** Below `lg`: the design list is a column of icons. */
  compact: boolean;
  /** A tap on the board's deck chooses the station nearest it: given the classic slice index of that station. */
  onTapStation?: (slice: number) => void;
  /** Below `lg`: bring the sheet up after Build is chosen, which is only a panel. */
  onShowPanel?: () => void;
}

export function RailsWorkspace({
  board,
  looks,
  drawingFor,
  panel,
  specs,
  headline,
  folded,
  onFold,
  buildChoice,
  compact,
  onTapStation,
  onShowPanel,
}: RailsWorkspaceProps) {
  const [step, setStep] = useWorkspaceStep();
  const build = useBuildOpen();
  useTapChoosesStep(setStep, onTapStation);

  const onBuild = useCallback(() => {
    openBuild();
    // Build is only a panel: choosing it asks to see that, where a step also changes the drawing
    onFold(false);
    onShowPanel?.();
  }, [onFold, onShowPanel]);
  const fold = useCallback(() => onFold(true), [onFold]);

  return (
    <div className="flex h-full min-h-0 gap-3">
      <DesignList
        step={step}
        onStep={setStep}
        build={build}
        onBuild={onBuild}
        buildChoice={buildChoice}
        compact={compact}
      />
      <SplitPane
        className="min-h-0 min-w-0 flex-1"
        top={
          <Panel className="flex h-full min-h-0 flex-col">
            <ViewPaneHeader className="flex items-center justify-between gap-3">
              <PanelTitle>3D</PanelTitle>
              {looks}
            </ViewPaneHeader>
            <PanelBody className="min-h-0 flex-1 p-0">{board}</PanelBody>
          </Panel>
        }
        bottom={<div className="h-full min-h-0">{drawingFor(step)}</div>}
      />
      {panel ? (
        folded ? (
          <FoldedColumn headline={headline} onUnfold={() => onFold(false)} />
        ) : (
          <aside
            aria-label="Board panels"
            className="flex min-h-0 w-80 shrink-0 flex-col gap-2 overflow-hidden"
          >
            <PanelFold.Provider value={fold}>{panel}</PanelFold.Provider>
            {specs}
          </aside>
        )
      ) : null}
    </div>
  );
}

/** What is left of the column when it is folded away: the way back, and the board's numbers (issue #37). */
function FoldedColumn({ headline, onUnfold }: { headline: string; onUnfold: () => void }) {
  return (
    <aside
      aria-label="Board panels"
      className="flex w-10 shrink-0 flex-col items-center rounded-lg border border-border bg-card py-1 text-card-foreground pointer-coarse:w-12"
    >
      <HelpTooltip label="Show the panel" helpId="workspace:unfold">
        <button
          type="button"
          aria-label="Show the panel"
          onClick={onUnfold}
          className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
        >
          <ChevronsLeft aria-hidden className="size-4" />
        </button>
      </HelpTooltip>
      {/* turned: the strip is too narrow for a length upright, and has height to spare */}
      <div className="flex min-h-0 flex-1 justify-center overflow-hidden py-2">
        <span className="whitespace-nowrap font-mono text-[11px] tabular-nums text-muted-foreground [writing-mode:vertical-rl]">
          {headline}
        </span>
      </div>
    </aside>
  );
}
