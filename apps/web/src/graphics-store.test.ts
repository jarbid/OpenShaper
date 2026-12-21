import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GRAPHICS,
  MAX_IMAGE_DECALS,
  MAX_STRIPES,
  isDecal,
  isStripe,
  type Layer,
} from '@openshaper/kernel';
import { graphicsStore } from './graphics-store';
import { boardStore } from './store';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const design = () => boardStore.getState().graphics;
const layers = () => design().layers;
const ids = (ls: readonly Layer[] = layers()) => ls.map((l) => l.id);
const stripe = (i = 0) => layers().filter(isStripe)[i]!;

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
    expect(layers()).toHaveLength(1);
    expect(graphicsStore.get().canUndo).toBe(true);
    graphicsStore.undo();
    expect(layers()).toHaveLength(0);
    expect(graphicsStore.get().canRedo).toBe(true);
    graphicsStore.redo();
    expect(stripe().color).toBe('#112233');
    // Graphics edits never land on the shape undo stack.
    expect(boardStore.getState().past.length).toBe(boardPast);
  });

  it('merges a burst of edits to one thing into one undo step', () => {
    const id = graphicsStore.addStripe()!;
    vi.advanceTimersByTime(2000);
    for (const w of [1, 2, 3, 4]) {
      graphicsStore.updateLayer(id, { width: w });
      vi.advanceTimersByTime(50);
    }
    expect(stripe().width).toBe(4);
    graphicsStore.undo();
    // One undo reverts the whole slider drag, not just the last notch.
    expect(stripe().width).toBe(2);
  });

  it('a different thing is a separate step', () => {
    const a = graphicsStore.addStripe()!;
    vi.advanceTimersByTime(2000);
    graphicsStore.updateLayer(a, { width: 5 });
    graphicsStore.updateLayer(a, { color: '#abcdef' });
    graphicsStore.undo();
    expect(stripe().color).not.toBe('#abcdef');
    expect(stripe().width).toBe(5);
  });

  it('drops the history when another board is opened', () => {
    graphicsStore.addStripe();
    // What opening another board does to the document's design.
    boardStore.getState().setGraphics({ ...DEFAULT_GRAPHICS });
    expect(graphicsStore.get().canUndo).toBe(false);
  });

  it('undoes a reorder', () => {
    const a = graphicsStore.addStripe()!;
    const b = graphicsStore.addStripe()!;
    vi.advanceTimersByTime(2000);
    graphicsStore.moveLayer(a, 'up');
    expect(ids()).toEqual([b, a]);
    graphicsStore.undo();
    expect(ids()).toEqual([a, b]);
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
    const s = stripe();
    expect(s).toMatchObject({ guide: 'custom', side: 'bottom' });
    expect(s.points).toEqual([
      { x: 10, y: 5 },
      { x: 50, y: 6.3 },
      { x: 90, y: 4 },
    ]);
    expect(graphicsStore.get().draft).toEqual([]);
    expect(graphicsStore.get().selected).toBe(s.id);
  });

  it('a line of fewer than two points draws nothing and is not kept', () => {
    graphicsStore.setTool('pinline');
    graphicsStore.addDraftPoint({ x: 10, y: 5 });
    graphicsStore.commitDraft();
    expect(layers()).toEqual([]);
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
    expect(stripe()).toMatchObject({ guide: 'outline' });
  });

  it('caps stripes and image decals', () => {
    for (let i = 0; i < MAX_STRIPES + 3; i++) graphicsStore.addStripe();
    expect(layers().filter(isStripe)).toHaveLength(MAX_STRIPES);
    for (let i = 0; i < MAX_IMAGE_DECALS + 3; i++) {
      graphicsStore.addDecal(190, { shape: 'image', image: PNG }, false);
    }
    expect(layers().filter((l) => isDecal(l) && l.shape === 'image')).toHaveLength(
      MAX_IMAGE_DECALS,
    );
    expect(graphicsStore.canAddDecal(true)).toBe(false);
    expect(graphicsStore.canAddDecal(false)).toBe(true);
  });

  it('places an armed decal and follows it to the face it landed on', () => {
    const id = graphicsStore.addDecal(190)!;
    expect(graphicsStore.get().placing).toBe(id);
    graphicsStore.place({ x: 33.33, y: -4.44, side: 'bottom' });
    expect(layers()[0]).toMatchObject({ x: 33.3, y: -4.4, side: 'bottom' });
    expect(graphicsStore.get().placing).toBeNull();
    expect(graphicsStore.get().side).toBe('bottom');
  });

  it('a drag is one undo step', () => {
    const id = graphicsStore.addDecal(190, {}, false)!;
    vi.advanceTimersByTime(2000);
    for (const x of [10, 20, 30]) graphicsStore.moveDecal(id, x, 0);
    graphicsStore.undo();
    expect((layers()[0] as { x: number }).x).toBe(95);
  });

  it('forgets the selection when its layer goes', () => {
    const id = graphicsStore.addDecal(190, {}, false)!;
    expect(graphicsStore.get().selected).toBe(id);
    graphicsStore.removeLayer(id);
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

  it('picking a tool disarms a decal waiting to be placed', () => {
    graphicsStore.addDecal(190);
    graphicsStore.setTool('pinline');
    expect(graphicsStore.get().placing).toBeNull();
  });
});

describe('graphics store: the layer stack', () => {
  it('puts new layers on top, in the order they were made', () => {
    const a = graphicsStore.addStripe()!;
    const b = graphicsStore.addDecal(190, {}, false)!;
    const c = graphicsStore.addBorder()!;
    expect(ids()).toEqual([a, b, c]);
  });

  it('shows and hides a layer, and keeps it in the stack', () => {
    const a = graphicsStore.addStripe()!;
    graphicsStore.toggleVisible(a);
    expect(stripe().visible).toBe(false);
    expect(layers()).toHaveLength(1);
    graphicsStore.toggleVisible(a);
    expect(stripe().visible).toBe(true);
  });

  it('a locked layer refuses edits, moves, a drag and removal, but can be renamed and unlocked', () => {
    const a = graphicsStore.addStripe()!;
    const b = graphicsStore.addStripe()!;
    graphicsStore.toggleLocked(a);
    graphicsStore.updateLayer(a, { width: 9 });
    graphicsStore.updateLayer(a, { blend: 'multiply' });
    graphicsStore.moveLayer(a, 'up');
    graphicsStore.removeLayer(a);
    expect(ids()).toEqual([a, b]);
    expect(stripe(0)).toMatchObject({ locked: true, width: 2, blend: 'source-over' });
    graphicsStore.updateLayer(a, { name: 'Keep' });
    expect(stripe(0).name).toBe('Keep');
    graphicsStore.toggleLocked(a);
    graphicsStore.updateLayer(a, { width: 9 });
    expect(stripe(0).width).toBe(9);
  });

  it('a locked decal cannot be dragged, placed or armed', () => {
    const id = graphicsStore.addDecal(190, {}, false)!;
    graphicsStore.toggleLocked(id);
    graphicsStore.moveDecal(id, 10, 10);
    expect((layers()[0] as { x: number }).x).toBe(95);
    graphicsStore.arm(id);
    expect(graphicsStore.get().placing).toBeNull();
  });

  it('moves a layer one step among the layers of its own face', () => {
    graphicsStore.setSide('deck');
    const a = graphicsStore.addStripe()!;
    graphicsStore.setSide('bottom');
    const x = graphicsStore.addStripe()!;
    graphicsStore.setSide('deck');
    const c = graphicsStore.addStripe()!;
    // Stack: a(deck) x(bottom) c(deck). Raising a must pass c, not stop under x.
    graphicsStore.moveLayer(a, 'up');
    expect(ids().filter((i) => i !== x)).toEqual([c, a]);
    expect(layers().find((l) => l.id === x)!.side).toBe('bottom');
  });

  it('duplicates a layer above itself and selects the copy', () => {
    const a = graphicsStore.addStripe({ width: 3 })!;
    graphicsStore.addStripe();
    graphicsStore.duplicateLayer(a);
    expect(layers()).toHaveLength(3);
    const copy = layers()[1]!;
    expect(copy.id).not.toBe(a);
    expect(copy).toMatchObject({ kind: 'stripe', width: 3 });
    expect(graphicsStore.get().selected).toBe(copy.id);
  });

  it('selecting a layer shows its face', () => {
    graphicsStore.setSide('bottom');
    const a = graphicsStore.addStripe()!;
    graphicsStore.setSide('deck');
    graphicsStore.select(a);
    expect(graphicsStore.get().side).toBe('bottom');
    graphicsStore.select('no-such-layer');
    expect(graphicsStore.get().selected).toBeNull();
  });

  it('records blend and opacity changes on the layer', () => {
    const a = graphicsStore.addStripe()!;
    graphicsStore.updateLayer(a, { blend: 'multiply', opacity: 40 });
    expect(stripe()).toMatchObject({ blend: 'multiply', opacity: 40 });
  });
});
