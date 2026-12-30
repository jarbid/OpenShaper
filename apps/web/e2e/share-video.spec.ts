import { expect, test, type Page } from '@playwright/test';
import { editorReady } from './helpers';

/**
 * Share video, in a real browser with a real H.264 encoder.
 *
 * A full 12 s reel is 360 frames — about a minute on the software GL a CI runner has — so
 * the file-format assertions run a 30-frame clip through the same `exportReel` the dialog
 * calls (the clip length is its only difference). The dialog itself is covered separately:
 * its preview, its name write-back and its gating.
 */

const shareVideoButton = (page: Page) => page.getByRole('button', { name: 'Share video' });

async function openDialog(page: Page): Promise<void> {
  await page.goto('/app');
  await editorReady(page);
  await expect(shareVideoButton(page)).toBeEnabled({ timeout: 60_000 });
  await shareVideoButton(page).click();
  await expect(page.getByRole('dialog', { name: 'Share video' })).toBeVisible();
}

/** Waits for the board in the preview. */
async function boardSeen(page: Page): Promise<void> {
  const preview = page.getByRole('img', { name: 'Video preview' });
  await expect
    .poll(
      () =>
        preview.evaluate((c: HTMLCanvasElement) => {
          // Light, board-coloured pixels in the board column — the navy background has none.
          const d = c
            .getContext('2d')!
            .getImageData(Math.round(c.width * 0.2), Math.round(c.height * 0.45), 40, 60).data;
          let bright = 0;
          for (let i = 0; i < d.length; i += 4) if (d[i]! > 120 && d[i + 1]! > 120) bright++;
          return bright;
        }),
      { timeout: 60_000 },
    )
    .toBeGreaterThan(50);
}

test('the dialog previews the board and writes the name back to Board Info', async ({ page }) => {
  await openDialog(page);
  const preview = page.getByRole('img', { name: 'Video preview' });
  await expect(preview).toBeVisible();

  await page.getByLabel('Board name').fill('E2E Twin');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog', { name: 'Share video' })).toBeHidden();

  // The name stayed on the board: the dialog, reopened, shows it.
  await shareVideoButton(page).click();
  await expect(page.getByLabel('Board name')).toHaveValue('E2E Twin');
});

test('fin setup and colour are offered, starting from the design', async ({ page }) => {
  await openDialog(page);
  const setup = page.getByLabel('Fin setup');
  await expect(setup.locator('option:checked')).toContainText('(your design)');
  await setup.selectOption('thruster');
  await expect(page.getByLabel('Fin colour')).toHaveValue(/^#[0-9a-f]{6}$/i);
});

test('exports a valid 1080x1920 H.264 MP4', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/app');
  await editorReady(page);

  const FRAMES = 30;
  const bytes = await page.evaluate(async (frames) => {
    const [{ exportReel }, { reelSpecRows }, { BOARD_TEMPLATES }, { parseBrd }] = await Promise.all(
      [
        import('/src/share-video/export-reel.ts'),
        import('/src/share-video/reel-content.ts'),
        import('/src/templates.ts'),
        import('/@id/@openshaper/io'),
      ],
    );
    const board = parseBrd(BOARD_TEMPLATES[0]!.brd).board;
    const rows = reelSpecRows(
      { length: 187.96, maxWidth: 46.99, thickness: 5.87, volume: 27_400 },
      board.fins.setup,
    );
    const blob = await exportReel({ board, name: 'E2E Clip', rows, frames });
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }, FRAMES);

  const buf = Buffer.from(bytes);
  // ISO base media: `ftyp` is the first box.
  expect(buf.subarray(4, 8).toString('latin1')).toBe('ftyp');
  expect(buf.indexOf('moov')).toBeGreaterThan(0);
  // Fast-start: the index precedes the media data, so it plays while it downloads.
  expect(buf.indexOf('moov')).toBeLessThan(buf.indexOf('mdat'));

  // `avc1` sample entry (inside `stsd`; `ftyp` also lists avc1 as a compatible brand):
  // width and height are 28 and 30 bytes after the box type.
  const avc1 = buf.indexOf('avc1', buf.indexOf('stsd'));
  expect(avc1).toBeGreaterThan(0);
  expect(buf.readUInt16BE(avc1 + 28)).toBe(1080);
  expect(buf.readUInt16BE(avc1 + 30)).toBe(1920);
  expect(buf.indexOf('avcC')).toBeGreaterThan(avc1);

  // `stsz`: version/flags, default size, then the sample count — one per frame.
  const stsz = buf.indexOf('stsz');
  expect(buf.readUInt32BE(stsz + 12)).toBe(FRAMES);

  // Silent on purpose: no audio track.
  expect(buf.indexOf('mp4a')).toBe(-1);
});

test('cancelling an export stops it and leaves the dialog usable', async ({ page }) => {
  test.setTimeout(120_000);
  await openDialog(page);
  await page.getByRole('button', { name: 'Export' }).click();
  const progress = page.getByRole('progressbar', { name: 'Export progress' });
  await expect(progress).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(progress).toBeHidden();
  await expect(page.getByRole('button', { name: 'Export' })).toBeEnabled();
});

test.describe('on a phone', () => {
  // The compact layout does not mount the live 3D view. The reel renderer once relied on
  // that view having registered R3F's JSX catalogue, so on a phone the preview stayed empty
  // and an export never started.
  test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });

  test('the preview shows the board and nothing throws', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openDialog(page);
    await boardSeen(page);
    expect(errors).toEqual([]);
  });

  test('the preview’s 3D scene is taken down in order, however late React gets to it', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // React works through its tasks by messages to itself: each of them comes late once the scene's picture is taken
    await page.addInitScript(() => {
      let late = false;
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (...args: unknown[]) {
        late ||= args[0] instanceof HTMLCanvasElement;
        return (draw as (...a: unknown[]) => void).apply(this, args);
      };
      const { set } = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage')!;
      Object.defineProperty(MessagePort.prototype, 'onmessage', {
        configurable: true,
        set(this: MessagePort, task: (e: MessageEvent) => void) {
          set!.call(this, (e: MessageEvent) =>
            late ? setTimeout(() => task.call(this, e), 150) : task.call(this, e),
          );
        },
      });
    });
    await openDialog(page);
    await boardSeen(page);
    await page.waitForTimeout(1500);
    expect(errors).toEqual([]);
  });
});
