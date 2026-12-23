// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Look: one button that says how the board is painted and opens a menu of every look in three groups (`look.ts`). The
 * light and the board colour sit in the Realistic group: they are settings of their own, so choosing either leaves the
 * look as it is.
 */
import { PATCH_COLORS, RAIL_ZONE_COLORS } from '@openshaper/render3d/patches';
import { useRef } from 'react';
import {
  LIGHTS,
  LOOK_GROUPS,
  lookBlock,
  lookOf,
  lookPatch,
  type Look,
  type LookAvailability,
  type LookGroup,
} from './look';
import type { LookSettings } from './look-settings';
import { MenuButton, MenuGroup, MenuItemRow } from './menu-button';

// --- swatches ----------------------------------------------------------------

/** Blue through grey to red, as the curvature and deviation maps are painted. */
const DIVERGING = 'linear-gradient(90deg, #184f95, #9ec5f4, #dcdcd8, #f4b3a6, #9b1c1f)';
/** Blue, cyan, green, yellow, red: the ramp of the normal-change and slope views. */
const SPECTRUM = 'linear-gradient(90deg, #0d26a6, #00bfd9, #26cc33, #f2e61a, #e61f1a)';
const SURFACE_SWATCH: Readonly<Record<string, string>> = {
  zebra: 'repeating-linear-gradient(135deg, #0b0b0b 0 3px, #f4f4f4 3px 6px)',
  'rail-radius': 'linear-gradient(90deg, #5c1d06, #eb6834, #fbe6d6)',
  curvature: SPECTRUM,
  slope: SPECTRUM,
};
const PATCHES_SWATCH = `linear-gradient(90deg, ${PATCH_COLORS.deck} 0 28%, ${RAIL_ZONE_COLORS[0]} 28% 46%, ${RAIL_ZONE_COLORS[1]} 46% 64%, ${RAIL_ZONE_COLORS[2]} 64% 82%, ${PATCH_COLORS.corner} 82%)`;

/** The CSS background that stands for `look`: the board colour for a realistic one, the look's own colours otherwise. */
export const swatchFor = (look: Look, boardColor: string): string =>
  look.group === 'realistic'
    ? boardColor
    : look.group === 'shaping'
      ? PATCHES_SWATCH
      : (SURFACE_SWATCH[look.id] ?? DIVERGING);

function Swatch({ background }: { background: string }) {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-3.5 shrink-0 rounded-sm border border-foreground/25"
      style={{ background }}
    />
  );
}

// --- Look --------------------------------------------------------------------

/** The Look button and its menu. */
export function LookMenu({
  settings,
  onChange,
  available,
  viewOnly,
  groups = LOOK_GROUPS,
}: {
  settings: LookSettings;
  onChange: (patch: Partial<LookSettings>) => void;
  available: LookAvailability;
  viewOnly: boolean;
  /** The looks to offer. */
  groups?: readonly LookGroup[];
}) {
  const look = lookOf(settings);
  const picker = useRef<HTMLInputElement>(null);
  // The board colour is the browser's own picker. It is opened from a row of the menu, and the input
  // it belongs to stays outside the menu, so closing the menu does not take the picker with it.
  const pickColor = () => {
    const input = picker.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      // no showPicker here (or not allowed now): a click opens it the same way
      input.click();
    }
  };
  return (
    <>
      <MenuButton
        label="Look"
        initialFocus="chosen"
        align="end"
        triggerLabel={`Look: ${look.label}`}
        tip="How the board is painted: Patches, an analysis of its surface, or a realistic finish."
        data={{ 'data-look': look.id }}
        trigger={
          <>
            <span className="text-muted-foreground">Look</span>
            <Swatch background={swatchFor(look, settings.color)} />
            <span>{look.label}</span>
          </>
        }
      >
        {groups.map((group) => (
          <MenuGroup key={group.id} label={group.label}>
            {group.looks.map((l) => (
              <MenuItemRow
                key={l.id}
                role="menuitemradio"
                checked={l === look}
                blocked={lookBlock(l, available)}
                hint={viewOnly ? l.viewOnlyHint : l.hint}
                leading={<Swatch background={swatchFor(l, settings.color)} />}
                onSelect={() => onChange(lookPatch(l))}
              >
                {l.label}
              </MenuItemRow>
            ))}
            {group.id === 'realistic' && (
              <>
                <MenuGroup label="Light" sub>
                  {LIGHTS.map((light) => (
                    <MenuItemRow
                      key={light.value}
                      role="menuitemradio"
                      checked={settings.lighting === light.value}
                      keepOpen
                      onSelect={() => onChange({ lighting: light.value })}
                    >
                      {light.label}
                    </MenuItemRow>
                  ))}
                </MenuGroup>
                <MenuItemRow
                  role="menuitem"
                  hint="Choose the colour of the board"
                  leading={<Swatch background={settings.color} />}
                  onSelect={pickColor}
                >
                  Board colour
                </MenuItemRow>
              </>
            )}
          </MenuGroup>
        ))}
      </MenuButton>
      <input
        ref={picker}
        type="color"
        value={settings.color}
        onChange={(e) => onChange({ color: e.target.value })}
        aria-label="Board colour"
        aria-hidden="true"
        tabIndex={-1}
        className="sr-only"
      />
    </>
  );
}
