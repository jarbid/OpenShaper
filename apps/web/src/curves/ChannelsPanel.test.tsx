// SPDX-License-Identifier: GPL-3.0-or-later
// @vitest-environment jsdom
import { channelPoints, channelsIn, createCurvesStore } from '@openshaper/store/curves';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../lengths';
import { ChannelList, ChannelNumbers, ChannelShape } from './ChannelsPanel';
import { channelLines } from './ContourBands';
import { CutPlan } from './CutPlan';
import { READER, STARTERS } from './engine';

afterEach(cleanup);

const units = lengthUnitByKey('mm');
const edit = { begin: () => undefined, end: () => undefined };
const open = () => createCurvesStore({ name: 'Shortboard', board: STARTERS[0]!.board }, READER);
const set = (store: ReturnType<typeof open>) => channelsIn(store.getState().board)!.set;

describe('the channels of the bottom panel', () => {
  it('puts a usual set in from the list, and takes it out, each one undo step', () => {
    const store = open();
    render(<ChannelList store={store} onContour={() => undefined} />);
    fireEvent.click(screen.getByTestId('curves-channels-four'));
    expect(set(store).each).toBe(2);
    expect(screen.getByTestId('curves-channels-four').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('curves-channels-none'));
    expect(channelsIn(store.getState().board)).toBeNull();
    expect(store.getState().past).toHaveLength(2);
  });

  it('takes the depth on its slider and the shape across from its lists', () => {
    const store = open();
    store.getState().chooseChannels('six');
    const at = channelsIn(store.getState().board)!.i;
    render(
      <>
        <ChannelNumbers store={store} i={at} units={units} edit={edit} />
        <ChannelShape store={store} i={at} units={units} edit={edit} />
      </>,
    );
    fireEvent.change(screen.getByRole('slider', { name: 'Depth' }), { target: { value: '1' } });
    expect(set(store).depth.map(([, d]) => d)).toEqual([1, 1]);
    fireEvent.change(screen.getByLabelText('Shape across'), { target: { value: 'round' } });
    expect(set(store).profile).toBe('round');
    expect(screen.queryByLabelText('Wall')).toBeNull();
    fireEvent.change(screen.getByLabelText('To a side'), { target: { value: '2' } });
    expect(set(store).each).toBe(2);
  });

  it('draws the set’s edges, and takes its lines by their four points on the small outline', () => {
    const store = open();
    store.getState().chooseChannels('four');
    const { board } = store.getState();
    // two channels to a side, each between two edges, from the tail to where the set starts
    const lines = channelLines(board, set(store));
    expect(lines).toHaveLength(8);
    for (const [back, front] of lines) {
      expect(back![0]).toBe(0);
      expect(front![0]).toBeCloseTo(0.35 * board.length, 9);
    }
    render(
      <CutPlan
        store={store}
        units={units}
        editable
        part="bottom"
        contour={channelsIn(board)!.i}
        at={0.1}
        height={300}
        most={200}
        onCut={() => undefined}
      />,
    );
    const outer = () => channelPoints(store.getState().board, channelsIn(board)!.i, READER)[1]!.out;
    const was = outer();
    const point = screen.getByTestId('channel-front-outer');
    fireEvent.keyDown(point, { key: 'ArrowLeft' });
    fireEvent.keyUp(point, { key: 'ArrowLeft' });
    expect(outer()).toBeGreaterThan(was);
    fireEvent.keyDown(point, { key: 'ArrowRight' });
    fireEvent.keyUp(point, { key: 'ArrowRight' });
    expect(outer()).toBeCloseTo(was, 9);
    // a pointer takes the point it is nearest to, and pulls it across
    const plan = screen.getByTestId('cut-plan');
    plan.setPointerCapture = () => undefined;
    const { places } = set(store);
    const steps = store.getState().past.length;
    const x = parseFloat(point.style.left);
    const clientY = parseFloat(point.style.top);
    const by = { pointerId: 1, isPrimary: true, button: 0, pointerType: 'mouse' };
    fireEvent.pointerDown(plan, { ...by, clientX: x, clientY });
    fireEvent.pointerMove(plan, { ...by, clientX: x - 6, clientY });
    fireEvent.pointerUp(plan, { ...by, clientX: x - 6, clientY });
    expect(outer()).toBeGreaterThan(was + 0.5);
    expect(set(store).places).toEqual(places);
    expect(store.getState().past).toHaveLength(steps + 1);
    for (const id of ['front-inner', 'back-inner', 'back-outer'])
      expect(screen.getByTestId(`channel-${id}`)).toBeTruthy();
  });
});
