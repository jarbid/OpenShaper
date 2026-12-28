import { expect, test, type Locator, type Page } from '@playwright/test';
import { editorReady } from './helpers';

/**
 * The support panel and bar on phone screens, through `?support=preview`, which
 * shows both at once with sample numbers. Same budget as `tap-targets.spec.ts`:
 * every control at least 44px on a touch screen, nothing past the screen's edge.
 */

const FLOOR = 44;

/** Every control inside `scope`, with its rendered box. */
async function controls(scope: Locator) {
  return scope.evaluate((root) =>
    ([...root.querySelectorAll('button, a')] as HTMLElement[]).map((el) => {
      const box = el.getBoundingClientRect();
      return {
        name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim(),
        w: Math.round(box.width),
        h: Math.round(box.height),
      };
    }),
  );
}

/** How far `el` runs past any edge of the viewport, in px. */
async function overhang(page: Page, el: Locator): Promise<number> {
  const box = (await el.boundingBox())!;
  const vp = page.viewportSize()!;
  return Math.max(0, -box.x, -box.y, box.x + box.width - vp.width, box.y + box.height - vp.height);
}

for (const [label, viewport] of [
  ['a portrait phone', { width: 360, height: 780 }],
  ['a small phone', { width: 320, height: 568 }],
  ['a landscape phone', { width: 844, height: 390 }],
] as const) {
  test.describe(`support on ${label}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test('the export panel fits the screen and is easy to tap', async ({ page }) => {
      await page.goto('/app?support=preview');
      await editorReady(page);
      const panel = page.getByRole('complementary', { name: 'Support OpenShaper' });
      await expect(panel).toBeInViewport({ ratio: 1 });
      await expect(panel.getByRole('progressbar')).toBeVisible();
      expect(await overhang(page, panel)).toBe(0);

      const small = (await controls(panel)).filter((c) => Math.min(c.w, c.h) < FLOOR);
      expect(small, 'under the touch floor').toEqual([]);

      await panel.getByRole('button', { name: 'Not now' }).tap();
      await expect(panel).toHaveCount(0);
    });

    test('the monthly bar fits the About page', async ({ page }) => {
      await page.goto('/about?support=preview');
      const bar = page.getByRole('progressbar', { name: 'Monthly costs covered' });
      await bar.scrollIntoViewIfNeeded();
      await expect(bar).toBeVisible();
      // The About page's sections rise into place on load; measure once they land.
      await page.waitForTimeout(900);
      expect(await overhang(page, bar)).toBe(0);
    });
  });
}
