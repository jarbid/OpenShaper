import { expect, test } from '@playwright/test';
import { editorReady } from './helpers';

test.use({ viewport: { width: 1280, height: 800 } });

test('graphics designer: preset, decal placement, persistence, no shader errors', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/app');
  await editorReady(page);
  await page
    .getByRole('region', { name: 'Analytics consent' })
    .getByRole('button', { name: 'Reject' })
    .click({ timeout: 8000 })
    .catch(() => {});
  await page.getByRole('button', { name: '3D', exact: true }).first().click();
  await page.locator('canvas').first().waitFor();
  await page.getByRole('button', { name: 'Graphics', exact: true }).click();
  const panel = page.getByRole('group', { name: 'Graphics designer' });
  await expect(panel).toBeVisible();
  await page.getByTitle('Graphics presets').selectOption({ label: 'Rail stripes' });
  await panel.getByRole('button', { name: 'Add decal' }).click();
  await expect(panel.getByRole('button', { name: 'Click the board…' })).toBeVisible();
  const box = (await page.locator('canvas').first().boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await expect(panel.getByRole('button', { name: 'Place on board' })).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: process.env.SHOT_DIR + '/graphics.png' });
  expect(errors.filter((e) => /shader|GLSL|WebGL|program/i.test(e))).toEqual([]);
  // Part of the board document: autosaved with the session and restored on reload.
  await page.waitForTimeout(1500);
  await page.reload();
  await editorReady(page);
  await page.getByRole('button', { name: '3D', exact: true }).first().click();
  await page.locator('canvas').first().waitFor();
  await page.getByRole('button', { name: 'Graphics', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Graphics designer' })).toBeVisible();
  await expect(page.getByText('In from rail apex').first()).toBeVisible();
});

test('graphics are written into the saved .board file', async ({ page }) => {
  await page.goto('/app');
  await editorReady(page);
  await page
    .getByRole('region', { name: 'Analytics consent' })
    .getByRole('button', { name: 'Reject' })
    .click({ timeout: 8000 })
    .catch(() => {});
  await page.getByRole('button', { name: '3D', exact: true }).first().click();
  await page.locator('canvas').first().waitFor();
  await page.getByRole('button', { name: 'Graphics', exact: true }).click();
  await page.getByTitle('Graphics presets').selectOption({ label: 'Rail stripes' });
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click();
  const download = page.waitForEvent('download', { timeout: 15_000 });
  await page
    .getByRole('menuitem', { name: /^Save(?!.*version)/ })
    .first()
    .click();
  const file = await download;
  const { readFileSync } = await import('node:fs');
  const doc = JSON.parse(readFileSync((await file.path())!, 'utf8'));
  expect(doc.graphics.enabled).toBe(true);
  expect(doc.graphics.stripes.length).toBeGreaterThan(0);
});
