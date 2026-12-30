// SPDX-License-Identifier: GPL-3.0-or-later
import { crossSection, knot, splineFromKnots, vec2 } from '@openshaper/kernel';
import { expect, it } from 'vitest';
import type { Layer } from '../classic/layers';
import { readKernel } from '../classic/old-board';
import { meshClean } from '../clean';
import { CONVERSION, CONVERSION_BUDGET } from '../clean/budget';
import { buildCurves } from '../core/build';
import { lineWidthOf } from '../core/line-width';
import { planOf } from '../core/outline';
import { studyBoard } from '../study/test-support/boards';
import { classicNotched, GOLDENS } from '../test-support/classic-samples';
import { swallowBoard } from '../testing';
import type { RailsBoard } from '../trim/board';
import { buildRails, meshRails } from '../trim/native';
import { halfWidthOf } from '../trim/outline';
import type { ChannelsFeature, Pair } from '../types';
import { convert } from './convert';
import type { OldBoard } from './old-board';
import type { OldFin } from './old-fins';
import { readRails } from './rails-board';

/** Converted, inside the limits, with as many litres as before. */
function made(old: OldBoard) {
  const r = convert(old);
  if (!r.ok) throw new Error(r.message);
  const { most, typical, litres, thickness } = r.report;
  expect(most.cm).toBeLessThanOrEqual(CONVERSION_BUDGET.maxDeviation);
  expect(typical).toBeLessThanOrEqual(CONVERSION_BUDGET.typicalDeviation);
  expect(r.report.flagged).not.toContain('board');
  expect(Math.abs(litres.after / litres.before - 1)).toBeLessThan(0.005);
  expect(Math.abs(thickness.after - thickness.before)).toBeLessThan(0.1);
  return r;
}

it('takes the concave and the tail edge that were drawn into a BoardCAD file out as records', () => {
  const { board, report } = made(readKernel(GOLDENS[0]!.load()));
  expect(board.contours?.map((c) => c.kind)).toEqual(['concave']);
  expect(board.edges).toMatchObject([{ seam: 'bottom', hard: 1 }]);
  expect(board.edges[0]!.places.slice(0, 2)).toEqual([0, 0]);
  // under it the rail is a usual one
  expect(board.rail.tuck[0]![1]).toBeGreaterThanOrEqual(0.2);
  expect(report.found).toEqual(['concave', 'edge']);
  expect(report.flagged).toEqual([]);
  expect(report.leftOut).toEqual([]);
  expect(report.points).toBeLessThan(36);
  expect([board.deckLines, board.bottomLines].map((l) => l.length)).toEqual([3, 3]);
});

it('takes a line that was drawn between bottom and rail for a hard edge', () => {
  const golden = GOLDENS[0]!.load();
  const line = made(
    readKernel({
      ...golden,
      crossSections: golden.crossSections.map(({ position, spline }) =>
        crossSection(
          position,
          splineFromKnots(
            spline.knots.map((k, i) => {
              const out = k.tangentToNext;
              // there the bottom ends level
              return i === 1 ? { ...k, tangentToNext: vec2(out.x, out.y + (out.x - k.end.x) / 2) } : k; // prettier-ignore
            }),
          ),
        ),
      ),
    }),
  );
  const [along, tail] = line.board.edges;
  expect(tail).toMatchObject({ seam: 'bottom', hard: 1 });
  expect(along).toMatchObject({ seam: 'bottom' });
  expect(along!.hard).toBeGreaterThan(0.1);
  expect(along!.places[1]).toBeLessThan(0.2);
  expect(along!.places[2]).toBeGreaterThan(0.8);
});

it('opens what other programs write: a point twice, a tail a hair beside the stringer, a section with no width', () => {
  const golden = GOLDENS[0]!.load();
  const beside = vec2(0, 1e-6);
  const [, ...sections] = golden.crossSections;
  const flat = [0, 0.6].map((y) => vec2(0, y)).map((p) => knot(p, p, p, false, false));
  const { board, report } = made(
    readKernel({
      ...golden,
      outline: splineFromKnots([
        knot(beside, beside, beside, false, false),
        ...golden.outline.knots.map((k, i) => (i === 0 ? { ...k, end: beside } : k)),
      ]),
      crossSections: [
        golden.crossSections[0]!,
        crossSection(0.1, splineFromKnots(flat)),
        ...sections,
      ],
    }),
  );
  expect(board.outline.points[0]).toEqual({ at: 0, out: 0 });
  expect(report.flagged).toEqual([]);
});

it('opens a board whose drawn nose turns out again just before its end', () => {
  const golden = GOLDENS[0]!.load();
  // without its last knot the outline ends beside the stringer, and it comes there from beyond it
  const knots = golden.outline.knots.slice(0, -1);
  const last = knots.pop()!;
  const { end } = last;
  const outline = splineFromKnots([...knots, { ...last, tangentToPrev: vec2(end.x - 1, -1) }]);
  const { board } = made(readKernel({ ...golden, outline }));
  const [nose, tip] = board.outline.points.slice(-2);
  expect(nose!.at).toBe(1);
  expect(end.y - nose!.out).toBeGreaterThan(0.02);
  expect(end.y - nose!.out).toBeLessThan(0.1);
  expect(tip!.out).toBe(0);
});

it('gives a deck that is raised over its middle one more line, and no other deck', () => {
  const shortboard = GOLDENS[0]!.load();
  const raised = shortboard.crossSections.map((section) => {
    const { knots } = section.spline;
    const wide = Math.max(...knots.map((k) => k.end.x));
    if (wide < 3) return section;
    const z = knots.at(-1)!.end.y;
    const level = (y: number, up: number, near: number, far: number) =>
      knot(
        vec2(y * wide, z + up),
        vec2(far * wide, z + up),
        vec2(near * wide, z + up),
        true,
        false,
      );
    const beside = level(0.35, 0, 0.25, 0.5);
    const middle = level(0, 0.9, -0.12, 0.12);
    return crossSection(section.position, splineFromKnots([...knots.slice(0, -1), beside, middle]));
  });
  const { board } = made(readKernel({ ...shortboard, crossSections: raised }));
  expect(board.deckLines.map((l) => l.share)).toEqual([0.25, 0.5, 0.75, 0.9]);
});

it('gives a bottom that three lines cannot follow one more, and has it within half a millimetre then', () => {
  const { board, report } = made(readKernel(GOLDENS[2]!.load()));
  expect(board.bottomLines.map((l) => l.share)).toEqual([0.15, 0.5, 0.75, 0.9]);
  expect(report.bottom.cm).toBeLessThanOrEqual(CONVERSION_BUDGET.bottom);
  expect(report.flagged).toEqual([]);
});

it('keeps the notch of a swallow tail, cut as square as it was', () => {
  const { board, report } = made(readKernel(classicNotched(GOLDENS[0]!.load(), swallowBoard())));
  const [crotch, tip] = board.outline.points;
  expect(crotch).toMatchObject({ out: 0 });
  expect(crotch!.at).toBeGreaterThan(0.01);
  expect(board.outline.parts[0]).toBe('tail');
  expect(tip!.at).toBeLessThan(crotch!.at);
  expect(board.notch).toEqual(CONVERSION.notch);
  expect(report.found).toContain('notch');
  expect(report.flagged).toEqual([]);
});

it('makes a swallow tail of a cut through the tail that a Shape3D file has beside its outline', () => {
  const shortboard = GOLDENS[0]!.load();
  const [middle, , ...side] = shortboard.outline.knots;
  const corner = 8;
  const tail = knot(vec2(0, corner), vec2(0, corner), vec2(20, 15), false, false);
  const golden = { ...shortboard, outline: splineFromKnots([middle!, tail, ...side]) };
  const line = (...points: readonly (readonly [number, number])[]) =>
    splineFromKnots(points.map(([x, y]) => vec2(x, y)).map((p) => knot(p, p, p, false, false)));
  const cut = (wide: number): Layer => ({
    face: 'deck',
    sides: 'both',
    outer: line([0, wide], [3, 4], [9, 0]),
    middle: line([0, -5], [9, -5]),
    slices: [crossSection(3, line([0, -5], [4, -5], [4, 9]))],
  });
  const { board, report } = made(readKernel(golden, [cut(corner)]));
  expect(board.outline.points[0]).toMatchObject({ out: 0 });
  expect(board.outline.points[0]!.at * board.length).toBeCloseTo(9, 1);
  expect(board.outline.points.find((p) => p.at === 0)!.out).toBeCloseTo(corner, 1);
  expect(board.notch).toEqual(CONVERSION.notch);
  expect(report.found).toContain('notch');
  expect(report.leftOut).toEqual([]);
  // with a stump of the tail beside it that no corner has room on, the cut stays a layer
  const stump = made(readKernel(golden, [cut(corner - 0.3)]));
  expect(stump.board.outline.points[0]).toMatchObject({ at: 0 });
  expect(stump.report.leftOut).toEqual(['a cut through the tail']);
});

const set = (numbers: Partial<ChannelsFeature>, keys: readonly (readonly [number, number])[]): ChannelsFeature =>
  ({ id: 'c', enabled: true, kind: 'channels', count: 2, width: 3, pitch: 4, railInset: 4, ...numbers, depth: { keys: keys.map(([s, value]) => ({ s, value })) } }); // prettier-ignore

it('brings the channels of the older editor over with their own numbers, straight from where they ended to where they started', () => {
  const plain = studyBoard('shortboard');
  const cut = set({}, [[20, 0], [32, 0.2], [48, 0.2], [62, 0]]); // prettier-ignore
  const { board, report } = made(readRails({ ...plain, features: [cut] }));
  const channels = board.contours!.find((c) => c.kind === 'channels')!;
  expect(channels).toMatchObject({ each: 2, profile: 'round', depth: [[0, 0.2], [1, 0.2]] }); // prettier-ignore
  expect(channels.places.map((p) => p * board.length)).toEqual([20, 32, 48, 62].map((x) => expect.closeTo(x, 9) as number)); // prettier-ignore
  expect(channels.land * cut.width).toBeCloseTo(cut.pitch - cut.width, 9);
  // where they start and where they end their lines are as far from the outline as they were
  const w = new Float64Array(2);
  lineWidthOf(planOf(board.outline, board.length).rails)(62, w);
  const half = halfWidthOf(plain.outline);
  for (const [lines, x] of [[channels.front, 62], [channels.back, 20]] as const) // prettier-ignore
    expect(lines.map((share) => half(x) - share * w[0]!)).toEqual([11, 4].map((cm) => expect.closeTo(cm, 6) as number)); // prettier-ignore
  // between them the outline bends away
  expect(report.channels).toBeGreaterThan(0.5);
  expect(report.channels).toBeLessThan(2);
  expect(report.leftOut).toEqual([]);

  // as near to the tail as the older editor has them they run off it. Of two sets the first one comes over
  const off = set({ count: 1, width: 2, railInset: 2 }, [[0.5, 0], [12, 0.2], [25, 0.2], [40, 0]]); // prettier-ignore
  const two = made(readRails({ ...plain, features: [off, cut] }));
  expect(two.board.contours!.find((c) => c.kind === 'channels')!.places.slice(0, 2)).toEqual([0, 0]); // prettier-ignore
  expect(two.report.leftOut).toEqual(['4 channels']);

  // narrower than the new engine can have them
  const narrow = made(readRails({ ...plain, features: [set({ width: 0.6 }, [[20, 0], [32, 0.2], [48, 0.2], [62, 0]])] })); // prettier-ignore
  expect(narrow.board.contours?.some((c) => c.kind === 'channels')).toBe(false);
  expect(narrow.report.channels).toBeUndefined();
  expect(narrow.report.leftOut).toEqual(['4 channels']);
});

it('keeps both sides of a board that differ, each on its own side', () => {
  // the sample with its sides changed over: now the left is the wider one
  const { outline, corners, rails, stations, ...rest } = studyBoard('asymmetric');
  const old: RailsBoard = {
    ...rest,
    outline: { plus: outline.minus!, minus: outline.plus },
    corners: { ...corners, plus: corners.minus!, minus: corners.plus },
    rails: { plus: rails.minus!, minus: rails.plus },
    stations: stations.map((s) => ({ ...s, plus: s.minus!, minus: s.plus })),
  };
  /** How far a mesh goes to the left, where y is plus, and to the right. */
  const reach = ({ positions }: { readonly positions: Float32Array }) => {
    const y = positions.filter((_, i) => i % 3 === 1);
    return [y.reduce((a, b) => Math.max(a, b)), -y.reduce((a, b) => Math.min(a, b))] as const;
  };
  const drawn = buildRails(old);
  if (!drawn.ok) throw new Error(drawn.issues[0]!.message);
  const was = reach(meshRails(drawn.value));
  expect(was[0] - was[1]).toBeGreaterThan(1);

  const { board, report } = made(readRails(old));
  const built = buildCurves(board);
  if (!built.ok) throw new Error(built.message);
  const now = reach(meshClean(built.value, {}));
  was.forEach((cm, i) => expect(Math.abs(now[i]! - cm)).toBeLessThan(0.1));
  // its rails differ too, and what differs is written down for the right side alone
  expect(Object.keys(board.right!)).toEqual(['outline', 'rail']);
  // channels on such a board are not built yet
  expect(report.leftOut).toEqual(['4 channels']);
});

/** A sample with a right side that is so many times as wide, and the same otherwise. */
function widerRight(plain: RailsBoard, times: number): RailsBoard {
  const { plus } = plain.outline;
  const wide = ([x, y]: Pair): Pair => [x, times * y];
  const minus = { knots: plus.knots.map((k) => ({ ...k, p: wide(k.p), in: wide(k.in), out: wide(k.out) })) }; // prettier-ignore
  return {
    ...plain,
    symmetry: 'asymmetric',
    outline: { plus, minus },
    corners: { ...plain.corners, minus: plain.corners.plus },
    rails: { plus: plain.rails.plus, minus: plain.rails.plus },
    stations: plain.stations.map((s) => ({ ...s, minus: s.plus })),
  };
}

it('opens a board with its left side on both where none can be made with the right one', () => {
  // so thin at its tail that the deck and the bottom, half way between two widths, meet
  const { board, report } = made(readRails(widerRight(studyBoard('swallow'), 1.06)));
  expect(board.right).toBeUndefined();
  expect(report.leftOut).toEqual(['the right side’s own shape']);
});

it('gives the right side only what it has of its own', () => {
  const plain = studyBoard('shortboard');
  // half a millimetre wider is the same side, and there is room for channels
  const cut = set({}, [[20, 0], [32, 0.2], [48, 0.2], [62, 0]]); // prettier-ignore
  const one = made(readRails({ ...widerRight(plain, 1.002), features: [cut] }));
  expect(one.board.right).toBeUndefined();
  expect(one.board.contours!.map((c) => c.kind)).toContain('channels');
  expect(one.report.leftOut).toEqual([]);

  const hard = plain.rails.plus.map((k) => ({ ...k, rail: { ...k.rail, tuck: 0.3, bottomEdge: k.x < 40 ? 35 : 0 } })); // prettier-ignore
  const { board } = made(readRails({ ...plain, rails: { ...plain.rails, minus: hard } }));
  expect(Object.keys(board.right!)).toEqual(['rail']);
  expect(board.edges.map((e) => [e.side, e.hard < 1])).toEqual([
    ['left', false],
    ['right', true],
  ]);
});

it("keeps the older editor's edge, records and fins, and the edge follows the fins if it did", () => {
  const plain = studyBoard('shortboard');
  const keys = plain.rails.plus;
  const fin = (side: -1 | 0 | 1, trailingFromTail: number): OldFin => ({
    side,
    trailingFromTail,
    insetFromRail: side && 3,
    base: 11,
    depth: 11.5,
    sweep: 0,
    toe: side && 3,
    cant: side && 6,
    foil: side ? '80/20' : '50/50',
  });
  const fins = { system: 'fcs-ii' as const, fins: [fin(1, 28), fin(-1, 28), fin(0, 9)] };
  const depth = { keys: [[10, 0], [30, 0.3], [60, 0.3], [90, 0]].map(([s, value]) => ({ s: s!, value: value! })) }; // prettier-ignore
  const old: RailsBoard = {
    ...plain,
    rails: {
      plus: [
        { x: 0, rail: { ...keys[1]!.rail, tuck: 0.3, bottomEdge: 35 } },
        { x: 39, rail: { ...keys[1]!.rail, tuck: 0.3, bottomEdge: 35 } },
        { x: 54, rail: keys[2]!.rail },
        ...keys.slice(2),
      ],
    },
    features: [{ id: 'v', enabled: true, kind: 'vee', stringerRadius: 0.3, depth }],
    fins: fins as unknown as RailsBoard['fins'],
  };
  const { board, report } = made(readRails(old));
  // its own concave is still one that was drawn, and the vee was a record before
  expect(report.found).toEqual(['concave']);
  expect(board.contours?.at(-1)).toMatchObject({ kind: 'vee', depth: [[0, 0.3], [1, 0.3]] }); // prettier-ignore
  expect(board.edges).toMatchObject([{ seam: 'bottom', follows: 'fins' }]);
  expect(board.fins?.fins.map((f) => [f.where, f.blade])).toEqual([
    ['pair', 'side'],
    ['centre', 'side'],
  ]);
  // a fin that lies flat is left out, and the board opens
  const flat = { ...fins, fins: [{ ...fin(0, 9), sweep: 80 }] };
  const without = made(readRails({ ...plain, fins: flat as unknown as RailsBoard['fins'] }));
  expect(without.board.fins).toBeUndefined();
  expect(without.report.leftOut).toEqual(['the fins']);
});
