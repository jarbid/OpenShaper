// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Where the board is cut: the board from above beside the drawing of the cut, in its true proportions and nose up, with
 * the cut across it to slide along. A dot marks each place where the part has a shape of its own. For the rails it shows
 * the hard edge too, heavy where it is hard, with a handle where it begins to fade and one where it is gone. For the
 * bottom it shows the contours, with a handle at either end of the chosen one, and for the rails the more hard lines too.
 * With channels chosen it draws the tail half of the board, larger, and their two lines have a handle at both ends each.
 */
import type { CurvesBoard, Side } from '@openshaper/board2/core';
import {
  channelPoints,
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
import { differs, outlineOf, READER } from './engine';
import { halfOf, shownSide } from './half';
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
    | 'line-nose'
    | `channel-${'front' | 'back'}-${'inner' | 'outer'}`;
  readonly name: string;
  /** Where it is, 0 to 1. */
  readonly at: number;
  /** How far out from the stringer its dot lies, cm; without it, on the rail. */
  readonly out?: number;
  /** It is pulled across the board, not along it. */
  readonly across?: boolean;
  /** All of what it belongs to is there from here on. */
  readonly full: boolean;
  /** Puts it `x` cm from the tail, or one that is pulled across, `y` cm out. */
  readonly put: (s: CurvesState, x: number, y: number) => void;
  /** It is at an end of the board, or round it: the key that leads away brings it in as far as it needs to fade. */
  readonly open?: { readonly way: 1 | -1; readonly put: (s: CurvesState) => void };
}

/** The two ends of the chosen one of the more hard lines. */
function linePulls(board: CurvesBoard, i: number, hand: Side): readonly Pull[] {
  const line = moreEdges(board)[i];
  if (!line) return [];
  // a line of one side is pulled there, one of both on the side in hand
  const on = line.side ?? (differs(board) ? hand : 'left');
  const side = on === 'right' ? -1 : 1;
  const of = halfOf(board, on);
  const inset = insetOf(of, line.seam);
  const [start, full, fade, end] = line.places;
  const read = outlineOf(of);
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
  const across: Pull[] =
    c.kind !== 'channels'
      ? []
      : channelPoints(board, contour, READER).map(({ end: at, side, x, out, stored }) => ({
          id: `channel-${at}-${side}`,
          name: `The channels’ ${side} line ${at === 'front' ? 'where it starts' : full === 0 ? 'at the tail' : 'where it ends'}`,
          at: x / board.length,
          // a set of the right side alone has its points there
          out: c.side === 'right' ? -out : out,
          across: true,
          full: false,
          put: (s, _, y) =>
            s.moveChannelPoint(contour, at, side, stored(c.side === 'right' ? -y : y)),
        }));
  const tail: Pull = {
    id: 'contour-tail',
    name: `Where the ${name} begin${c.kind === 'channels' ? '' : 's'}`,
    at: start,
    full: full === 0,
    put: (s, x) => s.moveContourEnd(contour, 'tail', x),
    ...(full === 0 && { open: { way: 1, put: (s) => s.setRunsOff(contour, false) } }),
  };
  return [
    ...across,
    // channels that run off have their two points there, and the card's button brings them in
    ...(c.kind === 'channels' && full === 0 ? [] : [tail]),
    {
      id: 'contour-nose',
      name: `Where the ${name} end${c.kind === 'channels' ? '' : 's'}`,
      at: end,
      full: false,
      put: (s, x) => s.moveContourEnd(contour, 'nose', x),
    },
  ];
}

/** With channels chosen this much of the board is drawn, from the tail, or all of it where they reach further. */
const TAIL_HALF = 0.5;

/** How much of the board the small outline shows, as a share of its length. */
function shownOf(board: CurvesBoard, part: CutPart, contour: number): number {
  const c = part === 'bottom' ? contoursIn(board)[contour] : undefined;
  return c?.kind === 'channels' && c.places[3] < TAIL_HALF - 0.05 ? TAIL_HALF : 1;
}

/** A pull across is by the arrow keys that go across. The left of the board is on the left. */
const ACROSS: Readonly<Record<string, -1 | 1>> = { ArrowLeft: 1, ArrowRight: -1 };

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
    /** From the pointer to what it took, along the board as a share and across in cm. */
    readonly off: number;
    readonly offOut: number;
  } | null>(null);
  const clip = useId();
  const side = useStore(store, (s) => s.side);
  // each side's own board, the left one first, and the one in hand
  const halves = useMemo(() => [halfOf(board, 'left'), halfOf(board, 'right')] as const, [board]);
  const hand = halves[side === 'right' ? 1 : 0];
  const split = halves[0] !== halves[1];
  const { length } = board;
  const read = outlineOf(hand);
  const half = Math.max(...halves.map((h) => outlineOf(h).widest[1]));
  // what is shown stays as it is while something is pulled: a drawing that changed its size would move under the hand
  const editing = useStore(store, (s) => s.editing);
  const shown = useRef(1);
  if (!editing) shown.current = shownOf(board, part, contour);
  const span = shown.current * length;
  const scale = Math.max(0.1, Math.min((height - 2 * ROOM) / span, (most - 2 * ROOM) / (2 * half)));
  const width = 2 * (half * scale + ROOM);
  const paper: Paper = {
    scale,
    at: (x, y) => [width / 2 - y * scale, height / 2 + (span / 2 - x) * scale],
  };
  const outlines = [halves[0].outline, halves[1].outline] as const;
  const sides = useMemo(
    () => [sidePath(halves[0], paper, 1), sidePath(halves[1], paper, -1)],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the paths follow the outlines and their size alone
    [...outlines, length, height, scale, span],
  );
  const rails = useMemo(
    () => {
      const of = (h: CurvesBoard) => (part === 'deck' ? [] : railLine(h, EVERY / scale));
      return [of(halves[0]), of(halves[1])] as const;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- so do the rails
    [part, ...outlines, length, scale],
  );
  const edgePulls = pullsOf(part === 'rail' ? hand : board, part, contour);
  const pulls =
    part === 'rail' ? [...edgePulls, ...linePulls(board, chosenLine, shownSide(side))] : edgePulls;
  const [middle, line] = paper.at(at * length, 0);
  /** Where a handle is: on the left rail, or on its own line. */
  const handle = (p: Pull) =>
    paper.at(p.at * length, p.out ?? (hand === halves[1] && split ? -1 : 1) * read.outAt(p.at));

  const put = (what: Pull['id'] | null, to: number, out = 0): void => {
    if (what === null) onCut(slideCut(board, part, to));
    else pulls.find((p) => p.id === what)?.put(store.getState(), to * length, out);
  };
  const share = (e: PointerEvent<HTMLElement>): number =>
    (span / 2 + (height / 2 - (e.clientY - e.currentTarget.getBoundingClientRect().top)) / scale) /
    length;
  const outOf = (e: PointerEvent<HTMLElement>): number =>
    (width / 2 - (e.clientX - e.currentTarget.getBoundingClientRect().left)) / scale;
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
      ? {
          id: e.pointerId,
          what: near.p.id,
          off: near.p.at - to,
          offOut: (near.p.out ?? 0) - outOf(e),
        }
      : { id: e.pointerId, what: null, off: 0, offOut: 0 };
    if (near) edit.begin();
    else put(null, to);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (h?.id === e.pointerId) put(h.what, share(e) + h.off, outOf(e) + h.offOut);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (h?.id !== e.pointerId) return;
    held.current = null;
    if (h.what) edit.end();
  };
  const key = (pull: Pull | null) => (e: KeyboardEvent) => {
    const way = (pull?.across ? ACROSS : WAYS)[e.key];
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
    const by = way * nudgeStep(units, e.shiftKey);
    if (pull.across) put(pull.id, pull.at, pull.out! + by);
    else put(pull.id, pull.at + by / length);
  };
  const slider = (pull: Pull | null) => {
    const across = pull?.across ? pull.out : undefined;
    const x = across ?? (pull?.at ?? at) * length;
    return {
      role: 'slider',
      tabIndex: 0,
      'aria-label': pull?.name ?? 'Where the board is cut',
      'aria-orientation': (across === undefined ? 'vertical' : 'horizontal') as
        | 'vertical'
        | 'horizontal',
      'aria-valuemin': 0,
      'aria-valuemax': Math.round(across === undefined ? length : half),
      'aria-valuenow': Math.round(x),
      'aria-valuetext': `${fmtLen(x, units)} from ${across === undefined ? 'the tail' : 'the stringer'}`,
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
      className="relative h-full shrink-0 cursor-ns-resize touch-none select-none overflow-hidden border-r border-border"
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
              <ContourBands
                board={board}
                halves={halves}
                rails={rails}
                paper={paper}
                chosen={contour}
                id={clip}
              />
            </g>
          </>
        )}
        <g className="text-muted-foreground" stroke="currentColor">
          {path(sides.join(''), 1.5)}
        </g>
        {part === 'rail' && (
          <g className="text-primary" stroke="currentColor">
            {halves.map((of, k) => (
              <g key={k}>
                {[...pullsOf(of, part, contour)].reverse().map((p) => (
                  <g key={p.id}>
                    {path(
                      sidePath(of, paper, k === 0 ? 1 : -1, p.at),
                      p.full ? 4 : 2.5,
                      p.full ? 1 : 0.5,
                    )}
                  </g>
                ))}
              </g>
            ))}
          </g>
        )}
        {part === 'rail' && (
          <EdgeLines
            board={board}
            halves={halves}
            hand={hand}
            rails={rails}
            paper={paper}
            chosen={chosenLine}
          />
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
