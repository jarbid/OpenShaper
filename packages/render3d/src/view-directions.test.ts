import { describe, expect, it } from 'vitest';
import { cubeDirection, otherSide } from './view-directions';

describe('the view cube', () => {
  it('looks from a face, an edge and a corner by where on it was clicked', () => {
    const near = (a: readonly number[] | null, b: readonly number[]) =>
      a!.forEach((c, i) => expect(c).toBeCloseTo(b[i]!, 2));
    near(cubeDirection([0.5, 0.1, -0.2]), [1, 0, 0]);
    near(cubeDirection([0.1, -0.5, 0.05]), [0, -1, 0]);
    near(cubeDirection([0.02, 0.1, 0.5]), [0, 0, 1]);
    near(cubeDirection([0.5, -0.4, 0]), [Math.SQRT1_2, -Math.SQRT1_2, 0]);
    near(
      cubeDirection([-0.5, 0.4, 0.4]),
      [-1, 1, 1].map((c) => c / Math.sqrt(3)),
    );
    expect(cubeDirection([0, 0, 0])).toBeNull();
  });

  it('has the nose on the right from above and from below: the camera leans to the right rail', () => {
    for (const z of [0.5, -0.5]) {
      const [x, y, up] = cubeDirection([0, 0, z])!;
      expect(x).toBe(0);
      expect(y).toBeLessThan(0);
      expect(Math.sign(up)).toBe(Math.sign(z));
    }
  });

  it('turns the board over and back', () => {
    const from = otherSide([-3, -4, 12]);
    expect(from.map((c) => c * 13)).toEqual([-3, -4, -12].map((c) => expect.closeTo(c, 9)));
    expect(otherSide(from).map((c) => c * 13)).toEqual(
      [-3, -4, 12].map((c) => expect.closeTo(c, 9)),
    );
  });
});
