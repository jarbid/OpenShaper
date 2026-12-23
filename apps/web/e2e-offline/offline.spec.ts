import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { seedSectionsEngine } from '../e2e/helpers';
import { entry } from '../e2e/workspace-helpers';

/**
 * Offline behaviour of the /app editor.
 *
 * The product rule these specs encode: the editor works with no network, and
 * everything else keeps working exactly as if there were no service worker —
 * real pages online, a branded fallback offline, nothing marketing-related ever
 * cached. See docs/design/offline.md.
 *
 * These use the canonical `/app` (no trailing slash), which is what Cloudflare
 * serves and what the precache is keyed on — tools/serve-dist.mjs reproduces
 * that behaviour so the specs exercise the real URL.
 */
const APP = '/app';

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error' && !/webgl|WebGL|GPU/.test(msg.text())) {
      errors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** The default editor has a board, measured: the volume is under the panel. */
const hasSpecs = (page: Page) =>
  expect(page.getByTestId('specs-volume')).toHaveText(/^[1-9]\d*\.\dL$/, { timeout: 20_000 });

/** Load the editor and wait until the worker controls the page and the precache is populated. */
async function warmServiceWorker(page: Page) {
  await page.goto(APP);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.waitForFunction(async () => {
    const key = (await caches.keys()).find((n) => n.includes('precache'));
    if (!key) return false;
    return (await (await caches.open(key)).keys()).length > 20;
  });
}

test.describe('offline editor', () => {
  test('the editor still loads and computes with the network cut', async ({ page, context }) => {
    await warmServiceWorker(page);
    const errors = trackErrors(page);

    await context.setOffline(true);
    await page.reload();

    // The live specs only appear once the board is parsed and converted and the specs
    // worker has answered — so this asserts the whole offline path, not just HTML.
    await hasSpecs(page);
    await expect(page.getByText(/Unexpected Application Error/i)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  /**
   * The default editor, as a person gets it from a first visit: nothing saved, so the app opens in the
   * workspace on the rails engine, which needs the engine's worker and core. They have to be in a cache
   * once the first visit is over, and a reload with no network has to open the same editor, not the
   * tabbed layout the app falls back to when the engine cannot load.
   *
   * The cache is read first, because Chromium's offline emulation does not always reach a worker's script
   * fetch: a reload that finds its engine over the network anyway would pass this test without the
   * engine being there offline.
   */
  test('the default editor opens offline after a first visit, with its engine', async ({
    page,
    context,
  }) => {
    await warmServiceWorker(page);
    const errors = trackErrors(page);
    // the first visit, online: the engine converts the sample board and the workspace shows
    const steps = page.getByRole('navigation', { name: 'Design steps' });
    await expect(steps).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('nurbs-badge')).toHaveAttribute('data-engine', 'rails', {
      timeout: 60_000,
    });

    // the engine's two chunks are in a cache, whichever the service worker put them in
    const cached = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        for (const request of await (await caches.open(name)).keys()) urls.push(request.url);
      }
      return ['nurbs-core', 'nurbs-worker', 'nurbs-layer'].map(
        (chunk) => urls.filter((u) => new RegExp(`/assets/${chunk}-[^/]+\\.js$`).test(u)).length,
      );
    });
    expect(cached, 'cached copies of the engine core, worker and layer').toEqual([1, 1, 1]);

    await context.setOffline(true);
    await page.reload();
    await expect(steps).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('nurbs-badge')).toHaveAttribute('data-engine', 'rails', {
      timeout: 60_000,
    });
    await expect(page.getByTestId('nurbs-unavailable')).toHaveCount(0);
    await expect(page.getByText(/Something didn't load/)).toHaveCount(0);
    await hasSpecs(page);
    expect(errors).toEqual([]);
  });

  /**
   * The NURBS engine is a persisted setting, so with it saved the editor lazy-imports the NURBS layer
   * on every load. The small layer chunk is precached. Offline, the editor must still load and the layer
   * show its badge. Here with the sections engine, whose tabbed layout has the 3D tab this opens.
   * (Before the layer chunk was precached, the rejected import reached the route error
   * screen and the canvas never appeared.)
   */
  test('the editor loads offline with the NURBS engine saved, on the sections engine', async ({
    page,
    context,
  }) => {
    // from the first visit: a rails board saved by one on the default engine would turn that engine back on
    await seedSectionsEngine(page);
    await warmServiceWorker(page);
    await context.setOffline(true);
    await page.reload();

    await expect(page.getByText(/Something didn't load/)).toHaveCount(0);
    await page.locator('canvas').first().waitFor();
    await page.getByRole('button', { name: /^3D$/ }).first().click();
    await expect(page.getByText(/Something didn't load/)).toHaveCount(0);
    await expect(page.getByText(/Length/i).first()).toBeVisible();

    // The layer chunk came from the precache. (Whether the worker then runs depends on
    // the browser: Chromium's offline emulation does not always reach worker script
    // fetches, so its outcome is not asserted; a failed worker is a failed conversion
    // on the classic mesh, covered by the client and viewer unit tests.)
    await expect(page.getByTestId('nurbs-badge')).toBeVisible();
    await expect(page.getByTestId('nurbs-unavailable')).toHaveCount(0);
    await expect(page.locator('canvas').first()).toBeVisible();
  });

  /**
   * M2 review R1: a session's NURBS document must survive a reload in which the NURBS chunks cannot be
   * loaded (offline, or a stale app shell). They are precached; here every copy the service worker holds is
   * replaced, so they are really unavailable. The document is kept, and the notice says so. Both engines'
   * documents: the default editor's rails board, and a section board.
   */
  for (const [engine, notice] of [
    ['rails', /The rails board saved in this browser could not be loaded .* It is kept unchanged/],
    ['sections', /could not be loaded \(offline\?\)/],
  ] as const) {
    test(`a session ${engine} document is kept when the NURBS chunks cannot load`, async ({
      page,
      context,
    }) => {
      if (engine === 'sections') await seedSectionsEngine(page);
      await warmServiceWorker(page);
      await page.locator('canvas').first().waitFor();
      const sessionText = () =>
        page.evaluate(
          () =>
            new Promise<string | null>((resolve) => {
              const req = indexedDB.open('bs.session');
              req.onerror = () => resolve(null);
              req.onsuccess = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains('session')) return resolve(null);
                const get = db.transaction('session').objectStore('session').get('current');
                get.onsuccess = () => {
                  const v = get.result as { sectionsJson?: string } | undefined;
                  db.close();
                  resolve(v?.sectionsJson ?? null);
                };
                get.onerror = () => resolve(null);
              };
            }),
        );
      // the document was converted, loaded and autosaved with the chunks available
      await expect.poll(sessionText, { timeout: 20_000 }).not.toBeNull();
      const before = await sessionText();
      expect((JSON.parse(before!) as { model?: string }).model === 'rails').toBe(
        engine === 'rails',
      );

      // The chunks become unavailable: every copy the service worker holds for them (the precache's, and
      // the first-use cache's if it has one) is replaced by something that is not a script, which stands
      // for a 404 after a deploy or a miss offline (Chromium's offline emulation does not always reach the
      // fetches behind a cached module).
      const replaced = await page.evaluate(async () => {
        const chunk = /\/assets\/nurbs-(core|worker)-[^/?]+\.js/;
        let count = 0;
        for (const name of await caches.keys()) {
          const cache = await caches.open(name);
          for (const request of await cache.keys()) {
            if (!chunk.test(request.url)) continue;
            await cache.put(
              request,
              new Response('gone', { headers: { 'content-type': 'text/plain' } }),
            );
            count++;
          }
        }
        return count;
      });
      expect(replaced).toBeGreaterThan(0);
      await context.setOffline(true);
      await page.reload();
      await page.locator('canvas').first().waitFor();
      await expect(page.getByText(notice)).toBeVisible({ timeout: 20_000 });
      // let the debounced autosave run; the saved document is the one that was there
      await page.waitForTimeout(2000);
      expect(await sessionText()).toBe(before);
    });
  }

  /**
   * The engine's code does not arrive on a first visit (a blocked request, a deploy between the page and its
   * chunks), with no service worker to have it. The app must not wait for it for good: the sample board opens
   * as the classic board, in the tabbed layout, and the reason is said.
   */
  test.describe('without the engine’s code on a first visit', () => {
    test.use({ serviceWorkers: 'block' });

    test('the classic editor opens and says why', async ({ page }) => {
      let stopped = 0;
      await page.route(/\/assets\/nurbs-(core|worker)-[^/?]+\.js/, (route) => {
        stopped++;
        return route.abort();
      });
      await page.goto(APP);
      await expect(page.getByRole('group', { name: 'Views' })).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText('Opening the board…')).toHaveCount(0);
      await expect(page.getByText(/so the classic editor is shown/)).toBeVisible();
      await expect(page.getByText(/^\d+\.\dL$/).first()).toBeVisible();
      expect(stopped).toBeGreaterThan(0);
    });
  });

  // Docs are precached deliberately: being unable to read how a feature works is
  // worst precisely when there's no signal. This also pins the URL rewrite —
  // they're emitted as docs/fins/index.html but navigated to as /docs/fins, and
  // without the rewrite they'd be cached under a key nobody ever requests.
  test('reference docs are readable offline', async ({ page, context }) => {
    await warmServiceWorker(page);
    await context.setOffline(true);

    const fresh = await context.newPage();
    await fresh.goto('/docs/fins').catch(() => {});
    await expect(fresh.getByRole('heading', { level: 1 })).toContainText(/Fins/i);

    await fresh.goto('/docs/shortcuts').catch(() => {});
    await expect(fresh.getByRole('heading', { level: 1 })).toContainText(/shortcuts/i);
  });

  /**
   * The strongest claim the share feature makes, stated as a test: the link
   * *is* the board. Nothing is fetched to open one, so a cached editor can
   * open a shared design with the network cut entirely.
   */
  test('a shared link opens with no network at all', async ({ page, context }) => {
    await warmServiceWorker(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    // Make a link while still online — only the editor itself needs the network.
    await page.getByRole('button', { name: 'Share board' }).click();
    await page.getByLabel('Board model').fill('Offline Fish');
    await expect(page.getByText(/Link size:/)).toBeVisible();
    await page.getByRole('button', { name: 'Copy link' }).click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toContain('/app#board=v1.');

    // The confirm path needs work to lose. Autosave is debounced (800 ms after
    // load), and with everything precached the steps above can finish first,
    // in which case the new tab finds no session and, correctly, opens the link
    // without asking. Wait for the snapshot so the test is not a race.
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            new Promise<boolean>((resolve) => {
              const req = indexedDB.open('bs.session');
              req.onerror = () => resolve(false);
              req.onsuccess = () => {
                const db = req.result;
                const done = (found: boolean) => {
                  db.close();
                  resolve(found);
                };
                if (!db.objectStoreNames.contains('session')) return done(false);
                const get = db.transaction('session').objectStore('session').get('current');
                get.onsuccess = () => done(!!get.result);
                get.onerror = () => done(false);
              };
            }),
        ),
      )
      .toBe(true);

    await context.setOffline(true);

    const fresh = await context.newPage();
    const errors = trackErrors(fresh);
    await fresh.goto(link).catch(() => {
      /* offline navigations may reject even when the SW answers */
    });

    // This tab shares the context's IndexedDB, so the warm page's autosaved
    // session (waited for above) is there — which makes this the confirm path, exercised
    // with no network. Asserted rather than skipped past: if the prompt ever
    // stops appearing, that is a precedence regression worth failing on.
    await expect(fresh.getByText('Open shared board?')).toBeVisible();
    await fresh.getByRole('button', { name: 'Open shared board' }).click();

    await expect(fresh.getByText(/Shared board opened as an editable copy/)).toBeVisible();
    // The board's details are in Build: open it the way a user does.
    await entry(fresh, 'Build').click();
    await expect(fresh.getByLabel(/^model$/i)).toHaveValue('Offline Fish');
    await expect(fresh.getByText(/Unexpected Application Error/i)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('marketing routes fall back to the branded offline page', async ({ page, context }) => {
    await warmServiceWorker(page);
    await context.setOffline(true);

    // A cold document navigation in a fresh tab is what exercises the worker's
    // catch handler; navigating inside the already-loaded editor is handled by
    // the client router from precached chunks instead.
    const fresh = await context.newPage();
    await fresh.goto('/about').catch(() => {
      /* offline navigations may reject even when the SW answers */
    });

    await expect(fresh).toHaveTitle(/Offline/i);
    await expect(fresh.getByRole('heading', { level: 1 })).toContainText(/You're offline/i);
    await expect(fresh.getByRole('link', { name: /design app/i })).toHaveAttribute('href', '/app');
  });

  test('marketing routes serve real content when online', async ({ page, context }) => {
    await warmServiceWorker(page);
    await context.setOffline(false);

    // Guards the classic navigateFallback bug, where the worker serves a cached
    // shell to routes it should have left alone.
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/building things/i);
    await expect(page.getByText(/You're offline/i)).toHaveCount(0);
  });

  test('unknown paths still 404 rather than being served the editor shell', async ({
    page,
    context,
  }) => {
    await warmServiceWorker(page);

    // The site has no SPA catch-all: a too-broad navigation route in the worker
    // would silently turn every 404 into the editor.
    const online = await page.goto('/nope');
    expect(online?.status()).toBe(404);

    await context.setOffline(true);
    const fresh = await context.newPage();
    await fresh.goto('/nope').catch(() => {});
    await expect(fresh).toHaveTitle(/Offline/i);
  });

  test('only the editor is cached — no marketing HTML or guide images', async ({ page }) => {
    await warmServiceWorker(page);

    const cached = await page.evaluate(async () => {
      const paths: string[] = [];
      for (const name of await caches.keys()) {
        for (const req of await (await caches.open(name)).keys()) {
          paths.push(new URL(req.url).pathname);
        }
      }
      return paths;
    });

    expect(cached).toContain('/app');
    expect(cached).toContain('/offline.html');
    expect(cached.filter((p) => p.startsWith('/images/'))).toEqual([]);
    expect(cached.filter((p) => /^\/(about|privacy|surfboard-|build-a-)/.test(p))).toEqual([]);
    // Both module workers must be precached or the editor loses live specs / 3D offline.
    expect(cached.some((p) => /specs-worker/.test(p))).toBe(true);
    expect(cached.some((p) => /tessellate\.worker/.test(p))).toBe(true);
    // The NURBS engine is the default editor: its layer, worker and core (~0.7 MB) are precached, or
    // a first visit that goes offline has the tabbed layout and no engine.
    for (const chunk of ['layer', 'worker', 'core']) {
      expect(
        cached.filter((p) => new RegExp(`/assets/nurbs-${chunk}-`).test(p)),
        `the NURBS ${chunk} chunk`,
      ).toHaveLength(1);
    }
  });
});
