import { expect, test, type Page } from '@playwright/test';
import { editorReady } from './helpers';

/** Open the full 3D view; the quad layout shows it too small to probe. */
async function open3d(page: Page) {
  await page.goto('/app');
  await editorReady(page);
  await page.getByRole('button', { name: '3D', exact: true }).first().click();
  await page.locator('canvas').first().waitFor();
}

const chooseAnalysis = (page: Page, label: string) =>
  page.getByTitle('Surface analysis').selectOption({ label });

test.describe('surface analysis', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const mode of ['Curvature', 'Slope', 'Concave depth', 'Zebra']) {
    test(`${mode} shows its controls and no shader errors`, async ({ page }) => {
      const errors: string[] = [];
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      await open3d(page);
      await chooseAnalysis(page, mode);
      await expect(page.getByRole('group', { name: 'Surface analysis options' })).toBeVisible();
      if (mode !== 'Zebra')
        await expect(page.getByRole('img', { name: /^Scale:/ })).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(500);
      expect(errors.filter((e) => /shader|GLSL|WebGL|program/i.test(e))).toEqual([]);
    });
  }

  test('hovering the hull reads the value, its unit and the position', async ({ page }) => {
    await open3d(page);
    await chooseAnalysis(page, 'Slope');
    await expect(page.getByRole('img', { name: /^Scale:/ })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Snap to top view' }).click();
    await page.waitForTimeout(1200);
    const box = (await page.locator('canvas').first().boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.55);
    await page.mouse.move(box.x + box.width * 0.46, box.y + box.height * 0.55);
    await expect(page.getByText(/°\s*·\s*x\s/)).toBeVisible({ timeout: 5_000 });
  });

  test('the mesh check reports a closed board and the settings survive a reload', async ({
    page,
  }) => {
    await open3d(page);
    await page.getByRole('button', { name: 'Mesh check' }).click();
    await expect(page.getByTestId('validity-badge')).toHaveText(/closed/, { timeout: 20_000 });
    await chooseAnalysis(page, 'Slope');
    await page.waitForTimeout(800); // view state saves debounced
    await page.reload();
    await editorReady(page);
    await page.getByRole('button', { name: '3D', exact: true }).first().click();
    await expect(page.getByTitle('Surface analysis')).toHaveValue('slope');
    await expect(page.getByRole('button', { name: 'Mesh check' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('skeleton view and shaping lines combine with analysis', async ({ page }) => {
    await open3d(page);
    await page.getByRole('button', { name: 'Skeleton' }).click();
    await expect(page.getByRole('button', { name: 'Skeleton' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByText('Lines', { exact: true }).click();
    await page.getByLabel('Rail apex').check();
    await chooseAnalysis(page, 'Slope');
    await expect(page.getByRole('group', { name: 'Surface analysis options' })).toBeVisible();
    await page.screenshot({
      path: process.env.SHOT_DIR ? `${process.env.SHOT_DIR}/skeleton.png` : undefined,
    });
  });
});
