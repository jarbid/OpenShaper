// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: the nine frozen rails boards, read from the store package's fixture files (the
 * text `railsToJson` writes) and revived here, so a study in this package needs neither the
 * store nor a converter. The files are read by path because the store depends on this package.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RailsBoard } from '../../trim/board';
import { reviveRails } from '../../trim/doc';

const DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../store/src/rails/test-support/fixtures',
);

/** The nine boards, in the order the store's fixture module lists them. */
export const BOARD_NAMES = [
  'mirror',
  'asymmetric',
  'swallow',
  'fish',
  'fish-shortboard',
  'funboard',
  'longboard',
  'shortboard',
  'swallow-shortboard',
] as const;

const cache = new Map<string, RailsBoard>();

/** A fixture as a rails board; each call returns the same object. */
export function studyBoard(name: string): RailsBoard {
  let b = cache.get(name);
  if (b === undefined) {
    const r = reviveRails(JSON.parse(readFileSync(join(DIR, `${name}.board`), 'utf8')));
    if (!r.ok) throw new Error(`${name}: ${r.issues.map((i) => i.message).join('; ')}`);
    b = r.value;
    cache.set(name, b);
  }
  return b;
}

/**
 * Study only: adds a derived board to the same cache `studyBoard` reads, under a name no fixture has (rung R1 of
 * docs/design/convert-features.md: the asymmetric board's plus half as a mirror board).
 */
export function registerStudyBoard(name: string, board: RailsBoard): void {
  if ((BOARD_NAMES as readonly string[]).includes(name))
    throw new Error(`registerStudyBoard: ${name} is a fixture`);
  cache.set(name, board);
}

/**
 * Statistics of a list of non-negative numbers: max, mean, 95th and 99th percentile of the finite
 * ones, how many there are, and how many are not finite (a point off the other surface).
 */
export interface Stats {
  readonly n: number;
  readonly max: number;
  readonly mean: number;
  readonly p95: number;
  readonly p99: number;
  readonly far: number;
}

export function stats(all: readonly number[]): Stats {
  const v = all.filter((x) => Number.isFinite(x));
  const far = all.length - v.length;
  if (v.length === 0) return { n: 0, max: 0, mean: 0, p95: 0, p99: 0, far };
  const s = [...v].sort((a, b) => a - b);
  let sum = 0;
  for (const x of s) sum += x;
  return {
    n: s.length,
    max: s[s.length - 1]!,
    mean: sum / s.length,
    p95: s[Math.min(s.length - 1, Math.floor(0.95 * s.length))]!,
    p99: s[Math.min(s.length - 1, Math.floor(0.99 * s.length))]!,
    far,
  };
}

/** A length in cm written in mm with three decimals. */
export const mm = (cm: number): string => (Number.isFinite(cm) ? (10 * cm).toFixed(3) : 'inf');
