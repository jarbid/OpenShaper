// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { trackErrors } from './workspace-helpers';

/**
 * A board of the new engine shared as a link (docs/design/board-file.md): there and back in a browser that has never
 * seen it, and the link out of the address before anything can count it.
 */
const drawn = (page: Page) =>
  expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', { timeout: 60_000 });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });

test.setTimeout(120_000);

test('a board goes by a link into a clean browser, to look at and then to keep', async ({
  page,
  context,
  browser,
}) => {
  const errors = trackErrors(page);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/app?engine=curves');
  await drawn(page);
  await field(page, 'Length').fill('2000');
  await field(page, 'Length').press('Enter');
  await field(page, 'Board name').fill('Round trip');
  await field(page, 'Board name').press('Enter');
  await page.getByRole('button', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Share as a link…' }).click();
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByText('Copied.')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain('/app#curves=v1.');

  const fresh = await browser.newContext();
  const theirs = await fresh.newPage();
  // the address once the board has left it, and whether React was on the page by then: analytics starts after React
  await theirs.addInitScript(() => {
    const { replaceState } = history;
    history.replaceState = function (...to) {
      const held = location.hash.includes('curves=');
      replaceState.apply(this, to);
      if (!held || location.hash.includes('curves=')) return;
      const mounted = Object.keys(document.getElementById('root')!).some((k) =>
        k.startsWith('__react'),
      );
      Object.assign(window, { cleaned: { address: location.href, mounted } });
    };
  });
  await theirs.goto(link);
  await drawn(theirs);
  const { address, mounted } = await theirs.evaluate(
    () => (window as unknown as { cleaned: { address: string; mounted: boolean } }).cleaned,
  );
  expect(mounted).toBe(false);
  expect(address).toContain('/app?engine=curves');
  expect(address).not.toContain('v1.');
  await expect(theirs.getByText('A board shared with you, to look at.')).toBeVisible();
  await expect(theirs.getByText('Round trip')).toBeVisible();
  await expect(field(theirs, 'Length')).toHaveCount(0);

  await theirs.getByRole('button', { name: 'Keep as my own board' }).click();
  await expect(field(theirs, 'Board name')).toHaveValue('Round trip');
  await theirs.reload();
  await drawn(theirs);
  await expect(field(theirs, 'Length')).toHaveValue('2000.0');
  await fresh.close();
  expect(errors).toEqual([]);
});

test('a damaged link pasted into an open tab says why, and the own board stays', async ({
  page,
}) => {
  // the address as the page is left, which is what analytics notes of it
  await page.addInitScript(() =>
    window.addEventListener('pagehide', () => sessionStorage.setItem('left', location.href)),
  );
  await page.goto('/app?engine=curves');
  await drawn(page);
  await page.goto('/app?engine=curves#curves=v1.thisisnotaboard');
  await expect(page.getByRole('alert')).toContainText('damaged or incomplete');
  await expect(field(page, 'Board name')).toHaveValue('Shortboard');
  expect(page.url()).not.toContain('v1.');
  const left = await page.evaluate(() => sessionStorage.getItem('left'));
  expect(left).toContain('/app?engine=curves');
  expect(left).not.toContain('v1.');
});
