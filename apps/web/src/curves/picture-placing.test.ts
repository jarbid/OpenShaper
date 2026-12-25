// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { frameOf, placeIn, type Mark, type Marks, type PictureView } from './picture-placing';

const PLAIN = { mirrored: false, turn: 0 };

const where = (view: PictureView, marks: Marks, m: Mark, turn = PLAIN) =>
  placeIn(frameOf(view, marks, turn)!, m);

const near = (p: { x: number; y: number }, x: number, y: number) => {
  expect(p.x).toBeCloseTo(x, 9);
  expect(p.y).toBeCloseTo(y, 9);
};

const ends = (a: Mark, b: Mark, low: Mark = a): Marks => ({
  a,
  b,
  low,
  from: 0,
  to: 180,
  ground: 0,
});

describe('under the outline', () => {
  it('puts the two marks on the ends, however the picture lies', () => {
    for (const [a, b] of [
      // level, on its head, standing up
      [
        { u: 0.1, v: 0.5 },
        { u: 0.9, v: 0.5 },
      ],
      [
        { u: 0.9, v: 0.2 },
        { u: 0.1, v: 0.3 },
      ],
      [
        { u: 0.5, v: 1.2 },
        { u: 0.5, v: 0.1 },
      ],
    ] as const) {
      near(where('outline', ends(a, b), a), 0, 0);
      near(where('outline', ends(a, b), b), 180, 0);
    }
  });

  it('keeps its shape: a place beside the middle of a level picture', () => {
    const marks = ends({ u: 0.1, v: 0.5 }, { u: 0.9, v: 0.5 });
    // 0.8 of the width is 180 cm, so 0.1 of it up the picture is 22.5 cm
    near(where('outline', marks, { u: 0.5, v: 0.4 }), 90, 22.5);
    near(where('outline', marks, { u: 0.5, v: 0.4 }, { mirrored: true, turn: 0 }), 90, -22.5);
  });

  it('turns about the first mark', () => {
    const marks = ends({ u: 0.1, v: 0.5 }, { u: 0.9, v: 0.5 });
    const turn = { mirrored: false, turn: 90 };
    near(where('outline', marks, marks.a, turn), 0, 0);
    near(where('outline', marks, marks.b, turn), 0, 180);
  });

  it('stands two marks a known way apart from where the first is', () => {
    const marks = { ...ends({ u: 0.2, v: 0.5 }, { u: 0.7, v: 0.5 }), from: 100, to: 150 };
    near(where('outline', marks, marks.b), 150, 0);
    near(where('outline', marks, { u: 0.2, v: 0.4 }), 100, 10);
  });

  it('has nothing to say of two marks in one place', () => {
    expect(frameOf('outline', ends({ u: 0.3, v: 0.3 }, { u: 0.3, v: 0.3 }), PLAIN)).toBeNull();
  });
});

describe('under the side view', () => {
  // a board on the ground: the tail 6 cm and the nose 12 cm up, in a picture 200 cm wide from 10 cm left of the tail
  const tail = { u: 10 / 200, v: (60 - 6) / 200 };
  const nose = { u: 190 / 200, v: (60 - 12) / 200 };
  const low = { u: 90 / 200, v: 60 / 200 };
  const marks = { ...ends(tail, nose, low), ground: 0 };

  it('stays level: the ends at their own heights and the lowest place on the ground', () => {
    near(where('side', marks, tail), 0, 6);
    near(where('side', marks, nose), 180, 12);
    near(where('side', marks, low), 80, 0);
  });

  it('is the right way up with the nose on the left, and standing on end', () => {
    const left = (m: Mark): Mark => ({ u: 1 - m.u, v: m.v });
    const flipped = { ...marks, a: left(tail), b: left(nose), low: left(low) };
    near(where('side', flipped, flipped.b), 180, 12);
    near(where('side', flipped, flipped.low), 80, 0);
    // turned a quarter in the camera
    const stood = (m: Mark): Mark => ({ u: m.v, v: 1 - m.u });
    const up = { ...marks, a: stood(tail), b: stood(nose), low: stood(low) };
    near(where('side', up, up.b), 180, 12);
    near(where('side', up, up.low), 80, 0);
  });

  it('is upright where the lowest mark says nothing', () => {
    const flat = ends({ u: 0.9, v: 0.5 }, { u: 0.1, v: 0.5 }, { u: 0.5, v: 0.5 });
    // above the tail in the picture stays above it
    expect(where('side', flat, { u: 0.9, v: 0.4 }).y).toBeGreaterThan(0);
  });

  it('keeps the ends at their places and the ground under it when turned', () => {
    const turn = { mirrored: false, turn: 3 };
    expect(where('side', marks, tail, turn).x).toBeCloseTo(0, 9);
    expect(where('side', marks, nose, turn).x).toBeCloseTo(180, 9);
    expect(where('side', marks, low, turn).y).toBeCloseTo(0, 9);
  });

  it('flips over the ground', () => {
    near(where('side', marks, tail, { mirrored: true, turn: 0 }), 0, -6);
  });
});
