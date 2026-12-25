// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from '@playwright/test';

test('the colours and the grid are changed, kept, and put back', async ({ page }) => {
  await page.goto('/app?engine=curves');
  const dialog = page.getByRole('dialog', { name: 'Colours and grid' });
  const open = async () => {
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: 'Colours and grid…' }).click();
  };
  await open();
  await dialog.getByLabel('Lines').fill('#ff0000');
  await dialog.getByLabel('Show the grid').uncheck();

  await page.reload();
  await open();
  await expect(dialog.getByLabel('Lines')).toHaveValue('#ff0000');
  await expect(dialog.getByLabel('Show the grid')).not.toBeChecked();

  await dialog.getByRole('button', { name: 'Put all back' }).click();
  await expect(dialog.getByLabel('Lines')).toHaveValue('#22d3ee');
  await expect(dialog.getByLabel('Show the grid')).toBeChecked();
});
