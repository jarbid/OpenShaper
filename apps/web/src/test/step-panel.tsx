// SPDX-License-Identifier: GPL-3.0-or-later
/** Test-only: the editor panel as the shell mounts it, with everything it is given and a real trace. */
import { useState } from 'react';
import type { BoardMeta } from '../file-io';
import { useTrace } from '../use-trace';
import { StepPanelSlot, type StepPanelSlotProps } from '../workspace/StepPanelSlot';

export function PanelUnderTest({
  onLoadTrace = () => undefined,
  ...props
}: Pick<StepPanelSlotProps, 'units'> & Partial<StepPanelSlotProps>) {
  const trace = useTrace();
  const [meta, setMeta] = useState<BoardMeta>({});
  return (
    <StepPanelSlot
      slice={3}
      trace={trace}
      onLoadTrace={onLoadTrace}
      meta={meta}
      setMeta={setMeta}
      foamType="PU"
      glassSchedule="4+4"
      weight={null}
      {...props}
    />
  );
}
