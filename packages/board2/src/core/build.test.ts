// SPDX-License-Identifier: GPL-3.0-or-later
import {
  createScratch,
  curveEvalInto,
  gaussLegendre,
  makeCurve,
  surfacePoint,
} from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { describe, expect, it } from 'vitest';
import { CLEAN_BUDGET, CURVES_BUDGET, DISPLAY, DRAG_DISPLAY } from '../clean/budget';
import { measureClean } from '../clean/measure';
import { CLEAN_FACE, halfNet, meshClean } from '../clean/mesh';
import { probeClean, sectionClean } from '../clean/section';
import { buildCurves, draftCurves, shapeOf } from './build';
import type { CurvesDraft, CurvesSurface } from './build';
import type { CurvesKnots } from './knots';
import { ACROSS } from './section';
import { box, plank, roundTail, shortboard, swallow, winger } from './test-support/boards';
import { centreLines } from './test-support/read';
import type { CurvePoints, CurvesBoard } from './types';

function built(board: CurvesBoard, held?: CurvesKnots): CurvesSurface {
  const r = buildCurves(board, held);
  if (!r.ok) throw new Error(r.message);
  return r.value;
}
const BOARDS = [
  ['a squash', built(shortboard)],
  ['a swallow', built(swallow)],
  ['a round tail', built(roundTail)],
  ['a winger', built(winger)],
  [
    'a squash with a hard tail',
    built({ ...shortboard, edges: [{ seam: 'bottom', hard: 1, places: [0, 0, 0.16, 0.24] }] }),
  ],
  [
    'a swallow with an edge on either side',
    built({
      ...swallow,
      edges: [
        { seam: 'bottom', hard: 1, places: [0, 0, 1, 1] },
        { seam: 'deck', hard: 0.6, places: [0, 0.03, 0.1, 0.3] },
      ],
    }),
  ],
] as const;
const surfacesOf = (c: CurvesDraft): NurbsSurface[] => [
  c.parts.ring.band,
  c.parts.deck.surface,
  c.parts.bottom.surface,
];
const numbersOf = (c: CurvesDraft): number[] =>
  surfacesOf(c).flatMap((s) => [...s.u.knots, ...s.v.knots, ...s.cw]);
/** The most any control of two boards with the same knots is apart, cm. */
function moved(a: CurvesSurface, b: CurvesSurface): number {
  let most = 0;
  surfacesOf(a).forEach((s, k) => {
    const t = surfacesOf(b)[k]!;
    for (let i = 0; i < s.cw.length; i++) most = Math.max(most, Math.abs(s.cw[i]! - t.cw[i]!));
  });
  return most;
}

describe('a stored board’s surface', () => {
  it.each(BOARDS)('keeps inside every limit on %s', (_, { report }) => {
    expect(report.miss!.ring).toBeLessThanOrEqual(CURVES_BUDGET.ring);
    expect(report.miss!.deck).toBeLessThanOrEqual(CURVES_BUDGET.panel);
    expect(report.miss!.bottom).toBeLessThanOrEqual(CURVES_BUDGET.panel);
    expect(report.seam.degrees).toBeLessThanOrEqual(CLEAN_BUDGET.g1Degrees);
    expect(report.cornerFlips).toBe(0);
  });

  it.each(
    BOARDS.flatMap(([name, c]) => [
      [name, c, DISPLAY] as const,
      [`${name}, as coarse as in a drag`, c, DRAG_DISPLAY] as const,
    ]),
  )(
    'is one closed skin on %s: every edge has two triangles, running opposite ways',
    (_, c, detail) => {
      const m = meshClean(c, { detail });
      const ids = new Map<string, number>();
      const id = Array.from({ length: m.vertexCount }, (_, i) => {
        const key = [0, 1, 2].map((q) => m.positions[3 * i + q]! || 0).join(',');
        if (!ids.has(key)) ids.set(key, ids.size);
        return ids.get(key)!;
      });
      const edges = new Map<number, number>();
      for (let t = 0; t < m.indices.length; t += 3) {
        const v = [0, 1, 2].map((q) => id[m.indices[t + q]!]!);
        for (let q = 0; q < 3; q++) {
          const [a, b] = [v[q]!, v[(q + 1) % 3]!];
          const k = Math.min(a, b) * ids.size + Math.max(a, b);
          edges.set(k, (edges.get(k) ?? 0) + (a < b ? 1 : -1));
        }
      }
      expect([...edges.values()].every((n) => n === 0)).toBe(true);
      // no holes through it
      expect(ids.size - edges.size + m.indices.length / 3).toBe(2);
    },
  );

  it.each(BOARDS)(
    'runs along the stored centre lines on %s, end to end, with their curvature',
    (_, c) => {
      const { off, lean, bend } = centreLines(c);
      expect(off).toBeLessThan(0.25 * CURVES_BUDGET.panel);
      expect(lean).toBeLessThan(0.01);
      expect(bend).toBeLessThan(1e-4);
    },
  );

  it.each(BOARDS)(
    'starts at the tail and is as long as stored, but for the nose’s rounding, on %s',
    (_, c) => {
      const { board } = c;
      // a swallow's tips are rounded too
      const tip = c.stretches.at(-1)!.kind === 'crotch' ? board.outline.points[1]!.corner! : 0;
      // to rounding
      expect(c.start).toBeGreaterThan(-1e-12);
      expect(c.start).toBeLessThanOrEqual(tip);
      expect(c.length).toBeLessThan(board.length);
      expect(c.length).toBeGreaterThan(board.length - board.outline.points.at(-1)!.corner!);
    },
  );
});

const nudge = (points: CurvePoints, i: number, by: number): CurvePoints =>
  points.map((p, k) => (k === i ? [p[0], p[1] + by] : p));
const line = (lines: CurvesBoard['deckLines'], k: number, by: number): CurvesBoard['deckLines'] =>
  lines.map((l, i) => (i === k ? { ...l, points: nudge(l.points, 1, by) } : l));
const edits: Record<string, (b: CurvesBoard, by: number) => CurvesBoard> = {
  'the deck': (b, by) => ({ ...b, deck: nudge(b.deck, 2, by) }),
  'the rocker at the tail': (b, by) => ({ ...b, rocker: nudge(b.rocker, 0, by) }),
  // a share of the thickness, which is 6 cm at most
  'a deck line': (b, by) => ({ ...b, deckLines: line(b.deckLines, 1, by / 6) }),
  'the outline': (b, by) => ({
    ...b,
    outline: {
      ...b.outline,
      points: b.outline.points.map((p, i) => (i === 3 ? { ...p, out: p.out + by } : p)),
    },
  }),
  'a corner’s radius': (b, by) => ({
    ...b,
    outline: {
      ...b.outline,
      points: b.outline.points.map((p, i) => (i === 1 ? { ...p, corner: p.corner! + by } : p)),
    },
  }),
  'the rail’s width': (b, by) => ({ ...b, rail: { ...b.rail, band: nudge(b.rail.band, 1, by) } }),
  'the hardness': (b, by) => ({
    ...b,
    rail: { ...b.rail, hardness: nudge(b.rail.hardness, 1, by) },
  }),
  'the tuck’s shape': (b, by) => ({
    ...b,
    rail: { ...b.rail, tuckShape: nudge(b.rail.tuckShape, 1, by) },
  }),
};

describe('the knots held, as in a drag', () => {
  it.each(BOARDS)('give the same surface to the last bit on %s', (_, c) => {
    const again = built(c.board, c.knots);
    expect(again.report.miss).toBeNull();
    expect(numbersOf(again)).toEqual(numbersOf(c));
    expect(again.faces.map((f) => f.kind)).toEqual(c.faces.map((f) => f.kind));
  });

  it.each(Object.keys(edits))(
    'move a little when %s does, and twice as far for twice as much',
    (name) => {
      const c = BOARDS[0][1];
      const by = 1e-3;
      const [one, two] = [by, 2 * by].map((q) =>
        moved(built(edits[name]!(c.board, q), c.knots), c),
      );
      expect(one!).toBeLessThan(5 * by);
      expect(Math.abs(two! / one! - 2)).toBeLessThan(0.02);
    },
  );
});

describe('a step of a drag', () => {
  const drawn = (board: CurvesBoard, last?: CurvesDraft): CurvesDraft => {
    const r = draftCurves(board, last);
    if (!r.ok) throw new Error(r.message);
    return r.value;
  };
  const longer = (b: CurvesBoard, by: number): CurvesBoard => ({
    ...b,
    edges: b.edges.map((e) => {
      const [start, full, fade, end] = e.places;
      return { ...e, places: [start, full, Math.min(1, fade + by), Math.min(1, end + by)] };
    }),
  });

  it.each([BOARDS[3], BOARDS[4], BOARDS[5]])(
    'takes over what it can of the step before, and is what is built without that to the last bit, on %s',
    (_, c) => {
      let last: CurvesDraft = c;
      for (const edit of [...Object.values(edits), longer]) {
        // as a worker gets it: a copy
        const board = structuredClone(edit(last.board, 0.05));
        const step = drawn(board, last);
        const whole = built(board, last.knots);
        expect(numbersOf(step)).toEqual(numbersOf(whole));
        expect(step.knots).toEqual(whole.knots);
        expect([step.start, step.length]).toEqual([whole.start, whole.length]);
        last = step;
      }
    },
  );

  it.each([
    ['the deck', edits['the deck']!, ['bottom']],
    ['a deck line', edits['a deck line']!, ['bottom']],
    // the deck falls by a share of the thickness, so it is made again too
    ['the rocker', edits['the rocker at the tail']!, []],
    ['the rail’s width', edits['the rail’s width']!, ['bottom']],
    ['the tuck’s shape', edits['the tuck’s shape']!, ['deck']],
    ['a hard edge', longer, ['deck', 'bottom', 'ring']],
    ['the outline', edits['the outline']!, []],
  ] as const)('makes only what %s changes', (_, edit, kept) => {
    const c = BOARDS[4][1];
    const { parts } = drawn(edit(c.board, 0.05), c);
    const same = {
      deck: parts.deck === c.parts.deck,
      bottom: parts.bottom === c.parts.bottom,
      ring: parts.ring.smooth === c.parts.ring.smooth,
    };
    expect(
      Object.entries(same)
        .flatMap(([name, is]) => (is ? [name] : []))
        .sort(),
    ).toEqual([...kept].sort());
  });

  it.each([BOARDS[4], BOARDS[5]])(
    'brings in a hard edge that was not there, and takes it out again, on %s',
    (_, c) => {
      const at = (hard: number): CurvesBoard =>
        structuredClone({ ...c.board, edges: c.board.edges.map((e) => ({ ...e, hard })) });
      const soft = built(at(0));
      expect(soft.parts.ring.smooth).toBeUndefined();
      let last: CurvesDraft = soft;
      for (const hard of [0.05, 0.4, 1]) {
        last = drawn(at(hard), last);
        expect(numbersOf(last)).toEqual(numbersOf(built(at(hard), last.knots)));
      }
      // the edge keeps the knots of its first step, when it was hardly there: near enough to draw, as the outline is
      const [a, b] = [last, built(at(1))].map((q) => q.parts.ring.band);
      let most = 0;
      for (let i = 0; i <= 1000; i++)
        for (const v of [1, 1.5, 2, 2.5, 3]) {
          const [p, q] = [a!, b!].map((ring) => surfacePoint(ring, i / 1000, v));
          most = Math.max(most, Math.hypot(p!.x - q!.x, p!.y - q!.y, p!.z - q!.z));
        }
      expect(most).toBeLessThan(0.03);
      expect(numbersOf(drawn(at(0), last))).toEqual(numbersOf(soft));
    },
  );

  it('chooses its knots anew when the outline has another number of pieces', () => {
    const c = BOARDS[1][1];
    const points = c.board.outline.points.map(({ at, out }, i) =>
      // the notch comes to a point, and has no arc any more
      i === 0 ? { at, out } : c.board.outline.points[i]!,
    );
    const board = { ...c.board, outline: { ...c.board.outline, points } };
    expect(numbersOf(drawn(board, c))).toEqual(numbersOf(built(board)));
  });

  it('says why it cannot be made, and the next one is made from the last that could', () => {
    const c = BOARDS[0][1];
    const thin = draftCurves({ ...c.board, deck: c.board.rocker }, c);
    expect(thin.ok).toBe(false);
    if (!thin.ok) expect(thin.code).toBe('heights');
    expect(numbersOf(drawn(c.board, c))).toEqual(numbersOf(c));
  });

  // two hollows and a vee that run off its tail: the edges of the deck and the bottom turn up and down there
  const depth = [
    [0, 0.4],
    [1, 0.4],
  ] as const;
  const hollow = built({
    ...swallow,
    contours: [
      { kind: 'double', from: 0.05, to: 0.75, depth, places: [0, 0, 0.25, 0.45] },
      { kind: 'vee', keel: 0.3, depth, places: [0, 0, 0.2, 0.4] },
    ],
  });
  it.each([...BOARDS, ['a hollow swallow tail', hollow] as const])(
    'is drawn with the outline of %s to 0.3 mm',
    (_, c) => {
      const { us, vs, pos } = halfNet(c, DRAG_DISPLAY).ring;
      const nv = vs.length;
      // the outline, and where the rail meets the deck and the bottom
      for (const j of [0, vs.indexOf(2), nv - 1])
        for (let i = 0; i + 1 < us.length; i++) {
          const [a, b] = [i, i + 1].map((q) =>
            pos.subarray(3 * (q * nv + j), 3 * (q * nv + j) + 3),
          );
          const side = [0, 1, 2].map((q) => b![q]! - a![q]!);
          const long = Math.hypot(...side);
          for (const t of [0.25, 0.5, 0.75]) {
            const p = surfacePoint(c.parts.ring.band, us[i]! + t * (us[i + 1]! - us[i]!), vs[j]!);
            const to = [p.x - a![0]!, p.y - a![1]!, p.z - a![2]!];
            const along = to.reduce((sum, v, q) => sum + (v * side[q]!) / long, 0);
            expect(Math.sqrt(Math.max(0, Math.hypot(...to) ** 2 - along ** 2))).toBeLessThan(0.03);
          }
        }
    },
  );
});

describe('volume and area against closed forms', () => {
  // a flat plank with rounded corners and one rail all round: 180 by 48 by 6
  const [L, HALF, R, T] = [180, 24, 14, 6];
  const smooth = plank({ length: L, outline: box(HALF, R), thick: T });
  const hard: CurvesBoard = {
    ...smooth,
    edges: [
      { seam: 'bottom', hard: 1, places: [0, 0, 1, 1] },
      { seam: 'deck', hard: 0.4, places: [0, 0, 1, 1] },
    ],
  };
  const outline = { area: L * 2 * HALF - (4 - Math.PI) * R * R };

  /** The integrals along the exact section at s of `z d(dist)` and of the area it sweeps, 1 - k dist to a cm. */
  const { nodes, weights } = gaussLegendre(8);
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  function around(controls: Float64Array, k: number): { under: number; swept: number } {
    const curve = makeCurve({ dim: 2, basis: ACROSS, points: controls });
    const d = new Float64Array(4);
    let [under, swept] = [0, 0];
    for (let i = 0; i < 6; i++)
      nodes.forEach((t, q) => {
        curveEvalInto(curve, 1 + (i + 0.5 + 0.5 * t) / 3, 1, d, 0, sc);
        const w = (weights[q]! / 6) * (1 - k * d[0]!);
        under -= w * d[1]! * d[2]!;
        swept += w * Math.hypot(d[2]!, d[3]!);
      });
    return { under, swept };
  }
  /** The exact board, half by half round its outline: the flat middle and what stands outside it. */
  function exact(board: CurvesBoard): { volume: number; area: number } {
    const { plan, section } = shapeOf(board);
    const p = { x: 0, y: 0, tx: 0, ty: 0, k: 0 };
    let [volume, area] = [0, 0];
    for (const { l0, l1, at } of plan.segments)
      for (let i = 0; i < 40; i++)
        nodes.forEach((t, q) => {
          const l = l0 + ((l1 - l0) * (i + 0.5 + 0.5 * t)) / 40;
          const w = ((l1 - l0) / 80) * weights[q]!;
          at(l, p);
          const { controls, change } = section(l / plan.length);
          const { under, swept } = around(
            controls.map((v, i) => v + (change?.[i] ?? 0)),
            p.k,
          );
          const [band, tuck] = [controls[0]!, controls[2 * (ACROSS.count - 1)]!];
          const strip = (width: number): number => width * (1 - 0.5 * p.k * width);
          volume += w * (under - T * strip(band));
          area += w * (swept - strip(band) - strip(tuck));
        });
    return { volume: T * outline.area + 2 * volume, area: 2 * outline.area + 2 * area };
  }

  it.each([
    ['smooth', smooth],
    ['with hard edges all round', hard],
  ])('the volume and the area of a flat plank, %s', (_, board) => {
    const [m, e] = [measureClean(built(board)), exact(board)];
    expect(m.open).toBeLessThan(1e-9);
    expect(Math.abs(m.centreX - L / 2)).toBeLessThan(1e-6);
    expect(Math.abs(m.planArea / outline.area - 1)).toBeLessThan(1e-6);
    expect(Math.abs(m.volume / e.volume - 1)).toBeLessThan(1e-6);
    expect(Math.abs(m.surfaceArea / e.area - 1)).toBeLessThan(1e-5);
  });

  it('are nearer each time every span is halved', () => {
    const halved = (places: readonly number[], from: number, to: number): number[] => {
      const all = [from, ...places, to];
      return all.flatMap((p, i) => (i === 0 ? [] : [0.5 * (all[i - 1]! + p), p])).slice(0, -1);
    };
    const finer = (k: CurvesKnots): CurvesKnots => ({
      ...k,
      ring: halved(k.ring, 0, k.segments),
      deck: { ...k.deck, across: halved(k.deck.across, 0, 0.5) },
      bottom: { ...k.bottom, across: halved(k.bottom.across, 0, 0.5) },
    });
    const e = exact(smooth);
    const off: number[] = [];
    let { knots } = built(smooth);
    for (let i = 0; i < 3; i++) {
      off.push(Math.abs(measureClean(built(smooth, knots)).volume - e.volume));
      knots = finer(knots);
    }
    expect(off[0]! / off[1]!).toBeGreaterThan(10);
    expect(off[1]! / off[2]!).toBeGreaterThan(12);
  });
});

it('is drawn with a flat deck and bottom right up to a hard edge, at their corners too', () => {
  const board = plank({ edges: [{ seam: 'bottom', hard: 1, places: [0, 0, 1, 1] }] });
  const { normals, face, vertexCount } = meshClean(built(board));
  const up = (part: number): number[] =>
    Array.from({ length: vertexCount }, (_, i) => i)
      .filter((i) => face[i] === part)
      .map((i) => normals[3 * i + 2]!);
  for (const [part, way] of [
    [CLEAN_FACE.deck, 1],
    [CLEAN_FACE.bottom, -1],
  ] as const) {
    expect(up(part).length).toBeGreaterThan(100);
    for (const z of up(part)) expect(z).toBeCloseTo(way, 6);
  }
});

it('has sections and a thickness wherever it is cut', () => {
  const c = BOARDS[1][1];
  for (const x of [0.5, 2, 4, 6, 60, 120, 180, 187.5]) {
    const s = sectionClean(c, x);
    expect(s.length).toBeGreaterThan(20);
    expect(probeClean(c, x, 9).length).toBeGreaterThan(0);
  }
});
