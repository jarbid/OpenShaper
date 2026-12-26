// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { trackErrors } from './workspace-helpers';

test('a hard line is put on the deck, its nose end pulled, its corner read, and undone', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('board-line')).toContainText('30.2L', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Reject' }).click();
  await page.getByRole('button', { name: 'Rails', exact: true }).click();
  await page.getByRole('button', { name: 'Fine tune' }).click();
  const volume = page.getByTestId('curves-numbers');
  const before = await volume.innerText();
  await page.getByRole('button', { name: 'On the deck' }).click();
  const card = page.getByRole('region', { name: 'Line on the deck' });
  await expect(card.getByTestId('line-corner')).toContainText(/turns \d+°/);
  await expect(volume).not.toHaveText(before, { useInnerText: true, timeout: 30_000 });

  const end = card.getByLabel('Gone by');
  const was = await end.inputValue();
  const nose = page.getByTestId('line-nose');
  const at = (await nose.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2 + 30, { steps: 5 });
  await page.mouse.up();
  await expect(end).not.toHaveValue(was);
  await expect(page.getByTestId('curves-refusal')).toBeHidden();

  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await expect(end).toHaveValue(was);
  await undo.click();
  await expect(card).toBeHidden();
  await expect(volume).toHaveText(before, { useInnerText: true, timeout: 30_000 });
  expect(errors).toEqual([]);
});
