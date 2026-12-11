// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: small instruments for docs/design/compile-perf.md. `lapper` times stages by wall clock
 * and by process CPU time (the CPU time of a single-threaded compile is what contention does not
 * stretch, so wall / CPU says how contended a reading was); `Prof` is a hierarchical call counter
 * and timer for the mocked count pass; `loadNow` is the machine's load average, written beside every
 * timing. Nothing here touches the model.
 */
import { createHash } from 'node:crypto';
import { loadavg } from 'node:os';
import type { Stage } from './clean-compile';
import type { Loop, LoopDef, LoopOptions } from '../../trim/loop';

/** The 1, 5 and 15 minute load averages as one string. */
export const loadNow = (): string =>
  loadavg()
    .map((x) => x.toFixed(2))
    .join(' ');

const cpuMs = (): number => {
  const u = process.cpuUsage();
  return (u.user + u.system) / 1000;
};

export interface Lap {
  /** Inclusive wall and CPU ms, and ms with the stages inside it taken out. */
  wall: number;
  cpu: number;
  selfWall: number;
  selfCpu: number;
  calls: number;
}

/** A stage observer that accumulates per name, with self times (children's inclusive time out). */
export function lapper(): { stage: Stage; laps: Map<string, Lap>; reset: () => void } {
  const laps = new Map<string, Lap>();
  const stack: { wall: number; cpu: number }[] = [];
  const stage: Stage = (name, f) => {
    const w0 = performance.now();
    const c0 = cpuMs();
    const frame = { wall: 0, cpu: 0 };
    stack.push(frame);
    try {
      return f();
    } finally {
      stack.pop();
      const w = performance.now() - w0;
      const c = cpuMs() - c0;
      let l = laps.get(name);
      if (l === undefined)
        laps.set(name, (l = { wall: 0, cpu: 0, selfWall: 0, selfCpu: 0, calls: 0 }));
      l.wall += w;
      l.cpu += c;
      l.selfWall += w - frame.wall;
      l.selfCpu += c - frame.cpu;
      l.calls++;
      const parent = stack[stack.length - 1];
      if (parent !== undefined) {
        parent.wall += w;
        parent.cpu += c;
      }
    }
  };
  return { stage, laps, reset: () => laps.clear() };
}

/** One run's numbers: total wall and CPU of the outermost stages, and the load before and after. */
export interface RunTimes {
  readonly wall: number;
  readonly cpu: number;
  readonly loadBefore: string;
  readonly loadAfter: string;
  readonly laps: ReadonlyMap<string, Lap>;
}

/** Runs `f` once under a fresh lapper; the totals are the whole of `f`. */
export function timed(f: (stage: Stage) => void): RunTimes {
  const { stage, laps } = lapper();
  const loadBefore = loadNow();
  const w0 = performance.now();
  const c0 = cpuMs();
  f(stage);
  const wall = performance.now() - w0;
  const cpu = cpuMs() - c0;
  return { wall, cpu, loadBefore, loadAfter: loadNow(), laps };
}

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? NaN;
};

// ---------------------------------------------------------------------------------------------
// The count pass
// ---------------------------------------------------------------------------------------------

/** One recorded call. */
export interface CallRec {
  readonly label: string;
  /** The stage open when the call was made (the innermost `span`). */
  readonly stage: string;
  readonly incl: number;
  readonly self: number;
  readonly meta: Readonly<Record<string, number | string | boolean>>;
}

/**
 * A hierarchical call recorder: `span` opens a stage, `call` times one wrapped function (inclusive and
 * self time, the wrapped calls inside it taken out), `count` only counts (for the hot functions whose
 * timing would be the timer's own cost).
 */
export class Prof {
  readonly calls: CallRec[] = [];
  readonly counts = new Map<string, number>();
  private readonly stack: { label: string; child: number }[] = [];
  private readonly stages: string[] = ['(outside)'];

  reset(): void {
    this.calls.length = 0;
    this.counts.clear();
  }

  count(label: string, by = 1): void {
    const key = `${this.stages[this.stages.length - 1]!} | ${label}`;
    this.counts.set(key, (this.counts.get(key) ?? 0) + by);
  }

  span<T>(name: string, f: () => T): T {
    this.stages.push(name);
    try {
      return f();
    } finally {
      this.stages.pop();
    }
  }

  call<T>(
    label: string,
    meta: Record<string, number | string | boolean>,
    f: () => T,
    after?: (r: T) => Record<string, number | string | boolean>,
  ): T {
    const frame = { label, child: 0 };
    this.stack.push(frame);
    const t0 = performance.now();
    let r: T;
    try {
      r = f();
    } finally {
      this.stack.pop();
    }
    const incl = performance.now() - t0;
    const parent = this.stack[this.stack.length - 1];
    if (parent !== undefined) parent.child += incl;
    this.calls.push({
      label,
      stage: this.stages[this.stages.length - 1]!,
      incl,
      self: incl - frame.child,
      meta: after === undefined ? meta : { ...meta, ...after(r) },
    });
    return r;
  }
}

/** The count pass's recorder (one per test file: the mock factories and the test share this module). */
export const PROF = new Prof();

/**
 * `buildLoop` memoized by the CONTENT of its inputs (the pieces' points and kinds, the corner radii, the
 * spacing): a pure function, so a hit returns what a miss would compute. The loop builder's cost
 * (docs/design/compile-perf.md: its local-feature-size loop is O(n^2) in the loop's vertices) hides every
 * other stage in a sweep; a sweep that is not about the loop mocks `../trim/loop` with this, warms it
 * once, and times the loop on its own.
 */
export function memoizedLoop(
  build: (def: LoopDef, options?: LoopOptions) => Loop,
): (def: LoopDef, options?: LoopOptions) => Loop {
  const memo = new Map<string, Loop>();
  return (def, options) => {
    const h = createHash('sha1');
    for (const p of def.pieces) {
      h.update(Buffer.from(p.pts.buffer, p.pts.byteOffset, p.pts.byteLength));
      h.update(String(p.kind));
    }
    h.update(JSON.stringify([def.corners, options?.spacingMax ?? null]));
    const key = h.digest('hex');
    let r = memo.get(key);
    if (r === undefined) memo.set(key, (r = build(def, options)));
    return r;
  };
}

export const ms = (x: number): string => x.toFixed(1);

/** The stages of a run in the order they first appear, with their inclusive and self times. */
export function lapLines(r: RunTimes): string[] {
  return [...r.laps].map(
    ([name, l]: [string, Lap]) =>
      `    ${name.padEnd(24)} calls ${String(l.calls).padStart(2)}  wall ${ms(l.wall).padStart(9)}  cpu ${ms(l.cpu).padStart(9)}  self wall ${ms(l.selfWall).padStart(9)}  self cpu ${ms(l.selfCpu).padStart(9)}`,
  );
}
