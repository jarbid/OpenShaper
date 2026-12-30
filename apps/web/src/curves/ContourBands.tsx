// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The contours of the bottom on the small outline: each as wide as it is on the board, as strong as it is deep there, so
 * that one that fades out is seen to, and one that runs off the tail too. A vee has its keel as a line.
 */
import type { Contour, CurvesBoard } from '@openshaper/board2/core';
import type { ChannelSet } from '@openshaper/board2/core/channels';
import { contoursIn, readSet } from '@openshaper/store/curves';
import type { Paper } from './CutPlan';
import { outlineOf, READER } from './engine';

const STRENGTH = { chosen: 0.6, other: 0.28 } as const;

/** One rail from the tail's end to the nose: where along the board, 0 to 1, and how far out, cm. */
export type RailLine = readonly (readonly [at: number, out: number])[];

/** The outline's rail in steps of about `step` cm. What closes the tail is no part of it. */
export function railLine(board: CurvesBoard, step: number): RailLine {
  const line = outlineOf(board).line(step);
  const tail = Math.min(...line.map((p) => p.x));
  const end = line.findIndex((p) => p.x === tail);
  return line
    .slice(0, end + 1)
    .reverse()
    .map(({ x, y }) => [x / board.length, y] as const);
}

/** The rail between two places. */
export function stretchOf(rail: RailLine, from: number, to: number): RailLine {
  const there = (at: number): readonly [number, number] => {
    const next = rail.findIndex((p) => p[0] >= at);
    if (next <= 0) return [at, next === 0 ? rail[0]![1] : 0];
    const [a, b] = [rail[next - 1]!, rail[next]!];
    return [at, a[1] + ((b[1] - a[1]) * (at - a[0])) / (b[0] - a[0])];
  };
  return [there(from), ...rail.filter((p) => p[0] > from && p[0] < to), there(to)];
}

/** Where a contour is across the board, as shares of its half width, the left side's plus. */
export function bandsOf(c: Contour): readonly (readonly [number, number])[] {
  // channels are lines, not a stretch of the bottom
  if (c.kind === 'channels') return [];
  if (c.kind === 'double')
    return [
      [c.from, c.to],
      [-c.to, -c.from],
    ];
  const out = c.kind === 'concave' ? Math.min(1, c.out) : 1;
  return [[-out, out]];
}

/**
 * The edges of a set of channels on its own side, or on both: straight lines in plan from where it starts to its other
 * end, each as its two points `[x, out]` in cm, `out` to the left.
 */
export function channelLines(
  board: CurvesBoard,
  set: ChannelSet,
): readonly (readonly (readonly [x: number, out: number])[])[] {
  const { lines } = readSet(board, set, READER);
  if (!lines) return [];
  const sides = set.side ? [set.side === 'left' ? 1 : -1] : [1, -1];
  return lines.lines
    .filter((line) => line.lip)
    .flatMap((line) =>
      sides.map((side) =>
        [lines.end ?? 0, lines.start].map((x) => [x, side * READER.outAt(line, x)] as const),
      ),
    );
}

/** The edges on both sides of a board, each side's from its own board, the left one first. */
export const channelEdges = (
  halves: readonly [CurvesBoard, CurvesBoard],
  set: ChannelSet,
): ReturnType<typeof channelLines> =>
  ([1, -1] as const).flatMap((side) =>
    channelLines(halves[side === 1 ? 0 : 1], set).filter(
      (line) => Math.sign(line.at(-1)![1]) === side,
    ),
  );

export function ContourBands({
  board,
  halves,
  rails,
  paper,
  chosen,
  id,
}: {
  board: CurvesBoard;
  /** Each side's own board and its rail, the left one first. */
  halves: readonly [CurvesBoard, CurvesBoard];
  rails: readonly [RailLine, RailLine];
  paper: Paper;
  /** The number of the chosen one. It lies over the others. */
  chosen: number;
  /** A name of its own on the page, for what it draws with. */
  id: string;
}) {
  const y = (at: number): number => paper.at(at * board.length, 0)[1];
  const band = (c: Contour, i: number) => {
    const [start, full, fade, end] = c.places;
    const only = 'side' in c && c.side ? (c.side === 'left' ? 1 : -1) : 0;
    // a share of the half width goes by the outline of the side it is on
    const edge = (share: number): string[] =>
      stretchOf(rails[share < 0 ? 1 : 0], start, end).map(([at, out]) =>
        paper
          .at(at * board.length, share * out)
          .map((v) => v.toFixed(1))
          .join(' '),
      );
    const strong = STRENGTH[i === chosen ? 'chosen' : 'other'];
    // one that runs off an end of the board is there in full to the end
    const stops = [
      [start, start === full ? strong : 0],
      [full, strong],
      [fade, strong],
      [end, fade === end ? strong : 0],
    ] as const;
    return (
      <g key={i} className={i === chosen ? 'text-primary' : 'text-muted-foreground'}>
        <linearGradient
          id={`${id}-${i}`}
          gradientUnits="userSpaceOnUse"
          x1={0}
          x2={0}
          y1={y(start)}
          y2={y(end)}
        >
          {stops.map(([at, opacity], k) => (
            <stop
              key={k}
              offset={(at - start) / (end - start)}
              stopColor="currentColor"
              stopOpacity={opacity}
            />
          ))}
        </linearGradient>
        {c.kind === 'channels' &&
          channelEdges(halves, c).map((line, k) => (
            <path
              key={k}
              d={`M${line.map(([x, out]) => paper.at(x, out).join(' ')).join('L')}`}
              stroke={`url(#${id}-${i})`}
              strokeWidth={i === chosen ? 1.5 : 1}
            />
          ))}
        {bandsOf(c)
          .filter(([a, b]) => only * (a + b) >= 0)
          .map(([a, b]) => (
            <path
              key={a}
              d={`M${[...edge(a), ...edge(b).reverse()].join('L')}Z`}
              fill={`url(#${id}-${i})`}
            />
          ))}
        {c.kind === 'vee' && (
          <path
            d={`M${edge(0).join('L')}`}
            stroke="currentColor"
            strokeWidth={i === chosen ? 2 : 1.5}
          />
        )}
      </g>
    );
  };
  const all = contoursIn(board).map((c, i) => [c, i] as const);
  return [...all.filter((k) => k[1] !== chosen), ...all.filter((k) => k[1] === chosen)].map(
    ([c, i]) => band(c, i),
  );
}
