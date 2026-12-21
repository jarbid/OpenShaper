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
  // Remembered across a reload.
  await page.reload();
  await editorReady(page);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('bs.graphics') ?? '{}'));
  expect(stored.stripes.length).toBeGreaterThan(0);
  expect(stored.decals.length).toBe(1);
});
