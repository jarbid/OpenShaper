// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { trackErrors } from './workspace-helpers';

/** The rails step of the new screen: a rail copied between boards, and its numbers from tail to nose. */

async function toRails(page: Page) {
  await page.goto('/app?engine=curves');
  await expect(page.getByTestId('board-line')).toContainText('30.2L', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Reject' }).click();
  await page.getByRole('button', { name: 'Rails', exact: true }).click();
}

const openBoard = async (page: Page, name: string) => {
  await page.getByRole('button', { name: /File/ }).click();
  await page.getByRole('menuitem', { name }).click();
};

test('a rail is copied off one board and pasted on another, each paste one undo step', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await toRails(page);
  const copy = page.getByRole('region', { name: 'Copy a rail' });
  await expect(copy.getByRole('button')).toHaveCount(1);
  await copy.getByRole('button', { name: 'Copy this rail' }).click();
  await expect(page.getByTestId('rail-copied')).toContainText('Rail of Shortboard');
  await openBoard(page, 'Longboard');
  const volume = page.getByTestId('curves-numbers');
  await expect(volume).not.toContainText('30.2');
  const before = await volume.innerText();
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  for (const paste of ['Paste it here', 'Paste the whole rail']) {
    await copy.getByRole('button', { name: paste }).click();
    await expect(volume).not.toHaveText(before, { useInnerText: true, timeout: 30_000 });
    await undo.click();
    await expect(volume).toHaveText(before, { useInnerText: true, timeout: 30_000 });
  }
  await expect(page.getByTestId('curves-refusal')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a rail number is drawn from tail to nose, and shaped point by point', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = trackErrors(page);
  await toRails(page);
  await page.getByRole('button', { name: 'Fine tune' }).click();
  await page
    .getByRole('combobox', { name: 'Tail to nose' })
    .selectOption({ label: 'Rail on the deck' });
  const graph = page.getByTestId('rail-curve');
  await expect(graph).toBeVisible();
  await expect(page.getByTestId('section-view')).toBeVisible();
  const box = (await graph.boundingBox())!;
  const chosen = page.getByRole('region', { name: 'Chosen point' });
  const cut = page.getByRole('textbox', { name: 'Cut, from the tail' });
  const middle = await cut.inputValue();

  // the line is found by double-clicking down the drawing a third of the way along
  const x = box.x + box.width * 0.7;
  for (let y = box.y + box.height - 8; y > box.y && !(await chosen.isVisible()); y -= 8)
    await page.mouse.dblclick(x, y);
  await expect(chosen).toBeVisible();
  // the cut goes to the point
  await expect(cut).not.toHaveValue(middle);
  const value = chosen.getByRole('textbox', { name: 'Value here' });
  const place = chosen.getByRole('textbox', { name: 'From the tail' });
  await expect(cut).toHaveValue(await place.inputValue());

  const was = Number(await value.inputValue());
  await page.locator('body').press('ArrowUp');
  await expect.poll(async () => Number(await value.inputValue())).toBeGreaterThan(was);
  await value.fill('22');
  await value.press('Enter');
  await expect(value).toHaveValue('22.0');

  // taken by hand and pulled along and past the top: it stops at the most it may be, and the cut follows
  const at = async () => {
    for (let y = box.y + 8; y < box.y + box.height; y += 6) {
      await page.mouse.move(x, y);
      if ((await graph.evaluate((c: HTMLElement) => c.style.cursor)) === 'pointer') return y;
    }
    throw new Error('no point under the pointer');
  };
  const from = await place.inputValue();
  await page.mouse.move(x, await at());
  await page.mouse.down();
  await page.mouse.move(x + 20, box.y - 200, { steps: 5 });
  await expect(value).toHaveValue('100.0');
  await expect(place).not.toHaveValue(from);
  await expect(cut).toHaveValue(await place.inputValue());
  // back to where the engine can build it, before letting go
  await page.mouse.move(x + 20, box.y + box.height * 0.7, { steps: 5 });
  await page.mouse.up();

  await page.locator('body').press('Delete');
  await expect(chosen).toHaveCount(0);

  await page
    .getByRole('combobox', { name: 'Tail to nose' })
    .selectOption({ label: 'Fullness underneath' });
  await page.getByRole('button', { name: 'Fine tune' }).click();
  await expect(graph).toHaveCount(0);
  expect(errors).toEqual([]);
});
