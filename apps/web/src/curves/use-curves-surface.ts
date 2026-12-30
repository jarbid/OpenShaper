// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The board of curves as the new engine makes it, followed live: every board of the store goes to the worker, coarse
 * and unchecked while it is dragged, in full and checked when it is let go of. One the engine refuses is then taken back
 * (`refuse` of the store), and so is an edit that leaves less foam than the shaper's limit (`takeBack`).
 */
import type { CurvesBoard, NotchSlope, Thinnest } from '@openshaper/board2/core';
import type { BoardSurface } from '@openshaper/render3d/looks';
import type { CurvesStore } from '@openshaper/store/curves';
import { useEffect, useRef, useState } from 'react';
import type { CurvesCut, CurvesFins, CurvesMesh, VolumeLine } from '../workers/nurbs-curves';
import type { Numbers } from './BoardNumbers';
import { createCurvesDrawer, type CurvesDrawer, type SpawnCurvesWorker } from './drawer';
import { tooThin, type FoamLimits } from './foam-limits';
import { totalWidth } from '@openshaper/store/curves';
import { READER } from './engine';
import { timesOf, type DragTimes } from './timed-drag';

/** A board cut across, and the board it is of. */
export interface CutView extends CurvesCut {
  readonly board: CurvesBoard;
  /** Of a board whose sides differ, seen for the side in hand (`cutFor`): the half across the stringer from it, and */
  readonly across?: CutView;
  /** that this one, the right, is drawn mirrored. */
  readonly mirrored?: boolean;
}

export interface CurvesView {
  /** The last board that could be drawn. */
  readonly surface: BoardSurface | null;
  /** The fins on it. */
  readonly fins: CurvesFins | null;
  /** The slope into its notch, where that has an edge of its own. */
  readonly slope: NotchSlope | null;
  readonly slopeRight?: NotchSlope | null | undefined;
  /** It cut across, where that was asked for. */
  readonly cut: CutView | null;
  /** How much foam is where on the last board let go of, where that was asked for. */
  readonly along: VolumeLine | null;
  /** Of the last board let go of: cm³, and its greatest width in cm. */
  readonly volume: number | null;
  readonly width: number | null;
  /** The numbers of the board on screen, and the last board let go of that they are of. */
  readonly numbers: Numbers | null;
  readonly numbersOf: CurvesBoard | null;
  /** The least foam over the concaves and vees of the last board that was checked, or null: it has none. */
  readonly foam: Thinnest | null;
  /** Why the board under the hand goes back when it is let go of, in full sentences. */
  readonly refused: string | null;
  /** The engine itself did not start. */
  readonly failed: string | null;
  /** The last drag: from a move of the hand to the frame with the new shape. */
  readonly times: DragTimes | null;
}

const NOTHING: CurvesView = {
  surface: null,
  fins: null,
  slope: null,
  cut: null,
  along: null,
  volume: null,
  width: null,
  numbers: null,
  numbersOf: null,
  foam: null,
  refused: null,
  failed: null,
  times: null,
};

/** A hand that has not moved for so long, ms, has stopped: there is time to check the board it holds. */
const STILL = 250;

type Centre = readonly [number, number, number];

/** What the 3D view turns the board about and places it by, for as long as it is edited: it holds still but for the edit. */
export const centreOf = ({ length, deck }: CurvesBoard): Centre => [
  length / 2,
  0,
  Math.max(...deck.map((p) => p[1])) / 2,
];

export function surfaceFrom(mesh: CurvesMesh, centre: Centre): BoardSurface {
  const n = mesh.positions.length / 3;
  const c = mesh.curvature;
  // a step of a drag has no curvature unless the look on screen shows it: the view reads these in such a look only
  const none = (): Float32Array => new Float32Array(n);
  return {
    centre,
    mesh: {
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
    patch: mesh.patch,
    ...(mesh.heights && { heights: mesh.heights }),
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
  /** Where the drawing on screen cuts the board, 0 to 1, or null: it does not. */
  cutAt: number | null,
  limits: FoamLimits,
  spawn: SpawnCurvesWorker,
  /** The volume along the board is shown. */
  along = false,
  /** The look on screen is level lines. */
  levels = false,
): CurvesView {
  const [view, setView] = useState(NOTHING);
  // read when a board is sent: the last one let go of has its curvature already, whatever the look
  const wanted = useRef({ curvature, cutAt, limits, along, levels });
  wanted.current = { curvature, cutAt, limits, along, levels };
  const sendAgain = useRef(() => {});
  useEffect(() => {
    const show = (next: Partial<CurvesView>): void => setView((v) => ({ ...v, ...next }));
    let ages: number[] = [];
    let drawer: CurvesDrawer | null = null;
    let { name, board, editing } = store.getState();
    let centre = centreOf(board);
    let pause: ReturnType<typeof setTimeout> | undefined;
    /** Of the last board let go of: an edit is judged by it. */
    let before: Thinnest | null = null;
    const send = (check = false): void => {
      clearTimeout(pause);
      const { curvature: painted, cutAt: at, along: shown, levels: heights } = wanted.current;
      drawer?.draw({
        board,
        done: !editing,
        curvature: painted,
        ...(heights && { heights }),
        ...(check && { check }),
        ...(at !== null && { cut: at }),
        ...(shown && { along: true }),
      });
      // a step of a drag is not checked: a board that would go back on letting go is told of while it is held
      if (editing && !check) pause = setTimeout(() => send(true), STILL);
    };
    try {
      drawer = createCurvesDrawer(
        spawn,
        ({
          step,
          since,
          mesh,
          fins,
          slope,
          slopeRight,
          refused,
          volume,
          shape,
          measured,
          foam,
          cut,
          along: line,
        }) => {
          // the answer to a check may come when the hand has moved on
          if (!step.done && step.check && (step.board !== board || !editing)) return;
          // a drag's numbers lay over the last that were measured. A board that was only cut again is the one they are of
          if (shape || (step.done && refused === null))
            setView((v) => ({
              ...v,
              numbers: shape ? { ...v.numbers, ...shape, ...measured } : v.numbers,
              numbersOf: step.done ? step.board : null,
            }));
          const surface = mesh && surfaceFrom(mesh, centre);
          // the answer may come when the drawing that shows it is gone
          const seen = cut &&
            wanted.current.cutAt !== null && { cut: { ...cut, board: step.board } };
          // the engine can build it, and nobody could make it
          const thin = tooThin(foam, before, wanted.current.limits);
          if (!step.done) {
            show({
              refused: refused === null ? thin : `This cannot be built. ${refused}`,
              ...seen,
              ...(surface && { surface, fins, slope, slopeRight }),
              ...(volume !== null && { volume, foam }),
            });
            if (surface && !step.check)
              requestAnimationFrame(() => ages.push(performance.now() - since));
            return;
          }
          if (line && wanted.current.along) show({ along: line });
          const times = timesOf(ages);
          ages = [];
          show({
            refused: null,
            ...seen,
            ...(mesh && {
              surface,
              fins,
              slope,
              slopeRight,
              volume,
              foam,
              width: step.board.right?.outline
                ? totalWidth(step.board, READER).width
                : widthOf(mesh),
            }),
            ...(times && { times }),
          });
          if (refused !== null) store.getState().refuse(step.board, refused);
          else if (thin) store.getState().takeBack(step.board, thin);
          if (mesh && store.getState().board === step.board) before = foam;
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
      if (s.name !== name) {
        centre = centreOf(s.board);
      }
      ({ name, board, editing } = s);
      send();
    });
    send();
    sendAgain.current = send;
    return () => {
      sendAgain.current = () => {};
      stop();
      clearTimeout(pause);
      drawer?.close();
    };
  }, [store, spawn]);
  // the board stays: the worker knows it and only cuts it again. Nothing is kept of a cut that no drawing shows: the
  // board may be another when the next one does
  const cutBefore = useRef(cutAt);
  useEffect(() => {
    if (cutBefore.current === cutAt) return;
    cutBefore.current = cutAt;
    if (cutAt !== null) sendAgain.current();
    else setView((v) => ({ ...v, cut: null }));
  }, [cutAt]);
  const alongBefore = useRef(along);
  useEffect(() => {
    if (alongBefore.current === along) return;
    alongBefore.current = along;
    if (along) sendAgain.current();
    else setView((v) => ({ ...v, along: null }));
  }, [along]);
  // the board on screen was drawn without its heights: it is drawn once more
  const levelsBefore = useRef(levels);
  useEffect(() => {
    if (levelsBefore.current === levels) return;
    levelsBefore.current = levels;
    if (levels) sendAgain.current();
  }, [levels]);
  return view;
}
