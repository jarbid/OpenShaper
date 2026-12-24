// SPDX-License-Identifier: GPL-3.0-or-later
/** The first editor of the new engine, on the engine itself with no worker between; the 3D view is a stand-in. */
import type { SurfaceViewProps } from '@openshaper/render3d/surface-view';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { draw } from '../workers/nurbs-curves';
import { CurvesApp } from './CurvesApp';
import type { SpawnCurvesWorker } from './drawer';
import { readCurve, STARTERS } from './engine';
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

async function open() {
  render(<CurvesApp spawn={spawn} />);
  await waitFor(() => expect(numbers()).toContain('29.6L'));
}

it('lifts the nose of the 3D board as its rocker point is dragged, holds the board still, and undoes it in one step', async () => {
  await open();
  const was = top();
  const { centre } = seen.at(-1)!.surface!;
  const release = drag('rocker', board.rocker.length - 1, 3);
  await waitFor(() => expect(top()).toBeCloseTo(was + 3, 0));
  release();
  // the point chosen by the drag has opened Fine tune
  await waitFor(() => expect(field('Nose height')).toBeCloseTo(144, -1));
  expect(field('Thickness')).toBe(61);
  expect(seen.at(-1)!.surface!.centre).toEqual(centre);
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  await waitFor(() => expect(top()).toBeCloseTo(was, 6));
  expect(field('Nose height')).toBe(114);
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
  expect(field('Thickness')).toBe(61);
  expect(undoOff()).toBe(true);
});

it('opens another starting board, which can be undone', async () => {
  await open();
  fireEvent.change(screen.getByLabelText('Board'), { target: { value: 'Longboard' } });
  await waitFor(() => expect(numbers()).toContain('73.9L'));
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(numbers()).toContain('29.6L'));
});

it('puts a usual rocker on the board, and says when the board is not at one', async () => {
  await open();
  const nose = () => screen.getByTestId('curves-nose-rocker-note').textContent;
  expect(screen.getByTestId('curves-nose-rocker-medium').getAttribute('aria-pressed')).toBe('true');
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
  await waitFor(() => expect(numbers()).not.toContain('29.6L'));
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
  await waitFor(() => expect(field('Tail height')).toBeCloseTo(71.2, 0));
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
