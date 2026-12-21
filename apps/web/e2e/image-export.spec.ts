import { expect, test } from '@playwright/test';
import { editorReady } from './helpers';

test('Export → Image renders a transparent PNG offscreen', async ({ page }) => {
  await page.goto('/app');
  await editorReady(page);
  await page
    .getByRole('region', { name: 'Analytics consent' })
    .getByRole('button', { name: 'Reject' })
    .click({ timeout: 8000 })
    .catch(() => {});
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Export', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Image (PNG, transparent)' }).hover();
  const download = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByRole('menuitem', { name: 'Deck view' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/-deck\.png$/);
  const path = await file.path();
  const { readFileSync } = await import('node:fs');
  const png = readFileSync(path);
  // PNG signature, then the IHDR colour type byte: 6 = RGBA (alpha kept for transparency).
  expect([...png.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(png[25]).toBe(6);
});

test('Export → Image offers the angled 3D view', async ({ page }) => {
  await page.goto('/app');
  await editorReady(page);
  await page
    .getByRole('region', { name: 'Analytics consent' })
    .getByRole('button', { name: 'Reject' })
    .click({ timeout: 8000 })
    .catch(() => {});
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Export', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Image (PNG, transparent)' }).hover();
  const download = page.waitForEvent('download', { timeout: 30_000 });
  await page.getByRole('menuitem', { name: '3D view (angled)' }).click();
  expect((await download).suggestedFilename()).toMatch(/-3d\.png$/);
});
