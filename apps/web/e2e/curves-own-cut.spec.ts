import { expect, test } from '@playwright/test';

test('your own cut: laid into the tail there is, and its tip pulled along the outline', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 90_000,
  });
  await page.getByTestId('curves-tail-own').click();
  await expect(page.getByTestId('curves-tail-own')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('curves-refusal')).toHaveText('');

  // the squash's corner is the tip now, at the tail: pulled 5 cm up the board it takes the tail along
  const view = (await page.getByTestId('outline-view').boundingBox())!;
  const [length, width] = [180.34, 48.9];
  const scale = Math.min((view.width - 72) / length, (view.height - 72) / width);
  const out = await page.evaluate(async () => {
    const [{ setTail }, { STARTERS }, { READER }] = await Promise.all([
      import('/@id/@openshaper/store/curves'),
      import('/@id/@openshaper/board2/starters'),
      import('/src/curves/engine.ts'),
    ]);
    return setTail(STARTERS[0]!.board, 'own', READER).outline.points[2]!.out;
  });
  const x = view.x + view.width / 2 - (length / 2) * scale;
  const y = view.y + view.height / 2 - out * scale;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 5 * scale, y, { steps: 6 });
  await page.mouse.up();
  const shorter = page.getByLabel('Length', { exact: true });
  await expect.poll(async () => Number(await shorter.inputValue())).toBeLessThan(1770);
  await expect(page.getByTestId('curves-refusal')).toHaveText('');

  await page.getByTestId('curves-tail-half-moon').click();
  await expect(page.getByTestId('curves-tail-half-moon')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  await page
    .getByRole('button', { name: 'Reject' })
    .click()
    .catch(() => {});
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath('cut.png') });
  expect(errors).toEqual([]);
});
