// SPDX-License-Identifier: GPL-3.0-or-later
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { editorReady } from './helpers';
import { trackErrors } from './workspace-helpers';

/** The Export menu of the new engine's screen, with its worker: every entry gives a file. */
async function open(page: Page) {
  await page.goto('/app?engine=curves');
  await editorReady(page);
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 60_000,
  });
}

async function download(page: Page, ask: () => Promise<void>) {
  const coming = page.waitForEvent('download');
  await ask();
  const file = await coming;
  return { name: file.suggestedFilename(), bytes: await readFile((await file.path())!) };
}

const choose = async (page: Page, entry: RegExp) => {
  await page.getByTestId('curves-export').click();
  await page.getByRole('menuitem', { name: entry }).click();
};

test('gives the paper templates, on sheets and on one page, and the drawing for a cutter', async ({
  page,
}) => {
  const errors = trackErrors(page);
  await open(page);

  const dxf = await download(page, () => choose(page, /DXF/));
  expect(dxf.name).toBe('shortboard.dxf');
  expect(dxf.bytes.toString('latin1', 0, 4)).toBe('999\n');
  expect(dxf.bytes.toString('latin1')).toContain('\nOUTLINE\n');

  const dialog = page.getByRole('dialog', { name: 'Paper templates' });
  for (const paper of ['a4', 'plotter']) {
    await choose(page, /templates/);
    await dialog.getByLabel('Paper').selectOption(paper);
    const pdf = await download(page, () =>
      dialog.getByRole('button', { name: 'Make the PDF' }).click(),
    );
    expect(pdf.name).toBe('shortboard-templates.pdf');
    expect(pdf.bytes.toString('latin1', 0, 5)).toBe('%PDF-');
    expect(pdf.bytes.length).toBeGreaterThan(10_000);
  }
  await expect(page.getByTestId('curves-export')).toHaveText('Export');
  expect(errors).toEqual([]);
});

test('gives the solid for CAD and the mesh for a printer', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);

  const step = await download(page, () => choose(page, /STEP/));
  expect(step.name).toBe('shortboard.step');
  expect(step.bytes.toString('latin1', 0, 13)).toBe('ISO-10303-21;');
  expect(step.bytes.toString('latin1')).toContain("MANIFOLD_SOLID_BREP('Shortboard',");

  const stl = await download(page, () => choose(page, /STL/));
  expect(stl.name).toBe('shortboard.stl');
  expect(stl.bytes.length).toBe(84 + 50 * stl.bytes.readUInt32LE(80));

  await expect(page.getByTestId('curves-export')).toHaveText('Export');
  expect(errors).toEqual([]);
});

test('keeps the keys to itself while the dialog asks', async ({ page }) => {
  await open(page);
  // a digit chooses a design step, as long as no dialog is asking
  await page.keyboard.press('3');
  await expect(page.getByRole('button', { name: 'Rocker and foil' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await choose(page, /templates/);
  await page.keyboard.press('1');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Rocker and foil' })).toHaveAttribute(
    'aria-current',
    'step',
  );
});

test('gives the spec sheet, and remembers only the shaper', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page);
  const dialog = page.getByRole('dialog', { name: 'Spec sheet' });
  await choose(page, /Spec sheet/);
  await dialog.getByLabel('Shaped by').fill('A. Shaper');
  await dialog.getByLabel('For').fill('Somebody');
  const pdf = await download(page, () =>
    dialog.getByRole('button', { name: 'Make the PDF' }).click(),
  );
  expect(pdf.name).toBe('shortboard-spec.pdf');
  expect(pdf.bytes.toString('latin1')).toContain('(For Somebody)');
  await choose(page, /Spec sheet/);
  await expect(dialog.getByLabel('Shaped by')).toHaveValue('A. Shaper');
  await expect(dialog.getByLabel('For')).toHaveValue('');
  expect(errors).toEqual([]);
});
