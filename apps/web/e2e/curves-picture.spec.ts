// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { trackErrors } from './workspace-helpers';

/**
 * A picture to trace over, on the new screen: a picture made here, with a mark at the tail and one at the nose, the nose
 * to the left and neither in the middle. Tapping the two must put them on the board's ends.
 */

/** 1000 by 500 px, black; the tail a magenta spot, the nose a green one. */
const TAIL = [900, 300] as const;
const NOSE = [150, 250] as const;
const picture = (page: Page) =>
  page.evaluate(
    ([tail, nose]) => {
      const c = Object.assign(document.createElement('canvas'), { width: 1000, height: 500 });
      const g = c.getContext('2d')!;
      g.fillRect(0, 0, c.width, c.height);
      for (const [[x, y], colour] of [
        [tail!, '#ff00ff'],
        [nose!, '#00ff00'],
      ] as const) {
        g.fillStyle = colour;
        g.beginPath();
        g.arc(x, y, 30, 0, 2 * Math.PI);
        g.fill();
      }
      return c.toDataURL().split(',')[1]!;
    },
    [TAIL, NOSE],
  );

/** A place of the picture, on the screen, while it is shown by itself: fitted whole with a margin of 36 px. */
async function inPicture(page: Page, [x, y]: readonly [number, number]) {
  const b = (await page.getByTestId('picture-view').boundingBox())!;
  const scale = Math.min((b.width - 72) / 1000, (b.height - 72) / 500);
  return [b.x + b.width / 2 + (x - 500) * scale, b.y + b.height / 2 + (y - 250) * scale] as const;
}

/** The colour of the outline view `past` px beyond an end of the board, just over its stringer’s line. */
const beyond = (page: Page, end: 'tail' | 'nose', past: number) =>
  page.getByTestId('outline-view').evaluate(
    (canvas: HTMLCanvasElement, [nose, past]) => {
      const { width, height } = canvas.getBoundingClientRect();
      // the Shortboard, fitted with a margin of 36 px
      const [length, wide] = [180.34, 48.9];
      const scale = Math.min((width - 72) / length, (height - 72) / wide);
      const x = width / 2 + (nose ? 1 : -1) * ((length / 2) * scale + past);
      const dpr = canvas.width / width;
      const [r, g, b] = canvas
        .getContext('2d')!
        .getImageData(x * dpr, (height / 2 - 4) * dpr, 1, 1).data;
      return [r!, g!, b!];
    },
    [end === 'nose', past] as const,
  );

test.describe('tracing over a picture', () => {
  test.setTimeout(120_000);

  test('two taps put the picture’s tail and nose on the board’s, and it is kept', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto('/app?engine=curves');
    await expect(page.getByTestId('outline-view')).toBeVisible();
    await page.getByTestId('picture-file').setInputFiles({
      name: 'board.png',
      mimeType: 'image/png',
      buffer: Buffer.from(await picture(page), 'base64'),
    });
    const next = page.getByTestId('picture-next');
    await expect(next).toHaveText('Tap the middle of the tail end in the picture.');
    await page.mouse.click(...(await inPicture(page, TAIL)));
    await expect(next).toHaveText('Now tap the tip of the nose.');
    await page.mouse.click(...(await inPicture(page, NOSE)));
    await expect(page.getByTestId('outline-view')).toBeVisible();

    // half strength over the dark paper. A spot is about 23 px in radius here: it is at 20 px from each
    // end and gone at 27, so its middle is on the end to a few px.
    const onTheEnds = async () => {
      await expect.poll(async () => (await beyond(page, 'tail', 20))[0]).toBeGreaterThan(100);
      const [tail, nose] = [await beyond(page, 'tail', 20), await beyond(page, 'nose', 20)];
      expect(tail[2]).toBeGreaterThan(100);
      expect(tail[1]).toBeLessThan(60);
      expect(nose[1]).toBeGreaterThan(100);
      expect(nose[0]).toBeLessThan(60);
      expect((await beyond(page, 'tail', 27))[0]).toBeLessThan(60);
      expect((await beyond(page, 'nose', 27))[1]).toBeLessThan(60);
    };
    await onTheEnds();

    await page.reload();
    await expect(page.getByTestId('outline-view')).toBeVisible();
    await onTheEnds();

    await page.getByLabel('Show it').uncheck();
    await expect.poll(async () => (await beyond(page, 'tail', 20))[0]).toBeLessThan(60);
    expect(errors).toEqual([]);
  });
});
