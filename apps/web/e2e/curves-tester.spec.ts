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
