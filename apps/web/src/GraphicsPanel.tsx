// SPDX-License-Identifier: GPL-3.0-or-later
import { GRAPHICS_PRESETS, type Decal, type Stripe } from '@openshaper/render3d/graphics-settings';
import { Button, Checkbox } from '@openshaper/ui';
import { CommitField } from './commit-field';
import { cmToUnitNumber, parseTypedLen, unitDecimals, unitSuffix, type LengthUnit } from './format';
import { graphicsStore, useGraphics } from './graphics-store';
import { Sel } from './view-toolkit';

const positiveCm = (text: string, units: LengthUnit): number | null => {
  const cm = parseTypedLen(text, units);
  return cm !== null && cm > 0 ? cm : null;
};

function LenField({
  label,
  cm,
  units,
  onCm,
  signed = false,
}: {
  label: string;
  cm: number;
  units: LengthUnit;
  onCm: (cm: number) => void;
  signed?: boolean;
}) {
  return (
    <CommitField
      label={label}
      value={cmToUnitNumber(cm, units)}
      decimals={unitDecimals(units)}
      suffix={unitSuffix(units)}
      onCommit={(t) => {
        const v = signed ? parseTypedLen(t, units) : positiveCm(t, units);
        if (v !== null) onCm(v);
      }}
    />
  );
}

const ColorInput = ({
  value,
  label,
  onChange,
}: {
  value: string;
  label: string;
  onChange: (v: string) => void;
}) => (
  <input
    type="color"
    aria-label={label}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    className="h-6 w-8 cursor-pointer rounded border border-border bg-background p-0"
  />
);

const SIDES = [
  { value: 'deck', label: 'Deck' },
  { value: 'bottom', label: 'Bottom' },
] as const;

function StripeRow({ s, units }: { s: Stripe; units: LengthUnit }) {
  const up = (patch: Partial<Stripe>) => graphicsStore.updateStripe(s.id, patch);
  return (
    <fieldset className="flex flex-col gap-1 rounded border border-border p-1.5">
      <legend className="px-1 text-muted-foreground">Rail stripe</legend>
      <div className="flex items-center gap-1">
        <Sel value={s.side} onChange={(side) => up({ side })} options={[...SIDES]} title="Face" />
        <Sel
          value={s.rails}
          onChange={(rails) => up({ rails })}
          options={[
            { value: 'both', label: 'Both rails' },
            { value: 'left', label: 'Left rail' },
            { value: 'right', label: 'Right rail' },
          ]}
          title="Which rail"
        />
        <ColorInput value={s.color} label="Stripe colour" onChange={(color) => up({ color })} />
      </div>
      <LenField
        label="In from rail apex"
        cm={s.inset}
        units={units}
        onCm={(inset) => up({ inset })}
      />
      <LenField label="Width" cm={s.width} units={units} onCm={(width) => up({ width })} />
      <Button size="sm" variant="ghost" onClick={() => graphicsStore.removeStripe(s.id)}>
        Remove stripe
      </Button>
    </fieldset>
  );
}

function DecalRow({ d, units, armed }: { d: Decal; units: LengthUnit; armed: boolean }) {
  const up = (patch: Partial<Decal>) => graphicsStore.updateDecal(d.id, patch);
  return (
    <fieldset className="flex flex-col gap-1 rounded border border-border p-1.5">
      <legend className="px-1 text-muted-foreground">Decal</legend>
      <div className="flex items-center gap-1">
        <Sel
          value={d.shape}
          onChange={(shape) => up({ shape })}
          options={[
            { value: 'circle', label: 'Circle' },
            { value: 'rect', label: 'Rectangle' },
            { value: 'text', label: 'Text' },
          ]}
          title="Shape"
        />
        <Sel value={d.side} onChange={(side) => up({ side })} options={[...SIDES]} title="Face" />
        <ColorInput value={d.color} label="Decal colour" onChange={(color) => up({ color })} />
      </div>
      {d.shape === 'text' && (
        <input
          aria-label="Decal text"
          className="h-6 rounded border border-border bg-background px-1"
          value={d.text}
          maxLength={40}
          placeholder="Text"
          onChange={(e) => up({ text: e.target.value })}
        />
      )}
      <LenField label="From tail" cm={d.x} units={units} onCm={(x) => up({ x })} signed />
      <LenField label="Across (+/− rail)" cm={d.y} units={units} onCm={(y) => up({ y })} signed />
      <LenField label="Size" cm={d.size} units={units} onCm={(size) => up({ size })} />
      <CommitField
        label="Rotation"
        value={d.rotation}
        decimals={0}
        suffix="°"
        onCommit={(t) => {
          const v = Number.parseFloat(t);
          if (Number.isFinite(v)) up({ rotation: Math.max(-360, Math.min(360, v)) });
        }}
      />
      <div className="flex gap-1">
        <Button
          size="sm"
          variant={armed ? 'secondary' : 'ghost'}
          aria-pressed={armed}
          onClick={() => graphicsStore.arm(armed ? null : d.id)}
          title="Then click the board where this decal should sit"
        >
          {armed ? 'Click the board…' : 'Place on board'}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => graphicsStore.removeDecal(d.id)}>
          Remove
        </Button>
      </div>
    </fieldset>
  );
}

/**
 * The graphics (presentation) designer: colour zones for deck, bottom and rails, stripes
 * that follow the rail apex, and decals placed by clicking the board. Everything here only
 * changes how the board is drawn — never its shape — and is remembered in this browser.
 */
export function GraphicsPanel({ units, length }: { units: LengthUnit; length: number }) {
  const { design, open, placing } = useGraphics();
  if (!open) return null;
  const zone = (key: 'deck' | 'bottom' | 'rails', label: string) => (
    <div className="flex items-center justify-between gap-2">
      <label className="flex items-center gap-1.5">
        <Checkbox
          checked={design[key].enabled}
          onChange={(e) =>
            graphicsStore.patch({
              enabled: e.target.checked ? true : design.enabled,
              [key]: { ...design[key], enabled: e.target.checked },
            })
          }
          aria-label={`${label} colour`}
        />
        {label}
      </label>
      <ColorInput
        value={design[key].color}
        label={`${label} colour`}
        onChange={(color) => graphicsStore.patch({ [key]: { ...design[key], color } })}
      />
    </div>
  );
  return (
    <div
      data-nav-obstruction="right"
      role="group"
      aria-label="Graphics designer"
      className="absolute right-2 top-2 z-10 flex max-h-[calc(100%-5rem)] w-72 flex-col gap-2 overflow-y-auto rounded-md border border-border bg-card/95 p-2 text-xs text-card-foreground shadow"
    >
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-1.5 font-medium">
          <Checkbox
            checked={design.enabled}
            onChange={(e) => graphicsStore.patch({ enabled: e.target.checked })}
            aria-label="Show graphics"
          />
          Show graphics
        </label>
        <Button size="sm" variant="ghost" onClick={() => graphicsStore.setOpen(false)}>
          Close
        </Button>
      </div>
      <p className="text-muted-foreground">
        Looks only: graphics never change the board&apos;s shape, specs or exports. Remembered in
        this browser.
      </p>
      <Sel
        value=""
        onChange={(id) => {
          const p = GRAPHICS_PRESETS.find((x) => x.id === id);
          if (p) graphicsStore.patch({ ...p.make(), enabled: id !== 'clear' });
        }}
        options={[
          { value: '', label: 'Start from a preset…' },
          ...GRAPHICS_PRESETS.map((p) => ({ value: p.id, label: p.label })),
        ]}
        title="Graphics presets"
      />
      <label className="flex items-center justify-between gap-2">
        <span>Strength</span>
        <span className="flex items-center gap-1">
          <input
            type="range"
            min={0}
            max={100}
            value={design.opacity}
            aria-label="Graphics strength"
            onChange={(e) => graphicsStore.patch({ opacity: Number(e.target.value) })}
          />
          <span className="w-8 text-right tabular-nums">{design.opacity}%</span>
        </span>
      </label>
      <div className="flex flex-col gap-1">
        <div className="font-medium">Colour zones</div>
        {zone('deck', 'Deck')}
        {zone('bottom', 'Bottom')}
        {zone('rails', 'Rails')}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="font-medium">Stripes</span>
          <Button size="sm" variant="ghost" onClick={() => graphicsStore.addStripe()}>
            Add stripe
          </Button>
        </div>
        {design.stripes.map((s) => (
          <StripeRow key={s.id} s={s} units={units} />
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="font-medium">Decals</span>
          <Button size="sm" variant="ghost" onClick={() => graphicsStore.addDecal(length)}>
            Add decal
          </Button>
        </div>
        {design.decals.map((d) => (
          <DecalRow key={d.id} d={d} units={units} armed={placing === d.id} />
        ))}
      </div>
    </div>
  );
}
