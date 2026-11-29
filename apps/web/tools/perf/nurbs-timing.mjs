// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Timings of the NURBS engine on the section model, in Chromium, against the production build
 * (docs/design/m1-model.md §3, docs/design/m2-editor.md §6 step 1). The classic editor is saved before
 * each page loads (classic-editor.mjs), so `?engine=nurbs` and the Settings switch turn on the sections
 * engine, as they did before the rails engine was the default.
 *
 * Three measurements:
 *
 *  1. **Open**: for each sample file, open the app with `?engine=nurbs`, show the 3D
 *     view, load the file, and time until the NURBS surface of that file is on screen,
 *     and until the NURBS board is editable (the badge says "editing": the file was
 *     converted into the section store). Also the worker's own build / mesh times. The `.board`
 *     files in the list are saved NURBS documents (step 5): they open with no conversion.
 *  2. **Engine switch**: with the engine off and the 3D view open, turn "NURBS engine"
 *     on in Settings and time until the NURBS hull is on screen and the
 *     board is editable. This includes fetching the lazy layer chunk and starting the worker.
 *  3. **Drag**: with the engine on and the quad view (2D outline + 3D) open, so the
 *     panes edit the section store, drag the shortboard's wide outline knot (the edit that
 *     touches the most: every station's width) and then a rocker knot and a deck knot,
 *     and record every NURBS update that arrives: request to answer on the main
 *     thread (clone of the document, build, mesh, transfer), and the worker's share. No
 *     converter runs in the loop. Targets (m2-editor.md step 1): median <= 35 ms, p95 <= 50 ms.
 *     Then (step 2) a station's apex in the cross-section pane: the section drag refits one
 *     section. Targets: worker p95 <= 15 ms, round trip p95 <= 50 ms.
 *
 *  4. **Feature** (step 4): add a double concave in the Bottom features section and change its
 *     depth with the slider. Two series: single changes 100 ms apart, timed in the page from the
 *     input event to the badge's next update (the change reaching the 3D view, target median < 50 ms),
 *     and a 60-event burst at 16 ms like a drag, with the worker's build and mesh shares (a feature
 *     edit refits no section, so the build is the warm one).
 *
 * Usage (after `pnpm build`):
 *   node tools/perf/nurbs-timing.mjs [--json out.json] [--only substring] [--throttle 4]
 *        [--skip open|switch|drag|feature]
 * Serves dist/ itself via tools/serve-dist.mjs on port 4179.
 */
import { spawn } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { pinClassicEditor } from './classic-editor.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../../../..');
const PORT = 4179;
const BASE = `http://localhost:${PORT}`;
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const JSON_OUT = arg('--json');
const ONLY = arg('--only');
const THROTTLE = Number(arg('--throttle') ?? 1) || 1;
const SKIP = new Set((arg('--skip') ?? '').split(',').filter(Boolean));
const DRAG_MOVES = 60;

const fixtures = join(REPO, 'packages/io/src/__fixtures__');
const FILES = [
  'docs/specs/golden/shortboard.brd',
  'docs/specs/golden/funboard.brd',
  'docs/specs/golden/longboard.brd',
  'packages/io/src/__fixtures__/self-authored-shortboard.brd',
  // a saved NURBS document (step 5): opened as it is, with no conversion
  'apps/web/src/templates/shortboard.board',
  'apps/web/src/templates/swallow-shortboard.board',
  ...readdirSync(fixtures)
    .filter((f) => f.endsWith('.s3dx'))
    .sort()
    .map((f) => `packages/io/src/__fixtures__/${f}`),
].filter((f) => !ONLY || f.includes(ONLY));

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};
const pct = (a, p) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN;
};
const r1 = (v) => Math.round(v * 10) / 10;

/** Records every NURBS update the badge announces (its `data-update` counter changes). */
const recorder = () => {
  window.__updates = [];
  const attach = () => {
    const badge = document.querySelector('[data-testid=nurbs-badge]');
    if (!badge) return false;
    const read = () => {
      const g = (n) => badge.getAttribute(n);
      if (g('data-update') === null) return;
      window.__updates.push({
        t: performance.now(),
        seq: Number(g('data-update')),
        phase: g('data-phase'),
        showing: g('data-showing'),
        roundTrip: Number(g('data-round-trip-ms')),
        worker: Number(g('data-worker-ms')),
        convert: Number(g('data-convert-ms')),
        build: Number(g('data-build-ms')),
        mesh: Number(g('data-mesh-ms')),
        curvature: Number(g('data-curvature-ms')),
        reused: g('data-ladders-reused') === 'true',
        vertices: Number(g('data-vertices')),
      });
    };
    new MutationObserver(read).observe(badge, { attributes: true });
    read();
    return true;
  };
  const poll = setInterval(() => attach() && clearInterval(poll), 20);
};

const newPage = async (browser) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
  });
  await pinClassicEditor(context);
  await context.addInitScript(recorder);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (THROTTLE > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  }
  return { context, page, errors };
};

const waitSurface = (page, afterSeq, timeout = 60_000) =>
  page.waitForFunction(
    (seq) => {
      const b = document.querySelector('[data-testid=nurbs-badge]');
      if (!b) return false;
      const phase = b.getAttribute('data-phase');
      if (phase === 'failed') return true;
      return (
        phase === 'ready' &&
        b.getAttribute('data-showing') === 'nurbs' &&
        Number(b.getAttribute('data-update')) > seq
      );
    },
    afterSeq,
    { timeout, polling: 10 },
  );

/** The board on screen is the section store's document: the editors edit NURBS curves. */
const waitEditable = (page, timeout = 60_000) =>
  page.waitForFunction(
    () => {
      const b = document.querySelector('[data-testid=nurbs-badge]');
      return (
        !!b &&
        b.getAttribute('data-phase') === 'ready' &&
        b.getAttribute('data-source') === 'doc' &&
        b.textContent.includes('editing')
      );
    },
    undefined,
    { timeout, polling: 10 },
  );

/** The badge's data attributes as the browser shows them now. */
const readBadge = (page) =>
  page.evaluate(() => {
    const b = document.querySelector('[data-testid=nurbs-badge]');
    if (!b) return null;
    const g = (n) => b.getAttribute(n);
    return {
      seq: Number(g('data-update') ?? 0),
      phase: g('data-phase'),
      showing: g('data-showing'),
      roundTrip: Number(g('data-round-trip-ms')),
      worker: Number(g('data-worker-ms')),
      convert: Number(g('data-convert-ms')),
      build: Number(g('data-build-ms')),
      mesh: Number(g('data-mesh-ms')),
      curvature: Number(g('data-curvature-ms')),
      vertices: Number(g('data-vertices')),
    };
  });

async function measureOpen(browser) {
  const rows = [];
  for (const file of FILES) {
    const { context, page, errors } = await newPage(browser);
    await page.goto(`${BASE}/app?engine=nurbs`);
    await page.locator('canvas').first().waitFor();
    await page.getByRole('button', { name: /^3D$/ }).first().click();
    await waitSurface(page, 0);
    const seq = (await readBadge(page)).seq;
    const t0 = Date.now();
    await page.locator('input[type=file]').first().setInputFiles(join(REPO, file));
    // Some files import with warnings (a degenerate section): accept them while waiting.
    const anyway = page
      .getByRole('button', { name: 'Import anyway' })
      .click({ timeout: 20_000 })
      .catch(() => {});
    await Promise.race([waitSurface(page, seq), anyway.then(() => waitSurface(page, seq))]);
    const wallMs = Date.now() - t0;
    const u = await readBadge(page);
    const phase = u.phase;
    // Then until the file is converted into the section store and the editors edit it.
    let editableMs = null;
    if (phase === 'ready') {
      try {
        await waitEditable(page, 20_000);
        editableMs = Date.now() - t0;
      } catch {
        editableMs = null; // the board is refused by the NURBS model: the classic editors stay
      }
    }
    let reason = null;
    if (phase === 'failed') {
      await page.getByRole('button', { name: 'NURBS conversion details' }).click();
      reason = (await page.getByTestId('nurbs-info').innerText())
        .split('\n')
        .slice(0, 3)
        .join(' | ');
    }
    const row = {
      file: file.split('/').pop(),
      phase,
      wallMs,
      editableMs,
      worker:
        u && phase === 'ready'
          ? { convert: u.convert, build: u.build, mesh: u.mesh, total: u.worker }
          : null,
      vertices: phase === 'ready' ? u.vertices : 0,
      reason,
      errors,
    };
    rows.push(row);
    console.log(JSON.stringify(row));
    await context.close();
  }
  return rows;
}

async function measureSwitch(browser) {
  const out = [];
  for (let run = 0; run < 3; run++) {
    const { context, page, errors } = await newPage(browser);
    await page.goto(`${BASE}/app`);
    await page.locator('canvas').first().waitFor();
    await page.getByRole('button', { name: /^3D$/ }).first().click();
    await page.waitForLoadState('networkidle');
    await page.getByRole('menubar').getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Settings…' }).click();
    await page.getByLabel('NURBS engine').check();
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Apply' }).click();
    await waitSurface(page, 0);
    const ms = Date.now() - t0;
    await waitEditable(page);
    const editableMs = Date.now() - t0;
    const u = await readBadge(page);
    const row = {
      run,
      applyToHullMs: ms,
      applyToEditableMs: editableMs,
      worker: u.worker,
      vertices: u.vertices,
      errors,
    };
    out.push(row);
    console.log(JSON.stringify(row));
    await context.close();
  }
  return out;
}

const LENGTH = 187.96; // the shortboard, cm
const positionEditorShown = (page) =>
  page
    .getByLabel(/ position editor$/)
    .first()
    .isVisible()
    .catch(() => false);

/** A click at `p` that selects a control point (the pane's position editor appears). */
async function clickSelects(page, p) {
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.up();
  return positionEditorShown(page);
}

const paneRect = (page, index) =>
  page.evaluate((i) => {
    // Quad order: outline, cross-section, rocker, 3D.
    const r = document.querySelectorAll('canvas')[i].getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, index);

/** The shortboard's wide outline point, in the quad view's outline pane. */
async function findOutlineKnot(page) {
  const view = await paneRect(page, 0);
  const s = (view.w - 48) / LENGTH;
  const cands = [
    { x: view.x + 24 + 90.13362308681752 * s, y: view.y + view.h / 2 - 23.49499750470692 * s },
    { x: view.x + 24 + 90.13362308681752 * s, y: view.y + view.h / 2 + 23.49499750470692 * s },
  ];
  for (const c of cands) if (await clickSelects(page, c)) return c;
  return null;
}

/**
 * A rocker or deck point at x = 93.899 cm in the rocker pane: scan the pane's column from the
 * top (the deck is the upper curve) or from the bottom (the rocker).
 */
async function findProfileKnot(page, fromTop) {
  const view = await paneRect(page, 2);
  const s = (view.w - 48) / LENGTH;
  const x = view.x + 24 + 93.899 * s;
  await page.keyboard.press('Escape'); // no point selected: its handles would be in the way
  const ys = [];
  for (let y = 8; y < view.h - 8; y += 3) ys.push(view.y + y);
  if (!fromTop) ys.reverse();
  for (const y of ys) if (await clickSelects(page, { x, y })) return { x, y };
  return null;
}

/**
 * The apex of the selected station in the quad view's cross-section pane (pane 1): the section's
 * rightmost point, a margin in from the pane's right edge. The inspector names it, so click along
 * the edge with nothing selected until it says "Apex".
 */
async function findSectionApex(page) {
  const view = await paneRect(page, 1);
  const apex = page.getByLabel('Apex position editor').first();
  for (let x = view.x + view.w - 8; x > view.x + view.w - 48; x -= 4) {
    for (let y = view.y + 8; y < view.y + view.h - 8; y += 4) {
      await page.keyboard.press('Escape');
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.up();
      if (await apex.isVisible().catch(() => false)) return { x, y };
    }
  }
  return null;
}

/** Drag from `start` for DRAG_MOVES pointer moves and collect the NURBS updates that arrive. */
async function dragAndRecord(page, start, step) {
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.evaluate(() => (window.__updates.length = 0));
  const t0 = await page.evaluate(() => performance.now());
  for (let i = 1; i <= DRAG_MOVES; i++) {
    await page.mouse.move(start.x + i * step.x, start.y + i * step.y);
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
  }
  const tEnd = await page.evaluate(() => performance.now());
  await page.mouse.up();
  await page.waitForTimeout(800);
  const ups = await page.evaluate(() => window.__updates.slice());
  const during = ups.filter((u) => u.t >= t0 && u.t <= tEnd);
  const settled = ups.filter((u) => u.t > tEnd);
  const stat = (key) => ({
    median: r1(median(during.map((u) => u[key]))),
    p95: r1(
      pct(
        during.map((u) => u[key]),
        0.95,
      ),
    ),
    max: r1(Math.max(...during.map((u) => u[key]))),
  });
  return {
    moves: DRAG_MOVES,
    updatesDuringDrag: during.length,
    updatesPerSecond: r1(during.length / ((tEnd - t0) / 1000)),
    laddersReused: during.filter((u) => u.reused).length,
    vertices: during.at(-1)?.vertices,
    roundTripMs: stat('roundTrip'),
    workerMs: stat('worker'),
    convertMs: stat('convert'),
    buildMs: stat('build'),
    meshMs: stat('mesh'),
    settle: settled.length
      ? {
          updates: settled.length,
          lastWorkerMs: settled.at(-1).worker,
          lastCurvatureMs: settled.at(-1).curvature,
          lastRoundTripMs: settled.at(-1).roundTrip,
          laddersReused: settled.at(-1).reused,
        }
      : null,
    series: process.env.NURBS_SERIES
      ? during.map((u) => [u.convert, u.build, u.mesh, u.worker, u.roundTrip])
      : undefined,
  };
}

/**
 * Drag the shortboard's outline, deck and rocker points with the engine on, so the panes edit the
 * section store and the viewer sends documents (no converter in the loop).
 */
async function measureDrag(browser) {
  const { context, page, errors } = await newPage(browser);
  await page.goto(`${BASE}/app?engine=nurbs`);
  await page.locator('canvas').first().waitFor();
  await page.keyboard.press('1'); // quad: outline, section, rocker and 3D
  await waitSurface(page, 0);
  await waitEditable(page);
  await page.waitForTimeout(500);
  const res = { errors };
  const drags = [
    ['outline', () => findOutlineKnot(page), { x: 0.5, y: -0.3 }],
    ['deck', () => findProfileKnot(page, true), { x: 0, y: -0.25 }],
    ['rocker', () => findProfileKnot(page, false), { x: 0, y: 0.25 }],
    [
      'section',
      async () => {
        // a station towards the middle of the board (the earlier drags may have moved the selection)
        const next = page.getByRole('button', { name: 'Next cross-section' });
        for (let i = 0; i < 2 && (await next.isEnabled()); i++) await next.click();
        return findSectionApex(page);
      },
      { x: 0, y: -0.4 },
    ],
  ];
  for (const [name, find, step] of drags) {
    const start = await find();
    if (!start) {
      res[name] = { error: `could not select the ${name} knot` };
      continue;
    }
    res[name] = await dragAndRecord(page, start, step);
    res[name].source = await page.getByTestId('nurbs-badge').getAttribute('data-source');
    console.log(JSON.stringify({ [name]: res[name] }));
  }
  await context.close();
  return res;
}

/** Sets the Depth slider's value the way a pointer drag does (an input event), marking the time first. */
const setDepth = (page, fraction) =>
  page.evaluate((f) => {
    const el = document.querySelector('input[type=range][aria-label="Depth slider"]');
    const min = Number(el.min);
    const max = Number(el.max);
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    window.__mark = performance.now();
    set.call(el, String(min + (max - min) * f));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, fraction);

/** The slider's pointer going down or up: a drag is one grouped edit (the viewer then reuses its ladders). */
const sliderPointer = (page, type) =>
  page.evaluate((t) => {
    const el = document.querySelector('input[type=range][aria-label="Depth slider"]');
    el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1 }));
  }, type);

/**
 * Add a double concave to the shortboard and change its depth: single changes (page-timed end to end)
 * and a burst like a slider drag.
 */
async function measureFeature(browser) {
  const { context, page, errors } = await newPage(browser);
  await page.goto(`${BASE}/app?engine=nurbs`);
  await page.locator('canvas').first().waitFor();
  await page.keyboard.press('1');
  await waitSurface(page, 0);
  await waitEditable(page);
  await page.waitForTimeout(500);
  await page.getByRole('tab', { name: 'Shape' }).click();
  const header = page.getByRole('button', { name: 'Bottom features', exact: true });
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
  const before = (await readBadge(page)).seq;
  await page.getByRole('button', { name: 'Double concave', exact: true }).click();
  await waitSurface(page, before);
  await page.waitForTimeout(500);
  const res = { errors };

  const summary = (steps) => {
    const lat = steps.map((u) => u.latency);
    const st = (key) => ({
      median: r1(median(steps.map((u) => u[key]))),
      p95: r1(
        pct(
          steps.map((u) => u[key]),
          0.95,
        ),
      ),
    });
    return {
      changes: steps.length,
      endToEndMs: { median: r1(median(lat)), p95: r1(pct(lat, 0.95)), max: r1(Math.max(...lat)) },
      roundTripMs: st('roundTrip'),
      workerMs: st('worker'),
      buildMs: st('build'),
      meshMs: st('mesh'),
      laddersReused: steps.filter((u) => u.reused).length,
    };
  };
  // single changes, 100 ms apart: from the input event to the update the 3D view receives
  const changes = async (grouped) => {
    const steps = [];
    if (grouped) await sliderPointer(page, 'pointerdown');
    for (let i = 0; i < 30; i++) {
      const seq = (await readBadge(page)).seq;
      await setDepth(page, i % 2 ? 0.3 : 0.8);
      await page.waitForFunction((n) => window.__updates.some((u) => u.seq > n), seq, {
        timeout: 10_000,
      });
      steps.push(
        await page.evaluate((n) => {
          const up = window.__updates.find((q) => q.seq > n);
          return { latency: up.t - window.__mark, ...up };
        }, seq),
      );
      await page.waitForTimeout(100);
    }
    if (grouped) await sliderPointer(page, 'pointerup');
    return steps;
  };
  // a typed value or a lone change: not inside a drag, so the mesh derives its ladders afresh
  res.single = summary(await changes(false));
  console.log(JSON.stringify({ featureSingle: res.single }));
  // changes inside a slider drag (pointer down): the viewer reuses its ladders
  res.slider = summary(await changes(true));
  console.log(JSON.stringify({ featureSlider: res.slider }));
  await page.waitForTimeout(500);

  // a burst like a drag: 60 input events a frame apart
  await page.evaluate(() => (window.__updates.length = 0));
  await sliderPointer(page, 'pointerdown');
  const t0 = await page.evaluate(() => performance.now());
  for (let i = 1; i <= DRAG_MOVES; i++) {
    await setDepth(page, 0.2 + (0.6 * i) / DRAG_MOVES);
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
  }
  const tEnd = await page.evaluate(() => performance.now());
  await sliderPointer(page, 'pointerup');
  await page.waitForTimeout(800);
  const during = (await page.evaluate(() => window.__updates.slice())).filter(
    (u) => u.t >= t0 && u.t <= tEnd,
  );
  const stat = (key) => ({
    median: r1(median(during.map((u) => u[key]))),
    p95: r1(
      pct(
        during.map((u) => u[key]),
        0.95,
      ),
    ),
  });
  res.burst = {
    moves: DRAG_MOVES,
    updatesDuringDrag: during.length,
    laddersReused: during.filter((u) => u.reused).length,
    roundTripMs: stat('roundTrip'),
    workerMs: stat('worker'),
    buildMs: stat('build'),
    meshMs: stat('mesh'),
  };
  console.log(JSON.stringify({ featureBurst: res.burst }));
  await context.close();
  return res;
}

const server = spawn(process.execPath, [join(HERE, '..', 'serve-dist.mjs'), String(PORT)], {
  stdio: 'ignore',
});
const result = {};
try {
  await new Promise((r) => setTimeout(r, 1000));
  const browser = await chromium.launch({
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  });
  try {
    if (!SKIP.has('open')) result.open = await measureOpen(browser);
    if (!SKIP.has('switch')) result.switch = await measureSwitch(browser);
    if (!SKIP.has('drag')) result.drag = await measureDrag(browser);
    if (!SKIP.has('feature')) result.feature = await measureFeature(browser);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(result, null, 2));
