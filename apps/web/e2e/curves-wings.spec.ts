import { expect, test } from '@playwright/test';

test('wings: a usual pair, its numbers, a drag of its corner, and two pairs', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/app?engine=curves');
  const view = page.getByTestId('curves-3d');
  await expect(view).toHaveAttribute('data-drawn', 'true', { timeout: 90_000 });

  await page.getByTestId('curves-wings-one').click();
  await expect(page.getByTestId('curves-wings-one')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Fine tune' }).click();
  const place = page.getByLabel('Wing from the tail', { exact: true });
  const was = await place.inputValue();
  await place.fill('300');
  await place.press('Enter');
  await expect(place).toHaveValue('300.0');
  expect(was).not.toBe('300.0');

  // the outer corner of the wing, dragged a centimetre up the board: the place goes with it
  await place.blur();
  const view2d = (await page.getByTestId('outline-view').boundingBox())!;
  const [length, width] = [180.34, 48.9];
  const scale = Math.min((view2d.width - 72) / length, (view2d.height - 72) / width);
  const corner = await page.evaluate(async () => {
    const [{ chooseWings, readWings, setWing }, { STARTERS }, { READER }] = await Promise.all([
      import('/@id/@openshaper/store/curves'),
      import('/@id/@openshaper/board2/starters'),
      import('/src/curves/engine.ts'),
    ]);
    const board = setWing(chooseWings(STARTERS[0]!.board, 'one', READER), 0, { at: 30 }, READER);
    const p = board.outline.points[readWings(board)[0]!.point + 1]!;
    return { x: p.at * board.length, out: p.out };
  });
  const x = view2d.x + view2d.width / 2 + (corner.x - length / 2) * scale;
  const y = view2d.y + view2d.height / 2 - corner.out * scale;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 3 * scale, y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await place.inputValue())).toBeGreaterThan(320);
  await expect(page.getByTestId('curves-refusal')).toHaveText('');

  await page.getByTestId('curves-wings-two').click();
  await expect(page.getByLabel('Rear wing depth')).toBeVisible();
  await expect(page.getByLabel('Front wing depth')).toBeVisible();
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  // the bat tail, with the wings kept on it
  await page.getByTestId('curves-tail-bat').click();
  await expect(page.getByTestId('curves-tail-bat')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('curves-wings-two')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  await page
    .getByRole('button', { name: 'Reject' })
    .click()
    .catch(() => {});
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath('wings.png') });
  expect(errors).toEqual([]);
});

test('wings: a pair more, and a wing on one side only', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 90_000,
  });
  await page
    .getByRole('button', { name: 'Reject' })
    .click()
    .catch(() => {});

  await page.getByTestId('curves-wings-two').click();
  await page.getByRole('button', { name: 'Fine tune' }).click();
  await page.getByRole('button', { name: 'Add a pair of wings' }).click();
  await expect(page.getByLabel('Middle wing depth')).toBeVisible();
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  await page.getByRole('button', { name: 'Take the front pair off' }).click();
  await expect(page.getByLabel('Middle wing depth')).toHaveCount(0);
  await expect(page.getByTestId('curves-wings-two')).toHaveAttribute('aria-pressed', 'true');

  // one side only: the left gets a wing of its own, the right keeps its one
  await page.getByTestId('curves-wings-one').click();
  await page.getByLabel('Both sides the same').click();
  await page.getByRole('button', { name: 'Add a wing on this side' }).click();
  await expect(page.getByLabel('Front wing depth')).toBeVisible();
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: test.info().outputPath('wing-one-side.png') });
  await page.getByRole('button', { name: 'Take the front wing off' }).click();
  await expect(page.getByLabel('Front wing depth')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add a wing on this side' }).click();
  await page.getByRole('button', { name: 'Right', exact: true }).click();
  await expect(page.getByLabel('Wing depth', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Front wing depth')).toHaveCount(0);
  expect(errors).toEqual([]);
});
