// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { trackErrors } from './workspace-helpers';

/** The edge of a swallow's or a fish's notch on the new screen (docs/design/core-notch-edges.md). */
const drawn = (page: Page) =>
  expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', { timeout: 60_000 });

test('a fish comes with a rolled notch, takes each usual edge, and a handle makes its slope wider', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await page.addInitScript(() => localStorage.setItem('bs.consent', 'rejected'));
  await page.goto('/app?engine=curves');
  await drawn(page);
  const edge = (id: string) => page.getByTestId(`curves-notch-${id}`);
  await expect(edge('rolled')).toHaveCount(0);
  await page.getByTestId('curves-tail-fish').click();
  await expect(edge('rolled')).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Fine tune' }).click();
  const middle = page.getByLabel('Slope in the middle', { exact: true });
  const refusal = page.getByTestId('curves-refusal');
  for (const [id, mm] of [
    ['wide', '80.0'],
    ['bevel', '40.0'],
    ['rail', null],
    ['rolled', '40.0'],
  ] as const) {
    await edge(id).click();
    await expect(edge(id)).toHaveAttribute('aria-pressed', 'true');
    if (mm) await expect(middle).toHaveValue(mm);
    else await expect(middle).toHaveCount(0);
    await expect(refusal).toHaveText('');
  }

  await expect(page.getByTestId('notch-room')).toContainText('room for 32');

  // its handle is on the stringer, 11.4 cm from the tail of the Shortboard, which opens fitted with a margin of 36 px
  const b = (await page.getByTestId('outline-view').boundingBox())!;
  const scale = Math.min((b.width - 72) / 180.34, (b.height - 72) / 48.9);
  const at = (x: number) => b.x + b.width / 2 + (x - 180.34 / 2) * scale;
  const y = b.y + b.height / 2;
  await page.mouse.move(at(11.4), y);
  await page.mouse.down();
  await page.mouse.move(at(14.4), y, { steps: 6 });
  await page.mouse.up();
  await expect(middle).toHaveValue(/^(6[5-9]|7[0-5])\.\d$/);
  await expect(refusal).toHaveText('');
  expect(errors).toEqual([]);
});
