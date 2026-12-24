import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { editorReady, seedSectionsEngine } from './helpers';
import {
  badge,
  board3d,
  board3dBox,
  chooseLook,
  column,
  currentStep,
  divider,
  drag,
  drawingTitle,
  ENTRIES,
  entry,
  list,
  lookButton,
  menu,
  newBoard,
  openFunboard,
  panel,
  rebuilt,
  seedSwitches,
  selectPoint,
  showButton,
  STEPS,
  trackErrors,
  updates,
} from './workspace-helpers';

/**
 * The workspace (apps/web/src/workspace): the design list, the keys, the divider, the tap on the board, and the
 * tablet and phone layouts. With the NURBS and rails switches on and a rails board open it replaces the view tabs;
 * `rails-editor.spec.ts` edits the board in it. On a phone-sized screen (narrower than 640px, or 480px tall or
 * less) the board is shown and not edited (the view-only layout); no screen shows the view tabs with a rails board.
 */
test.describe('the workspace', () => {
  test.setTimeout(180_000);

  test('lists the design steps and Build, marks the current one, and has no view tabs and no other tabs', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await seedSwitches(page);
    await openFunboard(page);

    const names = await list(page)
      .getByRole('button')
      .evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
    expect(names).toEqual([...ENTRIES]);
    expect(await currentStep(page)).toEqual(['Outline']);
    await expect(page.getByRole('group', { name: 'Views' })).toHaveCount(0);
    for (const tab of ['Quad', 'Split', 'Cross-section']) {
      await expect(page.getByRole('button', { name: tab, exact: true })).toHaveCount(0);
    }
    await expect(page.getByRole('tab')).toHaveCount(0);
    // the board is always on screen, with its looks, over the drawing
    await expect(page.getByRole('heading', { name: '3D' })).toBeVisible();
    await expect(drawingTitle(page, 'Outline')).toBeVisible();

    await entry(page, 'Deck').click();
    expect(await currentStep(page)).toEqual(['Deck']);
    // a deck close to a dome (every board's is) is drawn as its slice with the crown, not as the editor
    await expect(page.getByRole('heading', { name: /^Deck: station \d+$/ })).toBeVisible();

    // Build takes the panel and leaves the board and the drawing as they are; the step's key brings its panel back
    await entry(page, 'Build').click();
    await expect(entry(page, 'Build')).toHaveAttribute('aria-current', 'true');
    await expect(panel(page, 'Build panel')).toBeVisible();
    await expect(panel(page)).toHaveCount(1);
    await expect(page.getByRole('heading', { name: /^Deck: station \d+$/ })).toBeVisible();
    await page.keyboard.press('4');
    expect(await currentStep(page)).toEqual(['Deck']);
    await expect(panel(page, 'Deck panel')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('has one panel on the right, the step’s own, over the specs, which stay', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await seedSwitches(page);
    await openFunboard(page);
    const specs = column(page).getByRole('region', { name: 'Specs' });
    const panels = {
      Outline: 'Outline panel',
      Tail: 'Tail panel',
      'Rocker and foil': 'Rocker and foil panel',
      Deck: 'Deck panel',
      Bottom: 'Bottom panel',
      Rails: 'Rail panel',
      Fins: 'Fins panel',
      Build: 'Build panel',
    } as const;
    for (const name of ENTRIES) {
      await entry(page, name).click();
      await expect(panel(page), name).toHaveCount(1);
      await expect(panel(page), name).toHaveAccessibleName(panels[name]);
      await expect(specs, name).toBeVisible();
    }

    // a choice made in the panel is on the step's line in the list
    await entry(page, 'Fins').click();
    const fins = list(page).locator('[data-choice=fins]');
    await expect(fins).toHaveText('No fins');
    await page.getByTestId('preset-fins-thruster').click();
    await expect(fins).toHaveText('Thruster');
    expect(errors).toEqual([]);
  });

  test('sets the length in the panel: the specs, the board and the drawing follow, as one undo step', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await seedSwitches(page, { 'bs.lengthUnit': 'ftin' });
    await openFunboard(page);
    const size = column(page).getByRole('button', { name: 'Copy dimensions' });
    const before = (await size.textContent())!;
    const n = await updates(page);

    // Board ▸ Resize… is a way to the same field, from any step
    await entry(page, 'Fins').click();
    await menu(page, 'Board').click();
    await page.getByRole('menuitem', { name: 'Resize…' }).click();
    expect(await currentStep(page)).toEqual(['Outline']);
    const length = panel(page).getByRole('textbox', { name: 'Length number' });
    await expect(length).toBeFocused();
    await page.keyboard.type(`6'10`);
    await page.keyboard.press('Enter');
    await expect(length).toHaveValue(`6' 10"`);
    await expect(size).toContainText(`6' 10"`);
    await rebuilt(page, n);

    await page.mouse.click(1, 1);
    await page.keyboard.press('Control+z');
    await expect(size).toHaveText(before);
    expect(errors).toEqual([]);
  });

  test('shows a chosen point’s numbers in the panel, and goes back to the step’s tools', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await seedSwitches(page);
    await openFunboard(page);
    await selectPoint(page);
    const point = panel(page, 'Point panel');
    await expect(point).toBeVisible();
    await expect(panel(page)).toHaveCount(1);
    // in one place: not in the drawing's heading as well
    await expect(page.getByLabel(/ position editor$/)).toHaveCount(0);

    // an arrow key moves what was chosen, a point or one of its handles, and the panel's numbers say so
    const numbers = () =>
      point
        .getByRole('textbox')
        .evaluateAll((all) => all.map((i) => (i as HTMLInputElement).value).join(' '));
    const was = await numbers();
    const n = await updates(page);
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(numbers).not.toBe(was);
    await rebuilt(page, n);

    await point.getByRole('button', { name: '‹ Outline' }).click();
    await expect(panel(page, 'Outline panel')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('folds the right column away for more board, and remembers it', async ({ page }) => {
    await seedSwitches(page);
    await openFunboard(page);
    const wide = (await board3dBox(page)).width;
    await column(page).getByRole('button', { name: 'Hide the panel' }).click();
    await expect(panel(page)).toHaveCount(0);
    await expect
      .poll(async () => (await board3d(page).boundingBox())!.width)
      .toBeGreaterThan(wide + 250);
    // the size and the volume stay in sight, and a step is still a step
    await expect(column(page)).toContainText(/mm × .* · \d+\.\dL/);
    await entry(page, 'Tail').click();
    await expect(panel(page)).toHaveCount(0);

    await page.waitForTimeout(1500);
    await page.reload();
    await expect(list(page)).toBeVisible({ timeout: 60_000 });
    await expect(panel(page)).toHaveCount(0);
    await column(page).getByRole('button', { name: 'Show the panel' }).click();
    await expect(panel(page, 'Tail panel')).toBeVisible();
  });

  for (const [width, height] of [
    [1024, 700],
    [1280, 720],
    [1440, 900],
  ] as const) {
    test(`keeps the panel usable over the specs in every step at ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await seedSwitches(page, { 'bs.consent': 'rejected' });
      await openFunboard(page);
      const specs = column(page).getByRole('region', { name: 'Specs' });
      for (const more of [false, true]) {
        if (more) await specs.getByRole('button', { name: 'All specs' }).click();
        for (const name of ENTRIES) {
          await entry(page, name).click();
          const at = `${name}${more ? ', all specs' : ''}`;
          const box = (await specs.boundingBox())!;
          // the specs are on the screen whole, their own readout scrolling inside them
          expect(box.y + box.height, at).toBeLessThanOrEqual(height + 0.5);
          // and the panel has room for the first of its controls over them
          const body = panel(page).locator('> :nth-child(2)');
          expect((await body.boundingBox())!.height, at).toBeGreaterThan(more ? 120 : 260);
          // nothing is cut off at the side, or scrolls sideways
          const wide = await column(page).evaluate((aside) =>
            [aside, ...aside.querySelectorAll('*')]
              .filter((el) => {
                const how = getComputedStyle(el).overflowX;
                return (how === 'auto' || how === 'scroll') && el.scrollWidth > el.clientWidth + 1;
              })
              .map((el) => el.className),
          );
          expect(wide, at).toEqual([]);
        }
      }
    });
  }

  test('chooses a step with the number keys 1 to 7, and no other number does anything', async ({
    page,
  }) => {
    await seedSwitches(page);
    await openFunboard(page);
    for (const [i, name] of STEPS.entries()) {
      await page.keyboard.press(String(i + 1));
      expect(await currentStep(page), `key ${i + 1}`).toEqual([name]);
    }
    await page.keyboard.press('8');
    await page.keyboard.press('0');
    expect(await currentStep(page)).toEqual(['Fins']);
    // the view keys are not views here: still the workspace
    await page.keyboard.press('6');
    await expect(page.getByRole('group', { name: 'Views' })).toHaveCount(0);
    expect(await currentStep(page)).toEqual(['Rails']);
    // and a key pressed in the unit picker leaves it where it is
    const unit = page.getByLabel('Display units');
    await unit.focus();
    await page.keyboard.press('2');
    await expect(unit).toBeFocused();
  });

  test('is operable by keyboard: arrows move through the list, Enter chooses, and the board is not nudged', async ({
    page,
  }) => {
    await seedSwitches(page);
    await openFunboard(page);
    // a selected control point is nudged by the arrow keys: not while the list has focus
    await selectPoint(page);
    const before = await updates(page);

    await entry(page, 'Outline').focus();
    await page.keyboard.press('ArrowDown');
    await expect(entry(page, 'Tail')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(entry(page, 'Rocker and foil')).toBeFocused();
    expect(await currentStep(page)).toEqual(['Outline']);
    await page.keyboard.press('Enter');
    expect(await currentStep(page)).toEqual(['Rocker and foil']);
    await page.keyboard.press('End');
    await expect(entry(page, 'Build')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(entry(page, 'Build')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(panel(page, 'Build panel')).toBeVisible();
    await page.keyboard.press('Home');
    await expect(entry(page, 'Outline')).toBeFocused();
    await page.waitForTimeout(600);
    expect(await updates(page)).toBe(before);
  });

  test('has a divider that moves by keys and by a drag, stays between 25% and 75%, and is remembered', async ({
    page,
  }) => {
    await seedSwitches(page);
    await openFunboard(page);
    const bar = divider(page);
    await expect(bar).toHaveAttribute('aria-valuemin', '25');
    await expect(bar).toHaveAttribute('aria-valuemax', '75');
    await expect(bar).toHaveAttribute('aria-valuenow', '55');

    await bar.focus();
    const now = async () => Number(await bar.getAttribute('aria-valuenow'));
    await page.keyboard.press('ArrowDown');
    expect(await now()).toBe(57);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    expect(await now()).toBe(53);
    await page.keyboard.press('Home');
    expect(await now()).toBe(25);
    await page.keyboard.press('ArrowUp');
    expect(await now()).toBe(25);
    await page.keyboard.press('End');
    expect(await now()).toBe(75);
    await page.keyboard.press('ArrowDown');
    expect(await now()).toBe(75);

    // a drag: up shrinks the board, and the limit holds
    const box = (await bar.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(x, y - i * 20);
    await page.mouse.up();
    const dragged = await now();
    expect(dragged).toBeLessThan(75);
    expect(dragged).toBeGreaterThanOrEqual(25);
    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('bs.workspaceSplit')!),
    );
    expect(Math.round(stored * 100)).toBe(dragged);

    // the board is above the divider and the drawing below it, and the divider is where its value says
    // (the headings, not the canvases: a canvas takes a moment to follow its panel)
    const barBox = (await bar.boundingBox())!;
    const above = (await page.getByRole('heading', { name: '3D' }).boundingBox())!;
    const below = (await drawingTitle(page, 'Outline').boundingBox())!;
    expect(above.y).toBeLessThan(barBox.y);
    expect(below.y).toBeGreaterThan(barBox.y + barBox.height);
    const column = (await bar.locator('xpath=..').boundingBox())!;
    const at = (barBox.y + barBox.height / 2 - column.y) / column.height;
    expect(Math.abs(at - dragged / 100)).toBeLessThan(0.03);

    // remembered after a reload (the session brings the board back)
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(list(page)).toBeVisible({ timeout: 60_000 });
    await expect(divider(page)).toHaveAttribute('aria-valuenow', String(dragged));
  });

  test('remembers the step, and opens on the Patches look once', async ({ page }) => {
    await seedSwitches(page);
    await openFunboard(page);
    await expect(lookButton(page)).toHaveAttribute('data-look', 'patches');

    await entry(page, 'Rails').click();
    await chooseLook(page, 'Gloss polish');
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(list(page)).toBeVisible({ timeout: 60_000 });
    expect(await currentStep(page)).toEqual(['Rails']);
    // the choice of a realistic look (no analysis) is not put back to Patches
    await expect(lookButton(page)).toHaveAttribute('data-look', 'gloss');
  });

  test('a tap on the board chooses the step for what was tapped, and a tap on nothing changes none', async ({
    page,
  }) => {
    // a three-quarter view, so the deck and the rail are both in sight
    const D = 230;
    await seedSwitches(page, {
      'bs.viewState': JSON.stringify({
        version: 1,
        view: 'quad',
        views2d: {},
        camera3d: { position: [-0.55 * D, -0.8 * D, 0.7 * D], target: [0, 0, 0] },
      }),
    });
    await openFunboard(page);
    await expect(lookButton(page)).toHaveAttribute('data-look', 'patches');
    await page.waitForTimeout(2500);

    const box = (await board3d(page).boundingBox())!;
    const readout = page.getByTestId('patch-readout');
    const tapUntil = async (patch: string, points: Iterable<[number, number]>) => {
      for (const [fx, fy] of points) {
        await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
        if ((await readout.getAttribute('data-patch')) === patch) return;
      }
      throw new Error(`no ${patch} found by tapping the board`);
    };
    function* grid(x0: number, x1: number, dx: number, y0: number, y1: number, dy: number) {
      for (let y = y0; y <= y1; y += dy)
        for (let x = x0; x <= x1; x += dx) yield [x, y] as [number, number];
    }

    await entry(page, 'Outline').click();
    await tapUntil('deck', grid(0.3, 0.55, 0.05, 0.45, 0.7, 0.05));
    expect(await currentStep(page)).toEqual(['Deck']);
    await expect(page.getByRole('heading', { name: /^Deck: station \d+$/ })).toBeVisible();

    await entry(page, 'Outline').click();
    await tapUntil('rail', grid(0.3, 0.7, 0.05, 0.35, 0.85, 0.008));
    expect(await currentStep(page)).toEqual(['Rails']);
    // the Rails step shows the rail map, and the tap is its choice too: the panel names the zone or blend tapped
    await expect(page.getByRole('toolbar', { name: 'Rail zones and blends' })).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Rail panel' })
        .getByRole('heading', { name: /(Zone|Blend) \d/ }),
    ).toBeVisible();

    // the patch stays lit (the readout still names it), and a tap on nothing clears it and changes no step.
    // Empty canvas at the top left: the bottom left is the Patches key, and the status line there takes no pointer.
    await entry(page, 'Fins').click();
    await page.mouse.click(box.x + 40, box.y + 40);
    await expect(readout).not.toHaveAttribute('data-patch', /.+/);
    expect(await currentStep(page)).toEqual(['Fins']);
  });
});

/** A hash of the middle of the board's canvas: clear of the key, the legend and the status line at its edges. */
async function middleOfBoard(page: Page) {
  const box = await board3dBox(page);
  return {
    x: box.x + box.width * 0.3,
    y: box.y + box.height * 0.3,
    width: box.width * 0.4,
    height: box.height * 0.4,
  };
}
type Clip = { x: number; y: number; width: number; height: number };
const hashOf = async (page: Page, clip: Clip) =>
  createHash('sha256')
    .update(await page.screenshot({ clip }))
    .digest('hex');
/** A hash of the clip once the board has stopped changing: two shots in a row alike. */
async function settledHash(page: Page, clip: Clip): Promise<string> {
  let last = '';
  for (let i = 0; i < 40; i++) {
    const now = await hashOf(page, clip);
    if (now === last) return now;
    last = now;
    await page.waitForTimeout(500);
  }
  throw new Error('the board kept changing');
}

test.describe('the Look and Show controls', () => {
  test.setTimeout(180_000);

  test('are one Look button and Show over the board, with none of the old toolbar and none of the engine chips', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await seedSwitches(page);
    await openFunboard(page);
    await expect(lookButton(page)).toBeVisible();
    await expect(showButton(page)).toBeVisible();
    for (const name of ['Shaded', '+Wire', 'Wire', 'Normals', 'Stringer', 'Sections', 'Apex']) {
      await expect(page.getByRole('button', { name, exact: true }), name).toHaveCount(0);
    }
    for (const title of [/^Surface analysis/, 'Lighting', 'Mesh quality']) {
      await expect(page.getByTitle(title, { exact: typeof title === 'string' })).toHaveCount(0);
    }
    // the engine chips are gone: no toggle, no test board, no label
    await expect(page.getByRole('button', { name: 'Classic', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'NURBS', exact: true })).toHaveCount(0);
    await expect(page.getByTestId('nurbs-test-board')).toHaveCount(0);
    await expect(page.getByText('Test board')).toHaveCount(0);
    await expect(page.getByText('Showing the NURBS surface')).toHaveCount(0);
    // the badge is still in the page for the scripts that read it, out of sight and of the accessibility tree
    await expect(badge(page)).toHaveAttribute('data-engine', 'rails');
    await expect(badge(page)).toHaveAttribute('data-showing', 'nurbs');
    await expect(badge(page)).toHaveAttribute('aria-hidden', 'true');
    expect(await badge(page).boundingBox()).toMatchObject({ width: 1, height: 1 });
    await expect(page.getByTestId('nurbs-layer')).toBeAttached();
    // one line says what a tap does, over the empty top left of the board, and takes no pointer
    const readout = page.getByTestId('patch-readout');
    await expect(readout).toHaveText('Tap the board to choose a patch');
    const at = (await readout.boundingBox())!;
    const canvas = (await board3d(page).boundingBox())!;
    expect(at.x - canvas.x).toBeLessThan(24);
    expect(at.y - canvas.y).toBeLessThan(24);
    expect(
      await readout.evaluate(
        (el) => getComputedStyle(el.closest('[data-testid=nurbs-layer]')!).pointerEvents,
      ),
    ).toBe('none');
    expect(errors).toEqual([]);
  });

  test('Look has the three groups, choosing Zebra repaints the board, and Patches brings it back', async ({
    page,
  }) => {
    await seedSwitches(page);
    await openFunboard(page);
    const middle = await middleOfBoard(page);
    const patches = await settledHash(page, middle);

    await lookButton(page).click();
    const look = page.getByRole('menu', { name: 'Look' });
    await expect(look).toBeVisible();
    for (const group of ['Shaping', 'Surface', 'Realistic']) {
      await expect(look.getByRole('group', { name: group, exact: true })).toBeVisible();
    }
    await expect(look.getByRole('menuitemradio', { name: 'Patches' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    // the light and the board colour are in the Realistic group
    await expect(look.getByRole('group', { name: 'Light' })).toBeVisible();
    await expect(look.getByRole('menuitem', { name: 'Board colour' })).toBeVisible();
    await look.getByRole('menuitemradio', { name: 'Zebra' }).click();
    await expect(look).toHaveCount(0);
    await expect(lookButton(page)).toHaveAttribute('data-look', 'zebra');
    await expect.poll(() => hashOf(page, middle), { timeout: 20_000 }).not.toBe(patches);

    await chooseLook(page, 'Patches');
    await expect(lookButton(page)).toHaveAttribute('data-look', 'patches');
    await expect.poll(() => hashOf(page, middle), { timeout: 20_000 }).toBe(patches);
  });

  test('Show turns the stringer on and off over the look', async ({ page }) => {
    await seedSwitches(page);
    await openFunboard(page);
    const middle = await middleOfBoard(page);
    const plain = await settledHash(page, middle);

    await showButton(page).click();
    const show = page.getByRole('menu', { name: 'Show' });
    for (const group of ['Guides', 'Mesh quality']) {
      await expect(show.getByRole('group', { name: group })).toBeVisible();
    }
    const stringer = show.getByRole('menuitemcheckbox', { name: 'Stringer' });
    await stringer.click();
    // a switch leaves the menu open
    await expect(stringer).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect(show).toHaveCount(0);
    // the line is drawn over the Patches look
    await expect.poll(() => hashOf(page, middle), { timeout: 20_000 }).not.toBe(plain);

    // and off again: the board is repainted without the line, as it was before it was drawn
    await showButton(page).click();
    await stringer.click();
    await expect(stringer).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('Escape');
    await expect.poll(() => hashOf(page, middle), { timeout: 20_000 }).toBe(plain);
    await expect
      .poll(
        async () =>
          page.evaluate(
            () => JSON.parse(localStorage.getItem('bs.viewState') ?? '{}').view3d?.showStringer,
          ),
        { timeout: 10_000 },
      )
      .toBe(false);
  });

  test('are kept by the keyboard: Enter opens Look, the arrows move, Escape closes and focus returns, Tab leaves', async ({
    page,
  }) => {
    await seedSwitches(page);
    await openFunboard(page);
    expect(await currentStep(page)).toEqual(['Outline']);

    await lookButton(page).focus();
    await page.keyboard.press('Enter');
    const look = page.getByRole('menu', { name: 'Look' });
    await expect(look).toBeVisible();
    // focus goes in, to the look on screen
    await expect(look.getByRole('menuitemradio', { name: 'Patches' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(look.getByRole('menuitemradio', { name: 'Zebra' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(look.getByRole('menuitem', { name: 'Board colour' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(look.getByRole('menuitemradio', { name: 'Patches' })).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(look.getByRole('menuitem', { name: 'Board colour' })).toBeFocused();
    // a digit is not a design step while the menu has the keys
    await page.keyboard.press('3');
    expect(await currentStep(page)).toEqual(['Outline']);
    await page.keyboard.press('Escape');
    await expect(look).toHaveCount(0);
    await expect(lookButton(page)).toBeFocused();
    await expect(lookButton(page)).toHaveAttribute('data-look', 'patches');

    // Enter on a row chooses it, closes the menu and gives focus back
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(look).toHaveCount(0);
    await expect(lookButton(page)).toHaveAttribute('data-look', 'zebra');
    await expect(lookButton(page)).toBeFocused();

    // Tab leaves an open menu, and goes on from its button to the next control
    await page.keyboard.press('Enter');
    await expect(look).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(look).toHaveCount(0);
    await expect(showButton(page)).toBeFocused();

    // Show is the same
    await page.keyboard.press('Enter');
    const show = page.getByRole('menu', { name: 'Show' });
    await expect(show.getByRole('menuitemcheckbox', { name: 'Stringer' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(show.getByRole('menuitemcheckbox', { name: 'Stringer' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await page.keyboard.press('Escape');
    await expect(show).toHaveCount(0);
    await expect(showButton(page)).toBeFocused();
  });

  test('close on a press outside and give focus back to their own button', async ({ page }) => {
    await seedSwitches(page);
    await openFunboard(page);
    const canvas = (await board3d(page).boundingBox())!;
    for (const [button, name] of [
      [lookButton(page), 'Look'],
      [showButton(page), 'Show'],
    ] as const) {
      await button.click();
      const open = page.getByRole('menu', { name });
      await expect(open).toBeVisible();
      // the press goes to the empty left of the board, not to anything with focus of its own
      await page.mouse.click(canvas.x + canvas.width * 0.08, canvas.y + canvas.height * 0.5);
      await expect(open).toHaveCount(0);
      await expect(button, name).toBeFocused();
      // and the button still opens it again
      await button.click();
      await expect(open).toBeVisible();
      await button.click();
      await expect(open).toHaveCount(0);
    }
  });

  test('ignore a Classic choice made in the tabbed layout, which that layout still keeps', async ({
    page,
  }) => {
    // the NURBS engine alone: the tabbed layout, with its engine chips over the 3D pane
    await seedSectionsEngine(page);
    await page.goto('/app');
    await editorReady(page);
    await expect(badge(page)).toHaveAttribute('data-phase', 'ready', { timeout: 60_000 });
    await page.getByRole('button', { name: 'Classic', exact: true }).click();
    await expect(badge(page)).toHaveAttribute('data-showing', 'classic');

    // then the rails engine, through Settings, and a rails board: the workspace opens
    await menu(page, 'Edit').click();
    await page.getByRole('menuitem', { name: 'Settings…' }).click();
    await page.getByLabel('Rails engine').check();
    await page.getByRole('button', { name: 'Apply' }).click();
    await newBoard(page, 'Funboard');
    await expect(badge(page)).toHaveAttribute('data-engine', 'rails', { timeout: 60_000 });
    await expect(list(page)).toBeVisible();

    // the workspace shows the surface of the person's own board, and Patches needs it
    await expect(badge(page)).toHaveAttribute('data-showing', 'nurbs');
    await expect(lookButton(page)).toHaveAttribute('data-look', 'patches');
    await expect(page.getByTestId('patch-readout')).toBeVisible();

    // back in the tabbed layout, which is the NURBS engine without the rails engine (no screen shows it with a
    // rails board), the choice is still in force: it was not erased
    await menu(page, 'Edit').click();
    await page.getByRole('menuitem', { name: 'Settings…' }).click();
    await page.getByLabel('Rails engine').uncheck();
    await page.getByRole('button', { name: 'Apply' }).click();
    const tabs = page.getByRole('group', { name: 'Views' });
    await expect(tabs).toBeVisible();
    await tabs.getByRole('button', { name: '3D', exact: true }).click();
    await expect(badge(page)).toHaveAttribute('data-showing', 'classic');
  });
});

test.describe('the Look and Show controls under a coarse pointer', () => {
  test.use({ viewport: { width: 1023, height: 768 }, hasTouch: true, isMobile: true });
  test.setTimeout(180_000);

  test('have 44px targets: the buttons and every row of both menus', async ({ page }) => {
    await seedSwitches(page);
    await openFunboard(page);
    for (const button of [lookButton(page), showButton(page)]) {
      const box = (await button.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(43.5);
      expect(box.width).toBeGreaterThanOrEqual(43.5);
    }
    for (const [button, name] of [
      [lookButton(page), 'Look'],
      [showButton(page), 'Show'],
    ] as const) {
      await button.tap();
      const rows = page.getByRole('menu', { name }).locator('[role^=menuitem]');
      const count = await rows.count();
      expect(count).toBeGreaterThan(5);
      for (let i = 0; i < count; i++) {
        const box = (await rows.nth(i).boundingBox())!;
        expect(box.height, `${name} row ${i}`).toBeGreaterThanOrEqual(43.5);
      }
      await page.keyboard.press('Escape');
    }
  });
});

test.describe('the tablet and phone layouts', () => {
  test.setTimeout(180_000);

  async function open(page: Page, width: number, height: number) {
    await page.setViewportSize({ width, height });
    await seedSwitches(page);
    await openFunboard(page);
  }

  test('is a column of icons below 1024px, with 44px targets, names as labels and tooltips, and the sidebar in the sheet', async ({
    page,
  }) => {
    await open(page, 1023, 768);
    const nav = list(page);
    const box = (await nav.boundingBox())!;
    expect(box.width).toBeGreaterThan(48);
    expect(box.width).toBeLessThan(64);
    const buttons = nav.getByRole('button');
    await expect(buttons).toHaveCount(ENTRIES.length);
    for (let i = 0; i < ENTRIES.length; i++) {
      const b = buttons.nth(i);
      const r = (await b.boundingBox())!;
      expect(r.width, `button ${i} width`).toBeGreaterThanOrEqual(43.5);
      expect(r.height, `button ${i} height`).toBeGreaterThanOrEqual(43.5);
      expect(await b.getAttribute('aria-label')).toBeTruthy();
      expect((await b.innerText()).trim()).toBe('');
    }
    // the panel and the specs are the sheet's: there is no column beside the drawing
    const sheet = page.getByRole('dialog', { name: 'Board panels' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('step-panel')).toHaveCount(1);
    await expect(sheet.getByRole('region', { name: 'Specs' })).toHaveCount(1);
    await expect(column(page)).toHaveCount(0);

    // the name is a tooltip, with the key
    await entry(page, 'Rails').hover();
    await expect(
      page.locator('[role=presentation][aria-hidden=true]').filter({ hasText: 'Rails' }),
    ).toContainText('6');

    // the board and the drawing are stacked, and the keys work as on a desktop
    await page.keyboard.press('4');
    expect(await currentStep(page)).toEqual(['Deck']);
    const board = (await board3d(page).boundingBox())!;
    // the Deck step draws a slice (an SVG), under the board
    const drawn = (await page.getByTestId('deck-slice').boundingBox())!;
    expect(drawn.y).toBeGreaterThan(board.y + board.height - 1);

    // Build is only in the sheet, so choosing it is a request to see the sheet
    await expect(page.getByRole('button', { name: 'Show board panels' })).toBeVisible();
    await entry(page, 'Build').click();
    await expect(page.getByRole('button', { name: 'Hide board panels' })).toBeVisible();
    await expect(sheet.getByRole('region', { name: 'Build panel' })).toBeVisible();
  });

  test('keeps the board mounted through a change of layout, and a phone shows the board alone', async ({
    page,
  }) => {
    await open(page, 1280, 800);
    await entry(page, 'Rails').click();
    const canvas = board3d(page);
    await canvas.evaluate((el) => ((el as HTMLElement).dataset.keep = 'same'));

    await page.setViewportSize({ width: 900, height: 800 });
    await expect(list(page)).toBeVisible();
    await expect(board3d(page)).toHaveAttribute('data-keep', 'same');
    expect(await currentStep(page)).toEqual(['Rails']);

    // a phone shows the board, its looks and its specs: no tabs, no sheet, no list
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('view-only-layout')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Views' })).toHaveCount(0);
    await expect(list(page)).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Board panels' })).toHaveCount(0);

    // turned sideways it is a short screen, and a phone too: the board alone, as upright
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.getByTestId('view-only-layout')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Views' })).toHaveCount(0);
    await expect(list(page)).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Board panels' })).toHaveCount(0);

    // and wide again: the workspace is back on the step it had
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(list(page)).toBeVisible();
    await expect(page.getByRole('group', { name: 'Views' })).toHaveCount(0);
    expect(await currentStep(page)).toEqual(['Rails']);
  });
});

/** The words under the board on a screen that does not edit (`workspace/view-only.ts`). */
const VIEW_ONLY_NOTE = 'Editing needs a larger screen.';
const viewOnly = (page: Page) => page.getByTestId('view-only-layout');

test.describe('the phone layout: the board, its looks and its specs', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test.setTimeout(180_000);

  /** A phone with nothing saved: the sample board is converted into the rails board, and shown. */
  async function openOnPhone(page: Page) {
    await seedSwitches(page);
    await page.goto('/app');
    await editorReady(page);
    await expect(viewOnly(page)).toBeVisible({ timeout: 60_000 });
    await expect(badge(page)).toHaveAttribute('data-engine', 'rails', { timeout: 60_000 });
  }

  test('shows the board with its looks, the specs with their unit, and one line on editing, and nothing that edits', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await openOnPhone(page);

    // the board fills the width, under its Look and Show
    await expect(viewOnly(page).getByRole('heading', { name: '3D' })).toBeVisible();
    await expect(lookButton(page)).toBeVisible();
    await expect(showButton(page)).toBeVisible();
    const canvas = await board3dBox(page);
    expect(canvas.width).toBeGreaterThan(330);
    expect(canvas.height).toBeGreaterThan(300);
    // the specs: the headline in the unit, with the volume, and the unit picker beside it
    const specs = viewOnly(page).getByRole('region', { name: 'Specs' });
    await expect(specs).toContainText(/\d+\.\d mm × \d+\.\d mm × \d+\.\d mm\s+\d+\.\dL/);
    await expect(specs.getByLabel('Display units')).toBeVisible();
    await expect(viewOnly(page).getByText(VIEW_ONLY_NOTE)).toBeVisible();

    // nothing that edits: no tabs, no list, no drawing, no divider, no sheet, no panels button, no sidebar
    await expect(page.getByRole('group', { name: 'Views' })).toHaveCount(0);
    await expect(list(page)).toHaveCount(0);
    await expect(divider(page)).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Board panels' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /board panels$/i })).toHaveCount(0);
    await expect(page.getByRole('complementary')).toHaveCount(0);
    await expect(page.locator('canvas')).toHaveCount(1);

    // the screen is the layout and does not scroll
    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - window.innerWidth,
      y: document.documentElement.scrollHeight - window.innerHeight,
    }));
    expect(overflow.x).toBeLessThanOrEqual(0);
    expect(overflow.y).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test('has the unit picker beside the specs and the whole readout one tap away, over the board, in the unit chosen', async ({
    page,
  }) => {
    await openOnPhone(page);
    const specs = viewOnly(page).getByRole('region', { name: 'Specs' });
    await expect(specs.getByRole('button', { name: 'Copy dimensions' })).toHaveCount(0);
    const board = (await board3d(page).boundingBox())!;
    const headline = (await specs.getByRole('button').first().boundingBox())!;

    await specs.getByRole('button').first().tap();
    await expect(specs.getByRole('button', { name: 'Copy dimensions' })).toBeVisible();
    await expect(specs.getByText('Volume')).toBeVisible();
    // the readout is the sidebar's own: the bands, shut but for Overall, and no talk of editing panes
    await expect(specs.getByRole('button', { name: 'Overall' })).toBeVisible();
    await expect(specs.getByText(/every pane edits/)).toHaveCount(0);
    // it opens over the board: the board keeps its size and the headline stays where the finger was
    const over = (await board3d(page).boundingBox())!;
    expect(over.height).toBeCloseTo(board.height, 0);
    expect(over.width).toBeCloseTo(board.width, 0);
    const still = (await specs.getByRole('button').first().boundingBox())!;
    expect(still.y).toBeCloseTo(headline.y, 0);
    // and is held inside the screen, scrolled inside itself where it is long
    const bodyId = await specs.getByRole('button').first().getAttribute('aria-controls');
    const body = (await page.locator(`[id="${bodyId}"]`).boundingBox())!;
    expect(body.y).toBeGreaterThanOrEqual(0);
    expect(body.y + body.height).toBeLessThanOrEqual(headline.y + 1);
    expect(body.height).toBeLessThan(844 * 0.6);

    // the unit: the headline, and every length of the readout, follow it
    await specs.getByLabel('Display units').selectOption('in');
    await expect(specs.getByRole('button').first()).toContainText(/^\d+( \d+\/\d+)?" × /);
    await expect(specs.getByRole('button').first()).not.toContainText('mm');
    await expect(specs.getByRole('button', { name: 'Copy dimensions' })).toContainText('"');
    expect(await page.evaluate(() => localStorage.getItem('bs.lengthUnit'))).toBe('in');
    await specs.getByLabel('Display units').selectOption('mm');
    await expect(specs.getByRole('button', { name: 'Copy dimensions' })).toContainText('mm');
    await specs.getByRole('button').first().tap();
    await expect(specs.getByRole('button', { name: 'Copy dimensions' })).toHaveCount(0);
  });

  test('chooses a look by touch, and says nothing of tapping the board, which chooses nothing', async ({
    page,
  }) => {
    await openOnPhone(page);
    // the workspace's default look: Patches, the first time
    await expect(lookButton(page)).toHaveAttribute('data-look', 'patches');

    await lookButton(page).tap();
    const menuLooks = await page
      .getByRole('menu', { name: 'Look' })
      .getByRole('menuitemradio')
      .allInnerTexts();
    expect(menuLooks.map((t) => t.trim())).toEqual(
      expect.arrayContaining(['Patches', 'Zebra', 'Mean curvature', 'Slope', 'Sanded PU']),
    );
    // Patches says what it paints and not that a tap chooses a part, as no tap does here
    const patchesRow = page
      .getByRole('menu', { name: 'Look' })
      .getByRole('menuitemradio', { name: 'Patches', exact: true });
    expect(await patchesRow.getAttribute('title')).toMatch(/painted by its parts/);
    expect(await patchesRow.getAttribute('title')).not.toMatch(/tap/i);
    await page
      .getByRole('menu', { name: 'Look' })
      .getByRole('menuitemradio', { name: 'Zebra' })
      .tap();
    await expect(lookButton(page)).toHaveAttribute('data-look', 'zebra');
    await chooseLook(page, 'Patches');
    await expect(lookButton(page)).toHaveAttribute('data-look', 'patches');

    // the status line over the board says nothing about tapping it
    await expect(page.getByText(/Tap the board/)).toHaveCount(0);
    await expect(page.getByTestId('patch-readout')).toHaveCount(0);

    // tap the board over its middle, where the deck is: nothing is said (that no pick is made is the hook's
    // test, in patch-look.test.tsx; what a tap would choose is the workspace's, which is not here)
    await page.waitForTimeout(2500);
    const box = (await board3d(page).boundingBox())!;
    for (const [fx, fy] of [
      [0.5, 0.5],
      [0.4, 0.45],
      [0.6, 0.55],
    ] as const) {
      await page.touchscreen.tap(box.x + box.width * fx, box.y + box.height * fy);
    }
    await expect(page.getByTestId('patch-readout')).toHaveCount(0);
    await expect(page.getByText(/Tap the board/)).toHaveCount(0);
  });

  test('keeps the menus of opening, sharing and exporting a board, and has none of the commands that edit', async ({
    page,
  }) => {
    await openOnPhone(page);
    await page.getByRole('button', { name: 'Menu and commands' }).tap();
    const palette = page.getByRole('listbox');
    const commands = await palette
      .getByRole('option')
      .evaluateAll((os) => os.map((o) => o.getAttribute('aria-label')));
    expect(commands).toEqual(
      expect.arrayContaining([
        'File: Open…',
        'File: New board…',
        'File: Share…',
        'File: Save',
        'Export: STL',
        'Export: PDF 1:1…',
        'Edit: Settings…',
      ]),
    );
    for (const gone of [
      'Edit: Undo',
      'Edit: Redo',
      'Board: Resize…',
      'File: Load trace image…',
      'View: Grid & guides',
      'View: Tunni controls',
      'View: Fit view',
    ]) {
      expect(commands, gone).not.toContain(gone);
    }

    // a board is shared from the phone
    await page.getByRole('option', { name: 'File: Share…' }).tap();
    await expect(page.getByRole('heading', { name: 'Share board' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Share board' })).toHaveCount(0);
    // and made from the gallery
    await page.getByRole('button', { name: 'Menu and commands' }).tap();
    await page.getByRole('option', { name: 'File: New board…' }).tap();
    await expect(page.getByRole('dialog', { name: /new board/i })).toBeVisible();
  });

  test('takes no key that edits or chooses a view, and still opens the command palette', async ({
    page,
  }) => {
    await openOnPhone(page);
    for (const key of ['1', '2', '3', '5', '6', '7', 'Control+z', 'Control+y', 'Delete']) {
      await page.keyboard.press(key);
    }
    await expect(viewOnly(page)).toBeVisible();
    await expect(page.getByRole('heading', { name: /Rocker|Outline|Cross-section/ })).toHaveCount(
      0,
    );
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder('Type a command…')).toBeVisible();
  });
});

/**
 * The phone layout covers short screens too: a screen narrower than 640px, or 480px tall or less, shows the board
 * and does not edit it, whatever the screen is: a portrait phone, a phone held sideways, a small one held sideways,
 * a desktop window dragged short. Any other screen is the workspace.
 */
test.describe('the phone layout covers short screens too', () => {
  test.setTimeout(180_000);

  test('a portrait phone, a landscape phone, a short desktop window and a small phone held sideways are view-only; a window 720px tall edits', async ({
    page,
  }) => {
    await seedSwitches(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/app');
    await editorReady(page);
    await expect(viewOnly(page)).toBeVisible({ timeout: 60_000 });
    await expect(badge(page)).toHaveAttribute('data-engine', 'rails', { timeout: 60_000 });

    // wherever the screen is turned or dragged to, the same layout: the board, its looks, its specs and one line,
    // and none of the tabs (so no Quad or Split), the sheet, the design list, the divider or the sidebar
    for (const [width, height] of [
      [844, 390],
      [1280, 480],
      [568, 320],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height });
      const at = `${width} x ${height}`;
      await expect(viewOnly(page), at).toBeVisible();
      await expect(page.getByRole('group', { name: 'Views' }), at).toHaveCount(0);
      await expect(list(page), at).toHaveCount(0);
      await expect(divider(page), at).toHaveCount(0);
      await expect(page.getByRole('dialog', { name: 'Board panels' }), at).toHaveCount(0);
      await expect(page.getByRole('complementary'), at).toHaveCount(0);
      await expect(viewOnly(page).getByText(VIEW_ONLY_NOTE), at).toBeVisible();
      await expect(viewOnly(page).getByRole('region', { name: 'Specs' }), at).toBeVisible();
      await expect(lookButton(page), at).toBeVisible();
      await expect(showButton(page), at).toBeVisible();
      // the Patches key follows the screen as it is turned or dragged, as nobody has chosen: folded on a short one
      await expect(
        page.getByRole('button', {
          name: height <= 480 ? 'Show the key to the patches' : 'Hide the key to the patches',
        }),
        at,
      ).toBeVisible();
      // no key edits or chooses a view
      for (const key of ['2', '3', '4', 'Control+z']) await page.keyboard.press(key);
      await expect(viewOnly(page), at).toBeVisible();
      await expect(
        page.getByRole('heading', { name: /Rocker|Outline|Cross-section/ }),
        at,
      ).toHaveCount(0);
      // the menubar, where the screen is wide enough for it, has none of the commands that edit
      if (width >= 640) {
        await menu(page, 'Edit').click();
        await expect(page.getByRole('menuitem', { name: 'Undo' }), at).toHaveCount(0);
        await expect(page.getByRole('menuitem', { name: 'Settings…' }), at).toBeVisible();
        await page.keyboard.press('Escape');
        await menu(page, 'Board').click();
        await expect(page.getByRole('menuitem', { name: 'Resize…' }), at).toHaveCount(0);
        await page.keyboard.press('Escape');
      }
    }

    // a desktop window 720px tall is the workspace, and edits: a drag makes Undo available
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(list(page)).toBeVisible();
    await expect(viewOnly(page)).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Views' })).toHaveCount(0);
    const hit = await selectPoint(page, [0.04, 0.97], [0.14, 0.9]);
    await drag(page, hit, -10);
    await menu(page, 'Edit').click();
    await expect(page.getByRole('menuitem', { name: 'Undo' })).toBeEnabled();
    await page.keyboard.press('Escape');

    // dragged to 480px tall it is a phone: no editing, and the edit it made is out of reach, in the history
    await page.setViewportSize({ width: 1280, height: 480 });
    await expect(viewOnly(page)).toBeVisible();
    await expect(list(page)).toHaveCount(0);
    await menu(page, 'Edit').click();
    await expect(page.getByRole('menuitem', { name: 'Undo' })).toHaveCount(0);
    await page.keyboard.press('Escape');

    // and 481px tall is the workspace again, with the edit still in its history
    await page.setViewportSize({ width: 1280, height: 481 });
    await expect(list(page)).toBeVisible();
    await expect(viewOnly(page)).toHaveCount(0);
    await menu(page, 'Edit').click();
    await expect(page.getByRole('menuitem', { name: 'Undo' })).toBeEnabled();
    await page.keyboard.press('Escape');
  });

  /**
   * What each short screen has to give the board. The canvas is the board's room: the yardstick is half of the
   * screen's height, which a landscape phone and a short desktop window reach (54% and 64%). A small phone held
   * sideways (568 x 320) cannot: the header (45px), the board's own header (61px under touch) and the specs row
   * (46px) are 152px of its 320, and the canvas is what is left, 44%, so its floor is 40%.
   */
  for (const size of [
    { name: 'a landscape phone', width: 844, height: 390, touch: true, share: 0.5, clear: true },
    {
      name: 'a short desktop window',
      width: 1280,
      height: 480,
      touch: false,
      share: 0.5,
      clear: true,
    },
    // the 3D view's flip button (60px, 116px up from the pane's bottom) reaches 34px above a 142px pane and
    // covers the lower half of Show here: a defect of the view (`packages/render3d`) that this does not hide
    {
      name: 'a small phone held sideways',
      width: 568,
      height: 320,
      touch: true,
      share: 0.4,
      clear: false,
    },
  ]) {
    test.describe(`on ${size.name} (${size.width} x ${size.height})`, () => {
      test.use({
        viewport: { width: size.width, height: size.height },
        hasTouch: size.touch,
        isMobile: size.touch,
      });

      test('gives the board its height, keeps the readout below the header and the consent banner above the specs', async ({
        page,
      }) => {
        // a first visit: the consent banner is up, and nothing is answered
        await seedSwitches(page);
        await page.goto('/app');
        await editorReady(page);
        await expect(viewOnly(page)).toBeVisible({ timeout: 60_000 });
        await expect(badge(page)).toHaveAttribute('data-engine', 'rails', { timeout: 60_000 });

        // the board has the share of the screen the yardstick asks
        const canvas = await board3dBox(page);
        expect(canvas.height).toBeGreaterThanOrEqual(size.height * size.share);

        // the note is beside the title, in the board's header, and not a row of its own under the specs
        const header = (await viewOnly(page)
          .getByRole('heading', { name: '3D' })
          .locator('xpath=../..')
          .boundingBox())!;
        const note = viewOnly(page).getByText(VIEW_ONLY_NOTE);
        await expect(note).toBeVisible();
        const noteBox = (await note.boundingBox())!;
        expect(noteBox.y).toBeGreaterThanOrEqual(header.y);
        expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(header.y + header.height);
        expect(
          await note.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
        ).toBeGreaterThanOrEqual(12);

        // the Look and Show controls are all in the header, and where the view allows it nothing is drawn over
        // them: a tap at the middle of each lands on it
        for (const control of [lookButton(page), showButton(page)]) {
          const box = (await control.boundingBox())!;
          expect(box.y).toBeGreaterThanOrEqual(header.y);
          expect(box.y + box.height).toBeLessThanOrEqual(header.y + header.height);
          if (!size.clear) continue;
          const landsOnIt = await control.evaluate(
            (el, at) => el.contains(document.elementFromPoint(at.x, at.y)),
            { x: box.x + box.width / 2, y: box.y + box.height / 2 },
          );
          expect(landsOnIt, 'something is drawn over the control').toBe(true);
        }
        // the Patches key starts folded on a short screen: it would cover the board
        await expect(
          page.getByRole('button', { name: 'Show the key to the patches' }),
        ).toBeVisible();

        // the headline is in view, whole, under the board
        const specs = viewOnly(page).getByRole('region', { name: 'Specs' });
        const headline = specs.getByRole('button').first();
        const headlineBox = (await headline.boundingBox())!;
        expect(headlineBox.y).toBeGreaterThanOrEqual(canvas.y + canvas.height);
        expect(headlineBox.y + headlineBox.height).toBeLessThanOrEqual(size.height);
        await expect(headline).toContainText(/\d+\.\d mm × \d+\.\d mm × \d+\.\d mm/);

        // the readout opens over the board, inside its area, and does not reach the header
        await headline.click();
        await expect(page.getByRole('button', { name: 'Copy dimensions' })).toBeVisible();
        const bodyId = await headline.getAttribute('aria-controls');
        const body = (await page.locator(`[id="${bodyId}"]`).boundingBox())!;
        expect(body.y, 'the readout covers the header').toBeGreaterThanOrEqual(
          header.y + header.height,
        );
        expect(body.y + body.height, 'the readout covers the headline').toBeLessThanOrEqual(
          headlineBox.y,
        );
        // the board keeps its size under it
        const under = await board3dBox(page);
        expect(under.height).toBeCloseTo(canvas.height, 0);
        await headline.click();
        await expect(page.getByRole('button', { name: 'Copy dimensions' })).toHaveCount(0);

        // the consent banner sits above the specs and not over them, once it has slid into place
        const banner = page.getByRole('region', { name: 'Analytics consent' });
        await expect(banner).toBeVisible();
        await expect
          .poll(
            async () => {
              const box = (await banner.boundingBox())!;
              return Math.round(box.y + box.height);
            },
            { timeout: 10_000 },
          )
          .toBeLessThanOrEqual(Math.round(headlineBox.y - 1));

        // the screen is the layout and does not scroll
        const overflow = await page.evaluate(() => ({
          x: document.documentElement.scrollWidth - window.innerWidth,
          y: document.documentElement.scrollHeight - window.innerHeight,
        }));
        expect(overflow.x).toBeLessThanOrEqual(0);
        expect(overflow.y).toBeLessThanOrEqual(0);
      });
    });
  }
});
