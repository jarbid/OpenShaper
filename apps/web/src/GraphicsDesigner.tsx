// SPDX-License-Identifier: GPL-3.0-or-later
import {
  GRAPHICS_PRESETS,
  MAX_IMAGE_CHARS,
  type Decal,
  type GraphicsSettings,
  type Stripe,
} from '@openshaper/kernel';
import { fitImage, importImageFile, type PlanRect } from '@openshaper/render3d/graphics';
import { useRef, useState } from 'react';
import { Button, Checkbox } from '@openshaper/ui';
import { CommitField } from './commit-field';
import {
  cmToUnitNumber,
  fmtLen,
  parseTypedLen,
  unitDecimals,
  unitSuffix,
  type LengthUnit,
} from './format';
import { graphicsStore, useGraphics, type GraphicsSelection } from './graphics-store';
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

export const ColorInput = ({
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

const Slider = ({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  suffix = '%',
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  onChange: (v: number) => void;
}) => (
  <label className="flex items-center justify-between gap-2">
    <span>{label}</span>
    <span className="flex items-center gap-1">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="w-10 text-right tabular-nums">
        {Math.round(value)}
        {suffix}
      </span>
    </span>
  </label>
);

const Section = ({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) => (
  <section className="flex flex-col gap-1.5 border-t border-border pt-2">
    <div className="flex items-center justify-between gap-1">
      <h3 className="font-medium">{title}</h3>
      <div className="flex gap-1">{actions}</div>
    </div>
    {children}
  </section>
);

const stripeLabel = (s: Stripe): string =>
  s.guide === 'outline' ? 'Border' : s.guide === 'custom' ? 'Pinline' : 'Rail stripe';

const decalLabel = (d: Decal): string =>
  d.shape === 'image'
    ? 'Image'
    : d.shape === 'text'
      ? `Text “${d.text || '…'}”`
      : d.shape === 'circle'
        ? 'Circle'
        : 'Rectangle';

function ItemRow({
  label,
  detail,
  color,
  active,
  onSelect,
}: {
  label: string;
  detail: string;
  color?: string;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={`flex items-center gap-2 rounded px-1.5 py-1 text-left hover:bg-muted ${
        active ? 'bg-muted ring-1 ring-ring' : ''
      }`}
    >
      <span
        className="h-3 w-3 shrink-0 rounded-sm border border-border"
        style={{ background: color ?? 'transparent' }}
      />
      <span className="flex-1 truncate">{label}</span>
      <span className="text-muted-foreground">{detail}</span>
    </button>
  );
}

function StripeInspector({ s, units }: { s: Stripe; units: LengthUnit }) {
  const up = (patch: Partial<Stripe>) => graphicsStore.updateStripe(s.id, patch);
  return (
    <fieldset className="flex flex-col gap-1.5 rounded border border-border p-1.5">
      <legend className="px-1 text-muted-foreground">{stripeLabel(s)}</legend>
      <div className="flex items-center gap-1">
        <Sel value={s.side} onChange={(side) => up({ side })} options={[...SIDES]} title="Face" />
        {s.guide === 'apex' && (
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
        )}
        <ColorInput value={s.color} label="Stripe colour" onChange={(color) => up({ color })} />
      </div>
      {s.guide !== 'custom' && (
        <LenField
          label={s.guide === 'outline' ? 'In from the edge' : 'In from rail apex'}
          cm={s.inset}
          units={units}
          onCm={(inset) => up({ inset })}
        />
      )}
      <LenField label="Width" cm={s.width} units={units} onCm={(width) => up({ width })} />
      <Slider label="Opacity" value={s.opacity} onChange={(opacity) => up({ opacity })} />
      {s.guide === 'custom' && (
        <label className="flex items-center gap-1.5">
          <Checkbox
            checked={s.mirror}
            onChange={(e) => up({ mirror: e.target.checked })}
            aria-label="Mirror across the stringer"
          />
          Mirror across the stringer
        </label>
      )}
      <Button size="sm" variant="ghost" onClick={() => graphicsStore.removeStripe(s.id)}>
        Remove {stripeLabel(s).toLowerCase()}
      </Button>
    </fieldset>
  );
}

function DecalInspector({
  d,
  units,
  armed,
  rect,
}: {
  d: Decal;
  units: LengthUnit;
  armed: boolean;
  rect: PlanRect;
}) {
  const up = (patch: Partial<Decal>) => graphicsStore.updateDecal(d.id, patch);
  const fit = (mode: 'cover' | 'contain') => {
    const f = fitImage(rect, d.aspect, mode);
    up({ x: f.x, y: f.y, size: f.size, rotation: 0 });
  };
  return (
    <fieldset className="flex flex-col gap-1.5 rounded border border-border p-1.5">
      <legend className="px-1 text-muted-foreground">{decalLabel(d)}</legend>
      <div className="flex items-center gap-1">
        {d.shape !== 'image' && (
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
        )}
        <Sel value={d.side} onChange={(side) => up({ side })} options={[...SIDES]} title="Face" />
        {d.shape !== 'image' && (
          <ColorInput value={d.color} label="Decal colour" onChange={(color) => up({ color })} />
        )}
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
      {d.shape === 'image' && (
        <div className="flex flex-wrap gap-1">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => fit('cover')}
            title="Fill the board face; the board edge crops it"
          >
            Fill board
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => fit('contain')}
            title="Fit the whole image on the board face"
          >
            Fit inside
          </Button>
          <Button
            size="sm"
            variant={d.flipX ? 'secondary' : 'ghost'}
            aria-pressed={d.flipX}
            onClick={() => up({ flipX: !d.flipX })}
          >
            Flip
          </Button>
        </div>
      )}
      <Slider label="Opacity" value={d.opacity} onChange={(opacity) => up({ opacity })} />
      <LenField label="From tail" cm={d.x} units={units} onCm={(x) => up({ x })} signed />
      <LenField label="Across (+/− rail)" cm={d.y} units={units} onCm={(y) => up({ y })} signed />
      <LenField
        label={d.shape === 'image' ? 'Width' : 'Size'}
        cm={d.size}
        units={units}
        onCm={(size) => up({ size })}
      />
      {(d.shape === 'rect' || d.shape === 'image') && (
        <LenField
          label="Height"
          cm={d.size * d.aspect}
          units={units}
          onCm={(h) => up({ aspect: Math.max(0.05, Math.min(20, h / d.size)) })}
        />
      )}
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
 * The graphics (presentation) designer panel: colours, stripes and borders, pinlines,
 * decals and images. Everything here only changes how the board is drawn — never its
 * shape — and is remembered in this browser.
 */
export function GraphicsDesigner({
  units,
  length,
  rect,
}: {
  units: LengthUnit;
  length: number;
  rect: PlanRect;
}) {
  const { design, placing, tool, selected, canUndo, canRedo, draft } = useGraphics();
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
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
        onChange={(color) =>
          graphicsStore.patch({ [key]: { ...design[key], enabled: true, color } }, `zone:${key}`)
        }
      />
    </div>
  );

  const onImage = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!graphicsStore.canAddDecal(true)) {
      setError('This design has the most images it can hold. Remove one first.');
      return;
    }
    try {
      // Scale down until it fits what a design file is allowed to carry.
      let imported = await importImageFile(file, 1024);
      for (const px of [768, 512, 384]) {
        if (imported.dataUrl.length <= MAX_IMAGE_CHARS) break;
        imported = await importImageFile(file, px);
      }
      if (imported.dataUrl.length > MAX_IMAGE_CHARS) {
        setError('That image is too detailed to keep in the design. Try a smaller one.');
        return;
      }
      // Logos start modest; a picture of artwork is usually then set to "Fill board".
      graphicsStore.addDecal(
        length,
        {
          shape: 'image',
          image: imported.dataUrl,
          aspect: imported.aspect,
          size: Math.min(24, length * 0.15),
        },
        false,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that image.');
    }
  };

  const sel = (s: GraphicsSelection) => graphicsStore.select(s);
  const selStripe =
    selected?.kind === 'stripe' ? design.stripes.find((s) => s.id === selected.id) : undefined;
  const selDecal =
    selected?.kind === 'decal' ? design.decals.find((d) => d.id === selected.id) : undefined;

  return (
    <div
      role="group"
      aria-label="Graphics designer"
      className="flex h-full w-80 shrink-0 flex-col gap-2 overflow-y-auto rounded-md border border-border bg-card p-2 text-xs text-card-foreground"
    >
      <div className="flex items-center justify-between gap-1">
        <label className="flex items-center gap-1.5 font-medium">
          <Checkbox
            checked={design.enabled}
            onChange={(e) => graphicsStore.patch({ enabled: e.target.checked })}
            aria-label="Show graphics"
          />
          Show graphics
        </label>
        <div className="flex gap-1">
          <Button
            size="sm"
            variant="ghost"
            disabled={!canUndo}
            onClick={() => graphicsStore.undo()}
            title="Undo the last graphics edit"
          >
            Undo
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!canRedo}
            onClick={() => graphicsStore.redo()}
            title="Redo"
          >
            Redo
          </Button>
        </div>
      </div>
      <p className="text-muted-foreground">
        Looks only: graphics never change the board&apos;s shape, specs or exports. Remembered in
        this browser and saved in the board file.
      </p>
      <Sel
        value=""
        onChange={(id) => {
          const p = GRAPHICS_PRESETS.find((x) => x.id === id);
          if (p)
            graphicsStore.setDesign({
              ...design,
              ...p.make(),
              enabled: id !== 'clear',
            } satisfies GraphicsSettings);
        }}
        options={[
          { value: '', label: 'Start from a preset…' },
          ...GRAPHICS_PRESETS.map((p) => ({ value: p.id, label: p.label })),
        ]}
        title="Graphics presets"
      />
      <Slider
        label="Strength"
        value={design.opacity}
        onChange={(opacity) => graphicsStore.patch({ opacity }, 'strength')}
      />

      <Section title="Colours">
        {zone('deck', 'Deck')}
        {zone('bottom', 'Bottom')}
        {zone('rails', 'Rails')}
        {design.rails.enabled && (
          <Slider
            label="Rail width"
            value={design.railWidth * 100}
            min={5}
            max={85}
            onChange={(v) => graphicsStore.patch({ railWidth: v / 100 }, 'railWidth')}
          />
        )}
      </Section>

      <Section
        title="Stripes and lines"
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={() => graphicsStore.addStripe()}>
              Stripe
            </Button>
            <Button size="sm" variant="ghost" onClick={() => graphicsStore.addBorder()}>
              Border
            </Button>
            <Button
              size="sm"
              variant={tool === 'pinline' ? 'secondary' : 'ghost'}
              aria-pressed={tool === 'pinline'}
              onClick={() => graphicsStore.setTool(tool === 'pinline' ? 'select' : 'pinline')}
              title="Draw a pinstripe on the flat view: click points, double-click to finish"
            >
              Pinline tool
            </Button>
          </>
        }
      >
        {tool === 'pinline' && (
          <div className="flex items-center justify-between gap-1 rounded bg-muted p-1.5">
            <span>
              {draft.length < 2 ? 'Click points on the flat view' : `${draft.length} points`}
            </span>
            <span className="flex gap-1">
              <Button
                size="sm"
                variant="secondary"
                disabled={draft.length < 2}
                onClick={() => graphicsStore.commitDraft()}
              >
                Finish
              </Button>
              <Button size="sm" variant="ghost" onClick={() => graphicsStore.cancelDraft()}>
                Cancel
              </Button>
            </span>
          </div>
        )}
        {design.stripes.length === 0 && tool !== 'pinline' && (
          <p className="text-muted-foreground">None yet.</p>
        )}
        {design.stripes.map((s) => (
          <ItemRow
            key={s.id}
            label={stripeLabel(s)}
            detail={`${fmtLen(s.width, units)} · ${s.side}`}
            color={s.color}
            active={selected?.kind === 'stripe' && selected.id === s.id}
            onSelect={() => {
              sel({ kind: 'stripe', id: s.id });
              graphicsStore.setSide(s.side);
            }}
          />
        ))}
        {selStripe && <StripeInspector s={selStripe} units={units} />}
      </Section>

      <Section
        title="Logos and images"
        actions={
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => fileRef.current?.click()}
              title="Add a logo, decal or picture of artwork (PNG, JPEG, WebP, SVG)"
            >
              Image…
            </Button>
            <Button size="sm" variant="ghost" onClick={() => graphicsStore.addDecal(length)}>
              Shape
            </Button>
          </>
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="hidden"
          aria-label="Choose an image"
          onChange={(e) => {
            void onImage(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {design.decals.length === 0 && <p className="text-muted-foreground">None yet.</p>}
        {design.decals.map((d) => (
          <ItemRow
            key={d.id}
            label={decalLabel(d)}
            detail={d.side === 'deck' ? 'deck' : 'bottom'}
            color={d.shape === 'image' ? undefined : d.color}
            active={selected?.kind === 'decal' && selected.id === d.id}
            onSelect={() => {
              sel({ kind: 'decal', id: d.id });
              graphicsStore.setSide(d.side);
            }}
          />
        ))}
        {selDecal && (
          <DecalInspector d={selDecal} units={units} armed={placing === selDecal.id} rect={rect} />
        )}
      </Section>
    </div>
  );
}
