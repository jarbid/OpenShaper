// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The length and the width of the whole board: the number asked for is the number the board then has, everything on the
 * board goes with it, the usual choices stay the usual ones, and the engine builds what comes out.
 */
import type { RailsBoard } from '@openshaper/board2';
import { getLength, getMaxWidth } from '@openshaper/kernel';
import { describe, expect, it } from 'vitest';
import { boardRocker, boardThickness } from './board-dials';
import {
  LENGTH_RANGE,
  WIDTH_RANGE,
  boardLength,
  boardWidth,
  setBoardLength,
  setBoardWidth,
} from './board-size';
import { scaleRails } from './edits';
import { chainWidest } from './measure';
import { PRESETS, presetsOf, withPresets, type PresetChoices, type PresetFeature } from './presets';
import { projectRails } from './project';
import { createRailsStore } from './rails-store';
import { closedVerdict } from './test-support/closed';
import { MADE_NAMES, TEMPLATE_NAMES, fixtureBoard } from './test-support/fixtures';

const NAMES = [...MADE_NAMES, ...TEMPLATE_NAMES];
const FEATURES = Object.keys(PRESETS) as PresetFeature[];

/** A choice of every list, as a new shortboard has them. */
const USUAL: PresetChoices = {
  tail: 'squash',
  fins: 'thruster',
  noseRocker: 'medium',
  tailRocker: 'medium',
  deck: 'medium',
  rails: '60-40-hard',
  bottom: 'single-double',
};

const storeWith = (doc: RailsBoard) => {
  const store = createRailsStore();
  store.getState().loadDoc(doc);
  return store.getState;
};

/** The features of `doc` that are exactly one of their choices, every number of it. */
const exact = (doc: RailsBoard): PresetFeature[] =>
  FEATURES.filter((f) => {
    const list = presetsOf(f);
    const id = list.read(doc);
    return id !== null && list.apply(doc, id) === doc;
  });

describe('the widest point of an outline', () => {
  it('is found between the knots, exactly', () => {
    // the parabola y = 20 - (x - 60)^2 / 100 over 0..100, as one cubic
    const y = (x: number): number => 20 - (x - 60) ** 2 / 100;
    const slope = (x: number): number => (60 - x) / 50;
    const outline = {
      knots: [
        {
          p: [0, y(0)] as const,
          in: [0, y(0)] as const,
          out: [100 / 3, y(0) + (100 / 3) * slope(0)] as const,
          smooth: false,
        },
        {
          p: [100, y(100)] as const,
          in: [200 / 3, y(100) - (100 / 3) * slope(100)] as const,
          out: [100, y(100)] as const,
          smooth: false,
        },
      ],
    };
    const widest = chainWidest(outline);
    expect(widest.x).toBeCloseTo(60, 10);
    expect(widest.half).toBeCloseTo(20, 12);
  });
});

describe.each(NAMES)('%s', (name) => {
  const doc = fixtureBoard(name);

  it('reads the length and the width the specs show', () => {
    const b = projectRails(doc);
    expect(boardLength(doc).value).toBeCloseTo(getLength(b), 9);
    // the specs sample the outline, so theirs may miss the widest point by a hair
    expect(boardWidth(doc).value - getMaxWidth(b)).toBeGreaterThanOrEqual(-1e-9);
    expect(boardWidth(doc).value).toBeCloseTo(getMaxWidth(b), 3);
  });

  it('is as long as asked, with everything along it at the same share, and as wide and as thick as before', () => {
    const was = boardLength(doc).value;
    for (const share of [0.9, 1.13]) {
      const next = setBoardLength(doc, was * share);
      expect(boardLength(next).value).toBeCloseTo(was * share, 9);
      expect(boardWidth(next).value).toBeCloseTo(boardWidth(doc).value, 9);
      expect(boardThickness(next).value).toBeCloseTo(boardThickness(doc).value, 9);
      next.stations.forEach((s, i) => {
        expect(s.x).toBeCloseTo(doc.stations[i]!.x * share, 9);
        expect(s.plus).toBe(doc.stations[i]!.plus);
      });
      next.features.forEach((f, i) =>
        f.depth.keys.forEach((k, j) =>
          expect(k.s).toBeCloseTo(doc.features[i]!.depth.keys[j]!.s * share, 9),
        ),
      );
    }
  });

  it('is as wide as asked, its rails in the same proportion, and as long and as thick as before', () => {
    const was = boardWidth(doc).value;
    for (const share of [0.92, 1.08]) {
      const next = setBoardWidth(doc, was * share);
      expect(boardWidth(next).value).toBeCloseTo(was * share, 9);
      expect(boardLength(next).value).toBe(boardLength(doc).value);
      expect(next.rocker).toEqual(doc.rocker);
      expect(next.deck).toEqual(doc.deck);
    }
  });

  it('changes nothing for the number it has, or for no number', () => {
    expect(setBoardLength(doc, boardLength(doc).value)).toBe(doc);
    expect(setBoardWidth(doc, boardWidth(doc).value)).toBe(doc);
    expect(setBoardLength(doc, NaN)).toBe(doc);
    expect(setBoardWidth(doc, NaN)).toBe(doc);
  });

  it('is held to the range of its dial, which always holds the board it is on', () => {
    expect(boardLength(setBoardLength(doc, 9999)).value).toBeCloseTo(LENGTH_RANGE.max, 9);
    expect(boardLength(setBoardLength(doc, 1)).value).toBeCloseTo(LENGTH_RANGE.min, 9);
    expect(boardWidth(setBoardWidth(doc, 9999)).value).toBeCloseTo(WIDTH_RANGE.max, 9);
    expect(boardWidth(setBoardWidth(doc, 1)).value).toBeCloseTo(WIDTH_RANGE.min, 9);
    const long = scaleRails(doc, 3, 1, 1);
    expect(boardLength(long).max).toBe(boardLength(long).value);
  });
});

describe('the usual choices', () => {
  const doc = withPresets(fixtureBoard('shortboard'), USUAL);

  it('stay the usual ones: every feature that was exactly its choice still is', () => {
    expect(exact(doc)).toEqual(FEATURES);
    for (const next of [
      setBoardLength(doc, 1.1 * boardLength(doc).value),
      setBoardLength(doc, 0.93 * boardLength(doc).value),
      setBoardWidth(doc, 1.08 * boardWidth(doc).value),
      setBoardWidth(doc, 0.94 * boardWidth(doc).value),
    ]) {
      expect(exact(next)).toEqual(FEATURES);
      for (const f of FEATURES) expect(presetsOf(f).read(next)).toBe(USUAL[f]);
    }
  });

  it('leave a number set by hand to go with the board in proportion', () => {
    const rocker = boardRocker(doc, 'nose')!.value + 1;
    const g = storeWith(doc);
    g().setBoardRocker('nose', rocker);
    const own = g().doc!;
    expect(exact(own)).not.toContain('noseRocker');
    const longer = setBoardLength(own, 1.1 * boardLength(own).value);
    expect(exact(longer)).not.toContain('noseRocker');
    expect(exact(longer)).toContain('fins');
    // a rocker's height is a number of its own: the nose stays as high as it was put
    expect(boardRocker(longer, 'nose')!.value).toBeCloseTo(rocker, 9);
  });
});

describe('in the store', () => {
  const withChannels = (): RailsBoard => {
    const g = storeWith(fixtureBoard('shortboard'));
    g().addContour('single-concave');
    g().addContour('channels');
    return g().doc!;
  };
  const keys = (doc: RailsBoard): number[][] =>
    doc.features.map((f) => f.depth.keys.map((k) => k.s));

  it('records one step for a drag, and is a function of where the dial is', () => {
    const doc = withPresets(fixtureBoard('shortboard'), USUAL);
    const g = storeWith(doc);
    const length = boardLength(doc).value;
    g().beginEdit();
    for (const to of [length + 5, length + 60, length - 30, length + 5]) g().setBoardLength(to);
    g().endEdit();
    expect(g().doc).toEqual(setBoardLength(doc, length + 5));
    expect(g().past.map((e) => e.label)).toEqual(['Set length']);
    g().setBoardWidth(boardWidth(doc).value + 1);
    expect(g().past.map((e) => e.label)).toEqual(['Set length', 'Set width']);
    g().undo();
    g().undo();
    expect(g().doc).toBe(doc);
  });

  it('comes back to the board it began with when the dial does', () => {
    const doc = withChannels();
    const g = storeWith(doc);
    const length = boardLength(doc).value;
    g().beginEdit();
    g().setBoardLength(length + 40);
    g().setBoardLength(length);
    g().endEdit();
    expect(g().doc).toBe(doc);
  });

  // channels are fitted inside the half width after every outline edit; that fit once read every contour at the place it
  // had before the board changed length, so none of them moved with it
  it('moves every contour with the length when one of them is channels', () => {
    const doc = withChannels();
    const length = boardLength(doc).value;
    const want = keys(doc).map((ks) => ks.map((s) => s * 1.2));
    const near = (got: number[][]) =>
      got.forEach((ks, i) => ks.forEach((s, j) => expect(s).toBeCloseTo(want[i]![j]!, 6)));

    const dial = storeWith(doc);
    dial().setBoardLength(length * 1.2);
    near(keys(dial().doc!));

    const resize = storeWith(doc);
    resize().scaleBoard(1.2, 1, 1);
    near(keys(resize().doc!));

    const drag = storeWith(doc);
    const nose = doc.outline.plus.knots.length - 1;
    drag().beginEdit();
    for (const share of [1.05, 1.3, 1.2])
      drag().moveControlPoint({ kind: 'outline' }, nose, { x: length * share, y: 0 });
    drag().endEdit();
    expect(boardLength(drag().doc!).value).toBeCloseTo(length * 1.2, 9);
    near(keys(drag().doc!));
  });

  it('brings channels inside a board made narrower', () => {
    const g = storeWith(withChannels());
    const id = g().doc!.features.find((f) => f.kind === 'channels')!.id;
    const inset = g().featureLimits(id)!.railInset!.max;
    g().setFeatureParams(id, { railInset: inset });
    g().setBoardWidth(0.8 * boardWidth(g().doc!).value);
    const now = g().doc!.features.find((f) => f.id === id)!;
    expect(now.kind === 'channels' && now.railInset).toBeLessThanOrEqual(
      g().featureLimits(id)!.railInset!.max + 1e-9,
    );
  });
});

describe.each(TEMPLATE_NAMES)('the engine builds the %s', (name) => {
  const doc = fixtureBoard(name);
  const [L, W] = [boardLength(doc).value, boardWidth(doc).value];
  it.each([
    ['a foot shorter', setBoardLength(doc, L - 30.48)],
    ['a foot longer', setBoardLength(doc, L + 30.48)],
    ['two inches narrower', setBoardWidth(doc, W - 5.08)],
    ['two inches wider', setBoardWidth(doc, W + 5.08)],
  ])('%s, closed', (_, next) => {
    expect(closedVerdict(next, true).why).toBe('');
  });
});
