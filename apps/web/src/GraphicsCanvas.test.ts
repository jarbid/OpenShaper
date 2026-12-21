import { describe, expect, it } from 'vitest';
import { makeDecal, makeStripe } from '@openshaper/kernel';
import { decalBox, hitDecal } from './GraphicsCanvas';

describe('hitDecal', () => {
  const a = makeDecal({ id: 'a', x: 50, y: 0, size: 10 }); // circle, radius 5
  const b = makeDecal({ id: 'b', shape: 'rect', x: 100, y: 0, size: 20, aspect: 0.5 }); // 20 x 10

  it('hits a circle inside its radius and not outside', () => {
    expect(hitDecal([a], 'deck', { x: 54, y: 2 })?.id).toBe('a');
    expect(hitDecal([a], 'deck', { x: 56, y: 0 })).toBeUndefined();
  });
  it('hits a rectangle by its width and height', () => {
    expect(hitDecal([b], 'deck', { x: 109, y: 4 })?.id).toBe('b');
    expect(hitDecal([b], 'deck', { x: 109, y: 6 })).toBeUndefined();
  });
  it('turns the box with the rotation (counter-clockwise from above on the deck)', () => {
    // A 20 x 10 box turned 90° is 10 wide and 20 tall.
    const r = { ...b, rotation: 90 };
    expect(hitDecal([r], 'deck', { x: 100, y: 9 })?.id).toBe('b');
    expect(hitDecal([r], 'deck', { x: 108, y: 0 })).toBeUndefined();
    expect(hitDecal([r], 'bottom', { x: 100, y: 9 })).toBeUndefined(); // other face
    const rb = { ...r, side: 'bottom' as const };
    expect(hitDecal([rb], 'bottom', { x: 100, y: 9 })?.id).toBe('b');
  });
  it('a quarter turn is the same either way for a symmetric box, a small one is not', () => {
    const r = { ...b, rotation: 30 };
    const flipped = { ...b, rotation: -30 };
    // The corner of the unrotated box at (+10, +5) moves to (cos30*10 - sin30*5, sin30*10 + cos30*5).
    const c = {
      x: 100 + 10 * Math.cos(Math.PI / 6) - 5 * Math.sin(Math.PI / 6) - 0.1,
      y: 10 * Math.sin(Math.PI / 6) + 5 * Math.cos(Math.PI / 6) - 0.1,
    };
    expect(hitDecal([r], 'deck', c)?.id).toBe('b');
    expect(hitDecal([flipped], 'deck', c)).toBeUndefined();
  });
  it('skips a hidden decal, but a locked one is still hit (selected, not moved)', () => {
    const hidden = makeDecal({ id: 'h', x: 50, y: 0, size: 10, visible: false });
    expect(hitDecal([hidden], 'deck', { x: 50, y: 0 })).toBeUndefined();
    // A hidden decal on top lets a click fall through to the visible one beneath it.
    expect(hitDecal([a, hidden], 'deck', { x: 50, y: 0 })?.id).toBe('a');
    const locked = makeDecal({ id: 'l', x: 50, y: 0, size: 10, locked: true });
    expect(hitDecal([locked], 'deck', { x: 50, y: 0 })?.id).toBe('l');
  });
  it('ignores stripes in a mixed stack', () => {
    const line = makeStripe({ id: 's' });
    expect(hitDecal([a, line], 'deck', { x: 50, y: 0 })?.id).toBe('a');
  });
  it('picks the top-most of overlapping decals', () => {
    const top = makeDecal({ id: 'top', x: 52, y: 0, size: 10 });
    expect(hitDecal([a, top], 'deck', { x: 51, y: 0 })?.id).toBe('top');
  });
  it('sizes a text decal from its length', () => {
    const t = makeDecal({ id: 't', shape: 'text', size: 5, text: 'SURFBOARDS' });
    expect(decalBox(t).w).toBeCloseTo(30);
    expect(decalBox(t).h).toBe(5);
  });
});
