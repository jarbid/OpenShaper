// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The point of a curve that is chosen on the step's drawing, in place of the step's own tools: its place, its two handles
 * and what can be done with it. The way back lets go of the point. Reading the point is the inspector's
 * (`ControlPointInspector`); this only knows whether there is one, so that the slot does not follow a drag.
 */
import type { SplineTarget } from '@openshaper/store';
import { memo, useSyncExternalStore } from 'react';
import { ControlPointInspector } from '../ControlPointInspector';
import type { LengthUnit } from '../format';
import { activeStore } from '../store';
import { StepPanel } from './StepPanel';
import { stepById, type StepDrawing, type StepId } from './steps';

/** The curves whose points each drawing shows. The rail map has none. */
const CURVES: Readonly<Record<StepDrawing['editor'], readonly SplineTarget['kind'][]>> = {
  outline: ['outline'],
  rocker: ['deck', 'bottom'],
  crossSection: ['crossSection', 'stationDeck', 'stationBottom'],
  railMap: [],
};

/** Whether the chosen point is one of the step's own drawing. One chosen elsewhere is not this step's to show. */
export function usePointChosen(step: StepId): boolean {
  const kinds = CURVES[stepById(step).drawing.editor];
  return useSyncExternalStore(activeStore.subscribe, () => {
    const { selection } = activeStore.getState();
    return selection !== null && kinds.includes(selection.target.kind);
  });
}

const letGo = (): void => activeStore.getState().select(null);

export const PointPanel = memo(function PointPanel({
  back,
  units,
  fluid,
}: {
  /** The name of what the way back leads to. */
  back: string;
  units: LengthUnit;
  fluid?: boolean;
}) {
  return (
    <StepPanel name="Point" what="Point" chosen back={{ label: back, onBack: letGo }} fluid={fluid}>
      <ControlPointInspector store={activeStore} units={units} />
    </StepPanel>
  );
});
