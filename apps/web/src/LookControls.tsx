// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The workspace's controls for the 3D board: Look, and Show.
 *
 * Look is one button that says how the board is painted and opens a menu of every look in three
 * groups (`look.ts`). The light and the board colour sit in the Realistic group: they are settings
 * of their own, so choosing either leaves the look as it is. Show holds what is drawn over a look:
 * the guides, the wireframe, the normals, and the mesh quality (`show.ts`). When "Deviation from
 * ghost" is the look, its band control stands beside the button, as it does in the tabbed layout.
 *
 * The shell re-renders on every drag move, so what it hands `WorkspaceLooks` is made stable here: the
 * callback is read through a ref, and the two reasons (new objects on each render, the same
 * words) are kept while they say the same. The menus then render when a setting does, and not
 * otherwise.
 */
import { memo, useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { LengthUnit } from './format';
import { lookHasBand, lookOf, type LookAvailability } from './look';
import { LookMenu } from './LookMenu';
import { MenuButton, MenuGroup, MenuItemRow, MenuSeparator } from './menu-button';
import {
  modeAfterNormals,
  modeAfterWireframe,
  modeBlock,
  OVERLAYS,
  overlayPatch,
  showOf,
  WIREFRAME,
} from './show';
import { DeviationBandControl } from './view-toolkit';
import { QUALITY_3D, type AnalysisBlock, type View3DSettings } from './view3d-settings';

export { swatchFor } from './LookMenu';

// --- Show --------------------------------------------------------------------

function ShowMenu({
  settings,
  onChange,
}: {
  settings: View3DSettings;
  onChange: (patch: Partial<View3DSettings>) => void;
}) {
  const shown = showOf(settings);
  // The wireframe and the normals are drawn on the realistic looks only (`show.ts`): under any other
  // they are listed, disabled, with the reason once in the group and in full on each.
  const blocked = modeBlock(lookOf(settings));
  return (
    <MenuButton
      label="Show"
      align="end"
      tip="What is drawn over the look: the guides, the wireframe, the normals, and the mesh quality."
      trigger={<span>Show</span>}
    >
      <MenuGroup label="Guides">
        {OVERLAYS.map((o) => (
          <MenuItemRow
            key={o.key}
            role="menuitemcheckbox"
            checked={settings[o.key]}
            hint={o.hint}
            keepOpen
            onSelect={() => onChange(overlayPatch(o.key, !settings[o.key]))}
          >
            {o.label}
          </MenuItemRow>
        ))}
      </MenuGroup>
      <MenuSeparator />
      <MenuGroup label="Wireframe and normals" note={blocked?.short}>
        <MenuGroup label="Wireframe" sub>
          {WIREFRAME.map((w) => (
            <MenuItemRow
              key={w.value}
              role="menuitemradio"
              checked={shown.wireframe === w.value}
              blocked={blocked}
              shortReason={false}
              keepOpen
              onSelect={() => onChange({ mode: modeAfterWireframe(w.value, settings.mode) })}
            >
              {w.label}
            </MenuItemRow>
          ))}
        </MenuGroup>
        <MenuItemRow
          role="menuitemcheckbox"
          checked={shown.normals}
          blocked={blocked}
          shortReason={false}
          hint="Colour the surface by which way it faces: a flipped part shows at once"
          keepOpen
          onSelect={() => onChange({ mode: modeAfterNormals(!shown.normals) })}
        >
          Normals
        </MenuItemRow>
      </MenuGroup>
      <MenuSeparator />
      <MenuGroup label="Mesh quality">
        {QUALITY_3D.map((q) => (
          <MenuItemRow
            key={q.value}
            role="menuitemradio"
            checked={settings.meshQuality === q.value}
            keepOpen
            onSelect={() => onChange({ meshQuality: q.value })}
          >
            {q.label}
          </MenuItemRow>
        ))}
      </MenuGroup>
    </MenuButton>
  );
}

// --- the pair, made stable ---------------------------------------------------

interface LooksProps {
  settings: View3DSettings;
  onChange: (patch: Partial<View3DSettings>) => void;
  units: LengthUnit;
  exact: AnalysisBlock | null;
  ghost: AnalysisBlock | null;
  patches: boolean;
  viewOnly: boolean;
}

const Looks = memo(function Looks({
  settings,
  onChange,
  units,
  exact,
  ghost,
  patches,
  viewOnly,
}: LooksProps) {
  const available = useMemo<LookAvailability>(
    () => ({ exact, ghost, patches }),
    [exact, ghost, patches],
  );
  const look = lookOf(settings);
  return (
    <div
      role="group"
      aria-label="3D view"
      data-testid="workspace-looks"
      className="flex flex-wrap items-center justify-end gap-1"
    >
      <LookMenu settings={settings} onChange={onChange} available={available} viewOnly={viewOnly} />
      {lookHasBand(look, available) && (
        <DeviationBandControl
          band={settings.deviationBand}
          onChange={(deviationBand) => onChange({ deviationBand })}
          units={units}
        />
      )}
      <ShowMenu settings={settings} onChange={onChange} />
    </div>
  );
});

/** The same block while it says the same words: the shell makes a new one on every render. */
function useSameBlock(block: AnalysisBlock | null): AnalysisBlock | null {
  const kept = useRef(block);
  const same =
    kept.current === block ||
    (kept.current !== null &&
      block !== null &&
      kept.current.reason === block.reason &&
      kept.current.short === block.short);
  if (!same) kept.current = block;
  return kept.current;
}

export interface WorkspaceLooksProps {
  /** The settings as shown (a saved choice the workspace does not offer already read as none). */
  settings: View3DSettings;
  onChange: (patch: Partial<View3DSettings>) => void;
  /** The display unit, for the deviation band's readout. */
  units: LengthUnit;
  /** Why the exact surface analyses cannot run on this board (a concave tail), or null. */
  exactUnavailable?: AnalysisBlock | null;
  /** Why "Deviation from ghost" cannot run (no ghost is loaded), or null. */
  ghostUnavailable?: AnalysisBlock | null;
  /** The surface has patches (the rails engine's): Patches can be chosen. */
  patches?: boolean;
  /** The board is only looked at (the view-only layout): the hints say nothing of tapping it to choose. */
  viewOnly?: boolean;
}

/** Look and Show for the workspace's 3D pane. Renders again only when a setting or what a look needs changes. */
export function WorkspaceLooks({
  settings,
  onChange,
  units,
  exactUnavailable = null,
  ghostUnavailable = null,
  patches = false,
  viewOnly = false,
}: WorkspaceLooksProps) {
  const latest = useRef(onChange);
  useLayoutEffect(() => {
    latest.current = onChange;
  });
  const stable = useCallback((patch: Partial<View3DSettings>) => latest.current(patch), []);
  const exact = useSameBlock(exactUnavailable);
  const ghost = useSameBlock(ghostUnavailable);
  return (
    <Looks
      settings={settings}
      onChange={stable}
      units={units}
      exact={exact}
      ghost={ghost}
      patches={patches}
      viewOnly={viewOnly}
    />
  );
}
