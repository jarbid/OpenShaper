// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { trackErrors } from './workspace-helpers';

/** The volume along the board over the outline of the new screen: off until it is switched on. */
const green = (page: Page) =>
  page.getByTestId('outline-view').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4)
      if (data[i]! < 90 && data[i + 1]! > 180 && data[i + 2]! < 180) count++;
    return count;
  });

test('the volume line comes with its switch, and goes with it', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('board-line')).toContainText('30.2L', { timeout: 60_000 });
  expect(await green(page)).toBe(0);
  const show = page.getByLabel('Show where the volume is');
  await show.check();
  await expect.poll(() => green(page), { timeout: 30_000 }).toBeGreaterThan(500);
  await show.uncheck();
  await expect.poll(() => green(page)).toBe(0);
  expect(errors).toEqual([]);
});
