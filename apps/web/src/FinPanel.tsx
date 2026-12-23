/**
 * Fins panel: the usual fin setups as a pick list, placed for the board's length and tail, and
 * the mounting system (glass-on / FCS II / FCS x2 / Futures); under Fine tune, each fin's
 * placement and geometry. A fin chosen on the drawing opens it. Fins are part of the board model
 * (`board.fins`), so all edits go through the store (undoable) and re-render the 2D/3D views and
 * exports.
 *
 * Length fields follow the editor's unit selector (`units`); angles are degrees.
 */
import {
  FIN_PRESETS,
  FIN_PROFILES_LIST,
  FIN_PROFILE_LABELS,
  FIN_SYSTEMS,
  FIN_SYSTEM_LABELS,
  finPresetOf,
  type FinFoil,
  type FinProfile,
  type FinSpec,
} from '@openshaper/kernel';
import { setFinPreset, type BoardState } from '@openshaper/store';
import { Checkbox, Panel, PanelBody, PanelHeader, PanelTitle } from '@openshaper/ui';
import { useMemo, useSyncExternalStore } from 'react';
import type { StoreApi } from 'zustand/vanilla';
import { FineTune } from './components/fine-tune';
import { NumericInput } from './components/numeric-input';
import { PickList } from './components/pick-list';
import { cmToUnitNumber, parseTypedLen, unitDecimals, unitSuffix, type LengthUnit } from './format';
import { PICTURES } from './preset-pictures';
import { Sel } from './view-toolkit';
import { useSyncedText } from './use-numeric-field';

const FOILS: { value: FinFoil; label: string }[] = [
  { value: '80/20', label: '80 / 20' },
  { value: '50/50', label: '50 / 50' },
  { value: 'flat', label: 'Flat' },
];

const sideLabel = (side: -1 | 0 | 1): string =>
  side === 0 ? 'Center' : side < 0 ? 'Port' : 'Starboard';

/** Editable length field (units-aware); commits on Enter/blur, reverts on Escape. */
function LenField({
  label,
  valueCm,
  units,
  onCommit,
}: {
  label: string;
  valueCm: number;
  units: LengthUnit;
  onCommit: (cm: number) => void;
}) {
  const shown = cmToUnitNumber(valueCm, units).toFixed(unitDecimals(units));
  const [text, setText] = useSyncedText(shown);
  const commit = () => {
    const cm = parseTypedLen(text, units);
    if (cm === null) setText(shown);
    else onCommit(cm);
  };
  return (
    <label className="flex items-center gap-2">
      <span className="flex-1 text-muted-foreground">{label}</span>
      <NumericInput
        value={text}
        onValueChange={setText}
        onCommit={commit}
        onEscape={() => setText(shown)}
        className="w-20 tabular-nums"
      />
      <span className="w-6 text-xs text-muted-foreground">{unitSuffix(units)}</span>
    </label>
  );
}

/** Editable degree field (dimensionless). */
function DegField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (deg: number) => void;
}) {
  const shown = value.toFixed(1);
  const [text, setText] = useSyncedText(shown);
  const commit = () => {
    const n = Number.parseFloat(text);
    if (Number.isFinite(n)) onCommit(n);
    else setText(shown);
  };
  return (
    <label className="flex items-center gap-2">
      <span className="flex-1 text-muted-foreground">{label}</span>
      <NumericInput
        signed
        value={text}
        onValueChange={setText}
        onCommit={commit}
        onEscape={() => setText(shown)}
        className="w-20 tabular-nums"
      />
      <span className="w-6 text-xs text-muted-foreground">°</span>
    </label>
  );
}

/** Inspector for the selected fin's parametric spec. */
function FinInspector({
  store,
  units,
  index,
  spec,
}: {
  store: StoreApi<BoardState>;
  units: LengthUnit;
  index: number;
  spec: FinSpec;
}) {
  const patch = (p: Partial<FinSpec>) => store.getState().updateFin(index, p);
  return (
    <div className="space-y-1.5 rounded-md border border-border px-2 py-2 text-sm">
      <div className="text-xs font-medium text-muted-foreground">{sideLabel(spec.side)} fin</div>
      <label className="flex items-center gap-2">
        <span className="flex-1 text-muted-foreground">Profile</span>
        <Sel
          value={spec.profile ?? 'thruster'}
          onChange={(p) => patch({ profile: p as FinProfile })}
          options={FIN_PROFILES_LIST.map((p) => ({ value: p, label: FIN_PROFILE_LABELS[p] }))}
          title="Blade profile"
        />
      </label>
      <LenField
        label="From tail (trailing)"
        valueCm={spec.trailingFromTail}
        units={units}
        onCommit={(v) => patch({ trailingFromTail: Math.max(0, v) })}
      />
      {spec.side !== 0 && (
        <LenField
          label="Inset from rail"
          valueCm={spec.insetFromRail}
          units={units}
          onCommit={(v) => patch({ insetFromRail: Math.max(0, v) })}
        />
      )}
      <LenField
        label="Base"
        valueCm={spec.base}
        units={units}
        onCommit={(v) => patch({ base: Math.max(0.5, v) })}
      />
      <LenField
        label="Depth"
        valueCm={spec.depth}
        units={units}
        onCommit={(v) => patch({ depth: Math.max(0.5, v) })}
      />
      <DegField label="Sweep (rake)" value={spec.sweep} onCommit={(v) => patch({ sweep: v })} />
      {spec.side !== 0 && (
        <>
          <DegField label="Toe-in" value={spec.toe} onCommit={(v) => patch({ toe: v })} />
          <DegField label="Cant" value={spec.cant} onCommit={(v) => patch({ cant: v })} />
        </>
      )}
      <label className="flex items-center gap-2">
        <span className="flex-1 text-muted-foreground">Foil</span>
        <Sel value={spec.foil} onChange={(f) => patch({ foil: f })} options={FOILS} title="Foil" />
      </label>
    </div>
  );
}

/** The fins' own controls: the Fins step's panel and the sidebar's section are both these. */
export function FinControls({
  store,
  units,
  columns,
}: {
  store: StoreApi<BoardState>;
  units: LengthUnit;
  /** How many setups stand beside each other: the sidebar's section is narrower than a step's panel. */
  columns: 3 | 4;
}) {
  const board = useSyncExternalStore(store.subscribe, () => store.getState().board);
  const selectedFin = useSyncExternalStore(store.subscribe, () => store.getState().selectedFin);
  const reading = useMemo(() => {
    if (!board) return null;
    const value = finPresetOf(board.fins);
    return { value, changed: setFinPreset(board, value) !== board };
  }, [board]);
  if (!board || !reading) return null;
  const cfg = board.fins;

  return (
    <div className="space-y-3 text-sm">
      <PickList
        label="Fin setup"
        testId="preset-fins"
        choices={FIN_PRESETS}
        pictures={PICTURES.fins}
        columns={columns}
        value={reading.value}
        changed={reading.changed}
        none=""
        onChoose={(id) => store.getState().setFinPreset(id)}
      />
      {cfg.setup !== 'none' && (
        <>
          <Sel
            value={cfg.system}
            onChange={(s) => store.getState().setFinSystem(s)}
            options={FIN_SYSTEMS.map((s) => ({ value: s, label: FIN_SYSTEM_LABELS[s] }))}
            title="Fin system"
          />
          <FineTune reveal={selectedFin}>
            <div className="space-y-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <Checkbox
                  checked={cfg.symmetrical}
                  onChange={(e) => store.getState().setFinSymmetrical(e.target.checked)}
                />
                Symmetrical (mirror port/starboard edits)
              </label>
              <div className="flex flex-wrap gap-1">
                {cfg.fins.map((f, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => store.getState().selectFin(selectedFin === i ? null : i)}
                    className={`flex min-w-8 items-center justify-center rounded px-2 py-0.5 text-xs pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${
                      selectedFin === i
                        ? 'bg-primary text-primary-foreground'
                        : 'border border-border text-muted-foreground'
                    }`}
                    title={`${sideLabel(f.side)} fin`}
                  >
                    {sideLabel(f.side)[0]}
                    {i + 1}
                  </button>
                ))}
              </div>
              {selectedFin != null && cfg.fins[selectedFin] && (
                <FinInspector
                  store={store}
                  units={units}
                  index={selectedFin}
                  spec={cfg.fins[selectedFin]!}
                />
              )}
              <p className="text-xs text-muted-foreground">
                Drag a fin on the outline to re-place it; fins follow the rail and rocker. Saved
                with the board and included in 3D and exports.
              </p>
            </div>
          </FineTune>
        </>
      )}
    </div>
  );
}

/** The Fins panel for the sidebar. */
export function FinPanel({ store, units }: { store: StoreApi<BoardState>; units: LengthUnit }) {
  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>Fins</PanelTitle>
      </PanelHeader>
      <PanelBody>
        <FinControls store={store} units={units} columns={3} />
      </PanelBody>
    </Panel>
  );
}
