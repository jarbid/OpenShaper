// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where the board is cut: the board from above beside the drawing of the cut, in its true proportions and nose up, with
 * the cut across it to slide along. A dot marks each place where the part has a shape of its own. For the rails it shows
 * the hard edge too, heavy where it is hard, with a handle where it begins to fade and one where it is gone.
 */
import type { CurvesBoard } from '@openshaper/board2/core';
import {
  edgeOr,
  placesOf,
  tailEdge,
  type CurvesStore,
  type EdgeEnd,
} from '@openshaper/store/curves';
import { cn } from '@openshaper/ui';
import { memo, useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useStore } from 'zustand';
import { fmtLen, type LengthUnit } from '../lengths';
import { NUDGE } from '../shortcut-keys';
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

type Held = 'cut' | EdgeEnd;
const NAMES: Readonly<Record<Held, string>> = {
  cut: 'Where the board is cut',
  fade: 'Where the hard edge begins to fade',
  end: 'Where the hard edge is gone',
};
const EDGE_ENDS = ['fade', 'end'] as const;
/** Up is to the nose. */
const WAYS: Readonly<Record<string, -1 | 1>> = {
  ArrowUp: 1,
  ArrowRight: 1,
  ArrowDown: -1,
  ArrowLeft: -1,
};

/** The board's scale on the paper, px a cm, and where a place of it is, `y` cm to the right of its middle. */
interface Paper {
  readonly scale: number;
  readonly at: (x: number, y: number) => readonly [number, number];
}

/** One side of the outline, 1 the right one, as a path from the tail as far as the share `to` of the length. */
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

export const CutPlan = memo(function CutPlan({
  store,
  units,
  editable,
  part,
  at,
  height,
  most,
  onCut,
}: {
  store: CurvesStore;
  units: LengthUnit;
  editable: boolean;
  part: CutPart;
  /** Where the board is cut, 0 to 1. */
  at: number;
  /** How high it is, and how wide it may be, px: it is as wide as the board then is. */
  height: number;
  most: number;
  onCut: (at: number) => void;
}) {
  const board = useStore(store, (s) => s.board);
  const edit = useEditGroup(store);
  const held = useRef<{ readonly id: number; readonly what: Held; readonly off: number } | null>(
    null,
  );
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
    at: (x, y) => [width / 2 + y * scale, height / 2 + (length / 2 - x) * scale],
  };
  const sides = useMemo(
    () => [sidePath(board, paper, 1), sidePath(board, paper, -1)],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the paths follow the outline and its size alone
    [outline, length, height, scale],
  );
  const hard = part === 'rail' && (tailEdge(board)?.hard ?? 0) > 0;
  const [, , fade, end] = edgeOr(board).places;
  const places: Readonly<Record<Held, number>> = { cut: at, fade, end };
  const [middle, line] = paper.at(at * length, 0);
  /** Where on the right rail an end of the edge is. */
  const handle = (what: EdgeEnd) => paper.at(places[what] * length, read.outAt(places[what]));

  const put = (what: Held, to: number): void => {
    if (what === 'cut') onCut(slideCut(board, part, to));
    else store.getState().moveEdge(what, to * length);
  };
  const share = (e: PointerEvent<HTMLElement>): number =>
    0.5 +
    (height / 2 - (e.clientY - e.currentTarget.getBoundingClientRect().top)) / (scale * length);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.isPrimary || held.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const to = share(e);
    const reach = e.pointerType === 'mouse' ? REACH.mouse : REACH.touch;
    const [near] = EDGE_ENDS.map((what) => {
      const [x, y] = handle(what);
      return { what, off: Math.hypot(x - (e.clientX - r.left), y - (e.clientY - r.top)) };
    })
      .filter((h) => editable && hard && h.off <= reach)
      .sort((a, b) => a.off - b.off);
    e.currentTarget.setPointerCapture(e.pointerId);
    // a handle does not jump to the finger; the cut does
    held.current = near
      ? { id: e.pointerId, what: near.what, off: places[near.what] - to }
      : { id: e.pointerId, what: 'cut', off: 0 };
    if (near) edit.begin();
    else put('cut', to);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (h?.id === e.pointerId) put(h.what, share(e) + h.off);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (h?.id !== e.pointerId) return;
    held.current = null;
    if (h.what !== 'cut') edit.end();
  };
  const key = (what: Held) => (e: KeyboardEvent) => {
    const way = WAYS[e.key];
    if (!way) return;
    e.preventDefault();
    e.stopPropagation();
    // the cut goes a centimetre at a time, ten with Shift; the edge by the step of every number
    if (what === 'cut') {
      onCut(holdCut(board, at + (way * (e.shiftKey ? NUDGE.shiftFactor : 1)) / length));
      return;
    }
    edit.begin();
    put(what, places[what] + (way * nudgeStep(units, e.shiftKey)) / length);
  };
  const slider = (what: Held) => ({
    role: 'slider',
    tabIndex: 0,
    'aria-label': NAMES[what],
    'aria-orientation': 'vertical' as const,
    'aria-valuemin': 0,
    'aria-valuemax': Math.round(length),
    'aria-valuenow': Math.round(places[what] * length),
    'aria-valuetext': `${fmtLen(places[what] * length, units)} from the tail`,
    onKeyDown: key(what),
    ...(what !== 'cut' && { onKeyUp: edit.end, onBlur: edit.end }),
  });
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
        <g className="text-muted-foreground" stroke="currentColor">
          {path(sides.join(''), 1.5)}
        </g>
        {hard && (
          <g className="text-primary" stroke="currentColor">
            {([1, -1] as const).map((side) => (
              <g key={side}>
                {path(sidePath(board, paper, side, end), 2.5, 0.5)}
                {path(sidePath(board, paper, side, fade), 4)}
              </g>
            ))}
          </g>
        )}
        <g className="text-muted-foreground" fill="currentColor">
          {[0, ...placesOf(board, part), 1].map((p) => (
            <circle key={p} cx={middle} cy={paper.at(p * length, 0)[1]} r={2.5} />
          ))}
        </g>
      </svg>
      <span
        {...slider('cut')}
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
      {hard &&
        editable &&
        EDGE_ENDS.map((what) => {
          const [left, top] = handle(what);
          return (
            <span
              key={what}
              {...slider(what)}
              data-testid={`edge-${what}`}
              title={NAMES[what]}
              style={{ left, top }}
              className={cn(
                'absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring',
                what === 'fade' ? 'bg-primary' : 'bg-card',
              )}
            />
          );
        })}
    </div>
  );
});
