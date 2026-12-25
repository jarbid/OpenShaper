// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooserOf } from './workspace-helpers';

/** The numbers of the board on the new engine's screen: one line, and all of them in a card (`BoardNumbers.tsx`). */
test('the line says what the board is, opens, and follows an edit', async ({ page }) => {
  await page.goto('/app?engine=curves');
  const line = page.getByTestId('board-line');
  await expect(line).toHaveText('1803.4 × 489.0 × 61.9 mm · 30.2L', { timeout: 60_000 });

  await line.click();
  const card = page.getByRole('dialog', { name: 'Board numbers' });
  await expect(card.getByRole('row', { name: /^Nose rocker/ })).toContainText('140.0 mm');
  await expect(card.getByRole('row', { name: /^Volume \d/ })).toContainText('30.2L');

  // thicker by typing: the line and the card say the new litres, and the card what they gained
  await page.getByRole('button', { name: 'Rocker and foil' }).click();
  const thickness = page.getByLabel('Thickness', { exact: true });
  await thickness.fill('70');
  await thickness.press('Enter');
  await expect(line).toContainText('× 70.0 mm');
  await expect(line).not.toContainText('30.2L');
  await expect(card.getByRole('row', { name: /^Volume \d/ })).toContainText('(+');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(line).toContainText('30.2L');
  await expect(card.getByRole('row', { name: /^Volume \d/ })).not.toContainText('(');

  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});

test('another board lies beside this one: its numbers in the card', async ({ page }) => {
  await page.goto('/app?engine=curves');
  const line = page.getByTestId('board-line');
  await expect(line).toContainText('30.2L', { timeout: 60_000 });
  await line.click();
  const card = page.getByRole('dialog', { name: 'Board numbers' });
  await card.getByLabel('Compare with').selectOption('Longboard');
  await expect(card.getByRole('row', { name: /^Volume \d/ })).toContainText('75.6L', {
    timeout: 60_000,
  });
  await expect(card.getByRole('row', { name: /^Length/ })).toContainText('2743.2 mm');
});

test('the change is said against the board as it was opened, also after undo over another', async ({
  page,
}) => {
  await page.goto('/app?engine=curves');
  const line = page.getByTestId('board-line');
  await expect(line).toContainText('30.2L', { timeout: 60_000 });
  await line.click();
  const volume = page.getByRole('row', { name: /^Volume \d/ });
  await page.getByRole('button', { name: 'Rocker and foil' }).click();
  const thickness = page.getByLabel('Thickness', { exact: true });
  await thickness.fill('70');
  await thickness.press('Enter');
  await expect(volume).toContainText('(+');

  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Longboard' }).click();
  await expect(line).toContainText('75.6L');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(line).toContainText('× 70.0 mm');
  await expect(volume).toContainText('(+');
});

test('a board from a file lies beside this one, and is not opened', async ({ page }) => {
  // the plain way of picking and saving files, which a test can drive
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined, showOpenFilePicker: undefined }),
  );
  await page.goto('/app?engine=curves');
  const line = page.getByTestId('board-line');
  await expect(line).toContainText('30.2L', { timeout: 60_000 });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('ControlOrMeta+s'),
  ]);
  const saved = await download.path();

  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Longboard' }).click();
  await expect(line).toContainText('75.6L');
  await line.click();
  const card = page.getByRole('dialog', { name: 'Board numbers' });
  const compare = async (
    file: Parameters<ReturnType<typeof page.getByTestId>['setInputFiles']>[0],
  ) => {
    const chooser = await chooserOf(page, () =>
      card.getByLabel('Compare with').selectOption({ label: 'A board from a file…' }),
    );
    await chooser.setFiles(file);
  };
  await compare(saved);
  await expect(card.getByRole('row', { name: /^Volume \d/ })).toContainText('30.2L', {
    timeout: 60_000,
  });
  await expect(line).toContainText('75.6L');

  await compare({ name: 'older.brd', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await expect(card.getByTestId('compare-said')).toContainText('“older.brd” was not opened.');
  await expect(card.getByRole('row', { name: /^Volume \d/ })).toContainText('30.2L');
});
