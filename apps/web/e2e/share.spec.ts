import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { editorReady, openSection, seedClassicEditor } from './helpers';
import { entry, list } from './workspace-helpers';

/**
 * The full share round-trip, in a real browser: make a link from a modified
 * board, then open it somewhere that has never seen that board.
 *
 * The recipient uses a fresh browser context deliberately. Sharing must not
 * depend on anything already in the recipient's storage — that is the whole
 * claim the feature makes, and a same-context test could pass on a board that
 * was really coming from IndexedDB.
 */

/** The headline dimensions readout (length × width × thickness) in the spec panel. */
const headlineBox = (page: Page) => page.getByRole('button', { name: 'Copy dimensions' });

async function headline(page: Page): Promise<string> {
  return (await headlineBox(page).innerText()).replace(/\s+/g, ' ').trim();
}

/** Make a link from the board currently on screen. */
async function copyShareLink(page: Page, context: BrowserContext): Promise<string> {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Share board' }).click();
  await expect(page.getByText(/Link size:/)).toBeVisible();
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByText('Share link copied')).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
}

// Sender and recipient have the same editor: the default (nothing saved: the workspace) and the classic
// editor (the tabbed layout), which is a choice saved in Settings and so is seeded for both.
for (const editor of ['default', 'classic'] as const) {
  test(`a modified board round-trips through a link into a clean browser, in the ${editor} editor`, async ({
    page,
    context,
    browser,
  }) => {
    if (editor === 'classic') await seedClassicEditor(page);
    await page.goto('/app');
    await editorReady(page);

    // Modify the board so what arrives cannot be mistaken for the bundled sample.
    if (editor === 'classic') {
      // The sidebar is visible at this viewport, and Resize is one of its collapsed
      // sections — open it the way a user would before reaching for the field.
      await openSection(page, 'Resize');
      await page.getByLabel('Length').first().fill('2100');
      await page.getByRole('button', { name: 'Apply' }).click();
      // Resize lives in the Shape tab and the headline in Specs, so checking the result is
      // a tab away — the strip's own readout is what keeps the number visible in between.
      await expect(page.getByRole('complementary', { name: 'Board panels' })).toContainText('2100');
      await page.getByRole('tab', { name: 'Specs' }).click();
    } else {
      // The workspace opens on the outline, whose panel has the length.
      await expect(list(page)).toBeVisible({ timeout: 60_000 });
      await page.getByRole('textbox', { name: 'Length number' }).fill('2100');
      await page.keyboard.press('Enter');
    }
    await expect(headlineBox(page)).toContainText('2100');

    // Name it — the dialog offers the fields when the board has none.
    await page.getByRole('button', { name: 'Share board' }).click();
    await page.getByLabel('Board model').fill('Round Trip');
    await page.getByLabel('Board designer').fill('E2E');
    await page.getByRole('button', { name: 'Cancel' }).click();

    const sent = await headline(page);
    const link = await copyShareLink(page, context);
    expect(link).toContain('/app#board=v1.');

    // --- the recipient: a context with no IndexedDB, no localStorage, nothing.
    const fresh = await browser.newContext();
    const theirPage = await fresh.newPage();
    if (editor === 'classic') await seedClassicEditor(theirPage);
    await theirPage.goto(link);
    await editorReady(theirPage);

    // Same board.
    await expect.poll(() => headline(theirPage), { timeout: 10_000 }).toBe(sent);

    // Same Board Info, in the editor's own fields.
    if (editor === 'classic') await openSection(theirPage, 'Board info');
    else {
      await expect(list(theirPage)).toBeVisible({ timeout: 60_000 });
      await entry(theirPage, 'Build').click();
    }
    await expect(theirPage.getByLabel(/^model$/i)).toHaveValue('Round Trip');
    await expect(theirPage.getByLabel(/^designer$/i)).toHaveValue('E2E');

    // Told what they got.
    await expect(theirPage.getByText(/Shared board opened as an editable copy/)).toBeVisible();

    // Where the recipient lands: the classic editor in its Quad view, the default editor in the workspace.
    if (editor === 'classic') {
      const quad = theirPage
        .getByRole('group', { name: 'Views' })
        .getByRole('button', { name: 'Quad' });
      await expect(quad).toHaveClass(/secondary/);
    } else await expect(list(theirPage)).toBeVisible();
    // A clean address bar — no board in the URL for analytics, the referrer or a screenshot to pick up.
    expect(theirPage.url()).not.toContain('board=');
    expect(new URL(theirPage.url()).hash).toBe('');

    // And it is a working copy, not a read-only view.
    if (editor === 'classic') {
      await theirPage
        .getByRole('group', { name: 'Views' })
        .getByRole('button', { name: 'Outline' })
        .click();
    } else {
      await theirPage
        .getByRole('navigation', { name: 'Design steps' })
        .getByRole('button', { name: 'Outline', exact: true })
        .click();
    }
    await expect(theirPage.locator('canvas').first()).toBeVisible();

    await fresh.close();
  });
}

test('an unrelated fragment and the query string survive the strip', async ({ page, context }) => {
  await page.goto('/app');
  await editorReady(page);
  const link = await copyShareLink(page, context);

  const fragment = new URL(link).hash.replace('#board=', '');
  await page.goto(`/app?utm_source=swaylocks#tab=fins&board=${fragment}`);
  await editorReady(page);

  const url = new URL(page.url());
  expect(url.search).toBe('?utm_source=swaylocks');
  expect(url.hash).toBe('#tab=fins');
});

test('a damaged link leaves the editor usable and says why', async ({ page }) => {
  await page.goto('/app#board=v1.thisisnotarealpayload');
  await editorReady(page);

  await expect(page.getByText(/damaged or incomplete/)).toBeVisible();
  // The fallback board is loaded and the payload is gone from the address bar.
  await expect(page.locator('canvas').first()).toBeVisible();
  expect(page.url()).not.toContain('board=');
});

/**
 * Naming a board while the dialog is open — the case reported from a phone.
 *
 * `named` was derived live, so with a designer already set the first character
 * typed into the model made both fields non-empty and the form collapsed to the
 * read-only line, unmounting the input. Only that character landed.
 *
 * Nothing about the cause is phone-specific — the dialog is one component at
 * every width — but the *symptom* is much louder there, because the on-screen
 * keyboard closes with the field and it reads as the dialog closing. A desktop
 * user just watches the field disappear. So both tiers run the same assertions:
 * the phone is where it was found, the desktop is where it would otherwise go
 * unnoticed.
 */
const namingSurvivesTyping = async (page: Page, editor: 'workspace' | 'classic phone') => {
  await page.goto('/app');
  await editorReady(page);

  // Set the designer first — that is what makes the next keystroke fatal. Reach the field the way a user does.
  if (editor === 'workspace') {
    await entry(page, 'Build').click();
    await page.getByLabel(/^designer$/i).fill('Jared');
  } else {
    await page.getByRole('button', { name: 'Show board panels' }).click();
    await openSection(page, 'Board info');
    await page.getByLabel(/^designer$/i).fill('Jared');
    await page.getByRole('button', { name: 'Hide board panels' }).click();
  }

  await page.getByRole('button', { name: 'Share board' }).click();
  const field = page.getByLabel('Board model');
  await field.click();
  await page.keyboard.type('jared', { delay: 40 });

  await expect(field).toHaveValue('jared');
  await expect(field).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Share board' })).toBeVisible();
};

test('naming a board survives typing on a desktop', async ({ page }) => {
  await namingSurvivesTyping(page, 'workspace');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('naming a board survives typing', async ({ page }) => {
    // the designer is set in the sheet's Board info, which is the classic editor's phone: the default editor's
    // phone shows the board and edits nothing. The notice about analytics, once it comes, lies over that section
    await seedClassicEditor(page, { 'bs.consent': 'rejected' });
    await namingSurvivesTyping(page, 'classic phone');
  });
});
