// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * How long a step of a drag takes on the engine of the stored curves (docs/design/core-design.md, 3.4), in
 * Chromium: the gallery's five boards with a hard tail, six things dragged on each, a move a frame.
 *
 *   node tools/perf/curves-drag.mjs [--slow 4] [--moves 60] [--boards shortboard,longboard] [--channels | --sides]
 *     [--json out.json]
 *
 * `--channels`: with four wedges that run off the tail, whose depth is dragged too (docs/design/core-channels.md, 11).
 * `--sides`: with a right side 4% wider and a rail of its own, so that each step works out two sides (core-two-sides.md).
 * It bundles the page in curves-drag/ by itself, so it needs no build. `--slow` slows the page's thread through
 * the browser, which does not reach a worker: the engine then runs on the page's thread, and the copying to and
 * from a worker is left out. The time a graphics card takes to draw is not in the numbers.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { build, createServer, preview } from 'vite';

const HERE = dirname(fileURLToPath(import.meta.url));
const STUDY = resolve(HERE, '../../../../packages/board2/src/study/test-support');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? fallback : process.argv[i + 1];
};
const SLOW = Number(arg('--slow', '1'));
const MOVES = Number(arg('--moves', '60'));
const BOARDS = arg('--boards', 'shortboard,funboard,longboard,swallow-shortboard,fish').split(',');
const JSON_OUT = arg('--json', null);
const CHANNELS = process.argv.includes('--channels');
const SIDES = process.argv.includes('--sides');

const WEDGES = {
  ...{ kind: 'channels', each: 2, profile: 'wedge', wall: 0.2, land: 0.25 },
  ...{ front: [0.05, 0.6], back: [0.05, 0.5], places: [0, 0, 0.2, 0.35] },
  depth: [
    [0, 0.5],
    [1, 0.5],
  ],
};

/** The right side of a board whose two sides differ. */
const rightOf = ({ outline, rail }) => ({
  outline: { ...outline, points: outline.points.map((p) => ({ ...p, out: 1.04 * p.out })) },
  rail: { ...rail, hardness: rail.hardness.map(([at, v]) => [at, 0.9 * v]) },
});

/** The gallery's boards as stored curves, without concaves and with a hard tail. */
async function storedBoards() {
  const server = await createServer({
    configFile: false,
    root: HERE,
    logLevel: 'error',
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { curvesFrom } = await server.ssrLoadModule(join(STUDY, 'curves-convert.ts'));
    const { studyBoard } = await server.ssrLoadModule(join(STUDY, 'boards.ts'));
    return Object.fromEntries(
      BOARDS.map((name) => {
        const b = studyBoard(name);
        const plus = b.rails.plus.map((k) => ({
          ...k,
          rail: { ...k.rail, deckEdge: 0, bottomEdge: 0 },
        }));
        const c = curvesFrom({ ...b, features: [], rails: { plus } });
        const places = [0, 0, 30 / c.length, 45 / c.length];
        const edges = [{ seam: 'bottom', hard: 1, places }];
        const more = {
          ...(CHANNELS && { contours: [WEDGES] }),
          ...(SIDES && { right: rightOf(c) }),
        };
        return [name, { ...c, edges, ...more }];
      }),
    );
  } finally {
    await server.close();
  }
}

const at = (values, share) => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(share * s.length))] ?? NaN;
};
const row = (shown) => {
  const age = shown.map((q) => q.age);
  return {
    steps: shown.length,
    'solve, half': at(
      shown.map((q) => q.solve),
      0.5,
    ).toFixed(1),
    'mesh, half': at(
      shown.map((q) => q.mesh),
      0.5,
    ).toFixed(1),
    half: at(age, 0.5).toFixed(1),
    '95%': at(age, 0.95).toFixed(1),
    '99%': at(age, 0.99).toFixed(1),
    worst: at(age, 1).toFixed(1),
  };
};

const out = mkdtempSync(join(tmpdir(), 'curves-drag-'));
let served;
let browser;
try {
  const [boards] = await Promise.all([
    storedBoards(),
    build({
      configFile: false,
      root: join(HERE, 'curves-drag'),
      logLevel: 'error',
      build: { outDir: out, emptyOutDir: true, target: 'esnext' },
      worker: { format: 'es' },
    }),
  ]);
  served = await preview({
    configFile: false,
    root: join(HERE, 'curves-drag'),
    logLevel: 'error',
    build: { outDir: out },
    preview: { port: 0 },
  });
  browser = await chromium.launch(
    process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  );
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e));
  await page.goto(served.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.curvesDrag !== undefined);
  const where = SLOW > 1 ? 'page' : 'worker';
  // the same work every frame: what it varies by is the machine's doing
  const spins = async () => {
    const [, ...ms] = await page.evaluate((on) => window.curvesDrag.spin(121, on), where);
    return [0.5, 0.95, 0.99, 1].map((share) => at(ms, share).toFixed(1));
  };
  const even = await spins();
  let slowed;
  if (SLOW > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
    slowed = await spins();
  }
  const say = (q) => `half ${q[0]}, 95% ${q[1]}, 99% ${q[2]}, worst ${q[3]} ms`;
  console.log(`A fixed piece of work once a frame on the ${where}: ${say(even)}`);
  if (slowed) console.log(`The same, slowed ${SLOW} times: ${say(slowed)}`);
  const all = await page.evaluate(() => window.curvesDrag.edits);
  const edits = all.filter((e) => CHANNELS || e !== 'the depth of the channels');
  const results = [];
  for (const [name, board] of Object.entries(boards))
    for (const edit of edits) {
      const r = await page.evaluate((d) => window.curvesDrag.drag(d), {
        board,
        edit,
        moves: MOVES,
        where,
      });
      results.push({ name, edit, ...r });
      for (const why of new Set(r.refused)) console.log(`${name}, ${edit}: refused. ${why}`);
    }
  const [cold, ...warm] = results;
  console.log(
    `\nFrom a move of the pointer to its triangles on the page, ms (engine on the ${where}):`,
  );
  console.table({
    'the first drag': row(cold.shown),
    ...Object.fromEntries(
      edits.map((e) => [e, row(warm.filter((r) => r.edit === e).flatMap((r) => r.shown))]),
    ),
    ...Object.fromEntries(
      BOARDS.map((b) => [b, row(warm.filter((r) => r.name === b).flatMap((r) => r.shown))]),
    ),
    'all but the first': row(warm.flatMap((r) => r.shown)),
  });
  const lasted = warm.reduce((n, r) => n + r.lasted, 0);
  const drawn = warm.reduce((n, r) => n + r.shown.length, 0);
  const settled = warm.map((r) => r.settled);
  console.log(
    `${((1000 * drawn) / lasted).toFixed(0)} boards a second; let go, the finished board is there after ` +
      `${at(settled, 0.5).toFixed(0)} ms, at most ${at(settled, 1).toFixed(0)}; ` +
      `${Math.min(...results.map((r) => r.triangles))} to ${Math.max(...results.map((r) => r.triangles))} triangles in a drag`,
  );
  if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ slow: SLOW, even, slowed, results }));
} finally {
  await browser?.close();
  await served?.close();
  rmSync(out, { recursive: true, force: true });
}
