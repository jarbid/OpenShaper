// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fitName, type Measure } from './reel-draw';

/** A fixed-pitch stand-in for canvas text measurement: every character is 0.55 em wide. */
const measure: Measure = (text, size) => text.length * size * 0.55;
const MAX = 400;

describe('fitName', () => {
  it('returns no lines for a blank name', () => {
    expect(fitName('   ', MAX, measure).lines).toEqual([]);
  });

  it('keeps a short name on one line at the largest size', () => {
    const fit = fitName('Twin', MAX, measure);
    expect(fit.lines).toEqual(['Twin']);
    expect(fit.sizePx).toBe(92);
  });

  it('wraps on words and shrinks until at most three lines fit', () => {
    const fit = fitName('Spike Twin Fish Retro Keel 5 10', MAX, measure);
    expect(fit.lines.length).toBeGreaterThan(1);
    expect(fit.lines.length).toBeLessThanOrEqual(3);
    for (const l of fit.lines) expect(measure(l, fit.sizePx)).toBeLessThanOrEqual(MAX);
    expect(fit.lines.join(' ')).toBe('Spike Twin Fish Retro Keel 5 10');
  });

  it('collapses runs of whitespace', () => {
    expect(fitName('A   B', MAX, measure).lines).toEqual(['A B']);
  });

  it('never overflows the column: a long unbreakable word is cut with an ellipsis', () => {
    const fit = fitName('Supercalifragilisticexpialidocious-Longboard', MAX, measure);
    expect(fit.lines).toHaveLength(1);
    expect(fit.lines[0]!.endsWith('…')).toBe(true);
    expect(measure(fit.lines[0]!, fit.sizePx)).toBeLessThanOrEqual(MAX);
  });

  it('cuts a name that needs more than three lines at the floor size, ending in an ellipsis', () => {
    const fit = fitName(Array.from({ length: 40 }, (_, i) => `word${i}`).join(' '), MAX, measure);
    expect(fit.lines).toHaveLength(3);
    expect(fit.sizePx).toBe(52);
    expect(fit.lines[2]!.endsWith('…')).toBe(true);
    for (const l of fit.lines) expect(measure(l, fit.sizePx)).toBeLessThanOrEqual(MAX);
  });
});
