// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { trackErrors } from './workspace-helpers';

/** The tester's guide of the new screen: said, kept, and copied as a report (`TesterGuide.tsx`). */
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('a tester ticks, writes, comes back and copies the report', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await page.goto('/app?engine=curves&try=1');
  const guide = page.getByTestId('tester-guide');
  const task = guide.getByRole('group', { name: 'Task 2', exact: true });
  await task.getByRole('button', { name: 'Didn’t work' }).click();
  await guide.getByLabel('Note on task 2', { exact: true }).fill('The point jumped.');
  await guide.getByLabel('What do you miss from the tool you use now?').fill('Templates.');
  // beside the board, which stays in use
  await page.getByRole('button', { name: 'Rocker and foil' }).click();

  await page.reload();
  await expect(task.getByRole('button', { name: 'Didn’t work' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await guide.getByRole('button', { name: 'Copy the report' }).click();
  await expect(guide.getByRole('status')).toContainText('Copied.');
  const report = await page.evaluate(() => navigator.clipboard.readText());
  expect(report).toMatch(/Version: ([0-9a-f]{7}|unknown)\n/);
  expect(report).toContain('2. [DID NOT WORK] Change the outline');
  expect(report).toContain('   The point jumped.');
  expect(report).toContain('   Templates.');
  expect(report).not.toContain('Graphics: \n');

  await guide.getByRole('button', { name: 'Close the guide' }).click();
  await expect(guide).toBeHidden();
  expect(errors).toEqual([]);
});

test('the drawing’s hint and the thin foam warning are whole', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = trackErrors(page);
  await page.goto('/app?engine=curves');
  const header = page.getByRole('heading', { name: 'Rocker and foil' }).first().locator('..');
  /** Nothing in the drawing's head sticks out of it, or is cut short. */
  const whole = async (at: string) => {
    for (const width of [1440, 1100, 768]) {
      await page.setViewportSize({ width, height: 900 });
      // the layout follows the width a render later
      const cut = () =>
        header.evaluate((head) =>
          [head, ...head.querySelectorAll<HTMLElement>('*')]
            .filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth)
            .map((e) => `${e.scrollWidth - e.clientWidth} px: ${e.textContent}`),
        );
      await expect.poll(cut, { message: `${at} at ${width}` }).toEqual([]);
      expect((await header.boundingBox())!.height, `${at} at ${width}`).toBeLessThan(60);
      await page.screenshot({ path: test.info().outputPath(`${at}-${width}.png`) });
    }
  };
  const guide = page.getByRole('button', { name: 'Try this version' });
  await page.getByRole('button', { name: 'Rocker and foil' }).click();
  await expect(header).toContainText('Drag a point');
  await whole('hint');
  await guide.click();
  await whole('hint-guide');
  // at 768 the guide lies over the head, so it is closed by its own button
  await page.getByRole('button', { name: 'Close the guide' }).click();

  // every step's hint
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const name of ['Outline and tail', 'Deck', 'Bottom', 'Rails', 'Fins']) {
    await page.getByRole('button', { name, exact: true }).click();
    for (const width of [1440, 1100]) {
      await page.setViewportSize({ width, height: 900 });
      const head = page.getByRole('heading', { name, exact: true }).first().locator('..');
      // the layout follows the width a render later
      const fits = () =>
        head.evaluate((e) => e.scrollWidth <= e.clientWidth && e.clientHeight < 60);
      await expect.poll(fits, { message: `${name} at ${width}` }).toBe(true);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Rocker and foil' }).click();

  await page.getByLabel('Thickness', { exact: true }).fill('0.4');
  await page.getByLabel('Thickness', { exact: true }).press('Enter');
  const warning = page.getByTestId('thin-foam');
  await expect(warning).toBeVisible();
  await expect(header.getByText('Drag a point')).toBeHidden();
  await whole('thin');
  await guide.click();
  await whole('thin-guide');
  expect(errors).toEqual([]);
});

test('only the chosen step is filled, wherever the pointer rests', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/app?engine=curves');
  const rails = page.getByRole('button', { name: 'Rails' });
  const chosen = page.locator('[aria-current="step"]');
  await page.getByRole('button', { name: 'Fins' }).click();
  // the menu's "Groveler" lies over "Rails", where the pointer is left when the menu has gone
  await page.getByRole('button', { name: 'File', exact: true }).click();
  const item = (await page.getByRole('menuitem', { name: 'Groveler' }).boundingBox())!;
  await page.mouse.click(item.x + 100, item.y + item.height - 8);
  await expect(page.getByRole('menuitem')).toHaveCount(0);
  await expect.poll(() => rails.evaluate((e) => e.matches(':hover'))).toBe(true);
  await expect(rails).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(rails).not.toHaveCSS('box-shadow', 'none');
  await expect(chosen).toHaveText('Fins');
  await page.screenshot({ path: test.info().outputPath('resting.png') });

  // a turn of the board in 3D leaves no step marked but the chosen one
  const view = (await page.getByTestId('curves-3d').boundingBox())!;
  await page.mouse.move(view.x + 40, view.y + view.height / 2);
  await page.mouse.down();
  await page.mouse.move(view.x + 140, view.y + view.height / 2 + 30, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('nav button:hover')).toHaveCount(0);
  await expect(chosen).toHaveText('Fins');
});

test('on a phone the guide is closed, and says where to do the tasks', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = trackErrors(page);
  await page.goto('/app?engine=curves&try=1');
  await expect(page.getByTestId('curves-app')).toBeVisible();
  const guide = page.getByTestId('tester-guide');
  await expect(guide).toBeHidden();
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Try this version' }).click();
  await expect(guide).toContainText('On a phone you can look at a board, not change it.');
  await expect(guide.getByRole('group')).toHaveCount(0);
  await guide.getByRole('button', { name: 'Copy the address' }).click();
  await expect(guide.getByRole('status')).toContainText('Copied.');
  const address = await page.evaluate(() => navigator.clipboard.readText());
  expect(address).toMatch(/\/app\?engine=curves&try=1$/);
  await expect(guide.getByLabel('This page’s address')).toHaveValue(address);
  await page.screenshot({ path: test.info().outputPath('phone.png') });
  expect(errors).toEqual([]);
});
