// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The new engine replaces the old one; it is not a layer over it (owner, 2026-12-20). So nothing in
 * `src/clean/` may reach the previous engine's geometry (its loft, blend, rail limiter, trims, solids or
 * meshes), directly or through anything it imports. What it may read is what a shaper typed: the
 * outline, the rocker and deck curves, the stations and the rail settings.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CLEAN = dirname(fileURLToPath(import.meta.url));
const SRC = dirname(CLEAN);
const nameOf = (file: string): string => relative(SRC, file).split(sep).join('/');

/** A source file's code: block comments and line comments removed. */
const codeOf = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

interface Import {
  readonly from: string;
  readonly typeOnly: boolean;
}

const importsOf = (code: string): Import[] =>
  [
    ...code.matchAll(/\b(?:import|export)\s+(type\s+)?(?:[^'";]*?\sfrom\s+)?'([^']+)'/g),
    ...code.matchAll(/\bimport\s*\((\s*)'([^']+)'/g),
  ].map((m) => ({ from: m[2]!, typeOnly: (m[1] ?? '').trim() === 'type' }));

const files = readdirSync(CLEAN)
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  .map((f) => join(CLEAN, f));

/**
 * The files outside `src/clean/` that run as part of the new engine, each with what it reads. A new one is
 * a decision: add it here, with its reason.
 */
const AUTHORED: Readonly<Record<string, string>> = {
  'chain.ts': 'evaluates a typed curve',
  'core/fin-boxes.ts': "a fin box's figures as lines and arcs, which its pocket is cut to",
  'defaults.ts': 'the default build settings params.ts reads, no geometry',
  'frame.ts': "a curve point's tangent frame, for the outline",
  'params.ts': 'named parameters, no geometry',
  'trim/along.ts': "the stations' own interpolation along the board",
  'trim/keys.ts': "the rail keys' own interpolation along the board",
  'trim/loop.ts': 'the outline as one closed loop, its corner radii applied',
  'trim/outline.ts': "the outline's half width and its loop's definition",
};

/** The names of the previous engine's functions. */
const PREVIOUS = [
  'kernelOf',
  'todayAlong',
  'stationDrops',
  'isoOf',
  'railLaws',
  'lawsFromKeys',
  'railPlace',
  'railStrips',
  'loftPanels',
  'buildLoft',
  'buildRails',
  'meshRails',
  'buildBoard',
  'meshBoard',
  'createEvaluator',
  'halfLayout',
  'siteData',
  'evenTaus',
];

describe('the new engine reads nothing of the previous one', () => {
  it('runs only its own files, geom and the authored curves, through every import', () => {
    const seen = new Set(files);
    const queue = [...files];
    const packages = new Set<string>();
    while (queue.length > 0) {
      const file = queue.pop()!;
      for (const i of importsOf(codeOf(readFileSync(file, 'utf8')))) {
        if (i.typeOnly) continue;
        if (!i.from.startsWith('.')) {
          packages.add(i.from);
          continue;
        }
        const at = resolve(dirname(file), `${i.from}.ts`);
        expect(existsSync(at), `${nameOf(file)} imports ${i.from}`).toBe(true);
        if (!seen.has(at)) {
          seen.add(at);
          queue.push(at);
        }
      }
    }
    expect([...packages]).toEqual(['@openshaper/geom']);
    const outside = [...seen].map(nameOf).filter((f) => !f.startsWith('clean/'));
    expect(outside.sort()).toEqual(Object.keys(AUTHORED).sort());
  });

  it("names none of the previous engine's functions", () => {
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const code = codeOf(readFileSync(file, 'utf8'));
      for (const name of PREVIOUS)
        expect(code, `${nameOf(file)}: ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  it('can fail: every import form is seen', () => {
    const found = importsOf(
      "import { a } from './a';\nimport type { B } from './b';\nexport * from './c';\nimport './d';\nconst e = import('./e');\nimport {\n  f,\n} from './f';",
    );
    expect(found.map((i) => i.from).sort()).toEqual(['./a', './b', './c', './d', './e', './f']);
    expect(found.filter((i) => i.typeOnly).map((i) => i.from)).toEqual(['./b']);
  });
});
