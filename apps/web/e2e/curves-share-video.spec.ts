import { expect, test, type Page } from '@playwright/test';

/** Share video on the new screen: the dialog films the board of curves. The file it makes is `share-video.spec.ts`'s. */

async function openDialog(page: Page): Promise<void> {
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 90_000,
  });
  await page.getByRole('button', { name: 'Fins', exact: true }).click();
  await page.getByTestId('curves-fins-thruster').click();
  await page.getByTestId('curves-export').click();
  const entry = page.getByRole('menuitem', { name: 'Share video…' });
  await expect(entry).not.toHaveAttribute('aria-disabled', 'true');
  await entry.click();
  await expect(page.getByRole('dialog', { name: 'Share video' })).toBeVisible();
}

/** Light pixels where the board stands in the preview; the navy behind it has none. */
const boardPixels = (page: Page) =>
  page.getByRole('img', { name: 'Video preview' }).evaluate((c: HTMLCanvasElement) => {
    const d = c
      .getContext('2d')!
      .getImageData(Math.round(c.width * 0.55), Math.round(c.height * 0.3), 80, 250).data;
    let bright = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! > 120 && d[i + 1]! > 120) bright++;
    return bright;
  });

test('the video shows the board, its name goes on the board, and an export can be stopped', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openDialog(page);
  await expect.poll(() => boardPixels(page), { timeout: 60_000 }).toBeGreaterThan(500);

  const name = page.getByRole('dialog').getByLabel('Board name');
  await name.fill('Reel twin');
  await page.getByRole('button', { name: 'Export', exact: true }).last().click();
  const progress = page.getByRole('progressbar', { name: 'Export progress' });
  await expect(progress).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(progress).toBeHidden();
  await page.getByRole('button', { name: 'Close' }).last().click();
  await expect(page.getByRole('dialog', { name: 'Share video' })).toBeHidden();
  await expect(page.getByLabel('Board name')).toHaveValue('Reel twin');
  expect(errors).toEqual([]);
});
