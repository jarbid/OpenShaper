import { readFileSync } from 'node:fs';
import { expect, test, type ConsoleMessage, type Page } from '@playwright/test';
import { seedClassicEditor } from './helpers';

/**
 * Collect console errors + uncaught page errors for the lifetime of a test so we
 * can assert that view/mode switching never throws. WebGL "context" warnings from
 * headless Chrome are filtered out — they are environmental, not app bugs.
 */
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

test.describe('OpenShaper marketing', () => {
  test('landing renders and links into the app', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: /Design surfboards/i })).toBeVisible();
    // Primary CTA points at the editor route.
    await expect(page.getByRole('link', { name: 'Open the app' })).toHaveAttribute('href', '/app');
  });

  // Most phone visitors who land on `/` leave from the first screen without scrolling.
  // The main button used to sit below that screen, under the consent bar that slides in
  // after two seconds. 600px tall is roughly what an in-app browser (Instagram, Reddit,
  // Facebook) leaves for the page on a small phone.
  test('on a phone, the main button is on the first screen and clear of the consent bar', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 600 });
    await page.goto('/');
    const bar = page.getByRole('region', { name: 'Analytics consent' });
    const cta = page
      .getByRole('main')
      .getByRole('link', { name: 'Start designing for free' })
      .first();
    await expect(bar).toBeInViewport({ ratio: 1 });
    await expect(cta).toBeInViewport({ ratio: 1 });
    const ctaBox = (await cta.boundingBox())!;
    const barBox = (await bar.boundingBox())!;
    expect(ctaBox.y + ctaBox.height).toBeLessThanOrEqual(barBox.y);
  });

  test('content pages load with their own headings', async ({ page }) => {
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/building things/i);

    await page.goto('/surfboard-design-guide');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Surfboard design/i);

    await page.goto('/surfboard-construction-methods');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/built/i);
  });
});

test.describe('OpenShaper editor', () => {
  test('loads the default board and shows live specs', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/app');

    // The sample board loads on mount; the specs beside it should show real values, not say they are on their way.
    const specs = page.getByRole('region', { name: 'Specs', exact: true });
    await expect(specs.getByTestId('specs-volume')).toHaveText(/^[1-9]\d*\.\dL$/, {
      timeout: 20_000,
    });
    await expect(specs.getByRole('button', { name: 'Copy dimensions' })).toHaveText(
      /^[\d.]+ mm × [\d.]+ mm × [\d.]+ mm$/,
    );
    await expect(page.getByText(/^(Working out the specs|Opening the board)…$/)).toHaveCount(0);

    expect(errors).toEqual([]);
  });
});

// The view tabs, the 3D toolbar and the panes are the classic editor's; the default editor is the
// workspace (workspace.spec.ts).
test.describe('OpenShaper classic editor', () => {
  test.beforeEach(async ({ page }) => {
    await seedClassicEditor(page);
  });

  test('switches through all five views via tab buttons and number keys', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/app');

    for (const name of ['Quad', 'Outline', 'Rocker', 'Cross-section', '3D']) {
      await page.getByRole('button', { name, exact: true }).click();
    }
    // Keyboard shortcuts 1–5 map to the same views.
    for (const key of ['1', '2', '3', '4', '5']) {
      await page.keyboard.press(key);
    }
    expect(errors).toEqual([]);
  });

  test('switches all four 3D render modes without errors', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/app');
    await page.getByRole('button', { name: '3D', exact: true }).click();

    for (const mode of ['Shaded', '+Wire', 'Wire', 'Normals']) {
      await page.getByRole('button', { name: mode, exact: true }).click();
    }
    expect(errors).toEqual([]);
  });

  test('paints every surface-analysis mode, the exact ones with a legend', async ({ page }) => {
    const errors = trackErrors(page);
    // trackErrors lets WebGL noise through unreported; a shader that fails to
    // compile is not noise, and three.js reports it as a WebGLProgram error.
    const shaderErrors: string[] = [];
    page.on('console', (msg: ConsoleMessage) => {
      if (/WebGLProgram|Shader Error/.test(msg.text())) shaderErrors.push(msg.text());
    });
    await page.goto('/app');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    const analysis = page.getByTitle(/^Surface analysis/);

    for (const [value, label] of [
      ['mean-curvature', 'Mean curvature'],
      ['gaussian-curvature', 'Gaussian curvature'],
      ['rail-radius', 'Rail radius'],
    ]) {
      await analysis.selectOption(value!);
      // The fit runs in a worker: computing first, then the scale.
      const legend = page.getByRole('status', { name: `${label} legend` });
      await expect(legend).toContainText(/Full colour|or tighter/, { timeout: 30_000 });
      // Let the analysis surface draw at least once, so its shader compiles.
      await page.evaluate(
        () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
      );
    }
    for (const value of ['zebra', 'curvature', 'slope', 'none']) {
      await analysis.selectOption(value);
    }
    await expect(page.getByRole('status', { name: /legend$/ })).toHaveCount(0);
    expect(shaderErrors).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('paints the deviation from a ghost board once one is open', async ({ page }) => {
    const errors = trackErrors(page);
    const shaderErrors: string[] = [];
    page.on('console', (msg: ConsoleMessage) => {
      if (/WebGLProgram|Shader Error/.test(msg.text())) shaderErrors.push(msg.text());
    });
    await page.goto('/app');
    await page.getByRole('button', { name: '3D', exact: true }).click();
    const analysis = page.getByTitle(/^Surface analysis/);
    const deviation = analysis.locator('option[value="ghost-deviation"]');
    // Listed, but nothing to measure against yet.
    await expect(deviation).toBeDisabled();

    // Board ▸ Open ghost… is the third file picker (after the board and the trace).
    await page
      .locator('input[type="file"]')
      .nth(2)
      .setInputFiles({
        name: 'ghost.brd',
        mimeType: 'text/plain',
        buffer: readFileSync(new URL('../src/sample-board.brd', import.meta.url)),
      });
    await expect(deviation).toBeEnabled();
    await analysis.selectOption('ghost-deviation');

    // Measured in the worker: then the band and the range, in the display unit.
    const legend = page.getByRole('status', { name: 'Deviation from ghost legend' });
    await expect(legend).toContainText('On this board', { timeout: 30_000 });
    await expect(legend).toContainText('+5 mm');
    await page.getByRole('slider', { name: 'Deviation band' }).fill('1');
    await expect(legend).toContainText('+10 mm');
    // Let the deviation surface draw at least once, so its shader compiles.
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    expect(shaderErrors).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('switches display units from the toolbar', async ({ page }) => {
    await page.goto('/app');
    const units = page.getByRole('combobox', { name: 'Display units' });
    // The Specs headline ("1879.6 mm × 469.9 mm × 59.6 mm") follows the selected unit.
    const headline = page.getByText(/ × .+ × /).first();
    await expect(headline).toContainText('mm');

    await units.selectOption('cm');
    await expect(headline).toContainText('cm');
    await expect(headline).not.toContainText('mm');

    await units.selectOption('in');
    await expect(headline).not.toContainText('cm');
    await expect(headline).not.toContainText('mm');
  });

  test('drag on the outline canvas does not crash the app', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/app');
    await page.getByRole('button', { name: 'Outline', exact: true }).click();

    const canvas = page.locator('canvas').first();
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      // Drag across the middle of the editor; whether or not it grabs a control
      // point, the interaction path must not throw.
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2 + 10, { steps: 5 });
      await page.mouse.up();
    }
    expect(errors).toEqual([]);
  });
});
