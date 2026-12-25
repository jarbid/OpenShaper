// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The rail over the channels that run off the board (docs/design/core-channels.md, 4.4).
 *
 * At a place of the outline a channel's floor is carried straight on under the rail until it comes out through it: that is
 * the channel's mouth. Over each face of a channel the rail is a piece of its own. Its u is the ring's s, between the
 * places where the two lines of the face leave the board, and its v runs from the deck's edge (1) to the mouth (3). It goes
 * through the ring's own exact sections, each as far down as its mouth.
 *
 * Its rows are the ring's, drawn together toward the deck's edge by the share of the rail that is left there. The share is
 * taken in one even parameter over both quarters of the rail: v itself above the widest line, and below it v times what the
 * lower quarter runs faster there. At a lip all of the rail is left, so the piece has the ring's own column there. How fast
 * the rows draw together is a straight line in v at a lip, so its slope along the board is a cubic in v whose slope is
 * continuous. On double knots the piece has that slope to rounding, and with it the ring's tangent plane.
 */
import {
  boundaryCurve,
  clampedBasis,
  createScratch,
  curveEvalInto,
  makeCurve,
  makeSurface,
  refineKnots,
  splitSurface,
  subCurve,
  surfaceEvalGridInto,
  surfaceEvalInto,
} from '@openshaper/geom';
import type { ClampedBasis, ClampedCurve, NurbsSurface } from '@openshaper/geom';
import { CLEAN_BUDGET, CURVES_BUDGET, CURVES_LIMITS } from '../clean/budget';
import { joinSamples } from '../clean/seam';
import type { Join } from '../clean/seam';
import { faceIn, outAt } from './channels';
import type { Channels } from './channels';
import { breaksOf } from './curve';
import type { HeightAt } from './heights';
import { addedOf, halve, sameKnot, spansOf } from './knots';
import { controlsOf, spanAt, splinesOn, wideSpans, withMiddles } from './patch';
import { placeOf, Refused } from './refuse';
import type { SectionAt } from './ring';
import { rootOf } from './root';
import { ACROSS } from './section';
import type { RailSection } from './section';
import { crossingsOf } from './strips';

const SCRATCH = createScratch({ maxDegree: 3, maxDerivs: 2 });

/** The rail that the channels run out through. */
export interface Rail {
  /** The ring with its hard edges, */
  readonly band: NurbsSurface;
  /** and its exact sections. */
  readonly section: SectionAt;
}

/** The knots that the pieces over one channel have besides the ring's own. */
export interface MouthKnots {
  /** Along each of them, from the channel's outer side to its inner one: shares of its way. */
  readonly along: readonly (readonly number[])[];
  /** Across all of them: the ring's v. */
  readonly across: readonly number[];
}

/** One face of a channel under the rail. */
interface Under {
  readonly floor: HeightAt;
  /** Where its outer line leaves the board and where its inner one does, the ring's s. */
  readonly from: number;
  readonly to: number;
}

/** What the pieces of the rail are made from, whatever their knots. */
export interface MouthPlan {
  /** Where each line ends on the ring, s, from the stringer out. */
  readonly exits: readonly number[];
  /** The floor as it is along every line that is not a lip. */
  readonly deepest: HeightAt;
  /** The faces of each channel, from its outer side to its inner one. */
  readonly channels: readonly (readonly Under[])[];
}

/**
 * Reads a curve across the rail: its place at v and its slope, six numbers. On the widest line (v = 2), where the slope
 * jumps, `low` says that the quarter below is meant.
 */
type Across = (v: number, low: boolean, out: Float64Array) => void;

/** The exact section, with its hard edges. */
function sectionCurve({ x, y, nx, ny, controls, change }: RailSection): Across {
  const points = change ? controls.map((c, i) => c + change[i]!) : controls;
  const c = makeCurve({ dim: 2, basis: ACROSS, points });
  const d = new Float64Array(4);
  return (v, low, out) => {
    curveEvalInto(c, v, 1, d, 0, SCRATCH, low ? 'right' : 'left');
    out[0] = x + d[0]! * nx;
    out[1] = y + d[0]! * ny;
    out[2] = d[1]!;
    out[3] = d[2]! * nx;
    out[4] = d[2]! * ny;
    out[5] = d[3]!;
  };
}

/** How fast the direction `d[o]` climbs over a floor whose slopes are `h`. */
const climbs = (d: Float64Array, o: number, h: Float64Array): number =>
  d[o + 2]! - h[1]! * d[o]! - h[2]! * d[o + 1]!;

/** The angle at which the direction `d[o]` goes down through such a floor, degrees. */
const steepness = (d: Float64Array, o: number, h: Float64Array): number =>
  (Math.asin(
    -climbs(d, o, h) / (Math.hypot(d[o]!, d[o + 1]!, d[o + 2]!) * Math.hypot(h[1]!, h[2]!, 1)),
  ) *
    180) /
  Math.PI;

const noRail = (x: number): Refused =>
  new Refused(
    'contours',
    `A channel takes all of the rail away ${placeOf(x)}. Make the channels shallower there, or the board thicker.`,
    x,
  );

/**
 * Where a floor comes out through the rail: v. Going up from the bottom's edge the rail climbs over the floor, up to the
 * place where the two run alongside each other, and past that place it sinks back toward it. Its mouth is on the way up.
 */
function mouthOn(read: Across, floor: HeightAt): number {
  const p = new Float64Array(6);
  const h = new Float64Array(3);
  const at = (v: number): void => {
    read(v, true, p);
    floor(p[0]!, p[1]!, h);
  };
  /** How far the floor is above the rail there. */
  const over = (v: number): number => {
    at(v);
    return h[0]! - p[2]!;
  };
  const climbing = (v: number): number => {
    at(v);
    return steepness(p, 3, h);
  };
  if (over(3) <= 0) return 3;
  const top = over(1) > 0 && climbing(1) < 0 ? rootOf(climbing, 1, 3) : 1;
  const mouth = over(top) > 0 ? null : rootOf(over, top, 3);
  if (mouth !== null && climbing(mouth) >= CURVES_LIMITS.channels.rail) return mouth;
  at(2);
  throw noRail(p[0]!);
}

/** The rail at one place of the outline, and how much of it a floor leaves. */
interface Open {
  readonly read: Across;
  /** How much faster it runs below the widest line than above it. It is upright there. */
  readonly ratio: number;
  /** Where its mouth is, v, */
  readonly mouth: number;
  /** and the share of it that is left above. */
  readonly left: number;
}

function openAt(read: Across, mouth: number): Open {
  const [above, below] = [new Float64Array(6), new Float64Array(6)];
  read(2, false, above);
  read(2, true, below);
  const ratio = below[5]! / above[5]!;
  const even = mouth > 2 ? 2 + ratio * (mouth - 2) : mouth;
  return { read, ratio, mouth, left: (even - 1) / (1 + ratio) };
}

/** Where row v of a piece lies on the ring: at which v, how fast that goes with the row's own, and in which quarter. */
function rowAt(
  { ratio, left }: Open,
  v: number,
  low: boolean,
): readonly [v: number, by: number, low: boolean] {
  const even = 1 + left * (low ? 1 + ratio * (v - 2) : v - 1);
  const by = left * (low ? ratio : 1);
  return low && even >= 2 ? [2 + (even - 2) / ratio, by / ratio, true] : [even, by, false];
}

/** The rail with its rows drawn together to what is left of it. */
const drawn =
  (open: Open): Across =>
  (v, low, out) => {
    const [at, by, there] = rowAt(open, v, low);
    open.read(at, there, out);
    for (let a = 3; a < 6; a++) out[a] = by * out[a]!;
  };

/** Rows across a piece, with a knot of three on v = 2 as the ring's. */
interface Rows {
  readonly basis: ClampedBasis;
  /** The controls of the spline through a curve across at the rows' stations, along it at both ends of both quarters. */
  readonly through: (f: Across) => Float64Array;
}

function rowsOn(knots: readonly number[]): Rows {
  const [above, below] = [knots.filter((k) => k < 2), knots.filter((k) => k > 2)];
  const quarters = [
    splinesOn(clampedBasis(3, [1, 1, 1, 1, ...above, 2, 2, 2, 2])),
    splinesOn(clampedBasis(3, [2, 2, 2, 2, ...below, 3, 3, 3, 3])),
  ] as const;
  const basis = clampedBasis(3, [1, 1, 1, 1, ...above, 2, 2, 2, ...below, 3, 3, 3, 3]);
  const through = (f: Across): Float64Array => {
    const out = new Float64Array(3 * basis.count);
    quarters.forEach(({ at, solve }, q) => {
      const read = (v: number): Float64Array => {
        const d = new Float64Array(6);
        f(v, q === 1, d);
        return d;
      };
      const [a, inside, b] = [read(1 + q), at.map(read), read(2 + q)];
      // the control on v = 2 is both quarters'
      const first = q === 0 ? 0 : quarters[0].at.length + 3;
      for (let k = 0; k < 3; k++)
        solve(
          [a[k]!, a[3 + k]!],
          inside.map((d) => d[k]!),
          [b[k]!, b[3 + k]!],
        ).forEach((c, i) => {
          out[3 * (first + i) + k] = c;
        });
    });
    return out;
  };
  return { basis, through };
}

/** The ring's own knots across, inside both quarters. */
const OWN_ROWS = breaksOf(ACROSS).filter((v) => v > 1 && v < 3 && v !== 2);

/** Reads the ring at (s, v): its place, and by s, v, ss, sv and vv, three numbers each. */
type RingAt = (s: number, v: number, low: boolean) => Float64Array;

function readerOn(band: NurbsSurface): RingAt {
  const d = new Float64Array(18);
  return (s, v, low) => {
    surfaceEvalInto(band, s, v, 2, d, 0, SCRATCH, { v: low ? 'right' : 'left' });
    return d;
  };
}

/** Where the lines of a set leave the board. `height`: the bottom's without the set. `front`: s at the cut in front of it. */
export function planMouths(
  { band, section }: Rail,
  height: HeightAt,
  { lines, faces, deepest }: Channels,
  front: number,
): MouthPlan {
  const foot = boundaryCurve(band, 'v1') as ClampedCurve<3>;
  const own = breaksOf(foot.basis);
  const p = new Float64Array(6);
  // where they go over the bottom's edge. For a lip that is where it leaves
  const exits = lines.map((line) => {
    const all = crossingsOf(foot, line, front, 1);
    if (all.length === 1) return sameKnot(own, all[0]!) ?? all[0]!;
    curveEvalInto(foot, all[0]!, 0, p, 0, SCRATCH);
    const x = p[0]!;
    throw new Refused(
      'contours',
      `A channel leaves the board ${placeOf(x)} and comes back in. Move its line in there.`,
      x,
    );
  });
  const floors = faces.map((face) => faceIn(height, face));
  const deep = faceIn(height, { depth: deepest });

  /** The rail where line `i` leaves it has to climb over the faces that meet there. */
  const check = (i: number): void => {
    const there = section(exits[i]!);
    const { x } = there;
    const read = sectionCurve(there);
    read(lines[i]!.lip ? 3 : mouthOn(read, deep), true, p);
    const h = new Float64Array(3);
    const steep = (floor: HeightAt): boolean => {
      floor(p[0]!, p[1]!, h);
      return steepness(p, 3, h) >= CURVES_LIMITS.channels.rail;
    };
    if (faces.every(({ inner }, f) => (inner !== i && inner !== i - 1) || steep(floors[f]!)))
      return;
    if (!lines[i]!.lip) throw noRail(x);
    throw new Refused(
      'contours',
      steep(height)
        ? `The side of a channel is as steep as the rail's edge where it leaves the board, ${placeOf(x)}. Make the wall wider, the channels shallower, or turn them in.`
        : `The rail is soft where a channel leaves the board, ${placeOf(x)}. Make its bottom edge hard there.`,
      x,
    );
  };
  lines.forEach((line, i) => {
    if (line.lip) check(i);
  });

  // where a wall turns into the floor, the mouth of both lies on their line. That is between the channel's lips, for at a
  // lip the rail goes up more steeply than the wall
  const lipBeside = (i: number, step: -1 | 1): number =>
    lines[i]!.lip ? exits[i]! : lipBeside(i + step, step);
  lines.forEach((line, i) => {
    if (line.lip) return;
    /** How far the mouth is outside the line. */
    const outside = (s: number): number => {
      const read = sectionCurve(section(s));
      read(mouthOn(read, deep), true, p);
      return p[1]! - outAt(line, p[0]!);
    };
    exits[i] = rootOf(outside, lipBeside(i, 1), lipBeside(i, -1));
    check(i);
  });

  const channels: Under[][] = [];
  faces.forEach(({ channel, inner }, f) => {
    (channels[channel] ??= []).unshift({
      floor: floors[f]!,
      from: exits[inner + 1]!,
      to: exits[inner]!,
    });
  });
  return { exits, deepest: deep, channels };
}

/** The pieces of the rail over one channel, from its outer side to its inner one, on these knots. */
export function piecesOver(
  { band, section }: Rail,
  faces: readonly Under[],
  deepest: HeightAt,
  { along, across }: MouthKnots,
): NurbsSurface[] {
  const at = readerOn(band);
  const inside = [...OWN_ROWS, ...across].sort((a, b) => a - b);
  const rows = rowsOn(inside);
  const double = rowsOn(inside.flatMap((v) => [v, v]));
  const edge = boundaryCurve(band, 'v0') as ClampedCurve<3>;
  const curveOf = (points: Float64Array): ClampedCurve<3> =>
    makeCurve({ dim: 3, basis: rows.basis, points });

  /** The rail at s above its mouth, from the ring's own edge on. */
  const columnAt = (s: number, open: Open): ClampedCurve<3> => {
    const read = drawn(open);
    return curveOf(
      rows.through((v, low, out) => {
        read(v, low, out);
        if (v === 1) out.set(at(s, 1, false).subarray(0, 3));
      }),
    );
  };

  /** An end of a piece: its column, and how that goes on along the board, on the double rows. */
  const endAt = (s: number, open: Open, floor: HeightAt) => {
    const { ratio, mouth, left } = open;
    const column = columnAt(s, open);
    /** How fast a quarter's speed at the widest line changes along the board, as a share of itself. */
    const changing = (low: boolean): number => {
      const d = at(s, 2, low);
      return d[14]! / d[8]!;
    };
    // how fast the ratio of the two speeds changes,
    const turning = ratio * (changing(true) - changing(false));
    // how fast the mouth goes along the ring, in the ring's tangent plane and in the floor's,
    const d = at(s, mouth, mouth > 2);
    const h = new Float64Array(3);
    floor(d[0]!, d[1]!, h);
    const goes = -climbs(d, 3, h) / climbs(d, 6, h);
    // and so what is left of the rail, as a share of itself
    const even = mouth > 2 ? turning * (mouth - 2) + ratio * goes : goes;
    const drawing = (even - left * turning) / ((1 + ratio) * left);
    /** The part of the slope that does not come from the mouth: the same for the faces on both sides. */
    const still = curveOf(
      rows.through((v, low, out) => {
        const [u, by, there] = rowAt(open, v, low);
        const q = at(s, u, there);
        const [move, moving] = !low
          ? [0, 0]
          : there
            ? [(turning * (1 - left)) / ratio ** 2, 0]
            : [left * turning * (v - 2), left * turning];
        for (let a = 0; a < 3; a++) {
          out[a] = q[3 + a]! + move * q[6 + a]!;
          out[3 + a] = by * (q[12 + a]! + move * q[15 + a]!) + moving * q[6 + a]!;
        }
      }),
    );
    const [a, c] = [new Float64Array(9), new Float64Array(9)];
    const slope = double.through((v, low, out) => {
      const side = low ? 'right' : 'left';
      curveEvalInto(still, v, 1, a, 0, SCRATCH, side);
      curveEvalInto(column, v, 2, c, 0, SCRATCH, side);
      const pull = drawing * (low ? v - 2 + 1 / ratio : v - 1);
      for (let k = 0; k < 3; k++) {
        out[k] = a[k]! + pull * c[3 + k]!;
        out[3 + k] = a[3 + k]! + drawing * c[3 + k]! + pull * c[6 + k]!;
      }
    });
    return { at: controlsOf(refineKnots(column, inside)), slope };
  };
  const exact = (s: number, floor: HeightAt): Open => {
    const read = sectionCurve(section(s));
    return openAt(read, mouthOn(read, floor));
  };
  /** At a lip the piece has the ring's own column. */
  const onRing = (s: number): Open =>
    openAt((v, low, out) => {
      const d = at(s, v, low);
      out.set(d.subarray(0, 3));
      out.set(d.subarray(6, 9), 3);
    }, 3);

  return faces.map(({ floor, from, to }, i) => {
    const own = subCurve(edge, from, to);
    const knots = breaksOf(own.basis);
    const added = along[i]!.map((t) => from + t * (to - from)).filter(
      (s) => sameKnot(knots, s) === undefined,
    );
    const top = added.length > 0 ? refineKnots(own, added) : own;
    const U = top.basis;
    const splines = splinesOn(U);
    const ends = ([from, to] as const).map((s, e) =>
      endAt(s, i === (e === 0 ? 0 : faces.length - 1) ? onRing(s) : exact(s, deepest), floor),
    );
    const columns = splines.at.map((s) =>
      controlsOf(refineKnots(columnAt(s, exact(s, floor)), inside)),
    );
    const n = double.basis.count;
    const points = new Float64Array(3 * U.count * n);
    for (let k = 0; k < 3 * n; k++)
      splines
        .solve(
          [ends[0]!.at[k]!, ends[0]!.slope[k]!],
          columns.map((c) => c[k]!),
          [ends[1]!.at[k]!, ends[1]!.slope[k]!],
        )
        .forEach((c, j) => {
          points[3 * j * n + k] = c;
        });
    // its first row is the ring's edge, number for number
    controlsOf(top).forEach((c, k) => {
      points[3 * n * Math.floor(k / 3) + (k % 3)] = c;
    });
    return makeSurface({ u: U, v: double.basis, points });
  });
}

/** Where a piece meets the ring's planes along the deck's edge, and where its two quarters meet each other. */
function joinsOf(piece: NurbsSurface, band: NurbsSurface): Join[] {
  const knots = breaksOf(piece.u as ClampedBasis);
  const along = (surface: NurbsSurface, v: number) => ({
    surface,
    at: (s: number) => [s, v] as const,
  });
  const [above, below] = splitSurface(piece, 'v', 2);
  return [
    { on: [along(piece, 1), along(band, 1)], knots },
    { on: [along(above, 2), along(below, 2)], knots },
  ];
}

/** How far a piece is off the exact rail over a floor, and its edge off the mouth. */
function offOf(piece: NurbsSurface, section: SectionAt, floor: HeightAt) {
  const U = withMiddles(breaksOf(piece.u as ClampedBasis));
  const V = withMiddles(breaksOf(piece.v as ClampedBasis));
  const n = V.length;
  const grid = new Float64Array(9 * U.length * n);
  surfaceEvalGridInto(piece, U, V, 1, grid, SCRATCH);
  const off = new Float64Array(U.length * n);
  const edge = new Float64Array(U.length);
  const p = new Float64Array(6);
  for (let i = 1; i < U.length - 1; i++) {
    const read = sectionCurve(section(U[i]!));
    const exact = drawn(openAt(read, mouthOn(read, floor)));
    for (let j = 0; j < n; j++) {
      const d = grid.subarray(9 * (i * n + j), 9 * (i * n + j + 1));
      exact(V[j]!, V[j]! >= 2, p);
      const [x, y, z] = [d[0]! - p[0]!, d[1]! - p[1]!, d[2]! - p[2]!];
      const nx = d[4]! * d[8]! - d[5]! * d[7]!;
      const ny = d[5]! * d[6]! - d[3]! * d[8]!;
      const nz = d[3]! * d[7]! - d[4]! * d[6]!;
      off[i * n + j] = (x * nx + y * ny + z * nz) / Math.hypot(nx, ny, nz);
      if (j < n - 1) continue;
      const t = (x * d[3]! + y * d[4]! + z * d[5]!) / (d[3]! ** 2 + d[4]! ** 2 + d[5]! ** 2);
      edge[i] = Math.hypot(x - t * d[3]!, y - t * d[4]!, z - t * d[5]!);
    }
  }
  const budget = CURVES_BUDGET.ring;
  const inside = wideSpans(off, U, V, [false, false], false, budget);
  const mouth = wideSpans(edge, U, Float64Array.of(3), [true, true], false, budget);
  return {
    miss: Math.max(inside.miss, mouth.miss),
    along: new Set([...inside.along, ...mouth.along]),
    across: inside.across,
  };
}

/** The pieces over every channel with the ring's own knots, and more wherever one is off by more than the budget. */
export function chooseMouths(
  rail: Rail,
  { deepest, channels }: MouthPlan,
): {
  /** Per channel, from its outer side to its inner one. */
  readonly pieces: readonly (readonly NurbsSurface[])[];
  readonly knots: readonly MouthKnots[];
  /** The most they are off the exact rail, cm. */
  readonly miss: number;
} {
  const { band, section } = rail;
  const all = breaksOf(band.u as ClampedBasis);
  const chosen = channels.map((faces) => {
    const stuck = (s: number): Refused => {
      const { x } = section(s);
      return new Refused(
        'detail',
        `The rail changes too suddenly over a channel ${placeOf(x)}. Turn the channel's lines in, or make it shallower.`,
        x,
      );
    };
    let along = faces.map(({ from, to }) =>
      spansOf([
        0,
        ...all.filter((s) => s > from && s < to).map((s) => (s - from) / (to - from)),
        1,
      ]),
    );
    let across = spansOf([
      1,
      ...OWN_ROWS.filter((v) => v < 2),
      2,
      ...OWN_ROWS.filter((v) => v > 2),
      3,
    ]);
    for (;;) {
      const knots = { along: along.map(addedOf), across: addedOf(across) };
      const pieces = piecesOver(rail, faces, deepest, knots);
      const asked = pieces.map((piece, i) => {
        const q = offOf(piece, section, faces[i]!.floor);
        for (const join of joinsOf(piece, band))
          for (const { s, degrees } of joinSamples(join))
            if (degrees > CLEAN_BUDGET.g1Degrees) q.along.add(spanAt(join.knots, s));
        return q;
      });
      const rows = new Set(asked.flatMap((q) => [...q.across]));
      if (rows.size === 0 && asked.every((q) => q.along.size === 0))
        return { pieces, knots, miss: Math.max(...asked.map((q) => q.miss)) };
      along = along.map((spans, i) => {
        const { from, to } = faces[i]!;
        return halve(spans, asked[i]!.along, (t) => stuck(from + t * (to - from)));
      });
      across = halve(across, rows, () => stuck(faces[0]!.from));
    }
  });
  return {
    pieces: chosen.map((q) => q.pieces),
    knots: chosen.map((q) => q.knots),
    miss: Math.max(...chosen.map((q) => q.miss)),
  };
}
