// SPDX-License-Identifier: GPL-3.0-or-later
/** The fins panel: the fins' controls (`FinPanel.tsx`), above the sidebar's own sections while the Fins step is open. */
import { memo } from 'react';
import { FinControls } from '../FinPanel';
import type { LengthUnit } from '../format';
import { activeStore } from '../store';
import { usePreset } from './PresetPicker';
import { StepPanel } from './StepPanel';

export const FinsPanel = memo(function FinsPanel({
  units,
  fluid,
}: {
  units: LengthUnit;
  /** Fill the width it is given (the bottom sheet) instead of the sidebar's own 20 rem. */
  fluid?: boolean;
}) {
  const preset = usePreset('fins');
  if (!preset) return null;
  return (
    <StepPanel name="Fins" what={preset.label} fluid={fluid}>
      <FinControls store={activeStore} units={units} columns={4} />
    </StepPanel>
  );
});
