// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board of curves as the new engine makes it, followed live: every board of the store goes to the worker, coarse
 * and unchecked while it is dragged, in full and checked when it is let go of. One the engine refuses is then taken back
 * (`refuse` of the store).
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import type { ExternalSurface } from '@openshaper/render3d';
import type { CurvesStore } from '@openshaper/store/curves';
import { useEffect, useRef, useState } from 'react';
import type { CurvesMesh } from '../workers/nurbs-curves';
import { createCurvesDrawer, type CurvesDrawer, type SpawnCurvesWorker } from './drawer';
import { timesOf, type DragTimes } from './timed-drag';

export interface CurvesView {
  /** The last board that could be drawn. */
  readonly surface: ExternalSurface | null;
  /** Of the last board let go of: cm³, and its greatest width in cm. */
  readonly volume: number | null;
  readonly width: number | null;
  /** Why the board under the hand cannot be drawn. */
  readonly refused: string | null;
  /** The engine itself did not start. */
  readonly failed: string | null;
  /** The last drag: from a move of the hand to the frame with the new shape. */
  readonly times: DragTimes | null;
}

const NOTHING: CurvesView = {
  surface: null,
  volume: null,
  width: null,
  refused: null,
  failed: null,
  times: null,
};

type Centre = readonly [number, number, number];

/** What the 3D view turns the board about and places it by, for as long as it is edited: it holds still but for the edit. */
export const centreOf = ({ length, deck }: CurvesBoard): Centre => [
  length / 2,
  0,
  Math.max(...deck.map((p) => p[1])) / 2,
];

export function surfaceFrom(mesh: CurvesMesh, centre: Centre): ExternalSurface {
  const n = mesh.positions.length / 3;
  const c = mesh.curvature;
  // a step of a drag has no curvature unless the look on screen shows it: the view reads these in such a look only
  const none = (): Float32Array => new Float32Array(n);
  return {
    board: null,
    tracking: 'live',
    centre,
    curvature: {
      positions: mesh.positions,
      normals: mesh.normals,
      indices: mesh.indices,
      hullIndexCount: mesh.indices.length,
      mean: c?.mean ?? none(),
      gaussian: c?.gaussian ?? none(),
      minRadius: c?.minRadius ?? none(),
      scale: c?.scale ?? { mean: 1, gaussian: 1, radius: [1, 100] },
      rows: 0,
      cols: 0,
      creases: 0,
    },
    deviation: null,
    patch: mesh.patch,
    seams: mesh.seams,
  };
}

const widthOf = ({ positions }: CurvesMesh): number => {
  let most = 0;
  for (let i = 1; i < positions.length; i += 3) most = Math.max(most, positions[i]!);
  return 2 * most;
};

export function useCurvesSurface(
  store: CurvesStore,
  /** The look on screen paints by curvature. */
  curvature: boolean,
  spawn: SpawnCurvesWorker,
): CurvesView {
  const [view, setView] = useState(NOTHING);
  // read when a board is sent: the last one let go of has its curvature already, whatever the look
  const wanted = useRef(curvature);
  wanted.current = curvature;
  useEffect(() => {
    const show = (next: Partial<CurvesView>): void => setView((v) => ({ ...v, ...next }));
    let ages: number[] = [];
    let drawer: CurvesDrawer | null = null;
    let { name, board, editing } = store.getState();
    let centre = centreOf(board);
    const send = (): void => drawer?.draw({ board, done: !editing, curvature: wanted.current });
    try {
      drawer = createCurvesDrawer(
        spawn,
        ({ step, since, mesh, refused, volume }) => {
          const surface = mesh && surfaceFrom(mesh, centre);
          if (!step.done) {
            show({ refused, ...(surface && { surface }) });
            if (surface) requestAnimationFrame(() => ages.push(performance.now() - since));
            return;
          }
          const times = timesOf(ages);
          ages = [];
          show({
            refused: null,
            ...(mesh && { surface, volume, width: widthOf(mesh) }),
            ...(times && { times }),
          });
          if (refused !== null) store.getState().refuse(step.board, refused);
        },
        (failed) => show({ failed }),
      );
    } catch (e) {
      show({ failed: e instanceof Error ? e.message : String(e) });
    }
    const stop = store.subscribe((s) => {
      const released = editing && !s.editing;
      if (s.board === board && !released) {
        editing = s.editing;
        return;
      }
      if (s.name !== name) centre = centreOf(s.board);
      ({ name, board, editing } = s);
      send();
    });
    send();
    return () => {
      stop();
      drawer?.close();
    };
  }, [store, spawn]);
  return view;
}
