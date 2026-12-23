// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The editor panel: the tools of the step that is open, or Build, or the point that is chosen on the step's drawing. One
 * thing at a time, and always for what is on screen. The shell mounts it once, and a change of step re-renders it and
 * nothing else.
 */
import { memo, type Ref } from 'react';
import type { LengthUnit } from '../format';
import type { TraceView, UseTrace } from '../use-trace';
import { OutlinePanel, RockerPanel } from './BoardDials';
import { BottomPanel } from './BottomPanel';
import { BuildPanel, type BuildPanelProps } from './BuildPanel';
import { DeckPanel } from './DeckPanel';
import { FinsPanel } from './FinsPanel';
import { PointPanel, usePointChosen } from './PointPanel';
import { RailPanel } from './RailPanel';
import { BUILD_ENTRY, stepById } from './steps';
import { TailPanel } from './TailPanel';
import { useBuildOpen, useWorkspaceStep } from './use-step';

export interface StepPanelSlotProps extends BuildPanelProps {
  units: LengthUnit;
  /** The classic slice index of the chosen station: the Deck step's panel is for the deck there, the Bottom's Edit curve for the bottom there. */
  slice: number;
  trace: UseTrace;
  onLoadTrace: (view: TraceView) => void;
  sizeRef?: Ref<HTMLElement>;
  /** Fill the width it is given and scroll with it (the bottom sheet). */
  fluid?: boolean;
}

export const StepPanelSlot = memo(function StepPanelSlot({
  units,
  slice,
  trace,
  onLoadTrace,
  sizeRef,
  fluid,
  ...build
}: StepPanelSlotProps) {
  const [step] = useWorkspaceStep();
  const building = useBuildOpen();
  const point = usePointChosen(step);
  if (point) {
    const back = building ? BUILD_ENTRY.label : stepById(step).label;
    return <PointPanel back={back} units={units} fluid={fluid} />;
  }
  if (building) return <BuildPanel {...build} fluid={fluid} />;
  switch (step) {
    case 'outline':
      return (
        <OutlinePanel
          units={units}
          trace={trace}
          onLoadTrace={onLoadTrace}
          sizeRef={sizeRef}
          fluid={fluid}
        />
      );
    case 'tail':
      return <TailPanel units={units} fluid={fluid} />;
    case 'rocker':
      return <RockerPanel units={units} trace={trace} onLoadTrace={onLoadTrace} fluid={fluid} />;
    case 'deck':
      return <DeckPanel units={units} slice={slice} fluid={fluid} />;
    case 'bottom':
      return <BottomPanel units={units} slice={slice} fluid={fluid} />;
    case 'rails':
      return <RailPanel units={units} fluid={fluid} />;
    case 'fins':
      return <FinsPanel units={units} fluid={fluid} />;
  }
});
