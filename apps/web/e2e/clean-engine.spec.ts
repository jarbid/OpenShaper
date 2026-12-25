import { expect, test, type Page } from '@playwright/test';
import { editorReady } from './helpers';
import {
  badge,
  board3dBox,
  boardFile,
  drag,
  entry,
  list,
  newBoard,
  openFile,
  rebuilt,
  selectPoint,
  trackErrors,
  updates,
} from './workspace-helpers';

/**
 * The new geometry engine's preview (`?engine=clean`, docs/design/live-engine-plan.md, L3) in a browser with
 * its worker and WebGL: the board is the new surface, an edit is followed when it settles, a board it refuses
 * shows no surface at all (the current engine's is a click away, never drawn by itself), and a page opened
 * without the query has none of it.
 */
const ready = (page: Page, engine: string) =>
  expect(badge(page)).toHaveAttribute('data-engine', engine, { timeout: 60_000 });

/**
 * The largest step in colour from one pixel to the next in the board's own picture, of 255, with what is written over
 * it hidden. The studio's backdrop goes from shade to shade by one or two; a board has edges.
 */
async function sharpest(page: Page): Promise<number> {
  const box = await board3dBox(page);
  const over = await page.addStyleTag({
    content: '[data-testid=nurbs-layer],[data-testid=clean-empty]{visibility:hidden}',
  });
  // the middle: clear of the view cube and the axes in the corners
  const clip = {
    x: box.x + box.width * 0.3,
    y: box.y + box.height * 0.35,
    width: box.width * 0.4,
    height: box.height * 0.3,
  };
  const png = (await page.screenshot({ clip })).toString('base64');
  await over.evaluate((el) => (el as Element).remove());
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${data}`)).blob(),
    );
    const { width, height } = bitmap;
    const c = new OffscreenCanvas(width, height).getContext('2d')!;
    c.drawImage(bitmap, 0, 0);
    const shades = c.getImageData(0, 0, width, height).data;
    let most = 0;
    for (let y = 1; y < height; y++)
      for (let x = 1; x < width; x++)
        for (let i = 4 * (y * width + x), end = i + 3; i < end; i++)
          for (const beside of [i - 4, i - 4 * width])
            most = Math.max(most, Math.abs(shades[i]! - shades[beside]!));
    return most;
  }, png);
}

test.describe('the new geometry engine’s preview', () => {
  test.setTimeout(120_000);

  test('shows the board on the new engine, and the current one on the switch', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/app?engine=clean');
    await editorReady(page);
    await ready(page, 'clean');
    await expect(page.getByTestId('clean-readout')).toContainText('27.4L');
    await expect(page.getByTestId('clean-empty')).toHaveCount(0);

    await page.getByRole('button', { name: 'Current', exact: true }).click();
    await ready(page, 'rails');
    await page.getByRole('button', { name: 'New (preview)', exact: true }).click();
    await ready(page, 'clean');
    expect(errors).toEqual([]);
  });

  test('follows an edit when it settles', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/app?engine=clean');
    await editorReady(page);
    await ready(page, 'clean');
    await openFile(page, boardFile('funboard.board'));
    await expect(page.getByTestId('clean-readout')).toContainText('47.5L', { timeout: 30_000 });
    const at = await selectPoint(page, [0.3, 0.7], [0.14, 0.9]);
    const before = await updates(page);
    await drag(page, at, 12);
    await rebuilt(page, before);
    await expect(page.getByTestId('clean-readout')).not.toContainText('47.5L');
    await expect(badge(page)).not.toHaveAttribute('data-behind', /.+/);
    expect(errors).toEqual([]);
  });

  test('builds a fish', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/app?engine=clean');
    await editorReady(page);
    await ready(page, 'clean');
    await openFile(page, boardFile('fish-shortboard.board'));
    await expect(page.getByTestId('clean-readout')).toContainText('28.0L', { timeout: 30_000 });
    await expect(badge(page)).toHaveAttribute('data-showing', 'nurbs');
    await expect(page.getByTestId('clean-empty')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('draws nothing for a board it refuses, and says why', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/app?engine=clean');
    await editorReady(page);
    await ready(page, 'clean');
    await openFile(page, boardFile('asymmetric.board'));
    await expect(list(page)).toBeVisible();
    await expect(page.getByTestId('clean-empty')).toContainText('asymmetric boards');
    await expect(badge(page)).toHaveAttribute('data-showing', 'none');
    expect(await sharpest(page)).toBeLessThan(5); // the pane's backdrop and nothing else

    await page.getByRole('button', { name: 'Show it with the current engine' }).click();
    await ready(page, 'rails');
    await expect.poll(() => sharpest(page)).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  });

  test('says what of a new board it cannot draw yet, and draws it once that is taken off', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto('/app?engine=clean');
    await editorReady(page);
    await ready(page, 'clean');
    await newBoard(page, 'Funboard');
    const why = page.getByTestId('clean-empty');
    await expect(why).toContainText('bottom features', { timeout: 30_000 });
    await entry(page, 'Bottom').click();
    await page.getByTestId('preset-bottom-flat').click();
    await expect(why).toContainText('edge angle', { timeout: 30_000 });
    await entry(page, 'Rails').click();
    await page.getByTestId('preset-rails-50-50-soft').click();
    await expect(why).toHaveCount(0, { timeout: 30_000 });
    await expect(page.getByTestId('clean-readout')).toContainText(/4\d\.\dL/);
    await expect(badge(page)).toHaveAttribute('data-showing', 'nurbs');
    expect(errors).toEqual([]);
  });

  test('is not there without its query', async ({ page }) => {
    await page.goto('/app');
    await editorReady(page);
    await ready(page, 'rails');
    await expect(page.getByRole('group', { name: 'Geometry engine' })).toHaveCount(0);
  });
});
