// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chooserOf, trackErrors } from './workspace-helpers';

/**
 * Older boards on the new screen (`?engine=curves`, docs/design/old-boards.md): converted by a real worker, with a report
 * that is kept or closed.
 */
const ROOT = join(import.meta.dirname, '../../..');
const BRD = join(ROOT, 'docs/specs/golden/shortboard.brd');
const TWO_SIDES = join(ROOT, 'packages/store/src/rails/test-support/fixtures/asymmetric.board');

const drawn = (page: Page) =>
  expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', { timeout: 60_000 });
const visit = async (page: Page) => {
  // files are picked the plain way
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined, showOpenFilePicker: undefined }),
  );
  await page.goto('/app?engine=curves');
  await drawn(page);
};
const openFile = async (page: Page, path: string) =>
  (await chooserOf(page, () => page.keyboard.press('ControlOrMeta+o'))).setFiles(path);
const report = (page: Page) => page.getByTestId('conversion');
const name = (page: Page) => page.getByLabel('Board name', { exact: true });
const button = (page: Page, text: string) => report(page).getByRole('button', { name: text });

test.describe('older boards', () => {
  test.setTimeout(120_000);

  test('are converted, looked at with a report, kept, and saved to a file of their own', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await visit(page);
    await openFile(page, BRD);
    await expect(page.getByRole('status').getByText('Converting…')).toBeVisible();
    await expect(report(page)).toContainText('It matches the old board', { timeout: 60_000 });
    await expect(report(page)).toContainText('Left out: the guide points.');
    await expect(name(page)).toHaveValue('shortboard');
    await drawn(page);
    await expect(report(page).getByText(/^Volume/)).toBeHidden();
    await report(page).getByText('Show the details').click();
    await expect(report(page).getByText(/^Volume 27\.\dL before, 27\.\dL now/)).toBeVisible();

    await button(page, 'Keep it').click();
    await expect(report(page)).toHaveCount(0);
    await expect(page.getByTestId('step-panel')).toBeVisible();
    const [saved] = await Promise.all([
      page.waitForEvent('download'),
      page.keyboard.press('ControlOrMeta+s'),
    ]);
    expect(saved.suggestedFilename()).toBe('shortboard.board.json');
    expect(errors).toEqual([]);
  });

  test('say what is left out, and closing one brings back the board there was', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await visit(page);
    await name(page).fill('Mine');
    await name(page).press('Enter');
    await openFile(page, TWO_SIDES);
    await expect(report(page)).toContainText(
      'Left out: 4 channels and the right side’s own shape.',
      { timeout: 60_000 },
    );
    await button(page, 'Close').click();
    await expect(report(page)).toHaveCount(0);
    await expect(name(page)).toHaveValue('Mine');
    expect(errors).toEqual([]);
  });

  test('that the normal editor keeps in this browser are offered, and left as they are there', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    const kept = JSON.stringify([
      {
        name: 'Two sides',
        savedAt: '2026-12-01T10:00:00Z',
        boardJson: await readFile(TWO_SIDES, 'utf8'),
      },
    ]);
    await page.addInitScript((list) => localStorage.setItem('bs.recent', list), kept);
    await visit(page);
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: /Two sides.*from the normal editor/ }).click();
    await expect(report(page)).toContainText('the right side’s own shape', { timeout: 60_000 });
    expect(await page.evaluate(() => localStorage.getItem('bs.recent'))).toBe(kept);
    expect(await page.evaluate(() => indexedDB.databases())).not.toContainEqual(
      expect.objectContaining({ name: 'bs.session' }),
    );
    expect(errors).toEqual([]);
  });
});
