import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  expect,
  type ConsoleMessage,
  type FileChooser,
  type Locator,
  type Page,
} from '@playwright/test';
import { editorReady } from './helpers';

/**
 * What the workspace specs share: both engine switches on before the app loads, a plain Funboard opened as the
 * rails board, the design list, the drawing, and the helpers that drag a control point and read what the 3D
 * model has been rebuilt for.
 */

export const STEPS = [
  'Outline',
  'Tail',
  'Rocker and foil',
  'Deck',
  'Bottom',
  'Rails',
  'Fins',
] as const;
/** The whole list, top to bottom: the steps, and what the board is made of. */
export const ENTRIES = [...STEPS, 'Build'] as const;

/** Console errors and page errors, leaving the ones a headless browser without a GPU always logs. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error' && !/webgl|WebGL|GPU/.test(msg.text())) errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/**
 * The file chooser that `act` opens. The page answers a question first: on a busy machine a key overtakes the request
 * to listen for a chooser, which then opens with nobody listening.
 */
export async function chooserOf(page: Page, act: () => Promise<unknown>): Promise<FileChooser> {
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => null);
  await act();
  return chooser;
}

export const menu = (page: Page, name: string) =>
  page.getByRole('menubar').getByRole('menuitem', { name, exact: true });
export const badge = (page: Page) => page.getByTestId('nurbs-badge');
export const list = (page: Page) => page.getByRole('navigation', { name: 'Design steps' });
/** The Look button over the 3D board: its `data-look` says the look the board wears. */
export const lookButton = (page: Page) => page.getByRole('button', { name: /^Look/ });
export const showButton = (page: Page) => page.getByRole('button', { name: 'Show', exact: true });
/** Choose a look by its name from the Look menu. */
export async function chooseLook(page: Page, name: string): Promise<void> {
  await lookButton(page).click();
  await page
    .getByRole('menu', { name: 'Look' })
    .getByRole('menuitemradio', { name, exact: true })
    .click();
}
/** A list entry by its name: its text on the wide list, its label on the icon column. */
export const entry = (page: Page, name: string) =>
  list(page).getByRole('button', { name, exact: true });
/** The right column beside the drawing (from 1024px): the editor panel over the specs. */
export const column = (page: Page) => page.getByRole('complementary', { name: 'Board panels' });
/** The one editor panel: the step's, Build's or the chosen point's, by its name. */
export const panel = (page: Page, name?: string) =>
  name === undefined ? page.getByTestId('step-panel') : page.getByRole('region', { name });
/** The title over the 2D drawing: the panel beside it can have a heading of the same name. */
export const drawingTitle = (page: Page, name: string) =>
  page
    .getByRole('heading', { name, exact: true })
    .and(page.locator(':not([data-testid=step-panel] *)'));
/** The divider between the board and the drawing. */
export const divider = (page: Page) =>
  page.getByRole('separator', { name: /board and the drawing/ });
/** The 2D drawing's canvas: the 3D board's comes first in the page, the drawing's after it. */
export const drawing = (page: Page) => page.locator('canvas').last();
/** The 3D board's canvas. */
export const board3d = (page: Page) => page.locator('canvas').first();

/**
 * The 3D canvas's box once it has its real size. A three.js canvas is its default 300 x 150 from the moment it
 * is created until its first resize, and a busy page puts that resize off: a clip or a tap worked out from that
 * box lands beside the board. This waits for a box that is not the default's and is the same twice in a row.
 * (A canvas whose real size is the default's never settles: no layout of the app has one.)
 */
export async function board3dBox(page: Page) {
  let last = '';
  let box = (await board3d(page).boundingBox())!;
  await expect
    .poll(
      async () => {
        box = (await board3d(page).boundingBox())!;
        const now = `${box.x},${box.y},${box.width},${box.height}`;
        const settled = now === last && !(box.width === 300 && box.height === 150);
        last = now;
        return settled;
      },
      { timeout: 20_000, intervals: [100] },
    )
    .toBe(true);
  return box;
}

export const updates = async (page: Page): Promise<number> =>
  Number((await badge(page).getAttribute('data-update')) ?? 0);

/** Wait until the 3D model has been rebuilt more than `since` times. */
export const rebuilt = (page: Page, since: number) =>
  expect.poll(() => updates(page), { timeout: 20_000 }).toBeGreaterThan(since);

/**
 * Have the NURBS and rails engines on before the app loads (as turning them on in Settings would), once per
 * browser context, with whatever else the test wants stored (`bs.viewState`, say). They are the defaults, so
 * this changes nothing for a profile with nothing saved; it says which editor the spec is about, and keeps
 * it so if the defaults ever move.
 */
export async function seedSwitches(page: Page, extra: Record<string, string> = {}): Promise<void> {
  await page.addInitScript((more) => {
    if (localStorage.getItem('bs.settings')) return;
    localStorage.setItem(
      'bs.settings',
      JSON.stringify({ version: 2, nurbsEngine: true, surfaceEngine: 'rails' }),
    );
    for (const [k, v] of Object.entries(more)) localStorage.setItem(k, v);
  }, extra);
}

/** A board of the store's own tests, by its file's name. */
export const boardFile = (name: string): string =>
  fileURLToPath(
    new URL(`../../../packages/store/src/rails/test-support/fixtures/${name}`, import.meta.url),
  );

/** Open a board's file, as File > Open does. */
export const openFile = (page: Page, file: string) =>
  page.locator('input[type=file]').first().setInputFiles(file);

/**
 * Make a new board of a kind, from the File menu: it opens on the usual choices for its kind. It opens a moment later, so a
 * spec that edits it waits for something of it first.
 */
export async function newBoard(page: Page, kind: string): Promise<void> {
  await menu(page, 'File').click();
  await page.getByRole('menuitem', { name: kind, exact: true }).click();
}

/**
 * Open the editor on a plain Funboard: the workspace is showing. It is a file, as someone's own board is, with a flat
 * bottom, no fins, no hard edge and a rail drawn at each of its five stations, so that a spec starts from a board it
 * knows. A new Funboard ({@link newBoard}) starts with fins, a hard tail edge and a shaped bottom.
 */
export async function openFunboard(page: Page): Promise<void> {
  await page.goto('/app');
  await editorReady(page);
  await openFile(page, boardFile('funboard.board'));
  await expect(badge(page)).toHaveAttribute('data-engine', 'rails', { timeout: 60_000 });
  await expect(list(page)).toBeVisible();
}

export async function savedText(page: Page): Promise<string> {
  await menu(page, 'File').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /^Save\b/ }).click(),
  ]);
  return readFileSync((await download.path())!, 'utf8');
}

/** The numbers of the chosen control point, wherever they are. */
export const chosenPoint = (page: Page) =>
  page
    .getByLabel(/ position editor$/)
    .or(panel(page, 'Point panel'))
    .first();

/**
 * Click on a grid of points over the drawing until a control point is selected (its numbers are in the panel beside
 * the drawing, or in the drawing's header where the panel is not); leave it selected. `fx` and `fy` are the shares of the canvas's width and height to scan, from the
 * top left. Keep out of what must not be picked: in a cross-section the centre point stands on the middle of
 * the pane and cannot be moved (scan `fx` from 0.6), and in the outline the station markers sit along the top
 * and bottom edges (scan `fy` from 0.14).
 */
export async function selectPoint(
  page: Page,
  fx: [number, number] = [0.04, 0.97],
  fy: [number, number] = [0.06, 0.95],
): Promise<{ x: number; y: number }> {
  const box = (await drawing(page).boundingBox())!;
  for (let y = fy[0]; y < fy[1]; y += 0.025) {
    for (let x = fx[0]; x < fx[1]; x += 0.02) {
      const px = box.x + box.width * x;
      const py = box.y + box.height * y;
      await page.mouse.click(px, py);
      if (
        await chosenPoint(page)
          .isVisible()
          .catch(() => false)
      )
        return { x: px, y: py };
    }
  }
  throw new Error('no control point found in the drawing');
}

export async function drag(page: Page, from: { x: number; y: number }, dy: number): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    // both ways: a point held on one axis (a handle on the stringer) still moves on the other
    await page.mouse.move(from.x + (Math.abs(dy) * i) / 8, from.y + (dy * i) / 8);
    await page.waitForTimeout(30);
  }
  await page.mouse.up();
}

/** The step the list marks as current, by its name. */
export async function currentStep(page: Page): Promise<string[]> {
  const names: string[] = [];
  const buttons = list(page).getByRole('button');
  for (let i = 0; i < (await buttons.count()); i++) {
    const b: Locator = buttons.nth(i);
    if ((await b.getAttribute('aria-current')) === 'step') {
      names.push((await b.getAttribute('aria-label')) ?? ((await b.innerText()).trim() || ''));
    }
  }
  return names;
}
