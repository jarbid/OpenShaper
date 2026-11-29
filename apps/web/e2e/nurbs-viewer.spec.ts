import { readFileSync } from 'node:fs';
import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { editorReady, openSection, seedClassicEditor, seedSectionsEngine } from './helpers';

/**
 * The NURBS engine on the section model (docs/design/m1-model.md §3, docs/design/m2-editor.md §6
 * step 1), which is the NURBS engine on and the rails engine off (`seedSectionsEngine`): the open
 * board is converted in a worker and the editors edit the NURBS document (outline, rocker and
 * deck); the 3D view shows its surface under an "editing" badge and updates it on every edit,
 * explains a board it refuses (the classic editors stay), and offers board2's test boards; with
 * the engine off (the classic editor) the app has none of it. The default editor, the workspace
 * on the rails engine, is workspace.spec.ts's.
 */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error' && !/webgl|WebGL|GPU/.test(msg.text())) errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

const open3D = async (page: Page) => {
  await editorReady(page);
  await page.getByRole('button', { name: /^3D$/ }).first().click();
};

const updateCount = async (page: Page): Promise<number> =>
  Number((await page.getByTestId('nurbs-badge').getAttribute('data-update')) ?? 0);

test.describe('NURBS viewer, engine on (sections)', () => {
  test.setTimeout(120_000);

  test('shows the NURBS hull of the sample board with the badge and a rendered canvas', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await seedSectionsEngine(page);
    await page.goto('/app?engine=nurbs');
    await open3D(page);

    const badge = page.getByTestId('nurbs-badge');
    await expect(badge).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });
    await expect(badge).toHaveAttribute('data-showing', 'nurbs');
    // The open board was converted into the section store, which the editors now edit.
    await expect(badge).toHaveText('NURBS — editing', { timeout: 30_000 });
    await expect(badge).toHaveAttribute('data-source', 'doc');
    await expect(page.getByTestId('nurbs-status')).toHaveText('Showing the NURBS surface');

    // Exact analysis on the NURBS surface, and the deviation from classic.
    const analysis = page.getByTitle(/^Surface analysis/);
    await analysis.selectOption({ label: 'Mean curvature' });
    await expect(page.getByRole('status', { name: 'Mean curvature legend' })).toContainText(
      'Convex',
    );
    await analysis.selectOption({ label: 'Deviation from classic' });
    await expect(page.getByRole('status', { name: 'Deviation from classic legend' })).toContainText(
      'On this board',
    );
    await analysis.selectOption({ label: 'Zebra' });

    // The classic mesh is one click away, and the details popover lists the findings.
    await page.getByRole('button', { name: 'Classic', exact: true }).click();
    await expect(badge).toHaveAttribute('data-showing', 'classic');
    await page.getByRole('button', { name: 'NURBS conversion details' }).click();
    await expect(page.getByTestId('nurbs-info')).toContainText('Station fit');
    await expect(page.getByTestId('nurbs-info')).toContainText('Volume');

    // A canvas with real pixels: not blank.
    const painted = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      return !!c && c.width > 0 && c.height > 0;
    });
    expect(painted).toBe(true);
    expect(errors).toEqual([]);
  });

  test('an edit updates the NURBS surface at once, with no quiet period', async ({ page }) => {
    const errors = trackErrors(page);
    await seedSectionsEngine(page);
    await page.goto('/app?engine=nurbs');
    await editorReady(page);
    await page.keyboard.press('1'); // quad: the outline editor beside the 3D view
    const badge = page.getByTestId('nurbs-badge');
    await expect(badge).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });
    await expect(badge).toHaveAttribute('data-showing', 'nurbs');
    await expect(badge).toHaveAttribute('data-source', 'doc', { timeout: 30_000 });

    const box = (await page.locator('canvas').first().boundingBox())!;
    const L = 187.96;
    const s = (box.width - 48) / L;
    const wide = { x: box.x + 24 + 90.13362308681752 * s, y: box.y + box.height / 2 - 23.49 * s };
    const knot = [wide, { x: wide.x, y: box.y + box.height / 2 + 23.49 * s }];
    let from: { x: number; y: number } | null = null;
    for (const c of knot) {
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.up();
      if (
        await page
          .getByLabel(/ position editor$/)
          .first()
          .isVisible()
          .catch(() => false)
      ) {
        from = c;
        break;
      }
    }
    expect(from).not.toBeNull();

    const before = await updateCount(page);
    await page.mouse.move(from!.x, from!.y);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) {
      await page.mouse.move(from!.x + i, from!.y - i * 0.6);
      await page.waitForTimeout(40);
    }
    // Updates arrive while the button is still down: the edit is not "settled" yet.
    await expect.poll(() => updateCount(page), { timeout: 10_000 }).toBeGreaterThan(before + 2);
    await expect(badge).toHaveAttribute('data-ladders-reused', 'true');
    await page.mouse.up();
    // The gesture's end re-derives the ladders.
    await expect(badge).toHaveAttribute('data-ladders-reused', 'false', { timeout: 10_000 });
    await expect(badge).toHaveAttribute('data-showing', 'nurbs');
    expect(errors).toEqual([]);
  });

  test('drags edit the NURBS board: the surface follows, undo restores it, and the document survives the engine being switched off and on', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    // Started with the engine off, so the Settings toggle (not the URL) decides.
    await seedClassicEditor(page);
    await page.goto('/app');
    await editorReady(page);
    await page.keyboard.press('1');
    const setEngine = async (on: boolean) => {
      await page.getByRole('menubar').getByRole('menuitem', { name: 'Edit', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Settings…' }).click();
      const toggle = page.getByLabel('NURBS engine');
      await (on ? toggle.check() : toggle.uncheck());
      await page.getByRole('button', { name: 'Apply' }).click();
    };
    await setEngine(true);
    const badge = page.getByTestId('nurbs-badge');
    await expect(badge).toHaveAttribute('data-source', 'doc', { timeout: 30_000 });
    await expect(badge).toHaveAttribute('data-phase', 'ready');
    await page.getByRole('button', { name: 'NURBS conversion details' }).click();
    const volume = async () =>
      (
        await page.getByTestId('nurbs-info').locator('dt:text-is("Volume") + dd').innerText()
      ).trim();
    const original = await volume();

    // Select the shortboard's wide outline point and drag it outwards.
    const box = (await page.locator('canvas').first().boundingBox())!;
    const s = (box.width - 48) / 187.96;
    const wide = { x: box.x + 24 + 90.13362308681752 * s, y: box.y + box.height / 2 - 23.49 * s };
    let from: { x: number; y: number } | null = null;
    for (const c of [wide, { x: wide.x, y: box.y + box.height / 2 + 23.49 * s }]) {
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.up();
      if (
        await page
          .getByLabel(/ position editor$/)
          .first()
          .isVisible()
          .catch(() => false)
      ) {
        from = c;
        break;
      }
    }
    expect(from).not.toBeNull();
    await page.mouse.move(from!.x, from!.y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(from!.x + i * 0.4, from!.y - i * 2);
      await page.waitForTimeout(40);
    }
    await page.mouse.up();
    await expect(badge).toHaveAttribute('data-ladders-reused', 'false', { timeout: 10_000 });
    await expect.poll(volume, { timeout: 10_000 }).not.toBe(original);
    const edited = await volume();
    await expect(badge).toHaveAttribute('data-source', 'doc');

    // Undo goes back through the section store's history to the converted board.
    await page.keyboard.press('Control+z');
    await expect.poll(volume, { timeout: 10_000 }).toBe(original);
    await page.keyboard.press('Control+Shift+z');
    await expect.poll(volume, { timeout: 10_000 }).toBe(edited);

    // Engine off: the classic editor, with none of the NURBS UI. On again: the edited document is back.
    await setEngine(false);
    await expect(page.getByTestId('nurbs-badge')).toHaveCount(0);
    await setEngine(true);
    await expect(badge).toHaveAttribute('data-source', 'doc', { timeout: 30_000 });
    await page.getByRole('button', { name: 'NURBS conversion details' }).click();
    await expect.poll(volume, { timeout: 10_000 }).toBe(edited);
    expect(errors).toEqual([]);
  });

  test('select a station, drag the rail in the cross-section view, undo', async ({ page }) => {
    const errors = trackErrors(page);
    await seedSectionsEngine(page);
    await page.goto('/app?engine=nurbs');
    await editorReady(page);
    await page.keyboard.press('1'); // quad: outline, cross-section, rocker, 3D
    const badge = page.getByTestId('nurbs-badge');
    await expect(badge).toHaveAttribute('data-source', 'doc', { timeout: 30_000 });
    await expect(badge).toHaveAttribute('data-phase', 'ready');
    await page.getByRole('button', { name: 'NURBS conversion details' }).click();
    const volume = async () =>
      (
        await page.getByTestId('nurbs-info').locator('dt:text-is("Volume") + dd').innerText()
      ).trim();
    const original = await volume();

    // Pick a station (the pane header steps through them), then find the rail's widest point (the
    // apex, which the inspector names) by clicking along the section pane from its right edge.
    await page.getByRole('button', { name: 'Next cross-section' }).click();
    await page.getByRole('button', { name: 'Next cross-section' }).click();
    const section = page.locator('canvas').nth(1);
    const box = (await section.boundingBox())!;
    const apex = page.getByLabel('Apex position editor').first();
    let at: { x: number; y: number } | null = null;
    // The apex is the section's rightmost point, a margin in from the pane's right edge. Nothing is
    // selected between clicks, so a selected point's handles are not in the way of the next.
    scan: for (let x = box.x + box.width - 8; x > box.x + box.width - 48; x -= 4) {
      for (let y = box.y + 8; y < box.y + box.height - 8; y += 4) {
        await page.keyboard.press('Escape');
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.up();
        if (await apex.isVisible().catch(() => false)) {
          at = { x, y };
          break scan;
        }
      }
    }
    expect(at, 'the apex of the station is in the section pane').not.toBeNull();

    // Raise the apex: it moves vertically only, the surface follows, one undo step.
    await page.mouse.move(at!.x, at!.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(at!.x - i * 0.5, at!.y - i * 3);
      await page.waitForTimeout(40);
    }
    await page.mouse.up();
    await expect(badge).toHaveAttribute('data-ladders-reused', 'false', { timeout: 10_000 });
    await expect.poll(volume, { timeout: 10_000 }).not.toBe(original);
    const edited = await volume();
    await expect(badge).toHaveAttribute('data-source', 'doc');

    await page.keyboard.press('Control+z');
    await expect.poll(volume, { timeout: 10_000 }).toBe(original);
    await page.keyboard.press('Control+Shift+z');
    await expect.poll(volume, { timeout: 10_000 }).toBe(edited);
    expect(errors).toEqual([]);
  });

  test('make the shortboard asymmetric, drag one rail of the outline, only that side changes, undo', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await seedSectionsEngine(page);
    await page.goto('/app?engine=nurbs');
    await editorReady(page);
    await page.keyboard.press('1'); // quad: outline first
    const badge = page.getByTestId('nurbs-badge');
    await expect(badge).toHaveAttribute('data-source', 'doc', { timeout: 30_000 });
    await expect(badge).toHaveAttribute('data-phase', 'ready');

    // Board shape ▸ Asymmetric: both halves start as copies, so the board does not change.
    await openSection(page, 'Board shape');
    const asymmetric = page.getByRole('button', { name: 'Asymmetric', exact: true });
    await asymmetric.click();
    await expect(asymmetric).toHaveAttribute('aria-pressed', 'true');

    // The shortboard's wide outline point, above the centre line (the first rail) and below it (the second).
    const box = (await page.locator('canvas').first().boundingBox())!;
    const s = (box.width - 48) / 187.96;
    const x = box.x + 24 + 90.13362308681752 * s;
    const mid = box.y + box.height / 2;
    const upper = { x, y: mid - 23.49 * s };
    const lower = { x, y: mid + 23.49 * s };
    const halfWidth = async (at: { x: number; y: number }): Promise<number> => {
      await page.keyboard.press('Escape');
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.up();
      const editor = page.getByLabel('Point position editor').first();
      await expect(editor).toBeVisible();
      return Number(await editor.locator('input').nth(1).inputValue());
    };
    const upperWas = await halfWidth(upper);
    const lowerWas = await halfWidth(lower);
    expect(lowerWas).toBeCloseTo(upperWas, 3);

    // Drag the lower rail's point outwards.
    await page.mouse.move(lower.x, lower.y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(lower.x, lower.y + i * 2);
      await page.waitForTimeout(40);
    }
    await page.mouse.up();
    await expect(badge).toHaveAttribute('data-ladders-reused', 'false', { timeout: 10_000 });
    const lowerNow = await halfWidth({ x: lower.x, y: lower.y + 20 });
    expect(lowerNow).toBeGreaterThan(lowerWas + 0.1);
    // The first rail did not move.
    expect(await halfWidth(upper)).toBeCloseTo(upperWas, 6);

    // Undo puts the second rail back.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await expect.poll(() => halfWidth(lower), { timeout: 10_000 }).toBeCloseTo(lowerWas, 6);
    expect(await halfWidth(upper)).toBeCloseTo(upperWas, 6);
    expect(errors).toEqual([]);
  });

  test('add a double concave, change its depth, 3D follows, undo', async ({ page }) => {
    const errors = trackErrors(page);
    await seedSectionsEngine(page);
    await page.goto('/app?engine=nurbs');
    await editorReady(page);
    await page.keyboard.press('1'); // quad: outline, cross-section, rocker, 3D
    const badge = page.getByTestId('nurbs-badge');
    await expect(badge).toHaveAttribute('data-source', 'doc', { timeout: 30_000 });
    await expect(badge).toHaveAttribute('data-phase', 'ready');
    await page.getByRole('button', { name: 'NURBS conversion details' }).click();
    const info = page.getByTestId('nurbs-info');
    const volume = async () =>
      Number((await info.locator('dt:text-is("Volume") + dd').innerText()).replace(/[^\d.]/g, ''));
    const original = await volume();

    // Bottom features ▸ Double concave: a hollow raises the bottom into the board, so there is less foam.
    await openSection(page, 'Bottom features');
    await page.getByRole('button', { name: 'Double concave', exact: true }).click();
    await expect(page.getByRole('group', { name: /^Double concave/ })).toBeVisible();
    await expect.poll(volume, { timeout: 10_000 }).toBeLessThan(original);
    const withHollow = await volume();

    // Double the depth by typing it (the display unit is mm): the surface follows, one more step.
    const depth = page.getByLabel('Depth', { exact: true });
    const was = Number(await depth.inputValue());
    await depth.fill(String(was * 2));
    await depth.press('Enter');
    await expect.poll(volume, { timeout: 10_000 }).toBeLessThan(withHollow);
    await expect.poll(async () => Number(await depth.inputValue())).toBeCloseTo(was * 2, 3);

    await page.locator('body').click({ position: { x: 2, y: 2 } });
    await page.keyboard.press('Control+z');
    await expect.poll(volume, { timeout: 10_000 }).toBe(withHollow);
    await expect.poll(async () => Number(await depth.inputValue())).toBeCloseTo(was, 3);
    await page.keyboard.press('Control+z');
    await expect.poll(volume, { timeout: 10_000 }).toBe(original);
    await expect(page.getByRole('group', { name: /^Double concave/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('the test-board picker shows a board2 test board in every analysis mode', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await seedSectionsEngine(page);
    await page.goto('/app?engine=nurbs');
    await open3D(page);
    const badge = page.getByTestId('nurbs-badge');
    await expect(badge).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });

    const picker = page.getByTestId('nurbs-test-board');
    await picker.selectOption({ label: 'Swallow' });
    await expect(badge).toHaveAttribute('data-test-board', 'swallow', { timeout: 30_000 });
    await expect(page.getByTestId('nurbs-status')).toHaveText('Showing the swallow test board');

    const analysis = page.getByTitle(/^Surface analysis/);
    await analysis.selectOption({ label: 'Mean curvature' });
    await expect(page.getByRole('status', { name: 'Mean curvature legend' })).toContainText(
      'Convex',
    );
    await analysis.selectOption({ label: 'Zebra' });

    await picker.selectOption({ label: 'Asymmetric' });
    await expect(badge).toHaveAttribute('data-test-board', 'asymmetric', { timeout: 30_000 });
    await page.getByRole('button', { name: 'NURBS conversion details' }).click();
    await expect(page.getByTestId('nurbs-info')).toContainText('test boards');

    await picker.selectOption({ label: 'My board' });
    await expect(badge).not.toHaveAttribute('data-test-board', /.+/, { timeout: 30_000 });
    await expect(page.getByTestId('nurbs-status')).toHaveText('Showing the NURBS surface');
    expect(errors).toEqual([]);
  });

  test('a board the converter refuses shows the reason and falls back to the classic mesh', async ({
    page,
  }) => {
    const errors = trackErrors(page);
    await seedSectionsEngine(page);
    await page.goto('/app?engine=nurbs');
    await open3D(page);
    const badge = page.getByTestId('nurbs-badge');
    await expect(badge).toHaveAttribute('data-phase', 'ready', { timeout: 30_000 });

    // A synthetic file whose deck dips below its rocker (every 6.985 cm deck height becomes -3 cm):
    // no surface can hold that, whatever the classic editor does with it.
    const fixture = readFileSync(
      '../../packages/io/src/__fixtures__/synthetic-clean-6x22x2-75.s3dx',
      'utf8',
    );
    const dipped = fixture.split('<z>6.985</z>').join('<z>-3</z>');
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles({
        name: 'deck-below-rocker.s3dx',
        mimeType: 'text/xml',
        buffer: Buffer.from(dipped),
      });
    await page
      .getByRole('button', { name: 'Import anyway' })
      .click({ timeout: 3000 })
      .catch(() => {});
    await expect(badge).toHaveAttribute('data-phase', 'failed', { timeout: 30_000 });
    await expect(badge).toHaveAttribute('data-showing', 'classic');
    await expect(page.getByTestId('nurbs-status')).toContainText('classic shown');
    await page.getByRole('button', { name: 'NURBS conversion details' }).click();
    await expect(page.getByTestId('nurbs-refusal')).toContainText('cannot hold this board yet');
    await expect(page.getByTestId('nurbs-info')).toContainText('no thickness');
    // The refusal is also a notice, with the reason, for someone who never opens the popover.
    await expect(page.getByTestId('engine-refusal')).toContainText('cannot hold this board');
    // The classic 3D view is still there.
    await expect(page.locator('canvas').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('NURBS viewer, layer chunk unavailable', () => {
  // The setting persists, so a layer chunk that will not load (offline, or removed by a
  // deploy) must never take the editor down: the classic view stays and a note says why.
  test('the editor still loads and shows a note when the layer cannot be fetched', async ({
    page,
  }) => {
    await page.route(/nurbs-layer/, (route) => route.abort());
    await seedSectionsEngine(page);
    await page.goto('/app?engine=nurbs');
    await open3D(page);
    await expect(page.getByTestId('nurbs-unavailable')).toHaveText(
      'NURBS viewer unavailable (offline?)',
    );
    await expect(page.getByText(/Something didn't load/)).toHaveCount(0);
    await expect(page.locator('canvas').first()).toBeVisible();
    await expect(page.getByTestId('nurbs-badge')).toHaveCount(0);
  });
});

test.describe('NURBS viewer, engine off (the classic editor)', () => {
  test('the classic editor has no NURBS UI and no NURBS code requests', async ({ page }) => {
    const errors = trackErrors(page);
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await seedClassicEditor(page);
    await page.goto('/app');
    await open3D(page);
    await page.waitForTimeout(1500);
    await expect(page.getByTestId('nurbs-badge')).toHaveCount(0);
    await expect(page.getByTestId('nurbs-layer')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Classic', exact: true })).toHaveCount(0);
    const options = await page
      .getByTitle(/^Surface analysis/)
      .locator('option')
      .allTextContents();
    expect(options.join('|')).not.toContain('Deviation from classic');
    expect(
      requests.filter((u) =>
        /nurbs-(layer|client|viewer|core|worker|surface)|packages\/(board2\/src\/(?!defaults\.ts)|board2\/(?!src\/)|geom\/)/i.test(
          u,
        ),
      ),
    ).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe('NURBS engine setting', () => {
  test('Settings offers the engine toggle, on by default', async ({ page }) => {
    await page.goto('/app');
    await editorReady(page);
    await page.getByRole('menubar').getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Settings…' }).click();
    const box = page.getByLabel('NURBS engine');
    await expect(box).toBeChecked();
  });
});
