// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { editorReady } from './helpers';
import { trackErrors } from './workspace-helpers';

/** Resize, life size, and finding things on the new engine's screen. */
async function open(page: Page) {
  await page.goto('/app?engine=curves');
  await editorReady(page);
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 60_000,
  });
}

test('resizes the board, with the litres said before it is applied', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Resize…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Resize' });
  const length = dialog.getByLabel('Length');
  await expect(length).not.toHaveValue('—', { timeout: 60_000 });
  const was = await length.inputValue();
  await dialog.getByLabel('Keep the proportions').check();
  await length.fill("6'4");
  await length.press('Enter');
  await expect(dialog.getByTestId('resize-volume')).toContainText(/L → [\d.]+L/, {
    timeout: 60_000,
  });
  await expect(length).not.toHaveValue(was);
  await page.screenshot({ path: `${process.env.SHOTS ?? 'test-results'}/resize.png` });
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: /Undo/ }).click();
  expect(errors).toEqual([]);
});

test('draws at life size once the screen is matched, and keeps the match', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  await page.getByRole('button', { name: '1:1' }).click();
  const dialog = page.getByRole('dialog', { name: 'Match your screen' });
  const card = dialog.getByTestId('screen-card');
  await dialog.getByLabel('Size of the box').fill('50');
  expect((await card.boundingBox())!.width).toBeCloseTo(428, 0);
  await page.screenshot({ path: `${process.env.SHOTS ?? 'test-results'}/life-size.png` });
  await dialog.getByRole('button', { name: 'It matches' }).click();
  // matched once: the button goes straight to life size
  await page.getByRole('button', { name: 'Fit' }).click();
  await page.getByRole('button', { name: '1:1' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Match screen' }).click();
  await expect(dialog.getByLabel('Size of the box')).toHaveValue('50');
  expect(errors).toEqual([]);
});
