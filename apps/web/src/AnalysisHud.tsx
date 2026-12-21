// SPDX-License-Identifier: GPL-3.0-or-later
import type { AnalysisSettings } from '@openshaper/render3d/analysis-settings';
import type { CameraPresetId } from '@openshaper/render3d';
import { Button, Checkbox } from '@openshaper/ui';
import { useEffect, useState } from 'react';
import { formatAnalysisValue, isUnderResolved, legendFor } from './analysis-format';
import { useAnalysisHud, validityVerdict } from './analysis-hud';
import {
  cmToUnitNumber,
  fmtLen,
  parseTypedLen,
  unitDecimals,
  unitSuffix,
  type LengthUnit,
} from './format';
import { CURVATURE_CHANNELS, ZEBRA_DIRECTIONS, ZEBRA_FRAMES } from './view3d-settings';
import { Sel } from './view-toolkit';

/** What each field is read from, and so which face to look at it from (FR-17). */
const VIEW_FOR_FIELD = {
  slope: { preset: 'top', label: 'Snap to top view' },
  concave: { preset: 'bottom', label: 'Snap to bottom view' },
} as const satisfies Record<string, { preset: CameraPresetId; label: string }>;

/** A number field that commits on Enter / blur, so half-typed text never reaches the scene. */
function CommitField({
  value,
  decimals,
  suffix,
  label,
  onCommit,
}: {
  value: number;
  decimals: number;
  suffix: string;
  label: string;
  onCommit: (text: string) => void;
}) {
  const shown = Number(value.toFixed(decimals)).toString();
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  return (
    <label className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <span className="flex items-center gap-1">
        <input
          aria-label={label}
          className="h-6 w-16 rounded border border-border bg-background px-1 text-right"
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => onCommit(text)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setText(shown);
          }}
        />
        <span className="w-6 text-muted-foreground">{suffix}</span>
      </span>
    </label>
  );
}

const positive = (text: string): number | null => {
  const v = Number.parseFloat(text);
  return Number.isFinite(v) && v >= 0 ? v : null;
};

/**
 * Surface-analysis HUD over the 3D viewport: the options panel, the legend with its
 * min / max in the app's units, the hover readout and the mesh-validity badge.
 */
export function AnalysisHud({
  settings,
  units,
  onChange,
  onCameraPreset,
}: {
  settings: AnalysisSettings;
  units: LengthUnit;
  onChange: (next: AnalysisSettings) => void;
  onCameraPreset?: (preset: CameraPresetId) => void;
}) {
  const hud = useAnalysisHud();
  const set = (patch: Partial<AnalysisSettings>) => onChange({ ...settings, ...patch });
  const { mode } = settings;
  const field = mode === 'curvature' || mode === 'slope' || mode === 'concave' ? mode : null;
  const showPanel = mode !== 'none';
  const info = hud.info;
  const legend =
    field && info && info.field === field
      ? legendFor(field, info.range.extent, info.range.diverging, units)
      : null;
  const verdict = settings.validity && hud.validity ? validityVerdict(hud.validity) : null;
  const probe = hud.probe && field && hud.probe.field === field ? hud.probe : null;
  const snap = field === 'slope' || field === 'concave' ? VIEW_FOR_FIELD[field] : null;

  return (
    <>
      {showPanel && (
        <div
          data-nav-obstruction="left"
          className="absolute left-2 top-2 z-10 flex w-60 flex-col gap-1.5 rounded-md border border-border bg-card/95 p-2 text-xs text-card-foreground shadow"
          role="group"
          aria-label="Surface analysis options"
        >
          <label className="flex items-center justify-between gap-2">
            <span>Opacity</span>
            <span className="flex items-center gap-1">
              <input
                type="range"
                aria-label="Analysis opacity"
                min={0}
                max={100}
                value={settings.opacity}
                onChange={(e) => set({ opacity: Number(e.target.value) })}
              />
              <span className="w-8 text-right tabular-nums">{settings.opacity}%</span>
            </span>
          </label>

          {mode === 'curvature' && (
            <Sel
              value={settings.curvatureChannel}
              onChange={(curvatureChannel) => set({ curvatureChannel })}
              options={CURVATURE_CHANNELS}
              title="Curvature channel"
            />
          )}

          {field && (
            <>
              <label className="flex cursor-pointer items-center gap-2">
                <Checkbox
                  checked={settings.rangeAuto}
                  onChange={(e) => set({ rangeAuto: e.target.checked })}
                />
                <span>Auto range</span>
              </label>
              {!settings.rangeAuto && field === 'slope' && (
                <CommitField
                  label="Scale to"
                  value={settings.range.slope}
                  decimals={0}
                  suffix="°"
                  onCommit={(t) => {
                    const v = positive(t);
                    if (v) set({ range: { ...settings.range, slope: Math.min(90, v) } });
                  }}
                />
              )}
              {!settings.rangeAuto && field !== 'slope' && (
                <CommitField
                  label={field === 'curvature' ? 'Tightest radius' : 'Scale to'}
                  value={cmToUnitNumber(settings.range[field], units)}
                  decimals={unitDecimals(units)}
                  suffix={unitSuffix(units)}
                  onCommit={(t) => {
                    const cm = parseTypedLen(t, units);
                    if (cm && cm > 0) set({ range: { ...settings.range, [field]: cm } });
                  }}
                />
              )}
              {field === 'curvature' ? (
                <CommitField
                  label="Contour step"
                  value={settings.contour.curvature * 100}
                  decimals={1}
                  suffix="1/m"
                  onCommit={(t) => {
                    const v = positive(t);
                    if (v !== null) set({ contour: { ...settings.contour, curvature: v / 100 } });
                  }}
                />
              ) : field === 'slope' ? (
                <CommitField
                  label="Contour step"
                  value={settings.contour.slope}
                  decimals={1}
                  suffix="°"
                  onCommit={(t) => {
                    const v = positive(t);
                    if (v !== null) set({ contour: { ...settings.contour, slope: v } });
                  }}
                />
              ) : (
                <CommitField
                  label="Contour step"
                  value={cmToUnitNumber(settings.contour.concave, units)}
                  decimals={unitDecimals(units)}
                  suffix={unitSuffix(units)}
                  onCommit={(t) => {
                    const cm = t.trim() === '' ? 0 : parseTypedLen(t, units);
                    if (cm !== null && cm >= 0)
                      set({ contour: { ...settings.contour, concave: cm } });
                  }}
                />
              )}
            </>
          )}

          {mode === 'zebra' && (
            <>
              <Sel
                value={settings.zebra.direction}
                onChange={(direction) => set({ zebra: { ...settings.zebra, direction } })}
                options={ZEBRA_DIRECTIONS}
                title="Stripe direction"
              />
              <label className="flex items-center justify-between gap-2">
                <span>Stripe size</span>
                <span className="flex items-center gap-1">
                  <input
                    type="range"
                    aria-label="Stripe size"
                    min={4}
                    max={40}
                    value={settings.zebra.periodDeg}
                    onChange={(e) =>
                      set({ zebra: { ...settings.zebra, periodDeg: Number(e.target.value) } })
                    }
                  />
                  <span className="w-8 text-right tabular-nums">{settings.zebra.periodDeg}°</span>
                </span>
              </label>
              <Sel
                value={settings.zebra.frame}
                onChange={(frame) => set({ zebra: { ...settings.zebra, frame } })}
                options={ZEBRA_FRAMES}
                title="Stripe frame"
              />
              <p className="text-muted-foreground">
                Read the stripes across a join: they must <b>meet</b> (position),{' '}
                <b>keep their direction</b> (tangent) and <b>keep their spacing</b> (curvature). A
                kink is a break; a sudden change in spacing is a curvature jump.
              </p>
            </>
          )}

          {snap && onCameraPreset && (
            <Button size="sm" variant="ghost" onClick={() => onCameraPreset(snap.preset)}>
              {snap.label}
            </Button>
          )}
          {field === 'concave' && (
            <p className="text-muted-foreground">
              Height of the bottom above the line between the two rail tucks. Read it from below.
            </p>
          )}
          {field === 'curvature' && info && (
            <p className="text-muted-foreground">
              A tangent break at a station shows as a jump in this field.
              {isUnderResolved(info.medianEdge) && ' Coarse mesh: tight radii may read low.'}
              {info.refined && ' Meshed finer than the chosen quality for this analysis.'}
            </p>
          )}
        </div>
      )}

      {legend && (
        <div
          className="absolute bottom-2 left-2 z-10 w-56 rounded-md border border-border bg-card/95 p-2 text-xs text-card-foreground shadow"
          role="img"
          aria-label={`Scale: ${legend.min} to ${legend.max}`}
        >
          <div className="h-2.5 rounded-sm" style={{ background: legend.gradient }} />
          <div className="mt-1 flex justify-between tabular-nums">
            <span>{legend.min}</span>
            {legend.mid && <span>{legend.mid}</span>}
            <span>{legend.max}</span>
          </div>
          {legend.hint && <div className="mt-0.5 text-muted-foreground">{legend.hint}</div>}
        </div>
      )}

      {probe && field && (
        <div
          className="pointer-events-none absolute right-2 top-2 z-10 rounded-md border border-border bg-card/95 px-2 py-1 text-xs text-card-foreground shadow"
          aria-live="off"
        >
          <span className="tabular-nums">
            {formatAnalysisValue(field, probe.value, settings.curvatureChannel, units)}
          </span>
          <span className="text-muted-foreground"> · x {fmtLen(probe.x, units)}</span>
        </div>
      )}

      {verdict && (
        <div
          className={
            'absolute bottom-2 right-24 z-10 rounded-full border px-2 py-0.5 text-xs shadow ' +
            (verdict.ok
              ? 'border-border bg-card/95 text-card-foreground'
              : 'border-red-500 bg-card/95 text-red-500')
          }
          role="status"
          data-testid="validity-badge"
        >
          Mesh: {verdict.text}
        </div>
      )}
    </>
  );
}
