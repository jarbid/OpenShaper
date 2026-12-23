// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The step table is read by the list, the keys, the drawing and the tap, so a mistake in it is a
 * mistake in all four. These pin what each entry must hold.
 */
import { describe, expect, it } from 'vitest';
import {
  BUILD_ENTRY,
  DEFAULT_STEP,
  DESIGN_STEPS,
  isStepId,
  stepById,
  WORKSPACE_ENTRIES,
} from './steps';

const EDITORS = ['outline', 'rocker', 'crossSection', 'railMap'];

describe('the list', () => {
  it('is the seven design steps, then Build, in the order the list shows', () => {
    expect(WORKSPACE_ENTRIES.map((e) => e.label)).toEqual([
      'Outline',
      'Tail',
      'Rocker and foil',
      'Deck',
      'Bottom',
      'Rails',
      'Fins',
      'Build',
    ]);
    expect(WORKSPACE_ENTRIES.at(-1)).toBe(BUILD_ENTRY);
  });

  it('has a unique id for every entry', () => {
    const ids = WORKSPACE_ENTRIES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every entry a label and an icon', () => {
    for (const e of WORKSPACE_ENTRIES) {
      expect(e.label.trim().length, e.id).toBeGreaterThan(0);
      expect(e.icon, e.id).toBeTruthy();
    }
  });

  it('starts on the outline', () => {
    expect(DEFAULT_STEP).toBe('outline');
    expect(DESIGN_STEPS[0]!.id).toBe('outline');
  });
});

describe('a design step', () => {
  it('has the keys 1 to 7, in order, one each', () => {
    expect(DESIGN_STEPS.map((s) => s.key)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
  });

  it('has a drawing in an editor the app has, with a heading', () => {
    for (const s of DESIGN_STEPS) {
      expect(EDITORS, s.id).toContain(s.drawing.editor);
      expect(s.drawing.title.trim().length, s.id).toBeGreaterThan(0);
    }
  });

  it('names the curve a cross-section drawing edits, and only a cross-section drawing does', () => {
    for (const s of DESIGN_STEPS) {
      if (s.drawing.editor === 'crossSection') {
        expect(['deck', 'bottom', null], s.id).toContain(s.drawing.curve);
      } else {
        expect(s.drawing.curve, s.id).toBeUndefined();
      }
    }
    const curve = (id: Parameters<typeof stepById>[0]) => stepById(id).drawing.curve;
    expect(curve('deck')).toBe('deck');
    expect(curve('bottom')).toBe('bottom');
    expect(curve('rails')).toBeUndefined();
  });

  it('draws what the brief says', () => {
    const editor = (id: Parameters<typeof stepById>[0]) => stepById(id).drawing.editor;
    expect(editor('outline')).toBe('outline');
    expect(editor('rocker')).toBe('rocker');
    expect(editor('tail')).toBe('outline');
    expect(editor('fins')).toBe('outline');
    expect(editor('deck')).toBe('crossSection');
    expect(editor('bottom')).toBe('crossSection');
    expect(editor('rails')).toBe('railMap');
  });
});

describe('lookups', () => {
  it('know a step id from anything else', () => {
    for (const s of DESIGN_STEPS) expect(isStepId(s.id)).toBe(true);
    for (const v of ['build', 'specs', '', 'Outline', null, 3, undefined]) {
      expect(isStepId(v), String(v)).toBe(false);
    }
  });

  it('throw on an id that is not there', () => {
    expect(() => stepById('nope' as never)).toThrow(/Unknown workspace step/);
  });
});
