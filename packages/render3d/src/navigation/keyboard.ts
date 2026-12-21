// SPDX-License-Identifier: GPL-3.0-or-later
export type NavAction =
  | { type: 'orbit'; dx: number; dy: number }
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'zoom'; factor: number }
  | { type: 'fit' }
  | { type: 'fitSelection' }
  | { type: 'level' }
  | { type: 'back' }
  | { type: 'forward' };

export interface KeyPress {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/** Orbit step per key press (radians) and zoom step (factor). */
export const KEY_ORBIT_STEP = Math.PI / 36;
export const KEY_ZOOM_STEP = 1.15;
/** Pan step as a fraction of the viewport. */
export const KEY_PAN_FRACTION = 0.05;

/**
 * What a key press does in the 3D view, or null. Arrows orbit, Shift+arrows pan, +/− zoom,
 * `f` fits the board, Shift+`f` the selection, `v` levels the view, `,` and `.` walk the view
 * history. (None clash with the editor's own global shortcuts.) A press with Ctrl/Meta is never ours (browser and app chords).
 */
export function keyboardAction(e: KeyPress): NavAction | null {
  if (e.ctrlKey || e.metaKey) return null;
  if (e.altKey) return null;
  const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[
    e.key as 'ArrowLeft'
  ];
  if (arrow) {
    return e.shiftKey
      ? { type: 'pan', dx: arrow[0]! * KEY_PAN_FRACTION, dy: arrow[1]! * KEY_PAN_FRACTION }
      : { type: 'orbit', dx: arrow[0]! * KEY_ORBIT_STEP, dy: arrow[1]! * KEY_ORBIT_STEP };
  }
  switch (e.key) {
    case '+':
    case '=':
      return { type: 'zoom', factor: KEY_ZOOM_STEP };
    case '-':
    case '_':
      return { type: 'zoom', factor: 1 / KEY_ZOOM_STEP };
    case 'f':
      return { type: 'fit' };
    case 'F':
      return { type: 'fitSelection' };
    case 'v':
    case 'V':
      return { type: 'level' };
    case ',':
      return { type: 'back' };
    case '.':
      return { type: 'forward' };
    default:
      return null;
  }
}
