import { describe, expect, it } from 'vitest';
import { installTranslateSafeDom } from './translate-safe-dom';

describe('installTranslateSafeDom', () => {
  installTranslateSafeDom();

  it('ignores removing a node a translator already moved', () => {
    const parent = document.createElement('div');
    const text = document.createTextNode('Add cross-section here');
    parent.appendChild(text);
    // What page translation does: wrap the text in its own element.
    const font = document.createElement('font');
    parent.replaceChild(font, text);
    font.appendChild(text);
    expect(() => parent.removeChild(text)).not.toThrow();
    expect(font.contains(text)).toBe(true);
  });

  it('ignores inserting before a node that moved', () => {
    const parent = document.createElement('div');
    const stray = document.createElement('span');
    const node = document.createElement('b');
    expect(() => parent.insertBefore(node, stray)).not.toThrow();
  });

  it('still removes and inserts normally', () => {
    const parent = document.createElement('div');
    const a = parent.appendChild(document.createElement('i'));
    const b = parent.insertBefore(document.createElement('u'), a);
    expect(parent.firstChild).toBe(b);
    parent.removeChild(a);
    expect(parent.childNodes.length).toBe(1);
  });

  it('is safe to install twice', () => {
    expect(() => installTranslateSafeDom()).not.toThrow();
  });
});
