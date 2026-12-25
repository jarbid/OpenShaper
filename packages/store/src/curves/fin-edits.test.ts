// SPDX-License-Identifier: GPL-3.0-or-later
import type { CurvesBoard } from '@openshaper/board2/core';
import { STARTERS } from '@openshaper/board2/starters';
import { describe, expect, it } from 'vitest';
import { finsOf, moveFin, readFins, setFinNumber, setFins, setFinSystem } from './fin-edits';
import { FIN_CHOICES, type FinPresetId } from './fin-numbers';
import { moveEdge, tailEdge } from './edge-edits';
import { setRails } from './rail-edits';
import { reader } from './test-support/reader';

const starter = (name: string): CurvesBoard => STARTERS.find((s) => s.name === name)!.board;
const INCH = 2.54;
const sixFoot: CurvesBoard = { ...starter('Shortboard'), length: 72 * INCH };
const backs = (b: CurvesBoard): number[] => finsOf(b).map((f) => (f.at * b.length) / INCH);

describe('the fin setups', () => {
  it('stands a 6’0 thruster at the research’s places, and reads every setup back', () => {
    const thruster = setFins(sixFoot, 'thruster');
    expect(backs(thruster)[0]).toBeCloseTo(11, 10);
    expect(backs(thruster)[1]).toBeCloseTo(3.5, 10);
    expect(thruster.fins!.system).toBe('fcs-ii');
    for (const { id } of FIN_CHOICES)
      expect(readFins(setFins(starter('Longboard'), id)), id).toEqual({ id, usual: true });
  });

  it('moves a centre fin forward for a notch, and never leaves it over the cut', () => {
    const fish = starter('Fish');
    const notch = fish.outline.points[0]!.at * fish.length;
    const centre = finsOf(setFins(fish, 'thruster')).at(-1)!;
    expect(centre.at * fish.length).toBeGreaterThanOrEqual(notch + INCH - 1e-9);
  });

  it('says when a number is no longer usual, and a board of other fins is the shaper’s own', () => {
    const quad = setFins(sixFoot, 'quad');
    const toed = setFinNumber(quad, 0, 'toe', 4, reader);
    expect(readFins(toed)).toEqual({ id: 'quad', usual: false });
    const three = { ...quad, fins: { ...quad.fins!, fins: [...finsOf(quad), finsOf(quad)[0]!] } };
    expect(readFins(three)).toEqual({ id: null, usual: false });
    expect(setFins(quad, 'quad')).toBe(quad);
  });

  it('takes a move of a fifth of a millimetre, and the setup chosen again takes it back', () => {
    const b = setFins(sixFoot, 'twin');
    const moved = setFinNumber(b, 0, 'fromTail', finsOf(b)[0]!.at * b.length + 0.02, reader);
    expect(moved).not.toBe(b);
    expect(setFins(moved, 'twin')).toEqual(b);
  });

  it('holds a dragged fin on the board and inside the outline', () => {
    const b = setFins(sixFoot, 'twin');
    const off = moveFin(b, 0, -20, -5, reader);
    expect(finsOf(off)[0]!.at).toBe(0);
    expect(finsOf(off)[0]!.inset).toBe(0);
    const far = finsOf(moveFin(b, 0, 1000, 1000, reader))[0]!;
    expect(far.at * b.length + far.base).toBeCloseTo(b.length, 8);
    expect(setFinSystem(b, 'futures').fins!.system).toBe('futures');
  });
});

describe('the hard edge that follows the fins', () => {
  const edgeAt = (b: CurvesBoard): [number, number] => {
    const [, , fade, end] = tailEdge(b)!.places;
    return [fade * b.length, end * b.length];
  };
  const following = (): CurvesBoard => ({
    ...sixFoot,
    edges: [{ seam: 'bottom', hard: 1, places: [0, 0, 0.3, 0.4], follows: 'fins' }],
  });
  const front = (b: CurvesBoard): number => {
    const f = finsOf(b)[0]!;
    return f.at * b.length + f.base;
  };

  it('fades from the front fins over 15 cm, with the setup and with a drag', () => {
    for (const id of ['thruster', 'twin', '2+1'] as const satisfies FinPresetId[]) {
      const b = setFins(following(), id);
      expect(edgeAt(b)[0], id).toBeCloseTo(front(b), 8);
      expect(edgeAt(b)[1], id).toBeCloseTo(front(b) + 15, 8);
      const moved = moveFin(b, 0, 40, 3, reader);
      expect(edgeAt(moved)[0]).toBeCloseTo(front(moved), 8);
    }
  });

  it('stays where it is with no pair of fins, and after a hand has moved it', () => {
    const none = setFins(following(), 'none');
    expect(none.edges).toEqual(following().edges);
    expect(setFins(following(), 'single').edges).toEqual(following().edges);
    const dragged = moveEdge(following(), 'fade', 60);
    expect(tailEdge(dragged)!.follows).toBeUndefined();
    expect(setFins(dragged, 'quad').edges).toEqual(dragged.edges);
  });

  it('follows from the start on a new edge', () => {
    const b = setFins({ ...sixFoot, edges: [] }, 'thruster');
    expect(b.edges).toEqual([]);
    const hard = setRails(b, '60-40-hard');
    expect(tailEdge(hard)!.follows).toBe('fins');
    expect(edgeAt(hard)[0]).toBeCloseTo(front(b), 8);
  });
});
