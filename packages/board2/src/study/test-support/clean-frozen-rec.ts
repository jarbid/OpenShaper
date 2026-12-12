// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Test-only: a recorder for the fair solver's calls, so that a compile can be replayed against the solvers
 * of an earlier one without changing any study code (clean-frozen.ts). `wrapGeom` returns
 * `prepareFairSolver` and `solveFairInto` that behave as geom's and, while `REC.on`, log every prepared
 * solver and every solve (its values and its output) in call order, tagged with the open stage. It takes
 * geom as an argument and imports it as a type only: vitest installs it with `vi.mock`, the plain-Node
 * bundle with clean-geom-shim.ts.
 */
import type * as Geom from '@openshaper/geom';
import type { FairSolver } from '@openshaper/geom';

type Wrapped = Pick<typeof Geom, 'prepareFairSolver' | 'solveFairInto'>;

export interface PrepRec {
  readonly solver: FairSolver;
  readonly dofCount: number;
  readonly rows: number;
  readonly site: string;
}

export interface SolveRec {
  /** Index in `preps` of the solver the call used. */
  readonly prep: number;
  readonly site: string;
  readonly values: Float64Array;
  readonly out: Float64Array;
}

export const REC = {
  on: false,
  site: '',
  preps: [] as PrepRec[],
  solves: [] as SolveRec[],
  ids: new Map<FairSolver, number>(),
  /** geom's own functions, for replays that must not be recorded. */
  real: undefined as Wrapped | undefined,
};

export function wrapGeom(g: Wrapped): Wrapped {
  REC.real = g;
  return {
    prepareFairSolver: (p, tol) => {
      const r = g.prepareFairSolver(p, tol);
      if (REC.on && r.ok) {
        REC.ids.set(r.value, REC.preps.length);
        REC.preps.push({
          solver: r.value,
          dofCount: r.value.dofCount,
          rows: r.value.constraintCount,
          site: REC.site,
        });
      }
      return r;
    },
    solveFairInto: (solver, values, outCw) => {
      const rep = g.solveFairInto(solver, values, outCw);
      if (REC.on) {
        const prep = REC.ids.get(solver);
        if (prep === undefined) throw new Error('recorder: a solver prepared while not recording');
        REC.solves.push({
          prep,
          site: REC.site,
          values: Float64Array.from(values),
          out: Float64Array.from(outCw),
        });
      }
      return rep;
    },
  };
}
