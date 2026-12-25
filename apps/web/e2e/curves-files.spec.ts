// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { trackErrors } from './workspace-helpers';

/**
 * Keeping a board of the new engine (`?engine=curves`, docs/design/board-file.md) in a browser: it is there after a
 * reload, it is saved to a file and opened again, and a file that cannot be read says why.
 */
const drawn = (page: Page) =>
  expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', { timeout: 60_000 });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const menu = async (page: Page, row: string) => {
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: row, exact: true }).click();
};
const setLength = async (page: Page, mm: string) => {
  await field(page, 'Length').fill(mm);
  await field(page, 'Length').press('Enter');
};
const open = async (page: Page) => {
  await page.goto('/app?engine=curves');
  await drawn(page);
  // the exact numbers are one step in
  await page.getByRole('button', { name: 'Fine tune' }).first().click();
};
/** A browser that cannot write to a chosen file: files are downloaded and picked the plain way. */
const noPickers = (page: Page) =>
  page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined, showOpenFilePicker: undefined }),
  );
const save = async (page: Page) => {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('ControlOrMeta+s'),
  ]);
  return {
    name: download.suggestedFilename(),
    text: await readFile(await download.path(), 'utf8'),
  };
};

test.describe('the files of the new engine', () => {
  test.setTimeout(120_000);

  test('keeps the board through a reload', async ({ page }) => {
    const errors = trackErrors(page);
    await open(page);
    await setLength(page, '2000');
    await field(page, 'Board name').fill('Mine');
    await field(page, 'Board name').press('Enter');
    await open(page);
    await expect(field(page, 'Board name')).toHaveValue('Mine');
    await expect(field(page, 'Length')).toHaveValue('2000.0');
    expect(errors).toEqual([]);
  });

  test('saves a file, and opens it again as the same board', async ({ page }) => {
    const errors = trackErrors(page);
    await noPickers(page);
    // listened for from the start: armed at the moment of a key press, the browser's chooser can be missed
    page.on('filechooser', () => {});
    await open(page);
    await setLength(page, '2000');
    const mark = page.getByRole('img', { name: /Changed since/ });
    await expect(mark).toBeVisible();
    const saved = await save(page);
    expect(saved.name).toBe('Shortboard.board.json');
    await expect(mark).toHaveCount(0);

    await menu(page, 'Fish');
    await expect(field(page, 'Board name')).toHaveValue('Fish');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.keyboard.press('ControlOrMeta+o'),
    ]);
    await chooser.setFiles({
      name: saved.name,
      mimeType: 'application/json',
      buffer: Buffer.from(saved.text),
    });
    await expect(field(page, 'Length')).toHaveValue('2000.0');
    expect((await save(page)).text).toBe(saved.text);

    // dropped on the window, the same
    await menu(page, 'Fish');
    await page.evaluate((text) => {
      const data = new DataTransfer();
      data.items.add(new File([text], 'Shortboard.board.json'));
      window.dispatchEvent(
        new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }),
      );
    }, saved.text);
    await expect(field(page, 'Length')).toHaveValue('2000.0');
    expect(errors).toEqual([]);
  });

  test('saves to the chosen file again without asking', async ({ page }) => {
    await page.addInitScript(() => {
      const asked: string[] = [];
      const written: string[] = [];
      Object.assign(window, {
        asked,
        written,
        showSaveFilePicker: async (o: { suggestedName: string }) => {
          asked.push(o.suggestedName);
          return {
            createWritable: async () => ({
              write: async (text: string) => void written.push(text),
              close: async () => {},
            }),
          };
        },
      });
    });
    await open(page);
    const count = (what: 'asked' | 'written') =>
      page.evaluate((w) => (window as unknown as Record<string, string[]>)[w]!.length, what);
    await page.keyboard.press('ControlOrMeta+s');
    await expect.poll(() => count('written')).toBe(1);
    await setLength(page, '2000');
    await menu(page, 'Save');
    await expect.poll(() => count('written')).toBe(2);
    expect(await count('asked')).toBe(1);
  });

  test('says why a damaged file is not opened', async ({ page }) => {
    const errors = trackErrors(page);
    await open(page);
    await page.getByTestId('curves-open-file').setInputFiles({
      name: 'cut.board.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{ "format": "openshaper-curves", "vers'),
    });
    await expect(page.getByRole('alert')).toContainText(
      '“cut.board.json” was not opened. This file is damaged and cannot be opened.',
    );
    await expect(field(page, 'Board name')).toHaveValue('Shortboard');
    expect(errors).toEqual([]);
  });

  test('opens on a phone, and does not save', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/app?engine=curves');
    await drawn(page);
    await page.getByRole('button', { name: 'File' }).click();
    await expect(page.getByRole('menuitem', { name: 'Open…' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Save', exact: true })).toHaveCount(0);
  });
});
