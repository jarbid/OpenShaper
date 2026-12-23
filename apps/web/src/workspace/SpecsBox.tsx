// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board's specs, always on screen while a board is shaped: the one place the workspace says them.
 *
 * - **Beside the drawing** it sits under the editor panel, which scrolls above it: length, width and thickness (a tap
 *   copies them), volume and weight, and the display unit. On a screen tall enough the nose and the tail are under them.
 *   With a ghost board open, how far the board is from it.
 * - **All specs** opens the whole readout in place (`SpecsSection`, the sidebar's own), with the axis board lengths are
 *   measured along. It is remembered.
 * - **In the bottom sheet** (`sheet`) the headline is already in the sheet's handle, so the box is the pickers and the
 *   readout, open.
 *
 * It is given the specs the shell already has, which come from the board as it was when the last edit ended.
 */
import type { BoardSpecs } from '@openshaper/store';
import { Unit } from '@openshaper/units';
import { cn } from '@openshaper/ui';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { memo, useId, useState } from 'react';
import { fmtLen, fmtVol, type LengthUnit } from '../format';
import { HelpTooltip } from '../help-tips';
import type { Longitudinal, MeasurementAxis } from '../longitudinal';
import { readStored, writeStored } from '../persisted';
import { CopyDimensions, SpecsSection, diffLen, diffVol } from '../Sidebar';
import type { SidebarState } from '../sidebar-sections';
import { MeasurementAxisSelect, UnitSelect } from '../view-toolkit';
import { KG_TO_LB, type WeightBreakdown } from '../weights';

export const SPECS_OPEN_KEY = 'bs.specsOpen';

export interface SpecsBoxProps {
  /** The specs of the board, or null while they are being worked out. */
  specs: BoardSpecs | null;
  /** The ghost board's, with one open. */
  ghostSpecs: BoardSpecs | null;
  weight: WeightBreakdown | null;
  units: LengthUnit;
  /** Converts board-length positions (the wide point, the centre of mass) for display. */
  longitudinal: Longitudinal;
  /** Which bands of the readout are open. */
  sidebar: SidebarState;
  onSidebarChange: (next: SidebarState) => void;
  onUnitChange: (key: string) => void;
  onMeasurementAxisChange: (axis: MeasurementAxis) => void;
  /** In the bottom sheet, whose handle has the headline. */
  sheet?: boolean;
}

/** A board's weight in the unit that goes with the display unit: "2.63 kg", "5.8 lb". */
const shortWeight = (kg: number, units: LengthUnit): string =>
  units.unit === Unit.INCHES ? `${(kg * KG_TO_LB).toFixed(1)} lb` : `${kg.toFixed(2)} kg`;

/** How far the board is from the ghost, in the headline's order. */
function AgainstGhost({
  specs,
  ghost,
  units,
}: {
  specs: BoardSpecs;
  ghost: BoardSpecs;
  units: LengthUnit;
}) {
  return (
    <div className="px-2 text-[11px] text-muted-foreground" data-testid="against-ghost">
      Against the ghost (dashed)
      <div className="font-mono tabular-nums text-foreground">
        {diffLen(specs.length, ghost.length, units)} ×{' '}
        {diffLen(specs.maxWidth, ghost.maxWidth, units)} ×{' '}
        {diffLen(specs.thickness, ghost.thickness, units)} · {diffVol(specs.volume, ghost.volume)}
      </div>
    </div>
  );
}

/** The two ends of the board: what a shaper reads after the three dimensions and the volume. */
function Ends({ specs, units }: { specs: BoardSpecs; units: LengthUnit }) {
  const rows = [
    ['Width at 12"', specs.noseWidth, specs.tailWidth],
    ['Thickness at 12"', specs.noseThickness, specs.tailThickness],
    ['Rocker', specs.noseRocker, specs.tailRocker],
  ] as const;
  return (
    <table className="mx-2 text-xs [@media(max-height:779px)]:hidden">
      <thead>
        <tr className="text-muted-foreground">
          <td />
          <th scope="col" className="text-right font-normal">
            Nose
          </th>
          <th scope="col" className="text-right font-normal">
            Tail
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, nose, tail]) => (
          <tr key={name}>
            <th scope="row" className="text-left font-normal text-muted-foreground">
              {name}
            </th>
            <td className="text-right tabular-nums">{fmtLen(nose, units)}</td>
            <td className="text-right tabular-nums">{fmtLen(tail, units)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const SpecsBox = memo(function SpecsBox({
  specs,
  ghostSpecs,
  weight,
  units,
  longitudinal,
  sidebar,
  onSidebarChange,
  onUnitChange,
  onMeasurementAxisChange,
  sheet = false,
}: SpecsBoxProps) {
  const [remembered, setOpen] = useState<boolean>(() =>
    readStored(SPECS_OPEN_KEY, false, (v) => v === true),
  );
  const open = sheet || remembered;
  const bodyId = useId();
  const weighed = weight ? shortWeight(weight.total, units) : null;

  return (
    <section
      aria-label="Specs"
      className={cn(
        'flex shrink-0 flex-col rounded-lg border border-border bg-card text-card-foreground shadow-sm',
        sheet ? 'w-full' : 'max-h-[60%] min-h-0',
      )}
    >
      <div className="flex shrink-0 flex-col gap-1.5 p-1.5">
        {sheet ? null : specs ? (
          <CopyDimensions specs={specs} units={units} />
        ) : (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">Working out the specs…</p>
        )}
        <div className="flex items-center gap-1 pl-2">
          <span className="min-w-0 flex-1 truncate font-mono text-[13px] tabular-nums">
            {specs && !sheet ? (
              <span data-testid="specs-volume">{fmtVol(specs.volume)}</span>
            ) : null}
            {weighed ? (
              <span className="text-muted-foreground">
                {sheet ? '' : ' · '}
                {weighed}
              </span>
            ) : null}
          </span>
          {sheet && specs ? <CopyDimensions specs={specs} units={units} iconOnly /> : null}
          <UnitSelect value={units.key} onChange={onUnitChange} className="h-8 text-xs" />
          {sheet ? null : (
            <HelpTooltip label={open ? 'Fewer specs' : 'All specs'} helpId="workspace:specs">
              <button
                type="button"
                aria-label="All specs"
                aria-expanded={open}
                aria-controls={bodyId}
                onClick={() => {
                  setOpen(!open);
                  writeStored(SPECS_OPEN_KEY, !open);
                }}
                className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
              >
                {open ? (
                  <ChevronDown aria-hidden className="size-4" />
                ) : (
                  <ChevronUp aria-hidden className="size-4" />
                )}
              </button>
            </HelpTooltip>
          )}
        </div>
        {specs && ghostSpecs ? (
          <AgainstGhost specs={specs} ghost={ghostSpecs} units={units} />
        ) : null}
        {specs && !open ? <Ends specs={specs} units={units} /> : null}
      </div>
      {open ? (
        <div
          id={bodyId}
          className={cn(
            'space-y-2 border-t border-border px-3 py-2',
            sheet ? '' : 'min-h-0 overflow-y-auto overscroll-contain',
          )}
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
            headline={false}
            footnote={false}
          />
        </div>
      ) : null}
    </section>
  );
});
