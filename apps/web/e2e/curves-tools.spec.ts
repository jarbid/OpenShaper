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
  await expect(page.getByText(/1930\.4 ×/)).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: /Undo/ }).click();
  await expect(page.getByText(/1803\.4 ×/)).toBeVisible({ timeout: 60_000 });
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
  await expect(page.getByTestId('outline-view')).toHaveAttribute('data-scale', '50');
  await page.screenshot({ path: `${process.env.SHOTS ?? 'test-results'}/at-life-size.png` });
  // matched once: the button goes straight to life size
  await page.getByRole('button', { name: 'Fit' }).click();
  await page.getByRole('button', { name: '1:1' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Match screen' }).click();
  await expect(dialog.getByLabel('Size of the box')).toHaveValue('50');
  expect(errors).toEqual([]);
});

test('finds a step, a starting board and a look by name, and links the help', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  const run = async (words: string, name: string) => {
    await page.keyboard.press('Control+k');
    await page.getByLabel('Search commands').fill(words);
    await expect(page.getByRole('option', { name })).toBeVisible();
    await page.keyboard.press('Enter');
  };
  await run('rocker', 'Steps: Rocker and foil');
  await expect(page.getByRole('button', { name: 'Rocker and foil' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await run('new fish', 'New board: Fish');
  await expect(page.getByLabel('Board name')).toHaveValue('Fish');
  await run('resize', 'File: Resize…');
  await expect(page.getByRole('dialog', { name: 'Resize' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.screenshot({ path: `${process.env.SHOTS ?? 'test-results'}/palette.png` });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Help' }).click();
  await expect(page.getByRole('menuitem', { name: 'Keyboard shortcuts' })).toBeVisible();
  expect(errors).toEqual([]);
});
