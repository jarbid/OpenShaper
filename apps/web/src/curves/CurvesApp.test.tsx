// SPDX-License-Identifier: GPL-3.0-or-later
/** The new engine's screen and its editors, on the engine itself with no worker between; the 3D view is a stand-in. */
import type { SurfaceViewProps } from '@openshaper/render3d/surface-view';
import { setTail } from '@openshaper/store/curves';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createDraw } from '../workers/nurbs-curves';
import { STEPS } from '../workspace/step-list';
import { placeOf } from './board-points';
import { CurvesApp } from './CurvesApp';
import type { SpawnCurvesWorker } from './drawer';
import { READER, readCurve, STARTERS } from './engine';
import { notchPoints, outlineBounds } from './outline-view';
import { cutBounds, cutPoints, type CutPart } from './section-view';
import { sideBounds } from './side-view';
import { fitToBounds, worldToScreen } from '@openshaper/render2d/viewport';

const seen: SurfaceViewProps[] = [];
vi.mock('@openshaper/render3d/surface-view', () => ({
  default: (props: SurfaceViewProps) => {
    seen.push(props);
    return null;
  },
}));

const spawn: SpawnCurvesWorker = ({ onDrawn }) => {
  const draw = createDraw();
  return {
    post: (step) => void setTimeout(() => act(() => onDrawn(draw(step)))),
    close: () => {},
  };
};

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
const undo = () => fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
const undoOff = () => screen.getByRole('button', { name: 'Undo' }).hasAttribute('disabled');
const fineTune = () => fireEvent.click(screen.getByRole('button', { name: 'Fine tune' }));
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
  await waitFor(() => expect(numbers()).toContain('30.2L'));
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
  await waitFor(() => expect(numbers()).toContain('30.2L'));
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

it('gives a swallow the edge of a notch, and shapes its slope by its handles and its numbers', async () => {
  await openOutline();
  const edge = (id: string) => screen.queryByTestId(`curves-notch-${id}`);
  const on = (id: string) => edge(id)!.getAttribute('aria-pressed') === 'true';
  const text = () => screen.getByTestId('curves-notch-note').textContent!;
  const drawn = async () => {
    const before = seen.at(-1)!.surface;
    await waitFor(() => expect(seen.at(-1)!.surface).not.toBe(before));
  };
  /** Pulls the handle in the middle of a swallow as it comes, so far toward the nose, cm. */
  const pull = (by: number) => {
    const swallow = setTail(board, 'swallow', READER);
    const { slope } = createDraw()({ board: swallow, done: false });
    const from = placeOf(swallow, notchPoints(slope!)[1]!);
    const to = (share: number) => {
      const p = worldToScreen(above, { x: from.x + share * by, y: from.y });
      return { ...pointer, clientX: p.x, clientY: p.y };
    };
    const canvas = screen.getByTestId('outline-view');
    fireEvent.pointerDown(canvas, to(0));
    fireEvent.pointerMove(canvas, to(0.5));
    fireEvent.pointerMove(canvas, to(1));
    fireEvent.pointerUp(canvas, to(1));
  };
  expect(edge('rolled')).toBeNull();
  fireEvent.click(screen.getByTestId('curves-tail-swallow'));
  await drawn();
  expect([on('rolled'), text().includes('Not at')]).toEqual([true, false]);
  fineTune();
  expect([field('Slope at the tips'), field('Slope in the middle')]).toEqual([10, 20]);
  pull(-1);
  expect(field('Slope in the middle')).toBeCloseTo(10, 1);
  expect(text()).toContain('Not at the usual numbers');
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  fireEvent.keyUp(window, { key: 'ArrowRight' });
  expect(field('Slope in the middle')).toBeCloseTo(10.5, 1);
  undo();
  undo();

  expect(screen.queryByTestId('notch-room')).toBeNull();
  type('Slope in the middle', '100');
  await waitFor(() =>
    expect(screen.getByTestId('notch-room').textContent).toMatch(
      /room for 2\d\.\d mm in the middle/,
    ),
  );
  expect(field('Slope in the middle')).toBe(100);
  fireEvent.click(edge('rail')!);
  expect([on('rail'), screen.queryByLabelText('Slope in the middle')]).toEqual([true, null]);
  fireEvent.click(screen.getByTestId('curves-tail-squash'));
  expect(edge('rolled')).toBeNull();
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
  expect(field('Thickness')).toBe(61.9);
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
  expect(field('Thickness')).toBe(61.9);
  expect(undoOff()).toBe(true);
});

it('opens another starting board, which can be undone', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'File' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Longboard' }));
  await waitFor(() => expect(numbers()).toContain('75.6L'));
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(numbers()).toContain('30.2L'));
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
  await waitFor(() => expect(numbers()).not.toContain('30.2L'));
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

/** The screen at a step that cuts the board across, with the board cut in the middle. */
async function openCut(step: 'Deck' | 'Bottom' | 'Rails') {
  await openOutline();
  goTo(step);
  await waitFor(() => expect(cutSize()).toContain('from the tail'));
}
const cutSize = () => screen.getByTestId('cut-size').textContent;
/** Pulls a point of the first board's cut in the middle by so much, cm: the deck's line, or the rail's point. */
const pullCut = (part: CutPart, i: number, out: number, up: number) => {
  const cut = { ...createDraw()({ board, done: false, cut: 0.5 }).cut!, board };
  const fit = fitToBounds(cutBounds(cut, part), 600, 200, 36);
  const from = placeOf(board, cutPoints(cut, part)[i]!);
  const to = (share: number) => {
    const p = worldToScreen(fit, { x: from.x + share * out, y: from.y + share * up });
    return { ...pointer, clientX: p.x, clientY: p.y };
  };
  const canvas = screen.getByTestId('section-view');
  fireEvent.pointerDown(canvas, to(0));
  fireEvent.pointerMove(canvas, to(0.5));
  fireEvent.pointerMove(canvas, to(1));
  return () => fireEvent.pointerUp(canvas, to(1));
};
/** A place on the small outline beside the cut, by its share of the length: it stands 200 px high with a margin of 14. */
const onPlan = (share: number, clientX = 14) => ({
  ...pointer,
  clientX,
  clientY: 100 + (0.5 - share) * 172,
});
const slideTo = (share: number) => {
  const plan = screen.getByTestId('cut-plan');
  fireEvent.pointerDown(plan, onPlan(share));
  fireEvent.pointerUp(plan, onPlan(share));
};
const cutFromTail = () => Number(screen.getByTestId('cut-line').getAttribute('aria-valuenow'));

it('puts a usual deck on, pulls a point of the cut, and takes its number', async () => {
  await openCut('Deck');
  const deck = (id: string) => screen.getByTestId(`curves-deck-${id}`).getAttribute('aria-pressed');
  const note = () => screen.getByTestId('curves-deck-note').textContent;
  expect(cutSize()).toBe('901.7 mm from the tail: 489.0 mm wide, 61.9 mm thick');
  expect([deck('medium'), note()!.includes('Not at')]).toEqual(['true', false]);
  // the board is marked in 3D where it is cut
  expect(seen.at(-1)!.mark).toBeTruthy();
  fireEvent.click(screen.getByTestId('curves-deck-domed'));
  expect(deck('domed')).toBe('true');
  await waitFor(() => expect(numbers()).not.toContain('30.2L'));
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(numbers()).toContain('30.2L'));

  const release = pullCut('deck', 1, 0, 0.5);
  release();
  // the point chosen by the drag has opened Fine tune: a deck that fell 14.3 mm there falls 5 mm less
  await waitFor(() => expect(field('Three quarters out')).toBeCloseTo(9.3, 1));
  expect(field('Half way out')).toBeCloseTo(4.5, 1);
  expect([deck('medium'), note()!.includes('Not at')]).toEqual(['true', true]);
  type('Three quarters out', '12');
  expect(field('Three quarters out')).toBe(12);
  // the same all along the board, which has one shape from tail to nose
  slideTo(0.2);
  await waitFor(() => expect(cutFromTail()).toBe(36));
  expect(field('Cut, from the tail')).toBeCloseTo(360.7, 1);
  expect(field('Three quarters out') / field('Half way out')).toBeCloseTo(12 / 4.54, 1);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(note()).not.toContain('Not at');
  expect(undoOff()).toBe(true);
});

it('gives a place of the deck its own shape, and takes it away again', async () => {
  await openCut('Deck');
  fireEvent.click(screen.getByRole('button', { name: 'Fine tune' }));
  type('Cut, from the tail', '600');
  fireEvent.click(screen.getByRole('button', { name: 'Give this place its own shape' }));
  type('Beside the rail', '10');
  expect(field('Beside the rail')).toBe(10);
  // half way to the nose it is half gone, and the nose keeps its own
  type('Cut, from the tail', '1200');
  const between = field('Beside the rail');
  type('Cut, from the tail', '1793');
  const nose = field('Beside the rail');
  slideTo(600 / 1803.4);
  expect(field('Cut, from the tail')).toBeCloseTo(600, 6);
  fireEvent.click(screen.getByRole('button', { name: 'Delete the shape of this place' }));
  expect(field('Beside the rail')).toBeGreaterThan(15);
  type('Cut, from the tail', '1200');
  expect(field('Beside the rail')).toBeGreaterThan(between + 2);
  type('Cut, from the tail', '1793');
  expect(field('Beside the rail')).toBeCloseTo(nose, 0);
});

it('opens the bottom of a board where its vee is, and of one with a concave in the middle there', async () => {
  await openCut('Bottom');
  expect(cutFromTail()).toBe(90);
  const open = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name: 'File' }));
    fireEvent.click(await screen.findByRole('menuitem', { name }));
  };
  await open('Fish');
  await waitFor(() => expect(cutFromTail()).toBe(27));
  await open('Longboard');
  await waitFor(() => expect(cutFromTail()).toBe(137));
  // from another step too, but not away from where somebody has cut it
  goTo('Deck');
  await open('Fish');
  await waitFor(() => expect(cutFromTail()).toBe(84));
  goTo('Bottom');
  expect(cutFromTail()).toBe(27);
  goTo('Deck');
  slideTo(0.8);
  goTo('Bottom');
  expect(cutFromTail()).toBe(134);
});

it('puts a usual bottom on, and shapes each concave and vee by its own depth, tail and handles', async () => {
  await openCut('Bottom');
  const on = (id: string) =>
    screen.getByTestId(`curves-bottom-${id}`).getAttribute('aria-pressed') === 'true';
  const usual = () =>
    !screen.getByTestId('curves-bottom-note').textContent!.includes('Not at the usual');
  const card = (i: number) => within(screen.getByTestId(`curves-contour-${i}`));
  const depth = (i: number) => Number(card(i).getByLabelText<HTMLInputElement>('Depth').value);
  expect([on('single-double'), usual(), depth(0), depth(1)]).toEqual([true, true, 3, 3]);
  await waitFor(() => expect(numbers()).toBe('Volume30.2LThinnest foam18.7 mm'));
  expect(cutSize()).toBe('901.7 mm from the tail: 489.0 mm wide, 61.9 mm thick');
  fireEvent.click(screen.getByTestId('curves-bottom-flat'));
  expect([on('flat'), usual(), screen.queryByTestId('curves-contour-0')]).toEqual([
    true,
    true,
    null,
  ]);
  expect(screen.queryByTestId('contour-tail')).toBeNull();
  await waitFor(() => expect(numbers()).not.toContain('foam'));
  // the hollow came off the thickness, which a calliper reads
  await waitFor(() => expect(cutSize()).toContain('64.9 mm thick'));
  expect(cutFromTail()).toBe(90);
  // a vee is nowhere near the middle, and the cut goes to where it is seen
  fireEvent.click(screen.getByTestId('curves-bottom-vee'));
  expect(cutFromTail()).toBe(29);
  await waitFor(() => expect(cutSize()).toContain('288.5 mm from the tail'));
  undo();
  undo();

  // the handles are the chosen one's
  const handle = (end: 'tail' | 'nose') => screen.getByTestId(`contour-${end}`);
  const says = () => handle('nose').getAttribute('aria-label');
  const from = (end: 'tail' | 'nose') => Number(handle(end).getAttribute('aria-valuenow'));
  expect(says()).toBe('Where the concave ends');
  fireEvent.pointerDown(screen.getByTestId('curves-contour-1'));
  expect(says()).toBe('Where the double concave ends');
  fireEvent.change(card(1).getByLabelText('Depth'), { target: { value: '6' } });
  fireEvent.keyDown(card(1).getByLabelText('Depth'), { key: 'Enter' });
  expect([depth(0), depth(1), usual()]).toEqual([3, 6, false]);
  undo();

  const off = (name: string) => card(1).getByRole('button', { name }).getAttribute('aria-pressed');
  expect([off('Runs off the tail'), from('tail')]).toEqual(['true', 0]);
  fireEvent.click(card(1).getByRole('button', { name: 'Fades out' }));
  expect([off('Fades out'), from('tail') > 0]).toEqual(['true', true]);
  undo();
  // a key brings it in from the tail too
  fireEvent.keyDown(handle('tail'), { key: 'ArrowUp' });
  expect(off('Fades out')).toBe('true');
  undo();
  expect(off('Runs off the tail')).toBe('true');

  const was = from('nose');
  const plan = screen.getByTestId('cut-plan');
  const at = {
    ...pointer,
    clientX: parseFloat(handle('nose').style.left),
    clientY: parseFloat(handle('nose').style.top),
  };
  fireEvent.pointerDown(plan, at);
  // 10 cm nearer the nose, and the cut stays
  fireEvent.pointerMove(plan, { ...at, clientY: at.clientY - (10 / board.length) * 172 });
  fireEvent.pointerUp(plan, at);
  expect(from('nose')).toBeCloseTo(was + 10, 0);
  expect(cutFromTail()).toBe(29);
  undo();
  expect([on('single-double'), usual(), undoOff()]).toEqual([true, true, true]);
});

it('shapes the bottom itself under Fine tune, adds a vee to it and deletes it', async () => {
  await openCut('Bottom');
  // nothing to take hold of on the drawing before
  pullCut('bottom', 1, 0, 0.3)();
  expect(undoOff()).toBe(true);
  fireEvent.click(screen.getByTestId('curves-bottom-flat'));
  fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
  fineTune();
  pullCut('bottom', 1, 0, 0.3)();
  expect(field('Three quarters out')).toBeCloseTo(3, 1);
  expect(screen.getByTestId('curves-bottom-note').textContent).toContain('A bottom of your own');
  fireEvent.keyDown(window, { key: 'ArrowUp' });
  fireEvent.keyUp(window, { key: 'ArrowUp' });
  expect(field('Three quarters out')).toBeCloseTo(3.5, 1);
  // shut, the keys move it no more
  fineTune();
  fireEvent.keyDown(window, { key: 'ArrowUp' });
  fireEvent.keyUp(window, { key: 'ArrowUp' });
  fineTune();
  expect(field('Three quarters out')).toBeCloseTo(3.5, 1);
  undo();
  undo();

  fireEvent.click(screen.getByRole('button', { name: 'Vee' }));
  expect(screen.getByTestId('curves-bottom-vee').getAttribute('aria-pressed')).toBe('true');
  type('Round in the middle', '30');
  expect(field('Round in the middle')).toBe(30);
  type('Gone by', '900');
  expect(field('Gone by')).toBe(900);
  fireEvent.click(screen.getByRole('button', { name: 'Delete this vee' }));
  expect(screen.getByTestId('curves-bottom-flat').getAttribute('aria-pressed')).toBe('true');
  for (let i = 0; i < 5; i++) undo();
  expect(undoOff()).toBe(true);
});

it('warns of thin foam and shows where, stops an edit that leaves too little, and lets the board be opened', async () => {
  await openCut('Bottom');
  const refusal = () => screen.getByTestId('curves-refusal').textContent;
  const warning = () => screen.queryByTestId('thin-foam');
  fireEvent.click(screen.getByTestId('curves-bottom-single'));
  await waitFor(() => expect(numbers()).toContain('Thinnest foam19.7 mm'));
  expect(warning()).toBeNull();
  type('Depth', '11');
  await waitFor(() => expect(warning()?.textContent).toBe('Thin foam, 11.7 mm: show where'));
  goTo('Outline and tail');
  fireEvent.click(warning()!);
  expect(screen.getByRole('button', { name: 'Bottom' }).getAttribute('aria-current')).toBe('step');
  // the tips are thin whatever the bottom is: the warning is about the board between them, the stop about all of it
  await waitFor(() => expect(cutFromTail()).toBe(3));

  type('Depth', '18');
  await waitFor(() =>
    expect(refusal()).toBe(
      'Your last change was taken back. Too thin: 1.7 mm of foam would be left 2 mm from the tail, and the least is 3 mm.',
    ),
  );
  expect(field('Depth')).toBe(11);

  // with a lower limit it stays, and at the old one it is opened again by undo and redo, and made no thinner
  fineTune();
  type('Stop at', '1');
  type('Depth', '18');
  await waitFor(() => expect(numbers()).toContain('Thinnest foam4.7 mm'));
  type('Stop at', '3');
  expect([field('Stop at'), field('Warn under')]).toEqual([3, 12]);
  undo();
  await waitFor(() => expect(numbers()).toContain('Thinnest foam11.7 mm'));
  fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
  await waitFor(() => expect(numbers()).toContain('Thinnest foam4.7 mm'));
  expect([refusal(), field('Depth')]).toEqual(['', 18]);
  type('Depth', '18.5');
  await waitFor(() => expect(refusal()).toContain('Too thin'));
  type('Depth', '17.5');
  await waitFor(() => expect(numbers()).toContain('Thinnest foam5.2 mm'));
  expect(refusal()).toBe('');
});

it('puts usual rails on, sets how hard their edge is, and where it fades by its handle', async () => {
  await openCut('Rails');
  const rails = (id: string) =>
    screen.getByTestId(`curves-rails-${id}`).getAttribute('aria-pressed');
  const hardness = () => screen.getByRole<HTMLInputElement>('slider', { name: 'Hard edge' });
  expect([rails('60-40-hard'), hardness().value]).toEqual(['true', '100']);
  fireEvent.click(screen.getByTestId('curves-rails-60-40-soft'));
  expect([rails('60-40-soft'), hardness().value]).toEqual(['true', '0']);
  expect(screen.queryByTestId('edge-fade')).toBeNull();
  expect(screen.queryByLabelText('Fully hard to')).toBeNull();
  // half as hard is a hard tail, and not at its usual numbers; a slide of the slider is one step
  fireEvent.pointerDown(hardness());
  for (const value of ['20', '40', '50']) fireEvent.change(hardness(), { target: { value } });
  fireEvent.pointerUp(hardness());
  expect(rails('60-40-hard')).toBe('true');
  expect(screen.getByTestId('curves-rails-note').textContent).toContain('Not at');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(hardness().value).toBe('0');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(rails('60-40-hard')).toBe('true');

  // it ends at the front of the front fins, and fades over 15 cm
  expect([field('Fully hard to'), field('Gone by')]).toEqual([396.2, 546.2]);
  const fade = screen.getByTestId('edge-fade');
  const at = {
    ...pointer,
    clientX: parseFloat(fade.style.left),
    clientY: parseFloat(fade.style.top),
  };
  const plan = screen.getByTestId('cut-plan');
  fireEvent.pointerDown(plan, at);
  // 10 cm nearer the tail
  fireEvent.pointerMove(plan, { ...at, clientY: at.clientY + (10 / board.length) * 172 });
  fireEvent.pointerUp(plan, at);
  expect(field('Fully hard to')).toBeCloseTo(296.2, 0);
  expect(field('Gone by')).toBe(546.2);
  // the cut stayed where it was, and slid nearer the tail it shows the edge's corner
  expect(cutFromTail()).toBe(90);
  const corner = () => screen.getByTestId('edge-corner').textContent;
  expect(corner()).toContain('Slide the cut nearer the tail');
  slideTo(0.1);
  await waitFor(() => expect(corner()).toMatch(/turns 5\d°/));
  fireEvent.keyDown(fade, { key: 'ArrowUp' });
  fireEvent.keyDown(fade, { key: 'ArrowUp' });
  fireEvent.keyUp(fade, { key: 'ArrowUp' });
  expect(field('Fully hard to')).toBeCloseTo(297.2, 0);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(undoOff()).toBe(true);
});

it('shapes the rail by the three points of its cut and by typing, and a chosen point goes with the cut', async () => {
  await openCut('Rails');
  pullCut('rail', 1, 0, 0.5)();
  const apex = () => screen.getByLabelText<HTMLInputElement>('Widest point').value;
  await waitFor(() => expect(apex()).not.toBe('60/40'));
  type('Widest point', '50/50');
  expect(apex()).toBe('50/50');
  pullCut('rail', 0, 0.6, 0)();
  await waitFor(() => expect(field('Rail on the deck')).toBeCloseTo(28, 0));
  type('Tuck', '20');
  type('Fullness underneath', '60');
  expect([field('Tuck'), field('Fullness underneath')]).toEqual([20, 60]);
  type('Fullness on the deck', 'round');
  expect(field('Fullness on the deck')).toBe(50);

  // the point chosen last is the rail's on the deck: the cut slid, the arrow keys move it there
  const line = screen.getByTestId('cut-line');
  for (let i = 0; i < 2; i++) fireEvent.keyDown(line, { key: 'ArrowUp', shiftKey: true });
  await waitFor(() => expect(cutSize()).toContain('1101.7 mm from the tail'));
  const was = field('Rail on the deck');
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  fireEvent.keyUp(window, { key: 'ArrowRight' });
  expect(field('Rail on the deck')).toBeCloseTo(was + 1, 0);
  fireEvent.keyDown(window, { key: 'Delete' });
  expect(field('Rail on the deck')).toBeCloseTo(was + 1, 0);
});

it('says how much of a rail there is room for near an end of the board', async () => {
  await openCut('Rails');
  fireEvent.click(screen.getByRole('button', { name: 'Fine tune' }));
  expect(screen.queryByTestId('rail-room')).toBeNull();
  slideTo(0.99);
  await waitFor(() =>
    expect(screen.getByTestId('rail-room').textContent).toMatch(
      /room for \d\.\d mm of the rail on the deck/,
    ),
  );
});

it('goes to the step that shapes a part of the board that is tapped in 3D, cut where it was tapped', async () => {
  await openOutline();
  expect(seen.at(-1)!.mark).toBeNull();
  const tap = (patch: 'deck' | 'bottom' | 'rail' | 'tailEdge') =>
    act(() => seen.at(-1)!.onPatchPick!({ patch, side: 'plus', x: 60, y: 5 }));
  const on = () =>
    screen.getAllByRole('button').find((b) => b.getAttribute('aria-current') === 'step')!
      .textContent;
  tap('deck');
  expect([on(), cutFromTail()]).toEqual(['Deck', 60]);
  await waitFor(() => expect(cutSize()).toContain('600.0 mm from the tail'));
  tap('rail');
  expect(on()).toBe('Rails');
  tap('bottom');
  expect([on(), cutFromTail()]).toEqual(['Bottom', 60]);
  expect(screen.getByTestId('contour-nose').getAttribute('aria-label')).toBe(
    'Where the double concave ends',
  );
  // nothing is beside the board
  act(() => seen.at(-1)!.onPatchPick!(null));
  expect(on()).toBe('Bottom');
  tap('tailEdge');
  expect(on()).toBe('Outline and tail');
  expect(seen.at(-1)!.mark).toBeNull();
  expect(undoOff()).toBe(true);
});

it('keeps the board under names of its own, and leaves the older editor’s records', async () => {
  const older = { 'bs.recent': '[{"name":"Mine"}]', 'bs.lengthUnit': 'mm' };
  for (const [key, value] of Object.entries(older)) localStorage.setItem(key, value);
  await open();
  drag('rocker', 0, 2)();
  await waitFor(() => expect(field('Tail height')).toBeCloseTo(83.1, 0));
  for (const [key, value] of Object.entries(older)) expect(localStorage.getItem(key)).toBe(value);
  const own = Object.keys(localStorage).filter((key) => !(key in older));
  expect(own.sort()).toEqual(['bs.curves.desk', 'bs.curves.recent']);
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
  // the board can be cut anywhere and is not shaped there
  goTo('Rails');
  await waitFor(() => expect(cutSize()).toContain('from the tail'));
  pullCut('rail', 1, 0, 0.5)();
  slideTo(0.1);
  await waitFor(() => expect(cutSize()).toContain('180.3 mm from the tail'));
  expect(screen.queryByTestId('edge-fade')).toBeNull();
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

it('puts a hard line on the deck, pulls it round the tail and takes it off again', async () => {
  await openCut('Rails');
  fineTune();
  const add = within(screen.getByRole('group', { name: 'Add a hard line' }));
  fireEvent.click(add.getByRole('button', { name: 'On the deck' }));
  const card = within(screen.getByRole('region', { name: 'Line on the deck' }));
  const read = (name: string) => Number(card.getByLabelText<HTMLInputElement>(name).value);
  // the usual place: 6 inches in from the tail and 12 from the nose, with 6 inches of fade
  expect([read('Begins'), read('Full from')]).toEqual([152.4, 304.8]);
  expect(card.getByLabelText<HTMLInputElement>('Hardness').value).toBe('100');
  // the cut in the middle is on the line, and shows its corner
  await waitFor(() => expect(card.getByTestId('line-corner').textContent).toMatch(/turns \d+°/));
  expect(screen.getByTestId('curves-rails-note').textContent).toContain('Not at');

  const tail = screen.getByTestId('line-tail');
  const to = (share: number) => ({
    ...pointer,
    clientX: parseFloat(tail.style.left),
    clientY: parseFloat(tail.style.top) + share * 172,
  });
  const plan = screen.getByTestId('cut-plan');
  fireEvent.pointerDown(plan, to(0));
  fireEvent.pointerMove(plan, to(0.2));
  fireEvent.pointerUp(plan, to(0.2));
  // pulled to the tail it goes round it, and has no places there
  expect(card.getByLabelText<HTMLInputElement>('Round the tail').checked).toBe(true);
  expect(card.queryByLabelText('Begins')).toBeNull();
  undo();
  expect(read('Begins')).toBe(152.4);
  fireEvent.click(card.getByLabelText('Round the nose'));
  expect(card.queryByLabelText('Gone by')).toBeNull();
  // a key leads it back from the nose
  fireEvent.keyDown(screen.getByTestId('line-nose'), { key: 'ArrowDown' });
  expect(card.getByLabelText<HTMLInputElement>('Round the nose').checked).toBe(false);

  fireEvent.click(card.getByRole('button', { name: 'Delete this line' }));
  expect(screen.queryByRole('region', { name: 'Line on the deck' })).toBeNull();
  expect(screen.queryByTestId('edge-line-0')).toBeNull();
  expect(screen.queryByTestId('line-tail')).toBeNull();
  expect(screen.getByTestId('curves-refusal').textContent).toBe('');
});

it('greys out the hard edge under the tail while a line under the rail has its place, and says so', async () => {
  await openCut('Rails');
  fireEvent.click(screen.getByTestId('curves-rails-60-40-soft'));
  fineTune();
  const add = within(screen.getByRole('group', { name: 'Add a hard line' }));
  fireEvent.click(add.getByRole('button', { name: 'Under the rail' }));
  const edge = () => screen.getByRole<HTMLInputElement>('slider', { name: 'Hard edge' });
  expect([edge().disabled, edge().getAttribute('aria-describedby')]).toEqual([false, null]);
  type('Begins', '0');
  expect(edge().disabled).toBe(true);
  const note = document.getElementById(edge().getAttribute('aria-describedby')!);
  expect(note?.textContent).toContain('takes this edge’s place');
  type('Begins', '600');
  expect(edge().disabled).toBe(false);
});
