// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The panel of the step that is open, in the column above the sidebar. The shell mounts it once, and a step change
 * re-renders it and nothing else.
 */
import { memo } from 'react';
import type { LengthUnit } from '../format';
import { OutlinePanel, RockerPanel } from './BoardDials';
import { BottomPanel } from './BottomPanel';
import { DeckPanel } from './DeckPanel';
import { FinsPanel } from './FinsPanel';
import { RailPanel } from './RailPanel';
import { TailPanel } from './TailPanel';
import { useWorkspaceStep } from './use-step';

export const StepPanelSlot = memo(function StepPanelSlot({
  units,
  slice,
  fluid,
}: {
  units: LengthUnit;
  /** The classic slice index of the chosen station: the Deck step's panel is for the deck there, the Bottom's Edit curve for the bottom there. */
  slice: number;
  /** Fill the width it is given (the bottom sheet) instead of the sidebar's own 20 rem. */
  fluid?: boolean;
}) {
  const [step] = useWorkspaceStep();
  if (step === 'outline') return <OutlinePanel units={units} fluid={fluid} />;
  if (step === 'rocker') return <RockerPanel units={units} fluid={fluid} />;
  if (step === 'rails') return <RailPanel units={units} fluid={fluid} />;
  if (step === 'deck') return <DeckPanel units={units} slice={slice} fluid={fluid} />;
  if (step === 'bottom') return <BottomPanel units={units} slice={slice} fluid={fluid} />;
  if (step === 'tail') return <TailPanel units={units} fluid={fluid} />;
  return <FinsPanel units={units} fluid={fluid} />;
});
