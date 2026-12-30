// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * What the new engine's worker does with a board of curves (docs/design/core-design.md, 3.4): the triangles, what the
 * board measures, or why it cannot be. While the board is dragged each step is drawn from the one before it, unchecked
 * and in coarser triangles; let go of, it is built afresh, checked and drawn in full.
 *
 * It carries the engine, so only its worker imports it, and `tools/perf/curves-drag`, which times the same steps.
 */
import {
  CLEAN_FACE,
  cutClean,
  DRAG_DISPLAY,
  measureClean,
  measuredNumbers,
  meshClean,
  shapeNumbers,
  volumeAlong,
} from '@openshaper/board2/clean';
import type { MeasuredNumbers, ShapeNumbers } from '@openshaper/board2/clean';
import {
  buildCurves,
  draftCurves,
  lineWidthAt,
  notchSlope,
  railAt,
  standFins,
} from '@openshaper/board2/core';
import type {
  CurvesBoard,
  CurvesDraft,
  FinBody,
  FinWarning,
  NotchSlope,
  RailThere,
  Thinnest,
} from '@openshaper/board2/core';
import type { PatchSeams } from '@openshaper/render3d/patches';
import { curvatureOf, type MeshCurvature } from './nurbs-curvature';
import { levelHeights } from './nurbs-levels';
import { patchesOfFaces, patchTable } from './patch-map';

export interface CurvesStep {
  readonly board: CurvesBoard;
  /** The board is let go of. */
  readonly done: boolean;
  /** Still dragged, and the hand has stopped: built afresh and checked, so that what would be refused is said in time. */
  readonly check?: boolean;
  /** The look on screen paints by curvature, which is then worked out in a drag too. A board let go of always has it. */
  readonly curvature?: boolean;
  /** The look on screen is level lines, which need the height of every vertex. */
  readonly heights?: boolean;
  /** Where the drawing on screen cuts the board, 0 at the tail to 1 at the nose. */
  readonly cut?: number;
  /** The volume along the board is shown, of a board let go of. */
  readonly along?: boolean;
}

/** The rail where a cut goes through it, and which points of the cut are on its three lines. */
export interface CutRail extends RailThere {
  readonly deckEdge: number;
  readonly widest: number;
  readonly bottomEdge: number;
  /** Where the deck ends that begins at `deckEdge`: on the stringer, or at the wall of a notch. */
  readonly deckEnd: number;
}

/** One half of a section, its points out from the stringer whichever side it is. */
export interface HalfSection {
  /**
   * Half of the section, `[y0, z0, y1, z1, …]` in board cm: from the bottom's centre round the rail to the deck's, or once
   * round a tip of the tail behind a notch. Empty where the board cannot be cut in one piece.
   */
  readonly line: Float64Array;
  /** Null at the very ends, where the cut is all rail. */
  readonly rail: CutRail | null;
}

/** The board cut across: the left half, and the right one where the sides differ. */
export interface CurvesCut extends HalfSection {
  readonly at: number;
  /** The width that the lines of the deck and the bottom are shares of there, cm. */
  readonly width: number;
  readonly right?: HalfSection;
}

/** A board as it was checked. */
type Checked = Parameters<typeof measureClean>[0];

/** How much foam is where: `[x0, area0, …]` (`volumeAlong`), and where the centre of volume is, cm from the tail. */
export interface VolumeLine {
  readonly line: readonly number[];
  readonly centreAt: number;
}

export interface CurvesMesh {
  /** Board cm, tail at x = 0; three numbers a vertex, as the outward normals are. */
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly curvature: MeshCurvature | null;
  /** The part of the board of every vertex. */
  readonly patch: Uint8Array;
  /** How high each vertex is over the centre line, cm (`nurbs-levels.ts`), where the step asked for it. */
  readonly heights?: Float32Array;
  readonly seams: PatchSeams | null;
}

/** The fins standing on the board that was drawn: one body each, and what to say of those that do not fit. */
export interface CurvesFins {
  /** The fins' blades, and the faces of their boxes on the bottom. */
  readonly bodies: readonly (FinBody & { readonly fin: number; readonly part?: 'plug' | 'slot' })[];
  readonly warnings: readonly FinWarning[];
}

export interface CurvesDrawn {
  /** Null for a board that cannot be built, and for one that is let go of as it was drawn last. */
  readonly mesh: CurvesMesh | null;
  readonly refused: string | null;
  /** Null where there is no mesh: they stand as they were drawn last. */
  readonly fins: CurvesFins | null;
  /** The slope into its notch; null where that has no edge of its own, and where there is no mesh. */
  readonly slope: NotchSlope | null;
  /** The right side's, where it is shaped by itself; `slope` is then the left one's. */
  readonly slopeRight?: NotchSlope | null | undefined;
  /** cm³; null while the board is dragged. */
  readonly volume: number | null;
  /** The board's quick numbers, of every step that is drawn. */
  readonly shape: ShapeNumbers | null;
  /** The rest of them, where the volume is. */
  readonly measured: MeasuredNumbers | null;
  /** The least foam over its concaves and vees, of a board that was checked; null too where it has none. */
  readonly foam: Thinnest | null;
  /** Null where none was asked for, or the board cannot be built. */
  readonly cut: CurvesCut | null;
  /** Null where it was not asked for, or the board was not checked: the page keeps what it has. */
  readonly along: VolumeLine | null;
  readonly solveMs: number;
  readonly meshMs: number;
}

const PATCHES = patchTable(CLEAN_FACE);
/** An answer with nothing drawn or measured: the page keeps what it has. */
const NONE = {
  mesh: null,
  fins: null,
  slope: null,
  volume: null,
  shape: null,
  measured: null,
  foam: null,
  along: null,
};

const alongOf = (c: Checked): VolumeLine => ({
  line: volumeAlong(c),
  centreAt: measureClean(c).centreX,
});

function finsOn(c: CurvesDraft): CurvesFins {
  const { fins, warnings } = standFins(c);
  const bodies = fins.flatMap(({ fin, body, mouths, slots }) => [
    { ...body, fin },
    ...(mouths.indices.length
      ? ([
          { ...mouths, fin, part: 'plug' },
          { ...slots, fin, part: 'slot' },
        ] as const)
      : []),
  ]);
  return { bodies, warnings };
}

/** One half of a section, and the rail on it. */
function halfOfCut(
  c: CurvesDraft,
  { line, marks }: ReturnType<typeof cutClean>,
  right: boolean,
): HalfSection {
  // round a tip there are two of each, and the rail is the outer one
  const mark = (row: number) =>
    marks
      .filter((m) => m.row === row)
      .sort((a, b) => line[2 * b.i]! - line[2 * a.i]!)
      .at(0);
  const [deckEdge, widest, bottomEdge] = [mark(1), mark(2), mark(3)];
  if (!deckEdge || !widest || !bottomEdge) return { line: Float64Array.from(line), rail: null };
  const wall = marks.find((m) => m.row === 1 && m.i > deckEdge.i);
  const rail = {
    ...railAt(c, widest.s, right),
    deckEdge: deckEdge.i,
    widest: widest.i,
    bottomEdge: bottomEdge.i,
    deckEnd: wall?.i ?? line.length / 2 - 1,
  };
  return { line: Float64Array.from(line), rail };
}

function cutOf(c: CurvesDraft, at: number): CurvesCut {
  const x = at * c.board.length;
  const width = lineWidthAt(c, x);
  try {
    const cut = cutClean(c, x);
    return {
      at,
      width,
      ...halfOfCut(c, cut, false),
      ...(cut.right && { right: halfOfCut(c, cut.right, true) }),
    };
  } catch {
    // in more than one piece
    return { at, line: new Float64Array(0), width, rail: null };
  }
}

/**
 * One worker's drawing: each step is drawn from the one before it. Every step has an answer, which the page waits for:
 * whatever goes wrong with a board refuses that one, and the next starts afresh.
 */
export function createDraw(): (step: CurvesStep) => CurvesDrawn {
  let draw = drawInOrder();
  return (step) => {
    try {
      return draw(step);
    } catch (e) {
      draw = drawInOrder();
      const refused = e instanceof Error ? e.message : String(e);
      return { ...NONE, refused, cut: null, solveMs: 0, meshMs: 0 };
    }
  };
}

function drawInOrder(): (step: CurvesStep) => CurvesDrawn {
  let last: CurvesDraft | undefined;
  /** The board of `last` was let go of, and drawn in full. */
  let whole = false;
  /** `last` as it was checked, when it was let go of. */
  let checked: Checked | undefined;
  /** The mesh of `last` went with its heights. */
  let heighted = false;
  return (step) => {
    const { board, done, check = false, curvature = false, cut: at, along: asked = false } = step;
    const levels = step.heights ?? false;
    const t0 = performance.now();
    const cut = (c: CurvesDraft): CurvesCut | null => (at === undefined ? null : cutOf(c, at));
    // the board is on screen as it is: only the cut moved
    const drawn = done && whole && (heighted || !levels);
    if (drawn && last && JSON.stringify(last.board) === JSON.stringify(board)) {
      const line = cut(last);
      const along = asked && checked ? alongOf(checked) : null;
      const meshMs = performance.now() - t0;
      return { ...NONE, refused: null, cut: line, along, solveMs: 0, meshMs };
    }
    const built = done || check ? buildCurves(board) : null;
    const r = built ?? draftCurves(board, last);
    const t1 = performance.now();
    const solveMs = t1 - t0;
    if (!r.ok) return { ...NONE, refused: r.message, cut: null, solveMs, meshMs: 0 };
    const c = (last = r.value);
    whole = done;
    checked = done && built?.ok ? built.value : undefined;
    const m = meshClean(c, {
      curvature: done || curvature,
      ...(done ? {} : { detail: DRAG_DISPLAY }),
    });
    const { positions, normals, indices, seams } = m;
    const patch = patchesOfFaces(m.face, PATCHES);
    heighted = levels;
    const mesh = {
      positions,
      normals,
      indices,
      curvature: curvatureOf(m),
      patch,
      ...(levels && { heights: levelHeights(board, positions, m.face) }),
      seams,
    };
    const shape = shapeNumbers(c);
    // the volume takes longer than a step of a drag has
    const measured = built?.ok
      ? measuredNumbers(built.value, done ? undefined : DRAG_DISPLAY)
      : null;
    const volume = measured?.volume ?? null;
    const foam = built?.ok ? built.value.report.foam : null;
    const line = cut(c);
    const along = asked && checked ? alongOf(checked) : null;
    const fins = finsOn(c);
    const slope = notchSlope(c);
    // the right side's, where it is shaped by itself: null where it is not cut
    const slopeRight = c.right && notchSlope(c, true);
    const meshMs = performance.now() - t1;
    const refused = null;
    return {
      mesh,
      fins,
      slope,
      slopeRight,
      refused,
      volume,
      shape,
      measured,
      foam,
      cut: line,
      along,
      solveMs,
      meshMs,
    };
  };
}

/** The buffers of an answer, which go to the page without a copy. */
export function buffersOf({ mesh, cut, fins }: CurvesDrawn): ArrayBuffer[] {
  const line = cut ? [cut.line] : [];
  if (!mesh) return line.map((a) => a.buffer as ArrayBuffer);
  const { positions, normals, indices, patch, heights, seams, curvature: c } = mesh;
  return [
    ...line,
    ...(fins?.bodies.flatMap((b) => [b.positions, b.indices]) ?? []),
    positions,
    normals,
    indices,
    patch,
    ...(heights ? [heights] : []),
    ...(seams ? [seams.positions] : []),
    ...(c ? [c.mean, c.gaussian, c.minRadius] : []),
  ].map((a) => a.buffer as ArrayBuffer);
}
