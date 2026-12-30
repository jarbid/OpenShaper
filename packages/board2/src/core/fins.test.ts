// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { cutClean } from '../clean';
import { STARTERS } from '../starters';
import { buildCurves, draftCurves } from './build';
import type { CurvesDraft } from './build';
import { planFins } from './fin-plan';
import { standFins, type FinBody, type StandingFin } from './fins';
import { readOutline } from './outline-reader';
import { box, halfSwallow, plank } from './test-support/boards';
import type { CurvePoints, CurvesBoard, Fin, FinSet } from './types';

const starter = (name: string): CurvesBoard => STARTERS.find((s) => s.name === name)!.board;
const side = (at: number, inset = 3.2, over: Partial<Fin> = {}): Fin => ({
  where: 'pair',
  at,
  inset,
  base: 12,
  depth: 11.4,
  sweep: 0,
  toe: 3,
  cant: 6,
  blade: 'side',
  foil: '80/20',
  ...over,
});
const centre = (at: number, over: Partial<Fin> = {}): Fin =>
  side(at, 0, { where: 'centre', toe: 0, cant: 0, foil: '50/50', ...over });
const set = (...fins: Fin[]): FinSet => ({ system: 'futures', fins });
const all = (value: number): CurvePoints => [
  [0, value],
  [1, value],
];
const shortboard = starter('Shortboard');
const thruster = set(side(28 / 180.34), centre(9 / 180.34));

const drawn = (board: CurvesBoard): CurvesDraft => {
  const r = draftCurves(board);
  if (!r.ok) throw new Error(r.message);
  return r.value;
};

/** Six times the volume inside, plus when the triangles face out; and every edge walked once each way. */
function closed({ positions: p, indices }: FinBody): { volume: number; open: number } {
  let volume = 0;
  const edges = new Map<string, number>();
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    const at = (v: number, k: number): number => p[3 * v + k]!;
    volume +=
      at(a, 0) * (at(b, 1) * at(c, 2) - at(b, 2) * at(c, 1)) +
      at(a, 1) * (at(b, 2) * at(c, 0) - at(b, 0) * at(c, 2)) +
      at(a, 2) * (at(b, 0) * at(c, 1) - at(b, 1) * at(c, 0));
    for (const [i, j] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const key = i < j ? `${i} ${j}` : `${j} ${i}`;
      edges.set(key, (edges.get(key) ?? 0) + (i < j ? 1 : -1));
    }
  }
  return { volume: volume / 6, open: [...edges.values()].filter((v) => v !== 0).length };
}

/** The farthest vertex from the board: the fin's tip. */
const tipOf = ({ body }: StandingFin): [number, number, number] => {
  const p = body.positions;
  let low = 0;
  for (let i = 3; i < p.length; i += 3) if (p[i + 2]! < p[low + 2]!) low = i;
  return [p[low]!, p[low + 1]!, p[low + 2]!];
};

/** The bottom's height at (x, across) as the surface's own section gives it. */
function heightAt(c: CurvesDraft, x: number, across: number): number {
  const { line: left, right } = cutClean(c, x);
  const [line, y] = right && across < 0 ? [right.line, -across] : [left, across];
  for (let i = 2; i < line.length; i += 2) {
    const [y0, z0, y1, z1] = [line[i - 2]!, line[i - 1]!, line[i]!, line[i + 1]!];
    if ((y0 - y) * (y1 - y) <= 0 && y1 !== y0) return z0 + ((y - y0) / (y1 - y0)) * (z1 - z0);
  }
  throw new Error('not on the section');
}

describe('standFins', () => {
  it('stands a thruster: pairs mirrored, toed to the nose and leant out, bodies closed', () => {
    const { fins, warnings } = standFins(drawn({ ...shortboard, fins: thruster }));
    expect(warnings).toEqual([]);
    expect(fins.map((f) => f.name)).toEqual(['side left fin', 'side right fin', 'centre fin']);
    const [left, right, middle] = fins as [StandingFin, StandingFin, StandingFin];
    // the front turns in by the toe, about the back
    expect(left.back[1]).toBeGreaterThan(0);
    expect(left.front[1]).toBeCloseTo(left.back[1] - 12 * Math.sin((3 * Math.PI) / 180), 10);
    expect(right.front[1]).toBeCloseTo(-left.front[1], 10);
    // the tip leans out
    expect(tipOf(left)[1]).toBeGreaterThan(left.back[1]);
    expect(tipOf(right)[1]).toBeLessThan(right.back[1]);
    for (const f of fins) {
      expect(closed(f.body).open).toBe(0);
      expect(closed(f.body).volume).toBeGreaterThan(10);
      expect(f.pockets.length).toBe(1);
    }
    expect(closed(left.body).volume).toBeCloseTo(closed(right.body).volume, 3);
    expect(middle.pockets[0]!.name).toBe('Centre fin box');
    // Futures: the front box is deep, the centre one shallow
    expect(left.pockets[0]!.layers.map((l) => l.depth)).toEqual([0.2, 1.9]);
    expect(middle.pockets[0]!.layers.map((l) => l.depth)).toEqual([0.2, 1.27]);
  });

  it('stands on the bottom as it is, along the whole base, on a built board and on a draft', () => {
    for (const name of ['Shortboard', 'Fish', 'Longboard']) {
      const board = starter(name);
      const fins = set(side(16 / board.length, 3.2, { base: 18, blade: 'keel' }));
      const built = buildCurves({ ...board, fins });
      if (!built.ok) throw new Error(built.message);
      for (const c of [built.value, drawn({ ...board, fins })]) {
        const [left] = standFins(c).fins as [StandingFin];
        const p = left.body.positions;
        // the first row of the body is its root: 24 vertices round it
        for (let i = 0; i < 24; i++) {
          const [x, y, z] = [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
          expect(Math.abs(z - heightAt(c, x, y)), `${name} at ${x}`).toBeLessThan(0.02);
        }
      }
    }
  });

  it('shows each box as a flat face on the bottom, facing out of it, and its slots on that', () => {
    const c = drawn({ ...shortboard, fins: { ...thruster, system: 'fcs-ii' } });
    for (const { mouths, slots } of standFins(c).fins) {
      /** The area in plan of its triangles, plus where they face down. */
      const area = ({ positions: p, indices }: FinBody): number => {
        let sum = 0;
        for (let t = 0; t < indices.length; t += 3) {
          const [a, b, d] = [0, 1, 2].map((k) => 3 * indices[t + k]!) as [number, number, number];
          sum -=
            ((p[b]! - p[a]!) * (p[d + 1]! - p[a + 1]!) -
              (p[d]! - p[a]!) * (p[b + 1]! - p[a + 1]!)) /
            2;
        }
        return sum;
      };
      // the FCS II plug is 110 by 37.5 mm and narrower in the middle; its two slots are 6.5 wide
      expect(area(mouths)).toBeGreaterThan(11 * 2.65);
      expect(area(mouths)).toBeLessThan(11 * 3.75);
      expect(area(slots)).toBeCloseTo((4.55 + 3.4) * 0.65 - (4 - Math.PI) * 2 * 0.325 ** 2, 1);
      const p = mouths.positions;
      for (let i = 0; i < p.length; i += 9)
        expect(
          Math.abs(p[i + 2]! + 0.01 - heightAt(c, p[i]!, Math.abs(p[i + 1]!) + 1e-9)),
        ).toBeLessThan(0.02);
    }
    const bare = standFins(drawn({ ...shortboard, fins: { ...thruster, system: 'glass-on' } }));
    expect(bare.fins.map((f) => f.mouths.indices.length)).toEqual([0, 0, 0]);
  });

  it('ends the face of a box where the bottom does, on a fin moved past the tail', () => {
    const at0: FinSet = {
      system: 'futures',
      fins: thruster.fins.map((f) => (f.where === 'pair' ? { ...f, at: 0, inset: 3 } : f)),
    };
    const c = drawn({ ...shortboard, fins: at0 });
    const [left] = standFins(c).fins;
    const highest = (p: Float32Array): number => Math.max(...p.filter((_, i) => i % 3 === 2));
    // the flange starts behind the tail: what is left of its face lies no higher than the bottom at the very end
    expect(Math.min(...left!.mouths.positions.filter((_, i) => i % 3 === 0))).toBeGreaterThan(0);
    expect(left!.mouths.indices.length).toBeGreaterThan(30);
    expect(highest(left!.mouths.positions)).toBeLessThan(heightAt(c, 0.01, 4));
  });

  it('hangs a fin straight down by its depth under a flat bottom', () => {
    const flat: CurvesBoard = {
      ...shortboard,
      rocker: [
        [0, 0],
        [1, 0],
      ],
      deck: [
        [0, 6],
        [1, 6],
      ],
      bottomLines: shortboard.bottomLines.map(({ share }) => ({
        share,
        points: [
          [0, 0],
          [1, 0],
        ],
      })),
      fins: set(centre(0.2), side(0.3, 3, { toe: 0, cant: 30 })),
    };
    const [middle, left] = standFins(drawn(flat)).fins as [StandingFin, StandingFin];
    expect(tipOf(middle)[2]).toBeCloseTo(-11.4, 2);
    expect(tipOf(left)[2]).toBeCloseTo(-11.4 * Math.cos(Math.PI / 6), 1);
    expect(tipOf(left)[1] - left.back[1]).toBeCloseTo(11.4 * Math.sin(Math.PI / 6), 1);
    expect(left.pockets[0]!.inward[2]).toBeCloseTo(1, 6);
  });

  it('says where a fin does not fit, and still stands it', () => {
    const warned = (board: CurvesBoard, ...fins: Fin[]) => {
      const r = standFins(drawn({ ...board, fins: set(...fins) }));
      expect(r.fins.length).toBeGreaterThan(0);
      return r.warnings.map((w) => w.text).join(' ');
    };
    expect(warned(shortboard, side(0.3, 0.2))).toContain('hang over the rail');
    // a long box reaches behind a fin that is near the tail
    expect(warned(shortboard, centre(0.03, { blade: 'single' }))).toContain(
      'its box hangs over the end of the board',
    );
    const fish = starter('Fish');
    expect(warned(fish, centre(5 / fish.length))).toContain('over the notch of the tail');
    expect(warned(fish, side(20 / fish.length))).toBe('');
  });

  it('stands on a vee and a concave run off the tail, and reads the foam left over them for its box', () => {
    const contours: CurvesBoard['contours'] = [
      { kind: 'concave', depth: all(0.6), out: 0.7, places: [0, 0, 0.55, 0.8] },
      { kind: 'vee', keel: 0.3, depth: all(0.8), places: [0, 0, 0.3, 0.5] },
    ];
    const fins = set(side(28 / shortboard.length, 3.2, { base: 12 }));
    const c = drawn({ ...shortboard, contours, fins });
    const [left] = standFins(c).fins as [StandingFin];
    const [plain] = standFins(drawn({ ...shortboard, fins })).fins as [StandingFin];
    const p = left.body.positions;
    for (let i = 0; i < 24; i++)
      expect(Math.abs(p[3 * i + 2]! - heightAt(c, p[3 * i]!, p[3 * i + 1]!))).toBeLessThan(0.02);
    expect(Math.abs(left.pockets[0]!.at[2] - plain.pockets[0]!.at[2])).toBeGreaterThan(0.2);
    expect(standFins(c).warnings).toEqual([]);
    // nearer the tail the board is thin, and what the hollow and the vee take leaves less than the box is deep
    const near = set(side(10 / shortboard.length, 3.2, { base: 12 }));
    const said = (board: CurvesBoard) => standFins(drawn(board)).warnings.map((w) => w.text);
    expect(said({ ...shortboard, fins: near })).toEqual([]);
    expect(said({ ...shortboard, contours, fins: near })).toEqual([
      'The side fins: their boxes are deeper than the board is thick there.',
    ]);
  });

  it('stands a fin alone on its side, named and checked by itself', () => {
    const at = 28 / shortboard.length;
    const pair = side(at);
    const both = standFins(drawn({ ...shortboard, fins: set(pair) }));
    const alone = standFins(
      drawn({ ...shortboard, fins: set({ ...pair, where: 'left' }, { ...pair, where: 'right' }) }),
    );
    expect(alone.fins).toEqual(both.fins.map((f, fin) => ({ ...f, fin })));
    // one more on the right only, behind the pair: there it is a quad's rear with the shallow box
    const rear = side(16 / shortboard.length, 0.2, { where: 'right' });
    const { fins, warnings } = standFins(drawn({ ...shortboard, fins: set(pair, rear) }));
    expect(fins.map((f) => f.name)).toEqual(['side left fin', 'front right fin', 'rear right fin']);
    expect(fins.map((f) => f.pockets[0]!.layers[1]!.depth < 1.5)).toEqual([false, false, true]);
    expect(warnings).toEqual([
      { fin: 1, text: 'The rear right fin: its base hangs over the rail.' },
    ]);
  });

  it('is measured in from the outline of its own side', () => {
    const plans = planFins(set(side(0.2), centre(0.1)), 180, (_, which) =>
      which === 'left' ? 20 : 17,
    );
    expect(plans.map((p) => p.back[1])).toEqual([16.8, -13.8, 0]);
  });

  it('stands each fin of a pair by itself where the sides of the board differ', () => {
    const at = 26 / halfSwallow.length;
    // a hollow under the right fin alone
    const contours: CurvesBoard['contours'] = [
      {
        ...{ kind: 'double', from: 0.1, to: 0.95, depth: all(0.5), places: [0, 0, 0.3, 0.5] },
        side: 'right',
      },
    ];
    const c = drawn({ ...halfSwallow, contours, fins: set(side(at), centre(9 / 180)) });
    const { fins, warnings } = standFins(c);
    expect(warnings).toEqual([]);
    const [left, right, middle] = fins as [StandingFin, StandingFin, StandingFin];
    const own = [halfSwallow.outline, halfSwallow.right.outline].map((o) =>
      readOutline(o, halfSwallow.length).outAt(at),
    );
    expect(left.back[1]).toBeCloseTo(own[0]! - 3.2, 10);
    expect(right.back[1]).toBeCloseTo(3.2 - own[1]!, 10);
    for (const { body, pockets } of [left, right, middle]) {
      expect(closed(body).open).toBe(0);
      expect(closed(body).volume).toBeGreaterThan(10);
      const p = body.positions;
      for (let i = 0; i < 24; i++) {
        const [x, y, z] = [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
        expect(Math.abs(z - heightAt(c, x, y))).toBeLessThan(0.02);
      }
      // the box is square to the bottom it is cut into
      const { at: mouth, along, inward } = pockets[0]!;
      for (const step of [-0.5, 0.5]) {
        const [x, y] = [mouth[0] + step * along[0], mouth[1] + step * along[1]];
        expect(Math.abs(mouth[2] + step * along[2] - heightAt(c, x, y))).toBeLessThan(0.02);
      }
      expect(inward[2]).toBeGreaterThan(0.9);
    }
    expect(right.pockets[0]!.at[2] - left.pockets[0]!.at[2]).toBeGreaterThan(0.1);
  });

  it('says of each fin of such a pair by itself what does not fit', () => {
    const said = (cm: number) =>
      standFins(drawn({ ...halfSwallow, fins: set(side(cm / halfSwallow.length)) })).warnings;
    const right = { fin: 0, text: 'The side right fin: its base hangs over the end of the board.' };
    // the left tail tip reaches 4 cm further back than the right half does
    // there the left fin's base is on the board, and the flange of its box reaches back over the notch
    expect(said(2)).toEqual([
      { fin: 0, text: 'The side left fin: its box hangs over the notch of the tail.' },
      right,
    ]);
    const left = 'The side left fin: its base hangs over the notch of the tail.';
    expect(said(1)).toEqual([{ fin: 0, text: left }, right]);
  });

  describe('on a flat plank 40 wide and 3 thick with two flat grooves on each side, 5 mm deep', () => {
    /** The lines of the set, from the stringer out: a groove's inner lip, its floor from there to there, its outer lip. */
    // wide enough that a box, 3.2 across, has room on each floor and on the flat between
    const [wide, land, wall] = [4.5, 0.8, 0.1];
    const [first, second] = [1, 1 + (1 + land) * wide].map((lip) =>
      [0, wall, 1 - wall, 1].map((t) => lip + t * wide),
    ) as [number[], number[]];
    const outer = second[3]! / 20;
    const grooved = (...fins: Fin[]): CurvesBoard => ({
      ...plank({ length: 100, outline: box(20, 4), thick: 3, band: 1.5, tuck: 0.3 }),
      edges: [{ seam: 'bottom', hard: 1, places: [0, 0, 0.2, 0.3] }],
      contours: [
        {
          ...{ kind: 'channels', each: 2, profile: 'flat', wall, land, depth: all(0.5) },
          ...{ front: [0.05, outer], back: [0.05, outer], places: [0, 0, 0.6, 0.8] },
        },
      ],
      fins: set(...fins),
    });
    /** A pair whose bases run straight along the board, so far out from the stringer. */
    const out = (y: number, over: Partial<Fin> = {}): Fin =>
      side(0.2, 20 - y, { toe: 0, cant: 0, ...over });
    const said = (board: CurvesBoard): string[] =>
      standFins(drawn(board)).warnings.map((w) => w.text);

    it('stands on the floor of a groove and on the flat between two, with its box as deep from there', () => {
      for (const [y, z] of [
        [(first[1]! + first[2]!) / 2, 0.5],
        [(first[3]! + second[0]!) / 2, 0],
        [(second[1]! + second[2]!) / 2, 0.5],
        [second[3]! + 2, 0],
      ] as const) {
        const { fins, warnings } = standFins(drawn(grooved(out(y))));
        expect(warnings).toEqual([]);
        expect(fins).toHaveLength(2);
        for (const { body, pockets } of fins) {
          for (let i = 0; i < 24; i++) expect(body.positions[3 * i + 2]).toBeCloseTo(z, 3);
          expect(Math.min(...body.positions.filter((_, i) => i % 3 === 2))).toBeCloseTo(
            z - 11.4,
            1,
          );
          const { at, inward, layers } = pockets[0]!;
          const { depth } = layers.at(-1)!;
          expect(at[2]).toBeCloseTo(z, 3);
          expect(inward[2]).toBeCloseTo(1, 5);
          expect(at[2] + depth * inward[2]).toBeCloseTo(z + 1.9, 3);
        }
      }
    });

    it('has the foam over the floor for a box in a groove', () => {
      const thin = (y: number): CurvesBoard => ({
        ...grooved(out(y)),
        deck: all(2.3),
      });
      // 2.3 takes a box 1.9 deep, and 1.8 does not
      expect(said(thin(second[3]! + 2))).toEqual([]);
      expect(said(thin((first[1]! + first[2]!) / 2))).toEqual([
        'The side fins: their boxes are deeper than the board is thick there.',
      ]);
    });

    it('says so where a box lies across an edge of a channel, after a box that hangs over the board', () => {
      const lies = 'The side fins: their boxes lie across the edge of a channel.';
      for (const y of [first[0]!, first[2]!, second[3]!])
        expect(said(grooved(out(y)))).toEqual([lies]);
      const { fins } = standFins(drawn(grooved(out(first[3]!))));
      // the foil stands on both sides of the lip
      const roots = Array.from({ length: 24 }, (_, i) => fins[0]!.body.positions[3 * i + 2]!);
      expect(Math.min(...roots)).toBeCloseTo(0, 3);
      expect(Math.max(...roots)).toBeGreaterThan(0.05);
      expect(closed(fins[0]!.body).open).toBe(0);
      // a base that only crosses one
      const glassed = {
        ...grooved(),
        fins: { ...set(out(first[3]!, { toe: 10 })), system: 'glass-on' },
      } as const;
      expect(said(glassed)).toEqual([]);
      // the channels are gone at 80 % of the board
      expect(said(grooved(out(first[0]!, { at: 0.85 })))).toEqual([]);
      // a centre fin's box over the two inner lips
      const narrow = grooved(centre(0.2, { blade: 'single' }));
      const near = narrow.contours!.map((c) => ({
        ...c,
        front: [0.016, outer],
        back: [0.016, outer],
      }));
      expect(said({ ...narrow, contours: near as CurvesBoard['contours'] })).toEqual([
        'The centre fin: its box lies across the edge of a channel.',
      ]);
      expect(said(grooved(out(first[0]!, { at: 0.01, base: 8 })))).toEqual([
        'The side fins: their boxes hang over the end of the board.',
      ]);
    });
  });

  it('has no fins where the board has none', () => {
    const { fins: _fins, ...bare } = shortboard;
    expect(standFins(drawn(bare))).toEqual({ fins: [], warnings: [] });
  });
});
