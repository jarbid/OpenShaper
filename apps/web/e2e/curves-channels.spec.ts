// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from '@playwright/test';

test('a set of channels is put in, made deeper and undone', async ({ page }) => {
  // the list is kept out of the panel until the engine builds such a board (CHANNELS_IN_LIST)
  test.fixme(true, 'The engine does not build channels yet.');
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
