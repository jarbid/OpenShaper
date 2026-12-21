import { expect, test, type Page } from '@playwright/test';
import { editorReady } from './helpers';

test.use({ viewport: { width: 1440, height: 900 } });

// A 2 x 2 opaque PNG, enough for the importer to decode, scale and re-encode.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8z8Dwn4GBgYGJAQoAHxQBA9GhgQoAAAAASUVORK5CYII=',
  'base64',
);

async function openGraphics(page: Page) {
  await page.goto('/app');
  await editorReady(page);
  await page
    .getByRole('region', { name: 'Analytics consent' })
    .getByRole('button', { name: 'Reject' })
    .click({ timeout: 8000 })
    .catch(() => {});
  await page.getByRole('button', { name: 'Graphics', exact: true }).first().click();
  await expect(page.getByRole('group', { name: 'Graphics designer' })).toBeVisible();
  await page.locator('canvas').nth(1).waitFor();
}

test('graphics designer: preset, pinline, image, persistence, no shader errors', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await openGraphics(page);
  const panel = page.getByRole('group', { name: 'Graphics designer' });
  await page.getByTitle('Graphics presets').selectOption({ label: 'Border and pinline' });
  const layerList = panel.getByRole('list', { name: 'Layers' });
  await expect(layerList.getByRole('button', { name: /^Border/ }).first()).toBeVisible();

  // The pinline tool: click points on the flat canvas, then finish.
  const flat = page.getByRole('img', { name: /Deck graphics/ });
  const box = (await flat.boundingBox())!;
  await panel.getByRole('button', { name: 'Pinline tool' }).click();
  for (const [fx, fy] of [
    [0.2, 0.4],
    [0.5, 0.6],
    [0.8, 0.45],
  ] as const) {
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  }
  await panel.getByRole('button', { name: 'Finish' }).click();
  await expect(layerList.getByRole('button', { name: /^Pinline/ })).toBeVisible();

  // An image: imported, scaled, shown in the list and selected for editing.
  await panel.getByLabel('Choose an image').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(layerList.getByRole('button', { name: /^Image/ })).toBeVisible();
  await panel.getByRole('button', { name: 'Fill board' }).click();

  // The stack: the image is on top; lower it, hide it, lock it, then undo through all three.
  const rows = layerList.getByRole('listitem');
  const first = async () => (await rows.first().innerText()).split('\n')[0];
  expect(await first()).toMatch(/Image/);
  await panel.getByRole('button', { name: 'Lower layer Image' }).click();
  expect(await first()).not.toMatch(/Image/);
  await panel.getByRole('button', { name: 'Hide layer Image' }).click();
  await expect(panel.getByRole('button', { name: 'Show layer Image' })).toBeVisible();
  await panel.getByRole('button', { name: 'Lock layer Image' }).click();
  await expect(panel.getByRole('button', { name: 'Raise layer Image' })).toBeDisabled();
  await expect(panel.getByText('Locked: unlock the layer in the list to edit it.')).toBeVisible();
  await panel.getByRole('button', { name: 'Unlock layer Image' }).click();
  await panel.getByRole('button', { name: 'Show layer Image' }).click();
  await panel.getByRole('button', { name: 'Raise layer Image' }).click();
  expect(await first()).toMatch(/Image/);
  // A blend mode on the selected layer.
  await panel.getByTitle('Blend mode').selectOption({ label: 'Multiply' });

  await page.waitForTimeout(800);
  expect(errors.filter((e) => /shader|GLSL|WebGL|program/i.test(e))).toEqual([]);

  // Part of the board document: autosaved with the session and restored on reload.
  await page.waitForTimeout(1500);
  await page.reload();
  await editorReady(page);
  await page.getByRole('button', { name: 'Graphics', exact: true }).first().click();
  const again = page.getByRole('group', { name: 'Graphics designer' });
  const restored = again.getByRole('list', { name: 'Layers' });
  await expect(restored.getByRole('button', { name: /^Pinline/ })).toBeVisible();
  await expect(restored.getByRole('button', { name: /^Image/ })).toBeVisible();
  // The blend survived the reload.
  await restored.getByRole('button', { name: /^Image/ }).click();
  await expect(again.getByTitle('Blend mode')).toHaveValue('multiply');
});

test('graphics are written into the saved .board file', async ({ page }) => {
  await openGraphics(page);
  const panel = page.getByRole('group', { name: 'Graphics designer' });
  await page.getByTitle('Graphics presets').selectOption({ label: 'Border and pinline' });
  await panel.getByLabel('Choose an image').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(
    panel.getByRole('list', { name: 'Layers' }).getByRole('button', { name: /^Image/ }),
  ).toBeVisible();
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
  // The stack is saved as `layers`, bottom first, and not as the old two arrays.
  expect(doc.graphics.stripes).toBeUndefined();
  expect(doc.graphics.decals).toBeUndefined();
  const layers = doc.graphics.layers as {
    kind: string;
    guide?: string;
    shape?: string;
    image?: string;
  }[];
  expect(layers.some((l) => l.kind === 'stripe' && l.guide === 'outline')).toBe(true);
  const img = layers.find((l) => l.shape === 'image')!;
  expect(layers[layers.length - 1]).toBe(img);
  expect(img.image).toMatch(/^data:image\/(webp|png);base64,/);
});
