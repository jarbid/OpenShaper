// SPDX-License-Identifier: GPL-3.0-or-later
import { worldToScreen } from '@openshaper/render2d/viewport';
import { channelsIn, createCurvesStore } from '@openshaper/store/curves';
import { expect, it } from 'vitest';
import { DEFAULT_LENGTH_UNIT } from '../lengths';
import { channelEdges } from './ContourBands';
import { READER, STARTERS } from './engine';
import { drawFinsView } from './fins-view';
import { halfOf } from './half';

const vp = { scale: 5, originX: 0, originY: 200 };
type Point = readonly [number, number];

/** The runs of the path that was stroked in the channels' ink, found by its being stroked inside the clip. */
function clipped(draw: (ctx: CanvasRenderingContext2D) => void): Point[][] {
  let runs: Point[][] = [];
  let inside = false;
  const found: Point[][] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (held, name: string) =>
      held[name] ??
      ((...a: number[]) => {
        if (name === 'clip') inside = true;
        if (name === 'restore') inside = false;
        if (name === 'beginPath') runs = [];
        if (name === 'moveTo') runs.push([[a[0]!, a[1]!]]);
        if (name === 'lineTo') runs.at(-1)!.push([a[0]!, a[1]!]);
        if (name === 'stroke' && inside) found.push(...runs);
        return { width: 0 };
      }),
  });
  draw(ctx as unknown as CanvasRenderingContext2D);
  return found;
}

it('draws the channels’ edges, where the engine has them, also as a fin is moved', () => {
  const [{ name, board }] = STARTERS as [(typeof STARTERS)[number]];
  const store = createCurvesStore({ name, board }, READER);
  const drawn = (): Point[][] =>
    clipped((ctx) =>
      drawFinsView(ctx, {
        board: store.getState().board,
        vp,
        width: 800,
        height: 400,
        chosen: null,
        units: DEFAULT_LENGTH_UNIT,
      }),
    );
  const edges = (): Point[][] => {
    const now = store.getState().board;
    const halves = [halfOf(now, 'left'), halfOf(now, 'right')] as const;
    return channelEdges(halves, channelsIn(now)!.set).map((line) =>
      line.map(([x, y]): Point => {
        const p = worldToScreen(vp, { x, y });
        return [p.x, p.y];
      }),
    );
  };
  expect(drawn()).toEqual([]);
  store.getState().chooseFins('quad');
  store.getState().chooseChannels('eight');
  // eight channels have four to a side, each between two edges
  expect(drawn()).toHaveLength(16);
  expect(drawn()).toEqual(edges());
  const before = drawn();
  store.getState().beginEdit();
  store.getState().moveFin(0, 0.12, 6);
  expect(drawn()).toEqual(edges());
  store.getState().endEdit();
  expect(before.length).toBe(16);
});
