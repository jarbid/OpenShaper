import { expect, test } from '@playwright/test';

test('your own cut: laid into the tail, and pulled to another shape by its points', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', {
    timeout: 90_000,
  });
  const own = page.getByTestId('curves-tail-own');
  await own.click();
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('curves-refusal')).toHaveText('');

  // the point on the way, halfway between the bottom of the cut and the tip
  const outline = page.getByTestId('outline-view');
  const view = (await outline.boundingBox())!;
  const scale = Number(await outline.getAttribute('data-scale'));
  const length = page.getByLabel('Length', { exact: true });
  const cm = Number(await length.inputValue()) / 10;
  const { at, out } = await page.evaluate(async () => {
    const [{ setTail }, { STARTERS }, { READER }] = await Promise.all([
      import('/@id/@openshaper/store/curves'),
      import('/@id/@openshaper/board2/starters'),
      import('/src/curves/engine.ts'),
    ]);
    return setTail(STARTERS[0]!.board, 'own', READER).outline.points[1]!;
  });
  const x = view.x + view.width / 2 + (at - 0.5) * cm * scale;
  const y = view.y + view.height / 2 - out * scale;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + scale, y - scale, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  // the board is as long as it was
  await expect(length).toHaveValue('1803.4');

  await page.getByTestId('curves-tail-half-moon').click();
  await expect(page.getByTestId('curves-tail-half-moon')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('curves-refusal')).toHaveText('');
  expect(errors).toEqual([]);
});
