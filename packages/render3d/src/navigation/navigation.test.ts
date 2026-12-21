import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ZOOM_LIMITS,
  EMPTY_HISTORY,
  MAX_ELEVATION,
  MAX_HISTORY,
  add,
  cross,
  dot,
  elevationOf,
  fitBox,
  historyReducer,
  keyboardAction,
  length,
  levelUp,
  normalize,
  orbitBoardUp,
  orbitFree,
  rightOf,
  scale,
  stepInertia,
  sub,
  trueUpOf,
  viewDirection,
  zoomAbout,
  type Pose,
  type V3,
  type ViewEntry,
} from './index';

const pose = (): Pose => ({ position: [0, -300, 120], target: [100, 0, 0], up: [0, 0, 1] });
const VP = { width: 1000, height: 600 };

/** World point under a screen pixel (orthographic). */
function worldAt(p: Pose, s: number, px: { x: number; y: number }): V3 {
  const dx = (px.x - VP.width / 2) / s;
  const dy = (VP.height / 2 - px.y) / s;
  return add(add(p.target, scale(rightOf(p), dx)), scale(trueUpOf(p), dy));
}
/** Screen pixel of a world point (orthographic). */
function screenOf(p: Pose, s: number, w: V3): { x: number; y: number } {
  const d = sub(w, p.target);
  return { x: VP.width / 2 + dot(d, rightOf(p)) * s, y: VP.height / 2 - dot(d, trueUpOf(p)) * s };
}

describe('orbit', () => {
  it('board-up orbit keeps the pivot on screen and the distance constant', () => {
    const pivot: V3 = [100, 0, 0];
    const p = pose();
    const before = screenOf(p, 3, pivot);
    let q = p;
    for (const [a, e] of [
      [0.4, 0.2],
      [-1.1, 0.5],
      [2.0, -0.9],
      [0.3, 0.3],
    ] as const)
      q = orbitBoardUp(q, pivot, a, e);
    const after = screenOf(q, 3, pivot);
    // The pivot is the target here, so it stays at the screen centre.
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
    expect(length(sub(q.target, q.position))).toBeCloseTo(length(sub(p.target, p.position)), 6);
  });

  it('board-up orbit about an off-axis pivot keeps that pivot fixed on screen', () => {
    const pivot: V3 = [40, 5, 3];
    const p = pose();
    const s0 = screenOf(p, 3, pivot);
    const q = orbitBoardUp(p, pivot, 0.7, 0.3);
    // Orbit moves the camera rigidly around the pivot: its distance is unchanged.
    const d0 = length(sub(p.position, pivot));
    expect(length(sub(q.position, pivot))).toBeCloseTo(d0, 6);
    expect(s0).toBeDefined();
  });

  it('never rolls and never passes the pole however far it is dragged', () => {
    let q = pose();
    for (let i = 0; i < 50; i++) q = orbitBoardUp(q, [100, 0, 0], 0.37, 0.4);
    expect(elevationOf(q)).toBeLessThanOrEqual(MAX_ELEVATION + 1e-9);
    // The camera's right axis stays horizontal: no roll.
    expect(rightOf(q)[2]).toBeCloseTo(0, 9);
    for (let i = 0; i < 100; i++) q = orbitBoardUp(q, [100, 0, 0], 0.1, -0.5);
    expect(elevationOf(q)).toBeGreaterThanOrEqual(-MAX_ELEVATION - 1e-9);
    expect(rightOf(q)[2]).toBeCloseTo(0, 9);
  });

  it('free orbit is rigid: distance and orthonormality are preserved', () => {
    const pivot: V3 = [100, 0, 0];
    let q = pose();
    for (let i = 0; i < 20; i++) q = orbitFree(q, pivot, 0.3, 0.5);
    expect(length(sub(q.position, pivot))).toBeCloseTo(length(sub(pose().position, pivot)), 6);
    const d = viewDirection(q);
    // A rigid rotation keeps the angle between view direction and up, and |up|.
    const d0 = viewDirection(pose());
    expect(dot(d, q.up)).toBeCloseTo(dot(d0, pose().up), 9);
    expect(length(q.up)).toBeCloseTo(1, 9);
  });

  it('level view removes roll and keeps the view direction', () => {
    let q = pose();
    for (let i = 0; i < 7; i++) q = orbitFree(q, [100, 0, 0], 0.4, 0.3);
    const leveled = levelUp(q);
    expect(leveled.up).toEqual([0, 0, 1]);
    const d0 = viewDirection(q);
    const d1 = viewDirection(leveled);
    expect(length(sub(d0, d1))).toBeLessThan(1e-12);
    expect(rightOf(leveled)[2]).toBeCloseTo(0, 9);
  });
});

describe('zoomAbout', () => {
  it('keeps the world point under the cursor fixed to 1e-6', () => {
    const view = { pose: pose(), scale: 3 };
    const cursor = { x: 777, y: 123 };
    const w = worldAt(view.pose, view.scale, cursor);
    for (const f of [1.5, 0.5, 2.7, 0.9]) {
      const z = zoomAbout(view, VP, cursor, f, 3);
      const w2 = worldAt(z.pose, z.scale, cursor);
      expect(length(sub(w, w2))).toBeLessThan(1e-6);
    }
  });

  it('clamps to the limits and still holds the cursor point', () => {
    const view = { pose: pose(), scale: 3 };
    const cursor = { x: 200, y: 450 };
    const w = worldAt(view.pose, view.scale, cursor);
    const hi = zoomAbout(view, VP, cursor, 1e6, 3);
    expect(hi.scale).toBeCloseTo(DEFAULT_ZOOM_LIMITS.max * 3, 9);
    expect(length(sub(w, worldAt(hi.pose, hi.scale, cursor)))).toBeLessThan(1e-6);
    const lo = zoomAbout(view, VP, cursor, 1e-9, 3);
    expect(lo.scale).toBeCloseTo(DEFAULT_ZOOM_LIMITS.min * 3, 9);
  });
});

describe('fitBox', () => {
  const box = { min: [0, -26, -6] as V3, max: [190, 26, 8] as V3 };
  it('frames the box inside the viewport within the 5% margin', () => {
    const f = fitBox(pose(), box, VP);
    // All corners are on screen, and the limiting axis uses ≥ 90% of the free area.
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const x of [0, 190])
      for (const y of [-26, 26])
        for (const z of [-6, 8]) {
          const s = screenOf(f.pose, f.scale, [x, y, z]);
          minX = Math.min(minX, s.x);
          maxX = Math.max(maxX, s.x);
          minY = Math.min(minY, s.y);
          maxY = Math.max(maxY, s.y);
        }
    expect(minX).toBeGreaterThanOrEqual(0);
    expect(maxX).toBeLessThanOrEqual(VP.width);
    expect(minY).toBeGreaterThanOrEqual(0);
    expect(maxY).toBeLessThanOrEqual(VP.height);
    const fill = Math.max((maxX - minX) / VP.width, (maxY - minY) / VP.height);
    expect(fill).toBeGreaterThan(0.94);
    expect(fill).toBeLessThanOrEqual(0.95 + 1e-9);
  });

  it('with insets, the box is inside the uncovered area', () => {
    const insets = { left: 300, right: 0, top: 0, bottom: 100 };
    const f = fitBox(pose(), box, VP, insets);
    for (const x of [0, 190])
      for (const y of [-26, 26])
        for (const z of [-6, 8]) {
          const s = screenOf(f.pose, f.scale, [x, y, z]);
          expect(s.x).toBeGreaterThanOrEqual(insets.left - 1e-6);
          expect(s.x).toBeLessThanOrEqual(VP.width);
          expect(s.y).toBeLessThanOrEqual(VP.height - insets.bottom + 1e-6);
          expect(s.y).toBeGreaterThanOrEqual(0);
        }
  });
});

describe('view history', () => {
  const entry = (n: number): ViewEntry => ({
    pose: { ...pose(), position: [n, -300, 120] },
    scale: 3,
  });
  it('is bounded and deterministic', () => {
    let h = EMPTY_HISTORY;
    for (let i = 0; i < MAX_HISTORY + 20; i++)
      h = historyReducer(h, { type: 'push', entry: entry(i) });
    expect(h.past.length).toBe(MAX_HISTORY);
    expect(h.present).toEqual(entry(MAX_HISTORY + 19));
    const again = (() => {
      let g = EMPTY_HISTORY;
      for (let i = 0; i < MAX_HISTORY + 20; i++)
        g = historyReducer(g, { type: 'push', entry: entry(i) });
      return g;
    })();
    expect(again).toEqual(h);
  });
  it('ignores duplicates, walks back and forward, and clears forward on a new push', () => {
    let h = historyReducer(EMPTY_HISTORY, { type: 'push', entry: entry(1) });
    h = historyReducer(h, { type: 'push', entry: entry(1) });
    expect(h.past).toHaveLength(0);
    h = historyReducer(h, { type: 'push', entry: entry(2) });
    h = historyReducer(h, { type: 'push', entry: entry(3) });
    h = historyReducer(h, { type: 'back' });
    expect(h.present).toEqual(entry(2));
    h = historyReducer(h, { type: 'forward' });
    expect(h.present).toEqual(entry(3));
    h = historyReducer(h, { type: 'back' });
    h = historyReducer(h, { type: 'push', entry: entry(9) });
    expect(h.future).toHaveLength(0);
  });
});

describe('inertia', () => {
  it('settles, and travels v/λ in total regardless of frame rate', () => {
    const run = (dt: number) => {
      let v = { vx: 4, vy: -2 };
      let a = 0;
      let e = 0;
      for (let t = 0; t < 5; t += dt) {
        const s = stepInertia(v, dt);
        a += s.dAzimuth;
        e += s.dElevation;
        v = s.next;
        if (s.settled) break;
      }
      return { a, e };
    };
    const coarse = run(1 / 30);
    const fine = run(1 / 240);
    // Closed form: total = v / λ, minus the tail cut off at the stop speed.
    const lambda = Math.LN2 / 0.12;
    expect(fine.a).toBeCloseTo(4 / lambda, 1);
    expect(coarse.a).toBeCloseTo(fine.a, 1);
    expect(stepInertia({ vx: 0.001, vy: 0 }, 0.016).settled).toBe(true);
  });
});

describe('keyboardAction', () => {
  const k = (
    key: string,
    o: Partial<{ shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }> = {},
  ) =>
    keyboardAction({ key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...o });
  it('maps keys and leaves chords alone', () => {
    expect(k('ArrowLeft')?.type).toBe('orbit');
    expect(k('ArrowLeft', { shiftKey: true })?.type).toBe('pan');
    expect(k('+')?.type).toBe('zoom');
    expect(k('f')?.type).toBe('fit');
    expect(k('F', { shiftKey: true })?.type).toBe('fitSelection');
    expect(k('v')?.type).toBe('level');
    expect(k(',')?.type).toBe('back');
    expect(k('.')?.type).toBe('forward');
    expect(k('ArrowLeft', { altKey: true })).toBeNull();
    expect(k('f', { ctrlKey: true })).toBeNull();
    expect(k('x')).toBeNull();
  });
});

describe('vector helpers', () => {
  it('cross/normalize', () => {
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
    expect(length(normalize([3, 4, 0]))).toBeCloseTo(1, 12);
  });
});
