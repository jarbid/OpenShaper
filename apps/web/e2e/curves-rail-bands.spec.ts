// SPDX-License-Identifier: GPL-3.0-or-later
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { editorReady } from './helpers';
import { trackErrors } from './workspace-helpers';

/** The rail bands of the new engine's screen: the picture from the worker, Fine tune, and the PDF. */
test('shows the flats on the widest section, takes marks by hand and gives the PDF', async ({
  page,
}) => {
  const errors = trackErrors(page);
  await page.goto('/app?engine=curves');
  await editorReady(page);
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 60_000,
  });
  await page.getByTestId('curves-export').click();
  await page.getByRole('menuitem', { name: /Rail bands/ }).click();

  const dialog = page.getByRole('dialog', { name: 'Rail bands' });
  const picture = dialog.getByTestId('rail-bands-picture');
  await expect(picture).toBeVisible({ timeout: 60_000 });
  await expect(dialog).toContainText(/Band 3: .* deg, along band 2/);
  await expect(dialog).toContainText(/Tuck: 30 deg/);

  await dialog.getByRole('button', { name: 'Fine tune' }).click();
  await dialog.getByLabel('Bands on the deck side').selectOption('4');
  await expect(dialog).toContainText(/Band 4: /);

  await dialog.getByLabel('Angles').selectOption('hand');
  const second = dialog.getByRole('textbox', { name: 'Band 2, in on the deck' });
  const was = await second.inputValue();
  await second.fill('0.1');
  await second.press('Enter');
  await expect(dialog.getByRole('alert')).toContainText('further in');
  await expect(dialog.getByRole('button', { name: 'Make the PDF' })).toBeDisabled();
  await second.fill(was);
  await second.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveCount(0);

  const coming = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Make the PDF' }).click();
  const file = await coming;
  expect(file.suggestedFilename()).toBe('shortboard-rail-bands.pdf');
  expect((await readFile((await file.path())!)).toString('latin1', 0, 5)).toBe('%PDF-');
  expect(errors).toEqual([]);
});
