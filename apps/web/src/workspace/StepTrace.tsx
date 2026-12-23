// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The image to trace behind a step's own drawing: the outline's on the Outline step, the rocker's on the Rocker step. The
 * controls are the sidebar's (`TraceControls`), for that one view.
 */
import { useEffect } from 'react';
import type { LengthUnit } from '../format';
import { TraceControls } from '../Sidebar';
import type { TraceView, UseTrace } from '../use-trace';
import { PanelSection } from './PanelSection';

export interface StepTraceProps {
  view: TraceView;
  trace: UseTrace;
  /** Open the file picker for a view's image. */
  onLoadTrace: (view: TraceView) => void;
  units: LengthUnit;
}

export function StepTrace(props: StepTraceProps) {
  return (
    <PanelSection
      title="Trace image"
      section="trace"
      marked={props.trace.traces[props.view] !== null}
    >
      <Controls {...props} />
    </PanelSection>
  );
}

/** The controls while they are open. Going elsewhere mid-calibration ends it: its prompts are on a drawing left behind. */
function Controls({ view, trace, onLoadTrace, units }: StepTraceProps) {
  const { cancelCalibration } = trace;
  useEffect(() => cancelCalibration, [cancelCalibration]);
  return <TraceControls trace={trace} view={view} onLoadTrace={onLoadTrace} units={units} />;
}
