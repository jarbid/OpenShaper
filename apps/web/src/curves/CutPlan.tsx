// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where the board is cut: the board from above beside the drawing of the cut, in its true proportions and nose up, with
 * the cut across it to slide along. A dot marks each place where the part has a shape of its own. For the rails it shows
 * the hard edge too, heavy where it is hard, with a handle where it begins to fade and one where it is gone. For the
 * bottom it shows the contours, and for the rails the more hard lines too, with a handle at either end of the chosen one.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import {
  contourName,
  contoursIn,
  edgeOr,
  moreEdges,
  placesOf,
  tailEdge,
  type CurvesState,
  type CurvesStore,
} from '@openshaper/store/curves';
import { cn } from '@openshaper/ui';
import { memo, useId, useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useStore } from 'zustand';
import { fmtLen, type LengthUnit } from '../lengths';
import { NUDGE } from '../shortcut-keys';
import { ContourBands, railLine } from './ContourBands';
import { EdgeLines, insetOf } from './edge-lines';
import { outlineOf } from './engine';
import { nudgeStep, useEditGroup } from './panel-parts';
import { INK } from './paper';
import { holdCut, slideCut, type CutPart } from './section-view';

/** Around the board, px: the cut's line and its knob reach into it. */
const ROOM = 14;
/** The outline is drawn through a place every so many px. */
const EVERY = 2;
/** How near a pointer must be to one of the edge's handles to take it, px. */
const REACH = { mouse: 12, touch: 24 } as const;

/** What is pulled along the board besides the cut. */
interface Pull {
  readonly id:
    | 'edge-fade'
    | 'edge-end'
    | 'contour-tail'
    | 'contour-nose'
    | 'line-tail'
    | 'line-nose';
  readonly name: string;
  /** Where it is, 0 to 1. */
  readonly at: number;
  /** All of what it belongs to is there from here on. */
  readonly full: boolean;
  /** Puts it `x` cm from the tail. */
  readonly put: (s: CurvesState, x: number) => void;
  /** How far out it is, cm, where that is not on the outline. */
  readonly out?: number;
  /** It is at an end of the board, or round it: the key that leads away brings it in as far as it needs to fade. */
  readonly open?: { readonly way: 1 | -1; readonly put: (s: CurvesState) => void };
}

/** The two ends of the chosen one of the more hard lines. */
function linePulls(board: CurvesBoard, i: number): readonly Pull[] {
  const line = moreEdges(board)[i];
  if (!line) return [];
  const inset = insetOf(board, line.seam);
  const [start, full, fade, end] = line.places;
  const read = outlineOf(board);
  const side = line.side === 'right' ? -1 : 1;
  const out = (at: number): number => side * Math.max(0, read.outAt(at) - inset(at));
  const from = full === 0 ? inset(0) / board.length : start;
  const name = line.seam === 'deck' ? 'the line on the deck' : 'the line under the rail';
  return [
    {
      id: 'line-tail',
      name: `Where ${name} begins`,
      at: from,
      out: out(from),
      full: full === 0,
      put: (s, x) => s.pullMoreEdge(i, 'tail', x),
      ...(full === 0 && { open: { way: 1, put: (s) => s.roundEnd(i, 'tail', false) } }),
    },
    {
      id: 'line-nose',
      name: `Where ${name} ends`,
      at: end,
      out: out(end),
      full: fade === 1,
      put: (s, x) => s.pullMoreEdge(i, 'nose', x),
      ...(fade === 1 && { open: { way: -1, put: (s) => s.roundEnd(i, 'nose', false) } }),
    },
  ];
}

/** The two ends of the hard edge's fade, or of the chosen contour. */
function pullsOf(board: CurvesBoard, part: CutPart, contour: number): readonly Pull[] {
  if (part === 'rail') {
    if (!((tailEdge(board)?.hard ?? 0) > 0)) return [];
    const [, , fade, end] = edgeOr(board).places;
    return [
      {
        id: 'edge-fade',
        name: 'Where the hard edge begins to fade',
        at: fade,
        full: true,
        put: (s, x) => s.moveEdge('fade', x),
      },
      {
        id: 'edge-end',
        name: 'Where the hard edge is gone',
        at: end,
        full: false,
        put: (s, x) => s.moveEdge('end', x),
      },
    ];
  }
  const c = part === 'bottom' ? contoursIn(board)[contour] : undefined;
  if (!c) return [];
  const name = contourName(c).toLowerCase();
  const [start, full, , end] = c.places;
  return [
    {
      id: 'contour-tail',
      name: `Where the ${name} begins`,
      at: start,
      full: full === 0,
      put: (s, x) => s.moveContourEnd(contour, 'tail', x),
      ...(full === 0 && { open: { way: 1, put: (s) => s.setRunsOff(contour, false) } }),
    },
    {
      id: 'contour-nose',
      name: `Where the ${name} ends`,
      at: end,
      full: false,
      put: (s, x) => s.moveContourEnd(contour, 'nose', x),
    },
  ];
}

/** Up is to the nose. */
const WAYS: Readonly<Record<string, -1 | 1>> = {
  ArrowUp: 1,
  ArrowRight: 1,
  ArrowDown: -1,
  ArrowLeft: -1,
};

/** The board's scale on the paper, px a cm, and where a place of it is, `y` cm to the left of its middle: nose up. */
export interface Paper {
  readonly scale: number;
  readonly at: (x: number, y: number) => readonly [number, number];
}

/** One side of the outline, 1 the left one, as a path from the tail as far as the share `to` of the length. */
function sidePath(board: CurvesBoard, { scale, at }: Paper, side: 1 | -1, to = 1): string {
  const end = to * board.length;
  const line = outlineOf(board).line(EVERY / scale);
  const run = line.flatMap((p, i) => {
    if (p.x > end) return [];
    const before = line[i - 1];
    if (!before || before.x <= end) return [p];
    // it stops at the place itself, between two of the line's
    const share = (end - before.x) / (p.x - before.x);
    return [{ x: end, y: before.y + share * (p.y - before.y) }, p];
  });
  const points = run.map(({ x, y }) =>
    at(x, side * y)
      .map((v) => v.toFixed(1))
      .join(' '),
  );
  return points.length ? `M${points.join('L')}` : '';
}

/** The two sides as one closed line: from the tail out to the nose, and back. */
const silhouette = ([left, right]: readonly string[]): string =>
  `${left}L${(right ?? '').slice(1).split('L').reverse().join('L')}Z`;

export const CutPlan = memo(function CutPlan({
  store,
  units,
  editable,
  part,
  contour = 0,
  line: chosenLine = 0,
  at,
  height,
  most,
  onCut,
}: {
  store: CurvesStore;
  units: LengthUnit;
  editable: boolean;
  part: CutPart;
  /** The chosen contour of the bottom, by its number in the board's list. */
  contour?: number;
  /** The chosen one of the more hard lines, by its number among them. */
  line?: number;
  /** Where the board is cut, 0 to 1. */
  at: number;
  /** How high it is, and how wide it may be, px: it is as wide as the board then is. */
  height: number;
  most: number;
  onCut: (at: number) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const edit = useEditGroup(store);
  const held = useRef<{
    readonly id: number;
    /** What is pulled, or null: the cut is. */
    readonly what: Pull['id'] | null;
    readonly off: number;
  } | null>(null);
  const clip = useId();
  const { outline, length } = board;
  const read = outlineOf(board);
  const half = read.widest[1];
  const scale = Math.max(
    0.1,
    Math.min((height - 2 * ROOM) / length, (most - 2 * ROOM) / (2 * half)),
  );
  const width = 2 * (half * scale + ROOM);
  const paper: Paper = {
    scale,
    at: (x, y) => [width / 2 - y * scale, height / 2 + (length / 2 - x) * scale],
  };
  const sides = useMemo(
    () => [sidePath(board, paper, 1), sidePath(board, paper, -1)],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the paths follow the outline and its size alone
    [outline, length, height, scale],
  );
  const rail = useMemo(
    () => (part === 'deck' ? [] : railLine(board, EVERY / scale)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- so does the rail
    [part, outline, length, scale],
  );
  const edgePulls = pullsOf(board, part, contour);
  const pulls = part === 'rail' ? [...edgePulls, ...linePulls(board, chosenLine)] : edgePulls;
  const [middle, line] = paper.at(at * length, 0);
  /** Where a handle is: on the left rail, or on its own line. */
  const handle = (p: Pull) => paper.at(p.at * length, p.out ?? read.outAt(p.at));

  const put = (what: Pull['id'] | null, to: number): void => {
    if (what === null) onCut(slideCut(board, part, to));
    else pulls.find((p) => p.id === what)?.put(store.getState(), to * length);
  };
  const share = (e: PointerEvent<HTMLElement>): number =>
    0.5 +
    (height / 2 - (e.clientY - e.currentTarget.getBoundingClientRect().top)) / (scale * length);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.isPrimary || held.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const to = share(e);
    const reach = e.pointerType === 'mouse' ? REACH.mouse : REACH.touch;
    const [near] = pulls
      .map((p) => {
        const [x, y] = handle(p);
        return { p, off: Math.hypot(x - (e.clientX - r.left), y - (e.clientY - r.top)) };
      })
      .filter((h) => editable && h.off <= reach)
      .sort((a, b) => a.off - b.off);
    e.currentTarget.setPointerCapture(e.pointerId);
    // a handle does not jump to the finger; the cut does
    held.current = near
      ? { id: e.pointerId, what: near.p.id, off: near.p.at - to }
      : { id: e.pointerId, what: null, off: 0 };
    if (near) edit.begin();
    else put(null, to);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (h?.id === e.pointerId) put(h.what, share(e) + h.off);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (h?.id !== e.pointerId) return;
    held.current = null;
    if (h.what) edit.end();
  };
  const key = (pull: Pull | null) => (e: KeyboardEvent) => {
    const way = WAYS[e.key];
    if (!way) return;
    e.preventDefault();
    e.stopPropagation();
    // the cut goes a centimetre at a time, ten with Shift; what is pulled by the step of every number
    if (!pull) {
      onCut(holdCut(board, at + (way * (e.shiftKey ? NUDGE.shiftFactor : 1)) / length));
      return;
    }
    if (pull.open) {
      if (way === pull.open.way) pull.open.put(store.getState());
      return;
    }
    edit.begin();
    put(pull.id, pull.at + (way * nudgeStep(units, e.shiftKey)) / length);
  };
  const slider = (pull: Pull | null) => {
    const x = (pull?.at ?? at) * length;
    return {
      role: 'slider',
      tabIndex: 0,
      'aria-label': pull?.name ?? 'Where the board is cut',
      'aria-orientation': 'vertical' as const,
      'aria-valuemin': 0,
      'aria-valuemax': Math.round(length),
      'aria-valuenow': Math.round(x),
      'aria-valuetext': `${fmtLen(x, units)} from the tail`,
      onKeyDown: key(pull),
      ...(pull && { onKeyUp: edit.end, onBlur: edit.end }),
    };
  };
  const path = (d: string, wide: number, opacity = 1) => (
    <path d={d} strokeWidth={wide} strokeOpacity={opacity} />
  );

  return (
    <div
      data-testid="cut-plan"
      style={{ width }}
      className="relative h-full shrink-0 cursor-ns-resize touch-none select-none border-r border-border"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
    >
      <svg
        aria-hidden
        width={width}
        height={height}
        fill="none"
        strokeLinejoin="round"
        className="absolute left-0 top-0"
      >
        {part === 'bottom' && (
          <>
            <clipPath id={clip}>
              {/* one side out to the nose and the other back: a notch in the tail is outside */}
              <path d={silhouette(sides)} />
            </clipPath>
            <g clipPath={`url(#${clip})`}>
              <ContourBands board={board} rail={rail} paper={paper} chosen={contour} id={clip} />
            </g>
          </>
        )}
        <g className="text-muted-foreground" stroke="currentColor">
          {path(sides.join(''), 1.5)}
        </g>
        {part === 'rail' && edgePulls.length > 0 && (
          <g className="text-primary" stroke="currentColor">
            {([1, -1] as const).map((side) => (
              <g key={side}>
                {[...edgePulls].reverse().map((p) => (
                  <g key={p.id}>
                    {path(sidePath(board, paper, side, p.at), p.full ? 4 : 2.5, p.full ? 1 : 0.5)}
                  </g>
                ))}
              </g>
            ))}
          </g>
        )}
        {part === 'rail' && (
          <EdgeLines board={board} rail={rail} paper={paper} chosen={chosenLine} />
        )}
        <g className="text-muted-foreground" fill="currentColor">
          {[0, ...placesOf(board, part), 1].map((p) => (
            <circle key={p} cx={middle} cy={paper.at(p * length, 0)[1]} r={2.5} />
          ))}
        </g>
      </svg>
      <span
        {...slider(null)}
        data-testid="cut-line"
        style={{ top: line, background: INK.chosen }}
        className="absolute inset-x-0 h-0.5 -translate-y-1/2 rounded outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span
          aria-hidden
          style={{ background: INK.chosen }}
          className="absolute left-0.5 top-1/2 size-2.5 -translate-y-1/2 rounded-full"
        />
      </span>
      {editable &&
        pulls.map((p) => {
          const [left, top] = handle(p);
          return (
            <span
              key={p.id}
              {...slider(p)}
              data-testid={p.id}
              title={p.name}
              style={{ left, top }}
              className={cn(
                'absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring',
                p.full ? 'bg-primary' : 'bg-card',
              )}
            />
          );
        })}
    </div>
  );
});
