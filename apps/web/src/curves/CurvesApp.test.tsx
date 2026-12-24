// SPDX-License-Identifier: GPL-3.0-or-later
/** The new engine's screen and its editors, on the engine itself with no worker between; the 3D view is a stand-in. */
import type { SurfaceViewProps } from '@openshaper/render3d/surface-view';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { draw } from '../workers/nurbs-curves';
import { STEPS } from '../workspace/step-list';
import { CurvesApp } from './CurvesApp';
import type { SpawnCurvesWorker } from './drawer';
import { readCurve, STARTERS } from './engine';
import { outlineBounds } from './outline-view';
import { sideBounds } from './side-view';
import { fitToBounds, worldToScreen } from '@openshaper/render2d/viewport';

const seen: SurfaceViewProps[] = [];
vi.mock('@openshaper/render3d/surface-view', () => ({
  default: (props: SurfaceViewProps) => {
    seen.push(props);
    return null;
  },
}));

const spawn: SpawnCurvesWorker = ({ onDrawn }) => ({
  post: (step) => void setTimeout(() => act(() => onDrawn(draw(step)))),
  close: () => {},
});

const { board } = STARTERS[0]!;
// what `useElementSize` gives where there is no layout, and the drawing's own margin
const vp = fitToBounds(sideBounds(board), 600, 200, 36);
const at = (curve: 'rocker' | 'deck', i: number, up = 0) => {
  const [share, y] = board[curve][i]!;
  const p = worldToScreen(vp, { x: share * board.length, y: y + up });
  return { clientX: p.x, clientY: p.y };
};
const pointer = { pointerId: 1, isPrimary: true, button: 0, pointerType: 'mouse' };
const drag = (curve: 'rocker' | 'deck', i: number, up: number) => {
  const canvas = screen.getByTestId('side-view');
  fireEvent.pointerDown(canvas, { ...pointer, ...at(curve, i) });
  fireEvent.pointerMove(canvas, { ...pointer, ...at(curve, i, up / 2) });
  fireEvent.pointerMove(canvas, { ...pointer, ...at(curve, i, up) });
  return () => fireEvent.pointerUp(canvas, { ...pointer, ...at(curve, i, up) });
};
const numbers = () => screen.getByTestId('curves-numbers').textContent;
/** What a number field of the panel shows. */
const field = (name: string) => Number(screen.getByLabelText<HTMLInputElement>(name).value);
const type = (name: string, value: string) => {
  const input = screen.getByLabelText(name);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter' });
};
const undoOff = () => screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled');
const top = (): number => {
  const z = seen.at(-1)!.surface!.mesh.positions;
  let most = -Infinity;
  for (let i = 2; i < z.length; i += 3) most = Math.max(most, z[i]!);
  return most;
};

beforeEach(() => {
  seen.length = 0;
  localStorage.clear();
  HTMLCanvasElement.prototype.setPointerCapture = () => {};
  // desktop
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width: 1024px'),
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const goTo = (step: string) => fireEvent.click(screen.getByRole('button', { name: step }));

/** The screen at the step of the rocker. */
async function open() {
  await openOutline();
  goTo('Rocker and foil');
}
/** The screen as it opens: at the outline. */
async function openOutline() {
  render(<CurvesApp spawn={spawn} />);
  await waitFor(() => expect(numbers()).toContain('29.3L'));
}

const above = fitToBounds(outlineBounds(board), 600, 200, 36);
const pullOut = (i: number, out: number) => {
  const canvas = screen.getByTestId('outline-view');
  const p = board.outline.points[i]!;
  const to = (more: number) => {
    const { x, y } = worldToScreen(above, { x: p.at * board.length, y: p.out + more });
    return { ...pointer, clientX: x, clientY: y };
  };
  fireEvent.pointerDown(canvas, to(0));
  fireEvent.pointerMove(canvas, to(out / 2));
  fireEvent.pointerMove(canvas, to(out));
  return () => fireEvent.pointerUp(canvas, to(out));
};
/** Half the width of the board on the screen. */
const half = (): number => {
  const p = seen.at(-1)!.surface!.mesh.positions;
  let most = 0;
  for (let i = 1; i < p.length; i += 3) most = Math.max(most, Math.abs(p[i]!));
  return most;
};
/** The point of the outline that is at the widest place. */
const widest = board.outline.points.reduce((a, p, i, all) => (p.out > all[a]!.out ? i : a), 0);

it('opens at the outline, and widens the 3D board as its widest point is dragged, in one step', async () => {
  await openOutline();
  const was = half();
  expect(field('Width')).toBe(489);
  const release = pullOut(widest, 2);
  await waitFor(() => expect(half()).toBeCloseTo(was + 2, 1));
  release();
  expect(field('Width')).toBeCloseTo(529, -1);
  expect(field('Width here')).toBeCloseTo(529, -1);
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  await waitFor(() => expect(half()).toBeCloseTo(was, 6));
  expect(field('Width')).toBe(489);
  expect(undoOff()).toBe(true);
});

it('puts a usual nose and tail on the board, and says when it is not at one', async () => {
  await openOutline();
  const note = (end: string) => screen.getByTestId(`curves-${end}-width-note`).textContent;
  const on = (end: string, id: string) =>
    screen.getByTestId(`curves-${end}-width-${id}`).getAttribute('aria-pressed');
  expect([on('nose', 'narrow'), on('tail', 'medium')]).toEqual(['true', 'true']);
  expect(note('nose') + note('tail')!).not.toContain('Not at');
  // a pointed nose has no clean line that wide
  const off = (end: string) =>
    screen.getByTestId(`curves-${end}-width-extraWide`).hasAttribute('disabled');
  expect([off('nose'), off('tail')]).toEqual([true, false]);
  expect(note('nose')).toContain('A greyed width');
  for (const end of ['nose', 'tail']) {
    fireEvent.click(screen.getByTestId(`curves-${end}-width-wide`));
    expect(on(end, 'wide')).toBe('true');
    expect(field('Width')).toBe(489);
  }
  expect(note('nose') + note('tail')!).not.toContain('Not at');
  fireEvent.click(screen.getByRole('button', { name: 'Fine tune' }));
  type('Width at the nose', '340');
  expect(field('Width at the nose')).toBe(340);
  expect(note('nose')).toContain('Not at the usual numbers');
});

it('takes a typed length and width, each without the other', async () => {
  await openOutline();
  type('Length', '1900');
  expect([field('Length'), field('Width')]).toEqual([1900, 489]);
  for (const end of ['nose', 'tail'])
    expect(screen.getByTestId(`curves-${end}-width-note`).textContent).not.toContain('Not at');
  type('Width', '520');
  expect([field('Length'), field('Width')]).toEqual([1900, 520]);
  await waitFor(() => expect(half()).toBeCloseTo(26, 1));
});

it('takes the numbers of a point of the outline, moves it with the arrow keys, adds one and deletes it', async () => {
  await openOutline();
  pullOut(2, 0)();
  type('Width here', '390');
  type('From the tail', '400');
  expect([field('Width here'), field('From the tail')]).toEqual([390, 400]);
  expect(screen.queryByLabelText('Corner radius')).toBeNull();
  fireEvent.keyDown(window, { key: 'ArrowUp' });
  fireEvent.keyUp(window, { key: 'ArrowUp' });
  expect(field('Width here')).toBeGreaterThan(390);
  fireEvent.click(screen.getByRole('button', { name: 'Add a point' }));
  expect(field('From the tail')).toBeGreaterThan(400);
  fireEvent.keyDown(window, { key: 'Delete' });
  expect(screen.queryByRole('region', { name: 'Chosen point' })).toBeNull();
  // the corner of the squash has a radius to type, and is not to be deleted
  pullOut(1, 0)();
  type('Corner radius', '15');
  expect(field('Corner radius')).toBe(15);
  expect(screen.getByRole('button', { name: 'Delete this point' }).hasAttribute('disabled')).toBe(
    true,
  );
});

it('says that a held outline cannot be built once the hand rests, and that it can when it is pulled back', async () => {
  await openOutline();
  const canvas = screen.getByTestId('outline-view');
  const refusal = () => screen.getByTestId('curves-refusal').textContent;
  // the rail behind the widest place, all but on the stringer
  const release = pullOut(2, -24);
  await waitFor(() => expect(refusal()).toContain('cannot be built'));
  const back = worldToScreen(above, {
    x: board.outline.points[2]!.at * board.length,
    y: board.outline.points[2]!.out,
  });
  fireEvent.pointerMove(canvas, { ...pointer, clientX: back.x, clientY: back.y });
  await waitFor(() => expect(refusal()).toBe(''));
  release();
  await waitFor(() => expect(numbers()).toContain('29.3L'));
  expect(refusal()).toBe('');
  expect(field('Width')).toBe(489);
});

it('puts a usual tail on in one step, greys the pins a wide tail cannot have, and says when it is no longer usual', async () => {
  await openOutline();
  const tail = (id: string) => screen.getByTestId(`curves-tail-${id}`);
  const text = () => screen.getByTestId('curves-tail-note').textContent!;
  expect(tail('squash').getAttribute('aria-pressed')).toBe('true');
  expect(text()).not.toContain('Not at');
  expect(tail('pin').hasAttribute('disabled')).toBe(false);
  fireEvent.click(tail('pin'));
  expect(tail('pin').getAttribute('aria-pressed')).toBe('true');
  await waitFor(() => expect(numbers()).toContain('L'));
  expect(screen.getByTestId('curves-refusal').textContent).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(tail('squash').getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByTestId('curves-tail-width-wide'));
  expect(tail('pin').hasAttribute('disabled')).toBe(true);
  expect(text()).toContain('A greyed tail needs a narrower tail width.');
  pullOut(1, 0)();
  type('Corner radius', '20');
  expect(text()).toContain('Not at the usual numbers');
});

it('goes from step to step by its button and its key, and the chosen point stays behind', async () => {
  await openOutline();
  pullOut(3, 0)();
  expect(screen.queryByRole('region', { name: 'Chosen point' })).not.toBeNull();
  fireEvent.keyDown(window, { key: STEPS.find((s) => s.id === 'rocker')!.key });
  expect(screen.queryByTestId('side-view')).not.toBeNull();
  expect(screen.queryByRole('region', { name: 'Chosen point' })).toBeNull();
  goTo('Outline and tail');
  expect(screen.queryByTestId('outline-view')).not.toBeNull();
  expect(undoOff()).toBe(true);
});

it('lifts the nose of the 3D board as its rocker point is dragged, holds the board still, and undoes it in one step', async () => {
  await open();
  const was = top();
  const { centre } = seen.at(-1)!.surface!;
  const release = drag('rocker', board.rocker.length - 1, 3);
  await waitFor(() => expect(top()).toBeCloseTo(was + 3, 0));
  release();
  // the point chosen by the drag has opened Fine tune
  await waitFor(() => expect(field('Nose height')).toBeCloseTo(170, -1));
  expect(field('Thickness')).toBe(62);
  expect(seen.at(-1)!.surface!.centre).toEqual(centre);
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  await waitFor(() => expect(top()).toBeCloseTo(was, 6));
  expect(field('Nose height')).toBe(140);
  expect(undoOff()).toBe(true);
});

it('says why a board cannot be built, takes it back on letting go, and leaves no step', async () => {
  await open();
  const release = drag('deck', 2, -8);
  await waitFor(() =>
    expect(screen.getByTestId('curves-refusal').textContent).toMatch(/cannot be built.*deck meets/),
  );
  release();
  await waitFor(() =>
    expect(screen.getByTestId('curves-refusal').textContent).toMatch(/taken back.*deck meets/),
  );
  expect(field('Thickness')).toBe(62);
  expect(undoOff()).toBe(true);
});

it('opens another starting board, which can be undone', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Board'), { target: { value: 'Longboard' } });
  await waitFor(() => expect(numbers()).toContain('73.8L'));
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(numbers()).toContain('29.3L'));
});

it('puts a usual rocker on the board, and says when the board is not at one', async () => {
  await open();
  const nose = () => screen.getByTestId('curves-nose-rocker-note').textContent;
  expect(screen.getByTestId('curves-nose-rocker-high').getAttribute('aria-pressed')).toBe('true');
  expect(nose()).not.toContain('Not at');
  const was = top();
  fireEvent.click(screen.getByTestId('curves-nose-rocker-low'));
  await waitFor(() => expect(top()).toBeLessThan(was - 2));
  expect(screen.getByTestId('curves-nose-rocker-low').getAttribute('aria-pressed')).toBe('true');
  expect(nose()).not.toContain('Not at');
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  await waitFor(() => expect(top()).toBeCloseTo(was, 6));
  drag('rocker', board.rocker.length - 1, 0.5)();
  expect(nose()).toContain('Not at the usual numbers');
});

it('takes typed numbers: the thickness, an end, and the chosen point', async () => {
  await open();
  type('Thickness', '65');
  await waitFor(() => expect(numbers()).not.toContain('29.3L'));
  expect(field('Thickness')).toBe(65);
  drag('rocker', 1, 0)();
  type('Tail height', '50');
  expect(field('Tail height')).toBe(50);
  type('Rocker here', '20');
  expect(field('Rocker here')).toBe(20);
  type('From the tail', '500');
  expect(field('From the tail')).toBe(500);
  type('From the tail', 'nonsense');
  expect(field('From the tail')).toBe(500);
});

it('adds a point that changes nothing, moves it with the arrow keys as one step, and deletes it', async () => {
  await open();
  const was = top();
  fireEvent.click(screen.getByRole('button', { name: 'Fine tune' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add a point' }));
  const chosen = () => screen.queryByRole('region', { name: 'Chosen point' });
  expect(chosen()).not.toBeNull();
  await waitFor(() => expect(top()).toBeCloseTo(was, 6));
  const before = field('Rocker here');
  for (let i = 0; i < 4; i++) fireEvent.keyDown(window, { key: 'ArrowUp' });
  fireEvent.keyUp(window, { key: 'ArrowUp' });
  expect(field('Rocker here')).toBeCloseTo(before + 2, 0);
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  expect(field('Rocker here')).toBe(before);
  fireEvent.keyDown(window, { key: 'Delete' });
  expect(chosen()).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(undoOff()).toBe(true);
});

it('adds a point where the line is double-clicked, and none beside it', async () => {
  await open();
  const canvas = screen.getByTestId('side-view');
  const share = 0.4;
  const y = readCurve(board.rocker, board.length)(share);
  const p = worldToScreen(vp, { x: share * board.length, y });
  fireEvent.doubleClick(canvas, { clientX: p.x, clientY: p.y - 60 });
  expect(undoOff()).toBe(true);
  fireEvent.doubleClick(canvas, { clientX: p.x, clientY: p.y });
  expect(field('From the tail')).toBeCloseTo(share * board.length * 10, 0);
});

it('stores nothing', async () => {
  await open();
  drag('rocker', 0, 2)();
  await waitFor(() => expect(field('Tail height')).toBeCloseTo(83.1, 0));
  expect(Object.keys(localStorage)).toEqual([]);
});

it('is for looking at on a phone', async () => {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('max-width'),
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  render(<CurvesApp spawn={spawn} />);
  await waitFor(() => expect(seen.at(-1)?.surface).toBeTruthy());
  const was = top();
  pullOut(widest, 2)();
  goTo('Rocker and foil');
  drag('rocker', 0, 2)();
  expect(top()).toBe(was);
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
});

it('says so when the engine does not start', async () => {
  const none: SpawnCurvesWorker = () => {
    throw new Error('no workers here');
  };
  render(<CurvesApp spawn={none} />);
  await screen.findByText(/did not start/);
});
