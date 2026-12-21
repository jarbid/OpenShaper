import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GRAPHICS, MAX_IMAGE_DECALS, MAX_STRIPES } from '@openshaper/kernel';
import { graphicsStore } from './graphics-store';
import { boardStore } from './store';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const design = () => boardStore.getState().graphics;

beforeEach(() => {
  vi.useFakeTimers();
  // A fresh document: a design the store did not write itself drops the history too.
  boardStore.getState().setGraphics({ ...DEFAULT_GRAPHICS });
  graphicsStore.setTool('select');
  graphicsStore.setSide('deck');
});
afterEach(() => vi.useRealTimers());

describe('graphics store: undo', () => {
  it('undoes and redoes a design edit, separately from the board history', () => {
    const boardPast = boardStore.getState().past.length;
    graphicsStore.addStripe({ color: '#112233' });
    expect(design().stripes).toHaveLength(1);
    expect(graphicsStore.get().canUndo).toBe(true);
    graphicsStore.undo();
    expect(design().stripes).toHaveLength(0);
    expect(graphicsStore.get().canRedo).toBe(true);
    graphicsStore.redo();
    expect(design().stripes[0]!.color).toBe('#112233');
    // Graphics edits never land on the shape undo stack.
    expect(boardStore.getState().past.length).toBe(boardPast);
  });

  it('merges a burst of edits to one thing into one undo step', () => {
    const id = graphicsStore.addStripe()!;
    vi.advanceTimersByTime(2000);
    for (const w of [1, 2, 3, 4]) {
      graphicsStore.updateStripe(id, { width: w });
      vi.advanceTimersByTime(50);
    }
    expect(design().stripes[0]!.width).toBe(4);
    graphicsStore.undo();
    // One undo reverts the whole slider drag, not just the last notch.
    expect(design().stripes[0]!.width).toBe(2);
  });

  it('a different thing is a separate step', () => {
    const a = graphicsStore.addStripe()!;
    vi.advanceTimersByTime(2000);
    graphicsStore.updateStripe(a, { width: 5 });
    graphicsStore.updateStripe(a, { color: '#abcdef' });
    graphicsStore.undo();
    expect(design().stripes[0]!.color).not.toBe('#abcdef');
    expect(design().stripes[0]!.width).toBe(5);
  });

  it('drops the history when another board is opened', () => {
    graphicsStore.addStripe();
    // What opening another board does to the document's design.
    boardStore.getState().setGraphics({ ...DEFAULT_GRAPHICS });
    expect(graphicsStore.get().canUndo).toBe(false);
  });
});

describe('graphics store: pinline tool', () => {
  it('commits the drawn points as one hand-drawn stripe on the current face', () => {
    graphicsStore.setSide('bottom');
    graphicsStore.setTool('pinline');
    graphicsStore.addDraftPoint({ x: 10.04, y: 5 });
    graphicsStore.addDraftPoint({ x: 50, y: 6.26 });
    graphicsStore.addDraftPoint({ x: 90, y: 4 });
    graphicsStore.commitDraft();
    const s = design().stripes[0]!;
    expect(s).toMatchObject({ guide: 'custom', side: 'bottom' });
    expect(s.points).toEqual([
      { x: 10, y: 5 },
      { x: 50, y: 6.3 },
      { x: 90, y: 4 },
    ]);
    expect(graphicsStore.get().draft).toEqual([]);
    expect(graphicsStore.get().selected).toEqual({ kind: 'stripe', id: s.id });
  });

  it('a line of fewer than two points draws nothing and is not kept', () => {
    graphicsStore.setTool('pinline');
    graphicsStore.addDraftPoint({ x: 10, y: 5 });
    graphicsStore.commitDraft();
    expect(design().stripes).toEqual([]);
    expect(graphicsStore.get().draft).toEqual([]);
  });

  it('removes the last point, and cancel throws the draft away', () => {
    graphicsStore.addDraftPoint({ x: 1, y: 1 });
    graphicsStore.addDraftPoint({ x: 2, y: 2 });
    graphicsStore.undoDraftPoint();
    expect(graphicsStore.get().draft).toHaveLength(1);
    graphicsStore.cancelDraft();
    expect(graphicsStore.get().draft).toEqual([]);
  });
});

describe('graphics store: decals and limits', () => {
  it('adds a border as an outline stripe', () => {
    graphicsStore.addBorder();
    expect(design().stripes[0]).toMatchObject({ guide: 'outline' });
  });

  it('caps stripes and image decals', () => {
    for (let i = 0; i < MAX_STRIPES + 3; i++) graphicsStore.addStripe();
    expect(design().stripes).toHaveLength(MAX_STRIPES);
    for (let i = 0; i < MAX_IMAGE_DECALS + 3; i++) {
      graphicsStore.addDecal(190, { shape: 'image', image: PNG }, false);
    }
    expect(design().decals.filter((d) => d.shape === 'image')).toHaveLength(MAX_IMAGE_DECALS);
    expect(graphicsStore.canAddDecal(true)).toBe(false);
    expect(graphicsStore.canAddDecal(false)).toBe(true);
  });

  it('places an armed decal and follows it to the face it landed on', () => {
    const id = graphicsStore.addDecal(190)!;
    expect(graphicsStore.get().placing).toBe(id);
    graphicsStore.place({ x: 33.33, y: -4.44, side: 'bottom' });
    expect(design().decals[0]).toMatchObject({ x: 33.3, y: -4.4, side: 'bottom' });
    expect(graphicsStore.get().placing).toBeNull();
    expect(graphicsStore.get().side).toBe('bottom');
  });

  it('a drag is one undo step', () => {
    const id = graphicsStore.addDecal(190, {}, false)!;
    vi.advanceTimersByTime(2000);
    for (const x of [10, 20, 30]) graphicsStore.moveDecal(id, x, 0);
    graphicsStore.undo();
    expect(design().decals[0]!.x).toBe(95);
  });

  it('forgets the selection when its item goes', () => {
    const id = graphicsStore.addDecal(190, {}, false)!;
    expect(graphicsStore.get().selected).toEqual({ kind: 'decal', id });
    graphicsStore.removeDecal(id);
    expect(graphicsStore.get().selected).toBeNull();
  });
});

describe('graphics store: tools', () => {
  it('adding a decal leaves the pinline tool, so the next click places it', () => {
    graphicsStore.setTool('pinline');
    graphicsStore.addDraftPoint({ x: 1, y: 1 });
    graphicsStore.addDecal(190);
    expect(graphicsStore.get().tool).toBe('select');
    expect(graphicsStore.get().draft).toEqual([]);
    expect(graphicsStore.get().placing).not.toBeNull();
  });
});
