// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { trackErrors } from './workspace-helpers';

/** Two different sides on the new engine: the switch, a tail on one side, and the two made one again. */
test('two sides: a swallow on the left only, the right untouched, and both as the right', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors = trackErrors(page);
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 90_000,
  });
  await page.getByRole('button', { name: 'Reject' }).click();
  const same = page.getByLabel('Both sides the same');
  await expect(same).toBeChecked();
  await same.click();
  await expect(page.getByRole('button', { name: 'Left', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByTestId('curves-tail-swallow').click();
  await expect(page.getByTestId('curves-tail-swallow')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  await expect(page.getByTestId('curves-halves')).toHaveText(/^Left .*, right /);
  await expect(page.getByRole('button', { name: 'Both', exact: true })).toBeDisabled();

  // the other half touched is the one in hand, with its own tail
  const view = (await page.getByTestId('outline-view').boundingBox())!;
  await page.mouse.click(view.x + view.width / 2, view.y + view.height / 2 + 20);
  await expect(page.getByTestId('curves-tail-squash')).toHaveAttribute('aria-pressed', 'true');
  // half a swallow beside half a round tail, with a rail of its own on the right
  await page.getByTestId('curves-tail-round').click();
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: test.info().outputPath('outline.png') });

  await page.getByRole('button', { name: 'Rails', exact: true }).click();
  await page.getByTestId('curves-rails-boxy-hard').click();
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  await expect(page.getByTestId('curves-rails-boxy-hard')).toHaveAttribute('aria-pressed', 'true');
  // the right rail's widest point, on the right of the cut, pulled up
  const cut = (await page.getByTestId('section-view').boundingBox())!;
  await page.waitForTimeout(2500);
  await page.screenshot({ path: test.info().outputPath('section.png') });
  expect(cut.width).toBeGreaterThan(100);
  await page.getByRole('button', { name: 'Left', exact: true }).click();
  await expect(page.getByTestId('curves-rails-boxy-hard')).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Outline and tail', exact: true }).click();

  await same.click();
  await page.getByRole('button', { name: 'Keep the right' }).click();
  await expect(same).toBeChecked();
  await expect(page.getByTestId('curves-halves')).toHaveCount(0);
  expect(errors).toEqual([]);
});
