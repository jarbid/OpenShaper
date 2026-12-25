// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A keyboard shortcut as data, whether a key press is one, and the few every editor has. `keys` is what is shown and
 * `match` what is tested: keep them the same chord. The whole table is in `shortcuts.ts`.
 */

export type ShortcutGroup =
  | 'File'
  | 'Edit'
  | 'Nudging'
  | 'View'
  | 'Design steps'
  | 'Cross-sections';

/**
 * Where a chord is live, for a chord another layout reuses: the number keys choose a view in the
 * tabbed layout and a design step in the workspace. A chord with no scope is live everywhere.
 */
export type ShortcutScope = 'views' | 'workspace';

export interface ShortcutMatch {
  /** Lowercased `KeyboardEvent.key`, or one of several for an either/or binding. */
  keys: readonly string[];
  /** Requires Ctrl (Windows/Linux) or Cmd (macOS). */
  mod?: boolean;
  /** Requires Shift. */
  shift?: boolean;
  /** Requires Alt (Option on a Mac). */
  alt?: boolean;
  /**
   * Suppressed while a text field has focus. Only meaningful for bindings with no
   * modifier — `⌘S` should still save while a name field is focused, but `[`
   * must not page the cross-section while someone is typing a bracket.
   */
  notInField?: boolean;
  /**
   * Suppressed while the focus is somewhere text is typed, so the browser's own
   * text undo works there. Narrower than `notInField`: a focused checkbox or
   * slider still lets ⌘Z undo the board edit it just made.
   */
  notInTextEntry?: boolean;
}

export interface Shortcut {
  id: string;
  /** Human-readable chord, e.g. `⌘Z`. Shown in docs and tooltips. */
  keys: string;
  label: string;
  group: ShortcutGroup;
  /**
   * What the global handler tests. Omitted for a chord another listener owns (the
   * arrow-key nudges), which is listed only so the docs show it.
   */
  match?: ShortcutMatch;
  /** Where it is live. Omitted: in both layouts. */
  scope?: ShortcutScope;
}

/**
 * The arrow-key nudge (`SelectedPointEditor` in `ControlPointInspector.tsx`).
 *
 * The arrows move the selected point or handle by one step of the length unit.
 * Holding `rotateKey` turns them into a handle rotation, holding `lengthKey` into
 * a handle length change; Shift multiplies whichever step by `shiftFactor`.
 *
 * Held keys rather than modifiers, because both modifier chords are taken:
 * Ctrl+←/→ switches desktops on macOS, and Alt+←/→ is Back/Forward in browsers on
 * Windows and Linux. Lowercased `KeyboardEvent.key` values, like `ShortcutMatch`.
 */
export const NUDGE = {
  rotateKey: 'r',
  lengthKey: 't',
  /** Degrees a handle turns per press. */
  turnDegrees: 1,
  /** Shift multiplies a move, turn or length step by this. */
  shiftFactor: 10,
} as const;

/** Undo and redo, and taking out the chosen point. */
export const EDIT_SHORTCUTS: readonly Shortcut[] = [
  {
    id: 'undo',
    keys: '⌘Z',
    label: 'Undo',
    group: 'Edit',
    match: { keys: ['z'], mod: true, notInTextEntry: true },
  },
  {
    id: 'redo',
    keys: '⇧⌘Z',
    label: 'Redo',
    group: 'Edit',
    match: { keys: ['z'], mod: true, shift: true, notInTextEntry: true },
  },
  {
    id: 'redo-alt',
    keys: '⌘Y',
    label: 'Redo (alternative)',
    group: 'Edit',
    match: { keys: ['y'], mod: true, notInTextEntry: true },
  },
  {
    id: 'delete-point',
    keys: 'Delete',
    label: 'Delete the selected control point or reference point',
    group: 'Edit',
    match: { keys: ['delete', 'backspace'], notInField: true },
  },
];

export const SAVE_SHORTCUT: Shortcut = {
  id: 'save',
  keys: '⌘S',
  label: 'Save the board',
  group: 'File',
  match: { keys: ['s'], mod: true },
};

export const PALETTE_SHORTCUT: Shortcut = {
  id: 'command-palette',
  keys: '⌘K',
  label: 'Open the command palette',
  group: 'File',
  match: { keys: ['k'], mod: true },
};

/** Live on the new engine's screen only. */
export const OPEN_SHORTCUT: Shortcut = {
  id: 'open',
  keys: '⌘O',
  label: 'Open a board file',
  group: 'File',
  match: { keys: ['o'], mod: true },
};

/**
 * Whether a keyboard event matches this shortcut's chord. `workspace` says which layout is on
 * screen: a chord scoped to the other one never matches.
 */
export function matches(
  shortcut: Shortcut,
  e: KeyboardEvent,
  inField: boolean,
  inTextEntry = inField,
  workspace = false,
): boolean {
  if (!shortcut.match) return false;
  if (shortcut.scope === 'workspace' && !workspace) return false;
  if (shortcut.scope === 'views' && workspace) return false;
  const {
    keys,
    mod = false,
    shift = false,
    notInField = false,
    notInTextEntry = false,
    alt = false,
  } = shortcut.match;
  if (notInField && inField) return false;
  if (notInTextEntry && inTextEntry) return false;
  const hasMod = e.ctrlKey || e.metaKey;
  if (hasMod !== mod) return false;
  // Only assert Shift when the binding cares: `⌘Z` and `⇧⌘Z` are distinct, but
  // `Delete` should still fire with Shift held.
  if (shift && !e.shiftKey) return false;
  // Likewise Alt: asserted only by bindings that ask for it.
  if (alt && !e.altKey) return false;
  if (!shift && mod && e.shiftKey) return false;
  return keys.includes(e.key.toLowerCase());
}

/** Input types that take typed text (and so have the browser's own text undo). */
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number']);

/** Whether the element is somewhere text is typed: a text-like input, textarea or editable. */
export function isTextEntry(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && TEXT_INPUT_TYPES.has((el as HTMLInputElement).type);
}
