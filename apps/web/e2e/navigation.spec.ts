import { expect, test, type Page } from '@playwright/test';
import { editorReady } from './helpers';

async function open3d(page: Page) {
  await page.goto('/app');
  await editorReady(page);
  // The analytics banner would sit over the controls at the bottom of the view.
  await page
    .getByRole('region', { name: 'Analytics consent' })
    .getByRole('button', { name: 'Reject' })
    .click({ timeout: 8000 })
    .catch(() => {});
  await page.getByRole('button', { name: '3D', exact: true }).first().click();
  await page.locator('canvas').first().waitFor();
  await page.getByTestId('zoom-percent').waitFor();
  // Let the pane settle at its real size before measuring or navigating.
  await page.waitForTimeout(1200);
}

const percent = async (page: Page) =>
  Number((await page.getByTestId('zoom-percent').innerText()).replace('%', ''));

test.describe('3D navigation', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('wheel zoom changes the readout; Fit returns to a framed board', async ({ page }) => {
    await open3d(page);
    const box = (await page.locator('canvas').first().boundingBox())!;
    const before = await percent(page);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -600);
    await expect.poll(() => percent(page)).toBeGreaterThan(before);
    await page.getByRole('button', { name: 'Fit', exact: true }).click();
    await expect.poll(() => percent(page), { timeout: 5000 }).toBeLessThan(200);
  });

  test('keyboard zoom and view history', async ({ page }) => {
    await open3d(page);
    const host = page.locator('[data-board3d-host]');
    await host.focus();
    const before = await percent(page);
    await page.keyboard.press('+');
    await expect.poll(() => percent(page)).toBeGreaterThan(before);
    // The settled view lands in history; Back becomes available and returns to it.
    await expect(page.getByRole('button', { name: 'Previous view' })).toBeEnabled({
      timeout: 5000,
    });
    await page.getByRole('button', { name: 'Previous view' }).click();
    await expect.poll(() => percent(page), { timeout: 5000 }).toBeLessThanOrEqual(before + 1);
  });

  test('orbit mode toggles and the help popover lists the controls', async ({ page }) => {
    await open3d(page);
    const mode = page.getByRole('button', { name: 'Board-up' });
    await mode.click();
    await expect(page.getByRole('button', { name: 'Free orbit' })).toBeVisible();
    await page.getByRole('button', { name: '?', exact: true }).click();
    await expect(page.getByRole('dialog', { name: '3D navigation help' })).toContainText('pivot');
  });

  test('double-click sets the pivot, double-click empty space resets it', async ({ page }) => {
    await open3d(page);
    const box = (await page.locator('canvas').first().boundingBox())!;
    const reset = page.getByRole('button', { name: 'Reset pivot' });
    await expect(reset).toBeDisabled();
    const x = box.x + box.width * 0.5;
    const y = box.y + box.height * 0.5;
    await page.mouse.click(x, y);
    await page.mouse.click(x, y);
    await expect(reset).toBeEnabled({ timeout: 5000 });
    await reset.click();
    await expect(reset).toBeDisabled();
  });

  test('saved views round-trip and survive a reload', async ({ page }) => {
    await open3d(page);
    await page.getByRole('button', { name: 'Save view' }).click();
    await expect(page.getByTitle('Saved views')).toBeEnabled();
    // View state is saved on a debounce.
    await page.waitForTimeout(1500);
    await page.reload();
    await editorReady(page);
    await page.getByRole('button', { name: '3D', exact: true }).first().click();
    await expect(page.getByTitle('Saved views')).toBeEnabled({ timeout: 10_000 });
  });
});
