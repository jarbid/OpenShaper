// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The Build panel: what the board is made of and who it is for. Foam and glass with the weight they come to, the names and
 * notes saved with the board, and, shut until it is wanted, the steps of the work so far to go back to.
 */
import { memo, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react';
import type { BoardMeta } from '../file-io';
import { BoardInfoSection, HistorySection, WeightSection } from '../Sidebar';
import { activeStore } from '../store';
import type { FoamType, GlassSchedule, WeightBreakdown } from '../weights';
import { PanelGroup, PanelSection } from './PanelSection';
import { StepPanel } from './StepPanel';

export interface BuildPanelProps {
  meta: BoardMeta;
  setMeta: Dispatch<SetStateAction<BoardMeta>>;
  foamType: FoamType;
  glassSchedule: GlassSchedule;
  weight: WeightBreakdown | null;
  /** Fill the width it is given (the bottom sheet). */
  fluid?: boolean;
}

export const BuildPanel = memo(function BuildPanel({
  meta,
  setMeta,
  foamType,
  glassSchedule,
  weight,
  fluid = false,
}: BuildPanelProps) {
  const past = useSyncExternalStore(activeStore.subscribe, () => activeStore.getState().past);
  return (
    <StepPanel name="Build" fluid={fluid}>
      <PanelGroup title="Foam and glass" section="weight">
        <WeightSection
          foamType={foamType}
          glassSchedule={glassSchedule}
          weight={weight}
          setMeta={setMeta}
        />
      </PanelGroup>
      <PanelGroup title="Board info" section="boardInfo">
        <BoardInfoSection meta={meta} setMeta={setMeta} />
      </PanelGroup>
      {past.length > 0 ? (
        <PanelSection
          title="History"
          section="history"
          summary={`${past.length} step${past.length === 1 ? '' : 's'}`}
        >
          <HistorySection past={past} />
        </PanelSection>
      ) : null}
    </StepPanel>
  );
});
