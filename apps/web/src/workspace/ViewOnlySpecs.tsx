// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board's specs in the view-only layout: the headline (length, width, thickness, volume) with the
 * display unit beside it, and the whole readout one tap below.
 *
 * The readout is the sidebar's own (`SpecsSection`), given the specs the shell already has: they are read
 * from the settled board once, in the shell, and a number reads the same here as in the workspace's
 * sidebar. Nothing here reads the board.
 *
 * The unit picker is here because the unit is the one setting a person can still need on a screen that
 * does not edit, and it reads best beside the numbers it formats.
 */
import { cn } from '@openshaper/ui';
import type { BoardSpecs } from '@openshaper/store';
import { ChevronRight } from 'lucide-react';
import { memo, useId, useState } from 'react';
import { fmtDimsHeadline, fmtVol, type LengthUnit } from '../format';
import type { Longitudinal, MeasurementAxis } from '../longitudinal';
import type { SidebarState } from '../sidebar-sections';
import { SpecsSection } from '../Sidebar';
import { MeasurementAxisSelect, UnitSelect } from '../view-toolkit';

export interface ViewOnlySpecsProps {
  /** The specs of the board, or null while they are being worked out. */
  specs: BoardSpecs | null;
  units: LengthUnit;
  /** Converts board-length positions (the wide point, the centre of mass) for display. */
  longitudinal: Longitudinal;
  /** Which bands of the readout are open: the sidebar's own state, so a choice made there holds here. */
  sidebar: SidebarState;
  onSidebarChange: (next: SidebarState) => void;
  onUnitChange: (key: string) => void;
  onMeasurementAxisChange: (axis: MeasurementAxis) => void;
}

export const ViewOnlySpecs = memo(function ViewOnlySpecs({
  specs,
  units,
  longitudinal,
  sidebar,
  onSidebarChange,
  onUnitChange,
  onMeasurementAxisChange,
}: ViewOnlySpecsProps) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return (
    <section
      aria-label="Specs"
      className="shrink-0 rounded-lg border border-border bg-card text-card-foreground shadow-sm"
    >
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-accent/40"
        >
          <ChevronRight
            aria-hidden
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
              open && 'rotate-90',
            )}
          />
          {specs ? (
            <span className="min-w-0 flex-1 font-mono text-[13px] tabular-nums">
              {fmtDimsHeadline(specs.length, specs.maxWidth, specs.thickness, units)}
              <span className="text-muted-foreground"> · {fmtVol(specs.volume)}</span>
            </span>
          ) : (
            <span className="min-w-0 flex-1 text-sm text-muted-foreground">Specs</span>
          )}
        </button>
        <div className="shrink-0 pr-1">
          <UnitSelect value={units.key} onChange={onUnitChange} />
        </div>
      </div>
      {open && (
        <div
          id={bodyId}
          className="max-h-[45vh] space-y-2 overflow-y-auto border-t border-border px-3 py-2"
        >
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Measure along</span>
            <MeasurementAxisSelect value={longitudinal.axis} onChange={onMeasurementAxisChange} />
          </div>
          <SpecsSection
            specs={specs}
            units={units}
            longitudinal={longitudinal}
            sidebar={sidebar}
            onSidebarChange={onSidebarChange}
            footnote={false}
          />
        </div>
      )}
    </section>
  );
});
