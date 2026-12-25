// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { trackErrors } from './workspace-helpers';

/**
 * The Fins step of the new engine (`?engine=curves`) in a browser, with its worker and WebGL: a usual setup, a fin
 * dragged on the drawing as one step, and a fin tapped on the board in 3D.
 */
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const step = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Where the Shortboard's tail is in the fins view, x and out in cm: the back half fitted, with a margin of 36 px. */
async function place(page: Page, x: number, y: number): Promise<[number, number]> {
  const b = (await page.getByTestId('fins-view').boundingBox())!;
  const [half, width] = [180.34 / 2, 48.9];
  const scale = Math.min((b.width - 72) / half, (b.height - 72) / width);
  return [b.x + b.width / 2 + (x - half / 2) * scale, b.y + b.height / 2 - y * scale];
}

/** The picture of the 3D view once its frame is drawn. */
async function shot(page: Page): Promise<string> {
  await page.waitForTimeout(1000);
  return (await page.getByTestId('curves-3d').locator('canvas').first().screenshot()).toString(
    'base64',
  );
}

/** A place, in shares of the picture, in the middle of what differs between two pictures. */
const where = (page: Page, a: string, b: string) =>
  page.evaluate(
    async ([a, b]) => {
      const read = async (data: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = new OffscreenCanvas(image.width, image.height);
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, image.width, image.height);
      };
      const [p, q] = [await read(a!), await read(b!)];
      const differs = (x: number, y: number) => {
        const o = 4 * (y * p.width + x);
        return [0, 1, 2].some((k) => Math.abs(p.data[o + k]! - q.data[o + k]!) > 24);
      };
      // the view cube and the buttons over the picture are at its right and bottom
      for (let y = 4; y < p.height * 0.8; y++)
        for (let x = 4; x < p.width * 0.8; x++) {
          let all = true;
          for (let i = -4; all && i <= 4; i++)
            for (let j = -4; all && j <= 4; j++) all = differs(x + i, y + j);
          if (all) return [x / p.width, y / p.height] as const;
        }
      return null;
    },
    [a, b],
  );

test('fins: a usual setup, a drag that is one step, and a tap on a fin in 3D', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Reject' }).click();
  await step(page, 'Fins').click();
  await page.getByTestId('curves-fins-quad').click();
  await expect(page.getByTestId('curves-fins-quad')).toHaveAttribute('aria-pressed', 'true');

  // the left front fin, held in the middle of its base and pulled 8 cm to the nose
  await page.mouse.move(...(await place(page, 33.6, 13.6)));
  await page.mouse.down();
  await page.mouse.move(...(await place(page, 41.6, 13.6)), { steps: 8 });
  await page.mouse.up();
  await expect(field(page, 'From the tail')).toHaveValue(/^35\d\./);
  await expect(page.getByTestId('curves-fins-note')).toContainText('Not at the usual');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(field(page, 'From the tail')).toHaveValue('276.9');
  await expect(page.getByTestId('curves-fins-note')).not.toContainText('Not at the usual');

  // where the fins are on the board, turned over: what is in the picture with them and not without
  await step(page, 'Outline and tail').click();
  await page.getByRole('button', { name: 'Turn the board over' }).click();
  await step(page, 'Fins').click();
  const with_ = await shot(page);
  await page.getByTestId('curves-fins-none').click();
  const without = await shot(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTestId('curves-fins-quad')).toHaveAttribute('aria-pressed', 'true');
  await step(page, 'Outline and tail').click();
  await shot(page);
  const at = await where(page, with_, without);
  expect(at).not.toBeNull();
  const b = (await page.getByTestId('curves-3d').locator('canvas').first().boundingBox())!;
  await page.mouse.click(b.x + at![0] * b.width, b.y + at![1] * b.height);
  await expect(step(page, 'Fins')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('region', { name: 'Chosen fin' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a fin of its own on each side: split, moved alone, and a pair again', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 60_000,
  });
  await page.getByRole('button', { name: 'Reject' }).click();
  await step(page, 'Fins').click();
  await page.getByTestId('curves-fins-quad').click();

  await page.mouse.click(...(await place(page, 33.6, 13.6)));
  const same = page.getByLabel('The fin on the other side does the same');
  await same.click();
  await expect(same).not.toBeChecked();
  await expect(page.getByText('This is the left fin, by itself.')).toBeVisible();
  const was = await field(page, 'From the tail').inputValue();
  await field(page, 'From the tail').fill('360');
  await field(page, 'From the tail').press('Enter');

  // the one across has stayed: kept, it is what the two have again
  await same.click();
  await page.getByRole('button', { name: 'Keep the right' }).click();
  await expect(same).toBeChecked();
  await expect(field(page, 'From the tail')).toHaveValue(was);
  expect(errors).toEqual([]);
});
