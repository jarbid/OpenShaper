// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Locator } from '@playwright/test';
import { trackErrors } from './workspace-helpers';

/** The middle of what is drawn furthest right in the handles' colour: the widest point of the right rail. */
const rightmost = (canvas: Locator) =>
  canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement;
    const { data, width, height } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    let [far, sum, n] = [0, 0, 0];
    for (let x = width - 1; x >= 0 && (n === 0 || x >= far - 1); x--)
      for (let y = 0; y < height; y++) {
        const i = 4 * (y * width + x);
        // the line of the part and its points: more blue and green than red
        if (data[i]! > 90 || data[i + 1]! < 170 || data[i + 2]! < 190) continue;
        if (n === 0) far = x;
        sum += y;
        n++;
      }
    const k = c.width / c.getBoundingClientRect().width;
    return { x: (far - 2) / k, y: sum / n / k };
  });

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
  // the right rail's widest point is on the right of the cut: pulled up, it goes, and the left rail stays
  await page.waitForTimeout(2500);
  await page.screenshot({ path: test.info().outputPath('section.png') });
  const drawn = page.getByTestId('section-view');
  const box = (await drawn.boundingBox())!;
  const was = await rightmost(drawn);
  await page.mouse.move(box.x + was.x, box.y + was.y);
  await page.mouse.down();
  await page.mouse.move(box.x + was.x, box.y + was.y - 14, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await rightmost(drawn)).y).toBeLessThan(was.y - 5);
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  // the right rail is no longer the usual one, and the left one still is
  const unusual = page.getByText('Not at the usual numbers for this board');
  await expect(unusual).toBeVisible();
  await page.getByRole('button', { name: 'Left', exact: true }).click();
  await expect(page.getByTestId('curves-rails-boxy-hard')).toHaveAttribute('aria-pressed', 'false');
  await expect(unusual).toHaveCount(0);
  await page.getByRole('button', { name: 'Outline and tail', exact: true }).click();

  await same.click();
  await page.getByRole('button', { name: 'Keep the right' }).click();
  await expect(same).toBeChecked();
  await expect(page.getByTestId('curves-halves')).toHaveCount(0);
  expect(errors).toEqual([]);
});
