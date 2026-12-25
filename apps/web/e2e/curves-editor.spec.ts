// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { editorReady } from './helpers';
import { trackErrors } from './workspace-helpers';

/**
 * The editors of the new engine (`?engine=curves`, docs/design/core-design.md, 5) in a browser, with its worker
 * and WebGL: the board follows a drag, a drag is one step, a board that cannot be built is taken back, and the board
 * the person has in the normal editor is not touched.
 */
const drawn = (page: Page) =>
  expect(page.getByTestId('curves-3d')).toHaveAttribute('data-drawn', 'true', { timeout: 60_000 });
const numbers = (page: Page) => page.getByTestId('curves-numbers');
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });

/** Where the Shortboard is in the side view, x and height in cm: it opens fitted, with a margin of 36 px. */
async function place(page: Page, x: number, z: number): Promise<[number, number]> {
  const b = (await page.getByTestId('side-view').boundingBox())!;
  const [length, top] = [180.34, 15.36];
  const scale = Math.min((b.width - 72) / length, (b.height - 72) / top);
  return [b.x + b.width / 2 + (x - length / 2) * scale, b.y + b.height / 2 - (z - top / 2) * scale];
}

/** Where the Shortboard is in the outline view, x and out in cm: fitted in the same way. */
async function outlinePlace(page: Page, x: number, y: number): Promise<[number, number]> {
  const b = (await page.getByTestId('outline-view').boundingBox())!;
  const [length, width] = [180.34, 48.9];
  const scale = Math.min((b.width - 72) / length, (b.height - 72) / width);
  return [b.x + b.width / 2 + (x - length / 2) * scale, b.y + b.height / 2 - y * scale];
}

/** Where the Shortboard cut in the middle is in the section view, out and over the rocker in cm: fitted in the same way. */
async function cutPlace(page: Page, out: number, up: number): Promise<[number, number]> {
  const b = (await page.getByTestId('section-view').boundingBox())!;
  const [width, thick] = [48.9, 6.49];
  const scale = Math.min((b.width - 72) / width, (b.height - 72) / thick);
  return [b.x + b.width / 2 + out * scale, b.y + b.height / 2 - (up - thick / 2) * scale];
}

async function pull(page: Page, x: number, from: number, to: number, where = place) {
  await page.mouse.move(...(await where(page, x, from)));
  await page.mouse.down();
  await page.mouse.move(...(await where(page, x, to)), { steps: 12 });
}

const goToRocker = (page: Page) => page.getByRole('button', { name: 'Rocker and foil' }).click();

/** All that this browser keeps for the app: the settings, and every record of its databases, the open board's included. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const done = <T>(req: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const databases: Record<string, unknown> = {};
    for (const { name } of await indexedDB.databases()) {
      const db = await done(indexedDB.open(name!));
      for (const store of db.objectStoreNames)
        databases[`${name}/${store}`] = await done(
          db.transaction(store).objectStore(store).getAll(),
        );
      db.close();
    }
    return { settings: Object.entries(localStorage).sort(), databases };
  });

test.describe('the editors of the new engine', () => {
  test.setTimeout(120_000);

  test('draws the outline: a drag, a usual tail, a point more, and what cannot be built', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto('/app?engine=curves');
    await drawn(page);
    const board = page.getByTestId('curves-3d');
    const before = await board.screenshot();
    const [widest, out] = [0.503 * 180.34, 24.45];

    await pull(page, widest, out, out + 2, outlinePlace);
    // 3D follows before the hand lets go
    await expect.poll(async () => (await board.screenshot()).equals(before)).toBe(false);
    await page.mouse.up();
    await expect(field(page, 'Width')).toHaveValue(/^5[23]\d\.\d$/);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(field(page, 'Width')).toHaveValue('489.0');

    await page.getByTestId('curves-tail-width-wide').click();
    await expect(page.getByTestId('curves-tail-width-wide')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(field(page, 'Width')).toHaveValue('489.0');
    await page.keyboard.press('ControlOrMeta+z');

    // two clicks on the line between two of its points
    await page.mouse.dblclick(...(await outlinePlace(page, 0.35 * 180.34, 23.28)));
    await expect(field(page, 'From the tail')).toHaveValue(/^6[23]\d\.\d$/);
    await page.keyboard.press('Delete');
    await expect(page.getByRole('region', { name: 'Chosen point' })).toHaveCount(0);

    await pull(page, 0.1891 * 180.34, 18.72, 1, outlinePlace);
    await expect(page.getByTestId('curves-refusal')).toContainText('cannot be built');
    await page.mouse.up();
    await expect(page.getByTestId('curves-refusal')).toContainText('was taken back');
    await expect(field(page, 'Width')).toHaveValue('489.0');
    expect(errors).toEqual([]);
  });

  test('puts each usual tail on the board, and the first one back', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/app?engine=curves');
    await drawn(page);
    const tail = (id: string) => page.getByTestId(`curves-tail-${id}`);
    await expect(tail('squash')).toHaveAttribute('aria-pressed', 'true');
    for (const id of ['square', 'round', 'rounded-pin', 'pin', 'diamond', 'swallow', 'fish']) {
      await tail(id).click();
      await expect(tail(id)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByTestId('curves-refusal')).toHaveText('');
    }
    // the notch takes foam off, and the squash puts it back
    await expect(numbers(page)).not.toContainText('30.2');
    await tail('squash').click();
    await expect(numbers(page)).toContainText('30.2');
    expect(errors).toEqual([]);
  });

  test('bends the board in 3D, undoes it, and takes back what cannot be built', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto('/app?engine=curves');
    await drawn(page);
    await expect(numbers(page)).toContainText('30.2L');
    await goToRocker(page);
    const board = page.getByTestId('curves-3d');
    const before = await board.screenshot();

    await pull(page, 180.34, 14, 18);
    // 3D follows before the hand lets go
    await expect.poll(async () => (await board.screenshot()).equals(before)).toBe(false);
    await page.mouse.up();
    await expect(field(page, 'Nose height')).toHaveValue(/^1[78]\d\.\d$/);
    await expect(field(page, 'Thickness')).toHaveValue('61.9');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(field(page, 'Nose height')).toHaveValue('140.0');

    await pull(page, 0.47 * 180.34, 6.18, -2);
    await expect(page.getByTestId('curves-refusal')).toContainText('cannot be built');
    await page.mouse.up();
    await expect(page.getByTestId('curves-refusal')).toContainText('was taken back');
    await expect(field(page, 'Thickness')).toHaveValue('61.9');
    expect(errors).toEqual([]);
  });

  test('shapes the deck and the rails where the board is cut', async ({ page }) => {
    const errors = trackErrors(page);
    // the notice of a first visit is over the small outline until it is answered
    await page.addInitScript(() => localStorage.setItem('bs.consent', 'rejected'));
    await page.goto('/app?engine=curves');
    await drawn(page);
    const step = (name: string) => page.getByRole('button', { name, exact: true }).click();
    const board = page.getByTestId('curves-3d');
    await step('Deck');
    await expect(page.getByTestId('cut-size')).toHaveText(
      '901.7 mm from the tail: 489.0 mm wide, 61.9 mm thick',
    );
    const before = await board.screenshot();
    // the line three quarters of the way out, where the deck has fallen 22 % of its height over the rocker; the left side,
    // which a cut seen from the tail has on the left
    await pull(page, -0.75 * 24.45, 0.78 * 6.49, 0.78 * 6.49 + 0.6, cutPlace);
    // 3D follows before the hand lets go
    await expect.poll(async () => (await board.screenshot()).equals(before)).toBe(false);
    await page.mouse.up();
    await expect(field(page, 'Three quarters out')).toHaveValue(/^8\.\d$/);
    await expect(page.getByTestId('curves-deck-note')).toContainText('Not at the usual numbers');
    await page.getByTestId('curves-deck-domed').click();
    await expect(field(page, 'Three quarters out')).toHaveValue('19.5');

    await step('Rails');
    await page.getByTestId('curves-rails-50-50-hard').click();
    // the cut slides to where the board is pressed, a tenth of the way from the tail
    const plan = (await page.getByTestId('cut-plan').boundingBox())!;
    await page.mouse.click(plan.x + 14, plan.y + plan.height / 2 + 0.4 * (plan.height - 28));
    await expect(page.getByTestId('cut-size')).toContainText(/^18\d\.\d mm from the tail/);
    await expect(page.getByTestId('edge-corner')).toContainText(/turns \d\d°/);
    // the end of the hard edge by its handle, 20 cm nearer the nose
    const end = (await page.getByTestId('edge-end').boundingBox())!;
    const [x, y] = [end.x + end.width / 2, end.y + end.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - (20 / 180.34) * (plan.height - 28), { steps: 8 });
    await page.mouse.up();
    await expect(field(page, 'Gone by')).toHaveValue(/^7[45]\d\.\d$/);
    await expect(field(page, 'Fully hard to')).toHaveValue('396.2');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(field(page, 'Gone by')).toHaveValue('546.2');
    await expect(page.getByTestId('curves-refusal')).toHaveText('');
    expect(errors).toEqual([]);
  });

  test('cuts a usual concave into the bottom, and moves its end by its handle', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.addInitScript(() => localStorage.setItem('bs.consent', 'rejected'));
    await page.goto('/app?engine=curves');
    await drawn(page);
    const board = page.getByTestId('curves-3d');
    const deck = await board.screenshot();
    await page.getByRole('button', { name: 'Bottom', exact: true }).click();
    // the board turns over
    await expect.poll(async () => (await board.screenshot()).equals(deck)).toBe(false);
    await page.getByTestId('curves-bottom-single').click();
    await expect(numbers(page)).toContainText(/Thinnest foam\d\d\.\d mm/);
    await expect(page.getByTestId('cut-size')).toHaveText(/mm wide, 61\.9 mm thick$/);

    const card = page.getByTestId('curves-contour-0');
    const handle = page.getByTestId('contour-tail');
    const out = card.getByRole('button', { name: 'Fades out' });
    await expect(out).toHaveAttribute('aria-pressed', 'false');
    // pulled in from the tail it fades out there
    const plan = (await page.getByTestId('cut-plan').boundingBox())!;
    const end = (await handle.boundingBox())!;
    const [x, y] = [end.x + end.width / 2, end.y + end.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - (20 / 180.34) * (plan.height - 28), { steps: 8 });
    await page.mouse.up();
    await expect(handle).toHaveAttribute('aria-valuenow', /^(19|2[01])/);
    await expect(out).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(out).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('curves-refusal')).toHaveText('');
    expect(errors).toEqual([]);
  });

  test('leaves the board of the normal editor as it was', async ({ page }) => {
    await page.goto('/app');
    await editorReady(page);
    // the board is stored a moment after the editor opens it
    const board = async () => (await stored(page)).databases['bs.session/session'];
    await expect.poll(board, { timeout: 15_000 }).toHaveLength(1);
    await page.waitForTimeout(1500);
    // and once more as its page goes, so it is read from a page of the site that has no editor
    await page.goto('/robots.txt');
    await page.waitForTimeout(500);
    const was = await stored(page);
    await page.goto('/app?engine=curves');
    await drawn(page);
    await goToRocker(page);
    await pull(page, 180.34, 14, 18);
    await page.mouse.up();
    await page.waitForTimeout(2500);
    // the new screen keeps its own boards, under names of its own
    const now = await stored(page);
    const older = now.settings.filter(([key]) => !key.startsWith('bs.curves.'));
    expect({ ...now, settings: older }).toEqual(was);
  });

  test('puts a usual rocker on, adds a point and moves it by its number and the keyboard', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await page.goto('/app?engine=curves');
    await drawn(page);
    await goToRocker(page);
    const board = page.getByTestId('curves-3d');
    const before = await board.screenshot();
    await page.getByTestId('curves-nose-rocker-low').click();
    await expect.poll(async () => (await board.screenshot()).equals(before)).toBe(false);
    // two clicks on the rocker's own line, between two of its points; a pixel is 2 mm of the board
    await page.mouse.dblclick(...(await place(page, 0.4 * 180.34, 0.15)));
    await expect(field(page, 'From the tail')).toHaveValue(/^7[12]\d\.\d$/);
    await field(page, 'Rocker here').fill('12');
    await field(page, 'Rocker here').press('Enter');
    await expect(field(page, 'Rocker here')).toHaveValue('12.0');
    await page.keyboard.press('Shift+ArrowUp');
    await expect(field(page, 'Rocker here')).toHaveValue(/^19\.\d$/);
    await page.keyboard.press('Delete');
    await expect(page.getByRole('region', { name: 'Chosen point' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('times this computer', async ({ page }) => {
    await page.goto('/app?engine=curves');
    await drawn(page);
    await page.getByRole('button', { name: 'Time this computer' }).click();
    await expect(page.getByRole('region', { name: 'Speed' })).toContainText(
      /Heaviest drag\s*\d+ ms, slowest \d+ ms/,
      { timeout: 60_000 },
    );
  });
});
