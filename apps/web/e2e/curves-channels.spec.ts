// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from '@playwright/test';

test('a set of channels is put in, made deeper and undone', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Reject' }).click();
  await page.getByRole('button', { name: 'Bottom', exact: true }).click();
  await page.getByTestId('curves-channels-four').click();
  const depth = page.getByRole('slider', { name: 'Depth' });
  await expect(depth).toHaveValue('0.5');
  await depth.press('ArrowRight');
  await expect(depth).toHaveValue('0.55');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(depth).toHaveValue('0.5');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(depth).toHaveCount(0);
});

test('the depth under the cut is that of the channels on their card', async ({ page }) => {
  test.setTimeout(120_000);
  // the number is painted on the drawing: it is read off the calls that paint it
  await page.addInitScript(() => {
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      if (this.canvas.dataset['testid'] === 'section-view' && / mm$/.test(args[0]))
        this.canvas.dataset['said'] = args[0];
      return paint.apply(this, args);
    };
  });
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Reject' }).click();
  await page.getByRole('button', { name: 'Bottom', exact: true }).click();
  await page.getByTestId('curves-channels-four').click();
  const said = page.getByTestId('section-view');
  await expect(said).toHaveAttribute('data-said', '5.0 mm');
  await page.getByRole('slider', { name: 'Depth' }).press('ArrowRight');
  await expect(said).toHaveAttribute('data-said', '5.5 mm');
});
