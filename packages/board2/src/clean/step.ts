// SPDX-License-Identifier: GPL-3.0-or-later
/** The board as a STEP file in mm, for CAD and CAM programs (docs/design/step-export.md). */
import { writeStep } from '@openshaper/geom';
import type { BoardSurface } from './finish';
import type { Pocket } from './pocket';
import { pocketSolid } from './pocket-solid';
import { solidOf } from './solid';

export interface StepFile {
  /** The board's name: that of its solid. */
  readonly name: string;
  /** When the file is made, ISO 8601: its header has to say. */
  readonly date: string;
  /** What is routed into the board: each is a body of its own beside it, and the board stays whole. */
  readonly pockets?: readonly Pocket[];
}

/** The names with a number after each that was there before: a file's parts are told apart by name. */
function apart(names: readonly string[]): string[] {
  const out: string[] = [];
  for (const name of names) {
    let own = name;
    for (let n = 2; out.includes(own); n++) own = `${name} ${n}`;
    out.push(own);
  }
  return out;
}

export function stepOf(
  surface: Pick<BoardSurface, 'parts' | 'faces'>,
  { name, date, pockets = [] }: StepFile,
): string {
  const [board, ...others] = apart([name, ...pockets.map((p) => p.name)]);
  return writeStep(solidOf(surface), {
    name: board!,
    timestamp: date,
    beside: pockets.map((p, i) => ({ name: others[i]!, brep: pocketSolid(p) })),
  }).text;
}
