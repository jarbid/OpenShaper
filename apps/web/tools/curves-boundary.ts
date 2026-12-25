// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the new screen is made of: every file its source reaches, types included. The older editor is to be taken out
 * from under it, and holds code that is not the owner's, so the new one may use only
 * what is listed here. The older editor may use anything of the new one's.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

/** The new screen and the worker that makes its boards. */
export const ENTRIES = [
  'apps/web/src/curves/CurvesApp.tsx',
  'apps/web/src/workers/nurbs-curves-worker.ts',
] as const;

/** The one door to the older editor's code: the worker that converts an older file, started when one is opened. */
export const DOOR = 'apps/web/src/workers/old-boards-worker.ts';

const OPTIONS: ts.CompilerOptions = {
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  resolveJsonModule: true,
};

/**
 * Every file of the repository reached from `entries`, with the file that first asked for it, and not what is behind
 * {@link DOOR}. Paths are from `root`.
 */
export function reached(root: string, entries: readonly string[]): Map<string, string> {
  const found = new Map(entries.map((e) => [e, '']));
  const cache = ts.createModuleResolutionCache(root, (f) => f, OPTIONS);
  for (const [file] of found) {
    if (!/\.tsx?$/.test(file) || file === DOOR) continue;
    const at = path.join(root, file);
    const text = readFileSync(at, 'utf8');
    const asked = ts.preProcessFile(text, true, true).importedFiles.map((f) => f.fileName);
    // a worker is started by its address, which is no import
    for (const m of text.matchAll(/new URL\(\s*['"]([^'"]+)['"],\s*import\.meta\.url/g))
      asked.push(m[1]!);
    for (const name of asked) {
      const to = ts.resolveModuleName(name, at, OPTIONS, ts.sys, cache).resolvedModule;
      if (!to) continue;
      const rel = path.relative(root, ts.sys.realpath!(to.resolvedFileName));
      if (rel.startsWith('..') || rel.includes('node_modules') || found.has(rel)) continue;
      found.set(rel, file);
    }
  }
  return found;
}
