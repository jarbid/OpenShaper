// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The single mouse / touch / keyboard mapping for the 3D view. The help popover and the
 * `/docs` page both read this table, so what is documented is what the popover says.
 */
export interface NavHelpRow {
  action: string;
  how: string;
}

export const NAV_HELP: readonly NavHelpRow[] = [
  { action: 'Orbit', how: 'Drag with the left button, or one finger. Arrow keys.' },
  {
    action: 'Pan',
    how: 'Middle or right drag, Shift + left drag, or two fingers. Shift + arrows.',
  },
  { action: 'Zoom', how: 'Scroll wheel or pinch, towards the cursor. + and − keys.' },
  {
    action: 'Set pivot',
    how: 'Double-click or double-tap the board. Double-click empty space to reset.',
  },
  { action: 'Fit board', how: 'Fit button, or F.' },
  { action: 'Fit selection', how: 'Fit selection button, or Shift + F.' },
  { action: 'Level view', how: 'Level button, or V.' },
  { action: 'View history', how: 'Back and forward buttons, or , and .' },
  { action: 'Snap to a face', how: 'Click the view cube.' },
];
