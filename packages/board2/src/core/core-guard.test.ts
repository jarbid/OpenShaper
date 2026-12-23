// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The engine of the stored curves stands on its own (docs/design/core-design.md, 3): it reads a stored board and
 * nothing of the engines before it, not even how they read their own boards, and it fits nothing. What it shares
 * with the preview engine is the last step both have in common: faces, folds, seams and their limits.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CORE = dirname(fileURLToPath(import.meta.url));
const SRC = dirname(CORE);
const nameOf = (file: string): string => relative(SRC, file).split(sep).join('/');
const codeOf = (file: string): string =>
  readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

/** The files outside `src/core/` that run as part of it, each with what it is. A new one is a decision. */
const SHARED: Readonly<Record<string, string>> = {
  'clean/budget.ts': 'the limits, stated in one place',
  'clean/chain.ts': "the mirror of a surface in the stringer's plane, and nothing else of it",
  'clean/corners.ts': "how the faces' corners are told apart",
  'clean/faces.ts': 'the faces a surface is shown and exported as',
  'clean/finish.ts': 'the last step of every surface: folds, seams and faces',
  'clean/folds.ts': 'whether a face folds over itself',
  'clean/seam.ts': 'the angle along the joins',
  'defaults.ts': 'the ranges of the rail numbers, no geometry',
};

/** The solvers that fit: this engine interpolates, so it may use none of them. */
const FITS = ['approximateCurve', 'approximateSurface', 'prepareFairSolver', 'solveFair'];

const files = readdirSync(CORE)
  .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
  .map((f) => join(CORE, f));

describe('the engine of the stored curves', () => {
  it('runs only its own files, geom and the shared last step', () => {
    const seen = new Set(files);
    const queue = [...files];
    const packages = new Set<string>();
    while (queue.length > 0) {
      const file = queue.pop()!;
      const imports = codeOf(file).matchAll(
        /\b(?:import|export)\s+(type\s+)?(?:[^'";]*?\sfrom\s+)?'([^']+)'/g,
      );
      for (const [, typeOnly, from] of imports) {
        if (typeOnly) continue;
        if (!from!.startsWith('.')) {
          packages.add(from!);
          continue;
        }
        const at = resolve(dirname(file), `${from}.ts`);
        expect(existsSync(at), `${nameOf(file)} imports ${from}`).toBe(true);
        if (!seen.has(at)) {
          seen.add(at);
          queue.push(at);
        }
      }
    }
    expect([...packages]).toEqual(['@openshaper/geom']);
    const outside = [...seen].map(nameOf).filter((f) => !f.startsWith('core/'));
    expect(outside.sort()).toEqual(Object.keys(SHARED).sort());
  });

  it('fits nothing', () => {
    expect(files.length).toBeGreaterThan(12);
    for (const file of files)
      for (const name of FITS)
        expect(codeOf(file), `${nameOf(file)}: ${name}`).not.toMatch(new RegExp(`\\b${name}\\b`));
  });
});
