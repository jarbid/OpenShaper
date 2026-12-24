// SPDX-License-Identifier: GPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createCurvesStore } from '@openshaper/store/curves';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { READER, STARTERS } from './engine';
import { placeIn } from './picture-placing';
import { PicturePanel } from './PicturePanel';
import { createPictures, UNREADABLE } from './picture-store';
import { Traced } from './Traced';

afterEach(cleanup);
/** How far from the tail the nose mark lies, cm, at every drawing over a picture. */
const noses: number[] = [];

const decode = async (file: Blob) => {
  if (file.type !== 'image/png') throw new Error('not a picture');
  return { width: 400, height: 200, close: vi.fn() } as unknown as ImageBitmap;
};

function screenOf() {
  noses.length = 0;
  const store = createCurvesStore(STARTERS[0]!, READER);
  const pictures = createPictures(new IDBFactory(), decode);
  render(
    <>
      <Traced view="outline" store={store} pictures={pictures} onPlacing={() => {}}>
        {(picture) => {
          const nose = pictures.getState().pictures.outline?.marks.b;
          if (picture && nose) noses.push(placeIn(picture.frame, nose).x);
          return <p>{picture ? 'drawn over a picture' : 'drawn alone'}</p>;
        }}
      </Traced>
      <PicturePanel view="outline" pictures={pictures} />
    </>,
  );
  const choose = (type: string) =>
    fireEvent.change(screen.getByTestId('picture-file'), {
      target: { files: [new File(['x'], 'a', { type })] },
    });
  return { store, pictures, choose };
}

/** A tap on a place of the 400 by 200 picture, fitted in the test's 600 by 200 drawing. */
function tap(u: number, v: number) {
  const canvas = screen.getByTestId('picture-view');
  const at = { pointerId: 1, button: 0, isPrimary: true };
  const place = { clientX: 172 + 256 * u, clientY: 36 + 256 * v };
  fireEvent.pointerDown(canvas, { ...at, ...place });
  fireEvent.pointerUp(canvas, { ...at, ...place });
}

const next = () => screen.getByTestId('picture-next').textContent;

describe('a drawing with a picture under it', () => {
  it('says what to tap, one line at a time, and draws over the picture once placed', async () => {
    const { store, choose, pictures } = screenOf();
    choose('image/png');
    await waitFor(() => expect(next()).toContain('Tap the middle of the tail end'));
    tap(0.1, 0.25);
    expect(next()).toContain('Now tap the tip of the nose');
    // the same place again is not a second mark
    tap(0.1, 0.25);
    expect(next()).toContain('Now tap the tip of the nose');
    tap(0.9, 0.25);
    expect(screen.getByText('drawn over a picture')).toBeTruthy();
    const { marks } = pictures.getState().pictures.outline!;
    expect(marks.a.u).toBeCloseTo(0.1, 6);
    expect(marks.b.u).toBeCloseTo(0.9, 6);
    // the nose follows the board's length
    act(() => store.getState().setLength(200));
    expect(noses.at(-1)).toBeCloseTo(200, 6);
    fireEvent.click(screen.getByLabelText('Show it'));
    expect(screen.getByText('drawn alone')).toBeTruthy();
  });

  it('can be left with Escape, and says so of a file that is no picture', async () => {
    const { choose } = screenOf();
    choose('image/png');
    await waitFor(() => expect(screen.getByTestId('picture-view')).toBeTruthy());
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText('drawn alone')).toBeTruthy();
    choose('text/plain');
    await waitFor(() => expect(next()).toBe(UNREADABLE));
  });
});
