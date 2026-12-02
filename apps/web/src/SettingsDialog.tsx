/**
 * Settings dialog: editor curve colors, ghost/grid colors, control-point size,
 * curve stroke thickness, editing behaviour and tips. Persisted to localStorage via
 * the settings module.
 * Modeled on the ConstructionPanel modal pattern (fixed-inset backdrop, Panel card).
 */
import { Button, Checkbox, Input, Panel, PanelBody, PanelHeader, PanelTitle } from '@openshaper/ui';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DEFAULT_SETTINGS, type EditorSettings } from './settings';
import { useNumericField } from './use-numeric-field';
import { Modal } from './components/modal';

// ---- tiny form atoms -------------------------------------------------------

function ColorRow({
  label,
  value,
  onChange,
  id,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  id: string;
}) {
  return (
    <label className="flex items-center justify-between gap-3" htmlFor={id}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <input
        id={id}
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="h-8 w-12 cursor-pointer rounded border border-border bg-transparent p-0.5"
      />
    </label>
  );
}

function NumberRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  const field = useNumericField({
    shown: String(value),
    parse: parseFloat,
    onCommit: onChange,
    clamp: (n) => Math.min(max, Math.max(min, n)),
  });
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm text-muted-foreground">{label}</span>
      <Input type="number" min={min} max={max} step={step} {...field} className="w-20 text-right" />
    </label>
  );
}

function CheckboxRow({
  label,
  value,
  onChange,
  id,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  id: string;
}) {
  return (
    <label className="flex items-center justify-between gap-3" htmlFor={id}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <Checkbox id={id} checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

// ---- main component --------------------------------------------------------

export interface SettingsDialogProps {
  /** The current (persisted) settings, used to pre-populate the form. */
  settings: EditorSettings;
  /** Called with the new settings when the user clicks Apply. */
  onSave: (s: EditorSettings) => void;
  onClose: () => void;
}

/**
 * Modal settings dialog. Renders as a backdrop + centered Panel card,
 * matching the ConstructionPanel pattern from App.tsx.
 */
export function SettingsDialog({ settings, onSave, onClose }: SettingsDialogProps) {
  // Local draft — the user can tweak and cancel without committing.
  const [draft, setDraft] = useState<EditorSettings>({ ...settings });

  const set = <K extends keyof EditorSettings>(key: K, value: EditorSettings[K]): void =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const resetToDefaults = () => setDraft({ ...DEFAULT_SETTINGS });

  const apply = () => {
    onSave(draft);
    onClose();
  };

  return (
    <Modal
      name="settings"
      label="Settings"
      onClose={onClose}
      className="grid place-items-center p-4"
    >
      <Panel
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <PanelHeader className="flex items-center justify-between">
          <PanelTitle>Settings</PanelTitle>
          <Button size="sm" variant="ghost" title="Close settings" onClick={onClose}>
            ✕
          </Button>
        </PanelHeader>

        <PanelBody className="space-y-5 overflow-y-auto text-sm">
          {/* --- Curve colors --- */}
          <SettingsGroup title="Curve colors">
            <ColorRow
              id="setting-outline-color"
              label="Outline"
              value={draft.outlineColor}
              onChange={(v) => set('outlineColor', v)}
            />
            <ColorRow
              id="setting-deck-color"
              label="Deck (rocker)"
              value={draft.deckColor}
              onChange={(v) => set('deckColor', v)}
            />
            <ColorRow
              id="setting-bottom-color"
              label="Bottom (rocker)"
              value={draft.bottomColor}
              onChange={(v) => set('bottomColor', v)}
            />
            <ColorRow
              id="setting-cs-color"
              label="Cross-section"
              value={draft.crossSectionColor}
              onChange={(v) => set('crossSectionColor', v)}
            />
          </SettingsGroup>

          {/* --- Overlay colors --- */}
          <SettingsGroup title="Overlay colors">
            <ColorRow
              id="setting-ghost-color"
              label="Ghost board"
              value={draft.ghostColor}
              onChange={(v) => set('ghostColor', v)}
            />
            <ColorRow
              id="setting-grid-color"
              label="Grid"
              value={draft.gridColor}
              onChange={(v) => set('gridColor', v)}
            />
          </SettingsGroup>

          {/* --- 3D view --- */}
          <SettingsGroup title="3D view">
            <ColorRow
              id="setting-fin-color"
              label="Fin blades"
              value={draft.finColor}
              onChange={(v) => set('finColor', v)}
            />
          </SettingsGroup>

          {/* --- Sizes --- */}
          <SettingsGroup title="Sizes">
            <NumberRow
              label="Control-point size (px)"
              value={draft.controlPointSize}
              min={2}
              max={12}
              step={1}
              onChange={(v) => set('controlPointSize', v)}
            />
            <NumberRow
              label="Curve thickness (px)"
              value={draft.curveThickness}
              min={0.5}
              max={8}
              step={0.5}
              onChange={(v) => set('curveThickness', v)}
            />
          </SettingsGroup>

          {/* --- Editing behavior --- */}
          <SettingsGroup title="Editing behavior">
            <CheckboxRow
              id="setting-adjust-cs-thickness"
              label="Resize cross-sections to rocker/deck"
              value={draft.adjustCrossSectionThickness}
              onChange={(v) => set('adjustCrossSectionThickness', v)}
            />
            <p className="text-xs text-muted-foreground">
              Classic engine only. NURBS sections are always stored relative to the outline, rocker
              and deck, so they follow them.
            </p>
          </SettingsGroup>

          {/* --- Editor --- */}
          <SettingsGroup title="Editor">
            <CheckboxRow
              id="setting-nurbs-engine"
              label="NURBS engine"
              value={draft.nurbsEngine}
              onChange={(v) => set('nurbsEngine', v)}
            />
            <p className="text-xs text-muted-foreground">
              The editor. It converts the open board to NURBS curves and sections, edits those, and
              shows the NURBS surface in the 3D view, updated as you edit. Saving, sharing and the
              autosave write the NURBS board itself, with both halves, the tail and the bottom
              features. STL, DXF, PDF 1:1 and STEP exports are made from the NURBS board itself;
              rail bands and the legacy <code>.brd</code> still use its classic projection, without
              the bottom features or the smooth blend between stations. Turn it off for the classic
              editor, which edits the classic board in the tabbed layout. You can also open the
              editor with <code>?engine=nurbs</code> to turn it on for one session.
            </p>
            <CheckboxRow
              id="setting-rails-engine"
              label="Rails engine"
              value={draft.surfaceEngine === 'rails'}
              onChange={(v) => set('surfaceEngine', v ? 'rails' : 'sections')}
            />
            <p className="text-xs text-muted-foreground">
              With the NURBS engine on, builds the board with the trim-and-blend engine and opens
              the workspace: the design list, the 3D board, the drawing and the panel. A phone-sized
              screen, narrower than 640px or 480px tall or less, shows the board and its specs and
              does not edit it. Turn it off to build with the sections engine in the tabbed layout;
              STEP export of a sections board always uses the sections engine.
            </p>
          </SettingsGroup>

          {/* --- Help --- */}
          <SettingsGroup title="Help">
            <CheckboxRow
              id="setting-show-tips"
              label="Show tips"
              value={draft.showTips}
              onChange={(v) => set('showTips', v)}
            />
            <p className="text-xs text-muted-foreground">
              Shows a button's name and what it does when you hover over it or tab to it. Turn off
              to hide tooltips.
            </p>
          </SettingsGroup>
        </PanelBody>

        {/* Footer actions */}
        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
          <div className="flex items-center gap-3">
            <Button size="sm" variant="ghost" onClick={resetToDefaults}>
              Reset to defaults
            </Button>
            <Link
              to="/privacy"
              className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Privacy &amp; analytics
            </Link>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" onClick={apply}>
              Apply
            </Button>
          </div>
        </div>
      </Panel>
    </Modal>
  );
}
