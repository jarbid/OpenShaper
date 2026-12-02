// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board's specs in the view-only layout: the headline (length, width, thickness, volume) with the
 * display unit beside it, and the whole readout one tap above, over the board.
 *
 * The readout opens over the board and does not push it: the board's canvas keeps its size (resizing
 * it re-draws the scene and crops the board), and the headline stays where the finger is, so a second
 * tap on it puts the readout away.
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
import { memo, useId, useRef, useState, type KeyboardEvent } from 'react';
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
  const toggle = useRef<HTMLButtonElement>(null);
  // Escape puts the readout away and gives the focus back to its headline
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !open) return;
    e.stopPropagation();
    setOpen(false);
    toggle.current?.focus();
  };
  return (
    <section
      aria-label="Specs"
      onKeyDown={onKeyDown}
      className="relative shrink-0 rounded-lg border border-border bg-card text-card-foreground shadow-sm"
    >
      <div className="flex items-center">
        <button
          ref={toggle}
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
            // the volume wraps under the dimensions when the two do not fit one line, as a whole
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 font-mono text-[13px] tabular-nums">
              <span>{fmtDimsHeadline(specs.length, specs.maxWidth, specs.thickness, units)}</span>{' '}
              <span className="text-muted-foreground">{fmtVol(specs.volume)}</span>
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
          // at most 55% of the screen, and always inside the area the board is drawn in (which the layout
          // publishes in px): on a short screen that area is less than 55% of it, and a readout taller than
          // it would cover the header above, with the Look and Show controls
          className="absolute inset-x-0 bottom-full z-20 mb-2 max-h-[min(55vh,calc(var(--os-board-room,100vh)_-_0.5rem))] space-y-2 overflow-y-auto overscroll-contain rounded-lg border border-border bg-card px-3 py-2 text-card-foreground shadow-lg"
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
