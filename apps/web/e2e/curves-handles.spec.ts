// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from '@playwright/test';
import { editorReady } from './helpers';
import { trackErrors } from './workspace-helpers';

/** The handles on the new engine's 3D board: a pull moves one value in one step, and taps and turns are as they were. */
const SHOTS = process.env.SHOTS ?? 'test-results';
const step = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const pane = (page: Page) => page.getByTestId('curves-3d');
const host = (page: Page) => pane(page).locator('[data-handles]');
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });

async function open(page: Page, board?: string) {
  await page.addInitScript(() => localStorage.setItem('bs.consent', 'rejected'));
  await page.goto('/app?engine=curves');
  await editorReady(page);
  await expect(pane(page)).toHaveAttribute('data-drawn', 'true', { timeout: 60_000 });
  if (board) {
    await page.getByRole('button', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: board }).click();
    await expect(field(page, 'Board name')).toHaveValue(board);
  }
}

/** Where the dots of one id are on the page. */
async function dots(page: Page, id: string): Promise<[number, number][]> {
  const at = (await host(page).boundingBox())!;
  const all = JSON.parse((await host(page).getAttribute('data-handles'))!) as [
    string,
    number,
    number,
  ][];
  return all.filter(([name]) => name === id).map(([, x, y]) => [at.x + x, at.y + y]);
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 10 });
  await page.mouse.up();
}

/** The dot of `id` pulled toward another of its line. */
const toward = (a: [number, number], b: [number, number], share: number): [number, number] => [
  a[0] + share * (b[0] - a[0]),
  a[1] + share * (b[1] - a[1]),
];

test('pulls the hard edge and the cut on the board, and leaves the board still', async ({
  page,
}) => {
  const errors = trackErrors(page);
  await open(page);
  await step(page, 'Rails');
  await page.getByTestId('curves-rails-50-50-hard').click();
  // the edge is under the rail: the bottom has to be seen
  await page.getByRole('button', { name: 'Turn the board over' }).click();
  await expect.poll(async () => (await dots(page, 'edge-end')).length).toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}/handles-rails.png` });

  const gone = await field(page, 'Gone by').inputValue();
  const [end] = await dots(page, 'edge-end');
  const [cut] = await dots(page, 'cut');
  await drag(page, end!, toward(end!, cut!, 0.4));
  await expect(field(page, 'Gone by')).not.toHaveValue(gone);
  // the board did not turn under the pull: the cut's dot is where it was
  expect((await dots(page, 'cut'))[0]![0]).toBeCloseTo(cut![0], 0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(field(page, 'Gone by')).toHaveValue(gone);

  const size = await page.getByTestId('cut-size').textContent();
  const [end2] = await dots(page, 'edge-end');
  await drag(page, cut!, toward(cut!, end2!, 0.5));
  await expect(page.getByTestId('cut-size')).not.toHaveText(size!);
  await page.screenshot({ path: `${SHOTS}/handles-cut.png` });

  // beside a dot a drag turns the board, as before
  const [before] = await dots(page, 'edge-fade');
  await drag(page, [before![0], before![1] + 60], [before![0] + 90, before![1] + 60]);
  await expect.poll(async () => (await dots(page, 'edge-fade'))[0]?.[0]).not.toBe(before![0]);
  expect(errors).toEqual([]);
});

test('pulls a place of the concave on the board; a tap still turns to a part and to a fin', async ({
  page,
}) => {
  const errors = trackErrors(page);
  await open(page, 'Fish');
  await step(page, 'Bottom');
  await page.getByTestId('curves-bottom-single').click();
  // the usual concave runs off the tail: one dot there, and two further on
  await expect.poll(async () => (await dots(page, 'tail')).length).toBe(1);
  expect(await dots(page, 'full')).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/handles-bottom.png` });

  const handle = page.getByTestId('contour-nose');
  const was = (await handle.getAttribute('aria-valuenow'))!;
  const [end] = await dots(page, 'end');
  const [fade] = await dots(page, 'fade');
  await drag(page, end!, toward(end!, fade!, -0.3));
  await expect(handle).not.toHaveAttribute('aria-valuenow', was);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(handle).toHaveAttribute('aria-valuenow', was);

  // a tap on the deck turns to its step
  await step(page, 'Outline and tail');
  // the Bottom step left the bottom up
  await page.getByRole('button', { name: 'Turn the board over' }).click();
  const at = (await host(page).boundingBox())!;
  const middle: [number, number] = [at.x + at.width / 2, at.y + at.height / 2];
  await page.mouse.click(...middle);
  await expect(page.getByRole('button', { name: 'Deck', exact: true })).toHaveAttribute(
    'aria-current',
    'step',
  );

  // and on a fin, to the fins: looked for along the tail, from below
  await step(page, 'Outline and tail');
  await page.getByRole('button', { name: 'Turn the board over' }).click();
  const fins = page.getByRole('button', { name: 'Fins', exact: true });
  let found = false;
  for (let dy = 0.35; dy < 0.9 && !found; dy += 0.05)
    for (let dx = 0.12; dx < 0.45 && !found; dx += 0.03) {
      await page.mouse.click(at.x + dx * at.width, at.y + dy * at.height);
      found = (await fins.getAttribute('aria-current')) === 'step';
      if (!found && (await fins.getAttribute('aria-current')) !== 'step')
        await step(page, 'Outline and tail');
    }
  expect(found).toBe(true);
  expect(errors).toEqual([]);
});
