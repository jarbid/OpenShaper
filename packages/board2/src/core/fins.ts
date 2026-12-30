// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The fins as they stand on a board: each pair as two, with the height of the bottom under it read off the board's own
 * finished bottom, its channels cut in, its blade as a thin closed body, the pockets of its box and their mouths as faces
 * on the bottom, and what to say of a fin that does not fit. It reads a board that is only drafted too, so the fins follow a drag.
 *
 * The blade stands on the straight line between the two ends of its base, square to it, leant out by its cant; the row at
 * its root is then taken down or up onto the bottom, so it sits on a vee or a concave as it is.
 */
import { createScratch, DEFAULT_TOLERANCES, surfaceEvalInto } from '@openshaper/geom';
import type { NurbsSurface } from '@openshaper/geom';
import { BOX_MARK, BOX_OUTLINE } from '../clean/budget';
import type { PanelOnRing } from '../clean/finish';
import type { Pocket } from '../clean/pocket';
import type { CurvesDraft } from './build';
import { depthOf, outAt } from './channels';
import type { Channels } from './channels';
import { bladeAt, FOIL, THICK } from './fin-blades';
import type { Figure } from './fin-boxes';
import { addMark, type MarkMesh } from './fin-marks';
import { boxOutline, planFins, type BoxPlan, type FinPlan } from './fin-plan';
import { readOutline } from './outline-reader';
import { sideOf } from './sides';
import type { Fin, Side } from './types';

type Vec3 = readonly [number, number, number];

export interface FinBody {
  /** Board cm, three numbers a vertex. */
  readonly positions: Float32Array;
  /** A closed body, its triangles turned outward. */
  readonly indices: Uint32Array;
}

export interface StandingFin extends FinPlan {
  readonly body: FinBody;
  /** Its boxes' mouths and their slots, as faces on the bottom: for the 3D view. */
  readonly mouths: FinBody;
  readonly slots: FinBody;
  readonly pockets: readonly Pocket[];
}

export interface FinWarning {
  /** Which record of the set. */
  readonly fin: number;
  readonly text: string;
}

export interface Standing {
  readonly fins: readonly StandingFin[];
  readonly warnings: readonly FinWarning[];
}

const { fit, newtonMaxIter } = DEFAULT_TOLERANCES;
/** The looks over half a bottom that start the search for a place on it, along the board and across. */
const LOOKS = [32, 12] as const;
/** As near as this to the place last found, cm, the search starts there. */
const NEAR = 3;

/** A place in plan on the bottom: its height and the surface's two slopes there, and whether the bottom reaches it. */
interface Under {
  readonly z: number;
  /** The unit normal, turned into the board. */
  readonly up: Vec3;
  readonly on: boolean;
}

/** The same as a surface gives it, and where on that surface it is. */
interface Found extends Under {
  readonly u: number;
  readonly w: number;
}

/** Goes over a surface from a place on it (u, w) to the one that lies at (x, y) in plan, no further than its borders. */
type Search = (x: number, y: number, u: number, w: number) => Found;

function searchOn(
  { surface: S }: Pick<PanelOnRing, 'surface'>,
  [w0, w1]: readonly [number, number],
): Search {
  const [u0, u1] = S.u.domain;
  const sc = createScratch({ maxDegree: 3, maxDerivs: 1 });
  const d = new Float64Array(9);
  const read = (u: number, w: number): void => surfaceEvalInto(S, u, w, 1, d, 0, sc);
  const held = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
  return (x, y, u, w) => {
    let off = Infinity;
    for (let n = 0; n < newtonMaxIter; n++) {
      read(u, w);
      const [ex, ey] = [x - d[0]!, y - d[1]!];
      off = Math.hypot(ex, ey);
      if (off <= fit) break;
      const det = d[3]! * d[7]! - d[6]! * d[4]!;
      if (det === 0) break;
      const [a, b] = [
        held(u + (ex * d[7]! - d[6]! * ey) / det, u0, u1),
        held(w + (d[3]! * ey - ex * d[4]!) / det, w0, w1),
      ];
      // held at the surface's edge, and no nearer for another step
      if (a === u && b === w) break;
      [u, w] = [a, b];
    }
    read(u, w);
    const n: Vec3 = [
      d[4]! * d[8]! - d[5]! * d[7]!,
      d[5]! * d[6]! - d[3]! * d[8]!,
      d[3]! * d[7]! - d[4]! * d[6]!,
    ];
    const size = (n[2] < 0 ? -1 : 1) * Math.hypot(...n);
    return { z: d[2]!, up: [n[0] / size, n[1] / size, n[2] / size], on: off <= fit, u, w };
  };
}

const looked = new WeakMap<NurbsSurface, Float64Array>();

/**
 * Reads the half of the bottom without its channels at y >= 0 (w up to a half), or all of it if its sides differ, found
 * by where a place is in plan.
 */
function onUncut({ parts }: CurvesDraft): (x: number, y: number) => Found {
  const { surface: S, right } = parts.bottom;
  const [u0, u1] = S.u.domain;
  const [w0, w1] = [S.v.domain[0], right ? S.v.domain[1] : (S.v.domain[0] + S.v.domain[1]) / 2];
  const search = searchOn(parts.bottom, [w0, w1]);
  const [nu, nw] = [LOOKS[0], right ? 2 * LOOKS[1] : LOOKS[1]];
  const uOf = (i: number): number => u0 + ((u1 - u0) * i) / nu;
  const wOf = (j: number): number => w0 + ((w1 - w0) * j) / nw;
  let looks = looked.get(S);
  if (!looks) {
    looked.set(S, (looks = new Float64Array(2 * (nu + 1) * (nw + 1))));
    const p = new Float64Array(3);
    const sc = createScratch({ maxDegree: 3, maxDerivs: 0 });
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nw; j++) {
        surfaceEvalInto(S, uOf(i), wOf(j), 0, p, 0, sc);
        looks.set([p[0]!, p[1]!], 2 * (i * (nw + 1) + j));
      }
  }
  // one place asked for is mostly beside the last: the search starts there, and over the looks only when far off
  let last: { x: number; y: number; u: number; w: number } | undefined;
  return (x, y) => {
    let [best, u, w] = [Infinity, u0, w0];
    if (last && Math.hypot(x - last.x, y - last.y) <= NEAR) [u, w] = [last.u, last.w];
    else
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nw; j++) {
          const o = 2 * (i * (nw + 1) + j);
          // over the notch of a swallow the other side is as near
          if (right && looks[o + 1]! * y < 0) continue;
          const off = (looks[o]! - x) ** 2 + (looks[o + 1]! - y) ** 2;
          if (off < best) [best, u, w] = [off, uOf(i), wOf(j)];
        }
    const found = search(x, y, u, w);
    last = found.on ? { x, y, u: found.u, w: found.w } : undefined;
    return found;
  };
}

/**
 * Reads the finished bottom at a place in plan (y >= 0 on equal sides). Behind the front of a set of channels that is the
 * strip between the two of its lines that the place is between.
 */
function underBoard(c: CurvesDraft): (x: number, y: number) => Under {
  const uncut = onUncut(c);
  const { channels: cut } = c.parts;
  const { channels } = c.shape;
  if (!cut || !channels) return uncut;
  const { front, back } = cut;
  const { lines } = channels;
  // the one over the stringer is searched as far as that
  const searches = cut.strips.map((strip, i) => searchOn(strip, [0, i === 0 ? 0.5 : 1]));
  return (x, y) => {
    const there = uncut(x, y);
    if (there.u <= front.sT || (back && there.u >= back.sN)) return there;
    const past = lines.findIndex((line) => y < outAt(line, x));
    const i = past < 0 ? lines.length : past;
    return searches[i]!(x, y, 0.5, i === 0 ? 0.25 : 0.5);
  };
}

/** On the other side of the stringer. */
const over = ([x, y, z]: Vec3): Vec3 => [x, -y, z];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** `v` made square to the unit vector `to`, and of length 1. */
function squareTo(v: Vec3, to: Vec3): Vec3 {
  const k = dot(v, to);
  const s: Vec3 = [v[0] - k * to[0], v[1] - k * to[1], v[2] - k * to[2]];
  const size = Math.hypot(...s);
  return [s[0] / size, s[1] / size, s[2] / size];
}
const unit = (v: Vec3): Vec3 => squareTo(v, [0, 0, 0]);

/** Rows from the base to the tip and places from the front of the blade to its back. */
const ROWS = 14;
const CHORD = 12;
/** A foil round in front and thin behind: the thickest, a share of 1, a third of the way back. */
const across = (c: number): number => (Math.sqrt(c) * (1 - c)) / (Math.sqrt(1 / 3) * (2 / 3));

/** The body of the fin on the left (or centre) side; the right one is its mirror. */
function bodyOf(f: Fin, plan: FinPlan, under: (x: number, y: number) => Under): FinBody {
  const [[bx, by], [fx, fy]] = [plan.back, plan.front];
  const back: Vec3 = [bx, by, under(bx, by).z];
  const front: Vec3 = [fx, fy, under(fx, fy).z];
  const chord: Vec3 = [fx - bx, fy - by, front[2] - back[2]];
  const along = unit(chord);
  // square to the base in plan, away from the stringer
  const [ox, oy] = [(by - fy) / f.base, (fx - bx) / f.base];
  const cant = (f.where === 'centre' ? 0 : f.cant) * (Math.PI / 180);
  const down = squareTo([ox * Math.sin(cant), oy * Math.sin(cant), -Math.cos(cant)], along);
  const out = squareTo([ox, oy, 0], along);
  const sweep = Math.tan((f.sweep * Math.PI) / 180);
  const blade = bladeAt(f.blade);
  const [inner, outer] = FOIL[f.foil];

  const positions: number[] = [];
  const add = (p: Vec3): number => positions.push(...p) / 3 - 1;
  const rows: { readonly left: number[]; readonly right: number[] }[] = [];
  for (let j = 0; j < ROWS; j++) {
    const at = blade(j / ROWS);
    const root = j === 0;
    const place = (c: number, side: number): number => {
      // along the base in its own measure, leant back by the sweep
      const u = at.front + (at.back - at.front) * c;
      const s = u - (sweep * at.v * f.depth) / f.base;
      const thick = THICK * f.base * (1 - at.v * at.v) * across(c) * side;
      const p: Vec3 = [0, 1, 2].map(
        (k) => back[k]! + s * chord[k]! + at.v * f.depth * down[k]! + thick * out[k]!,
      ) as unknown as Vec3;
      // a centre fin's one face is a hair over the stringer
      return add(root ? [p[0], p[1], under(p[0], p[1]).z] : p);
    };
    const left: number[] = [];
    const right: number[] = [];
    for (let k = 0; k <= CHORD; k++) {
      // closer together at the front, where the foil is round
      const c = (k / CHORD) ** 1.5;
      left.push(place(c, outer));
      // the two faces share the front and back edges
      right.push(k === 0 || k === CHORD ? left[k]! : place(c, inner));
    }
    rows.push({ left, right });
  }
  const top = blade(1);
  const lean = top.front - (sweep * f.depth) / f.base;
  const tip = add(
    [0, 1, 2].map((k) => back[k]! + lean * chord[k]! + f.depth * down[k]!) as unknown as Vec3,
  );

  const indices: number[] = [];
  const quad = (a: number, b: number, c: number, d: number): void => {
    if (a !== b && b !== c) indices.push(a, b, c);
    if (c !== d && d !== a) indices.push(a, c, d);
  };
  for (let k = 0; k < CHORD; k++) {
    for (let j = 0; j + 1 < ROWS; j++) {
      const [a, b] = [rows[j]!, rows[j + 1]!];
      quad(a.left[k]!, b.left[k]!, b.left[k + 1]!, a.left[k + 1]!);
      quad(a.right[k]!, a.right[k + 1]!, b.right[k + 1]!, b.right[k]!);
    }
    const [foot, last] = [rows[0]!, rows[ROWS - 1]!];
    quad(foot.left[k]!, foot.left[k + 1]!, foot.right[k + 1]!, foot.right[k]!);
    indices.push(last.left[k]!, tip, last.left[k + 1]!);
    indices.push(last.right[k + 1]!, tip, last.right[k]!);
  }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** The same body on the other side of the stringer, its triangles turned outward again. */
function mirrored({ positions, indices }: FinBody): FinBody {
  const turned = indices.slice();
  for (let t = 0; t < turned.length; t += 3)
    [turned[t + 1], turned[t + 2]] = [turned[t + 2]!, turned[t + 1]!];
  return { positions: positions.map((v, i) => (i % 3 === 1 ? -v : v)), indices: turned };
}

const boxName = (fin: string): string => `${fin[0]!.toUpperCase()}${fin.slice(1)} box`;

/** A box of the plan cut square into the bottom. */
function pocketOf(name: string, box: BoxPlan, plan: FinPlan, under: Under): Pocket {
  const [[bx, by], [fx, fy]] = [plan.back, plan.front];
  return {
    name,
    at: [box.x, box.y, under.z],
    along: squareTo([fx - bx, fy - by, 0], under.up),
    inward: under.up,
    layers: box.layers,
  };
}

type Shown = Pick<StandingFin, 'body' | 'mouths' | 'slots'>;

/** The faces of a fin's boxes on the bottom. */
function marksOf(plan: FinPlan, under: (x: number, y: number) => Under): Omit<Shown, 'body'> {
  const mouths: MarkMesh = { positions: [], indices: [] };
  const slots: MarkMesh = { positions: [], indices: [] };
  // a centre fin's box is half over the stringer: on equal sides the bottom is read on one
  const zAt = (x: number, y: number): number | undefined => {
    const there = under(x, y);
    return there.on ? there.z : undefined;
  };
  for (const box of plan.boxes) {
    addMark(mouths, box.layers[0]!.figure, 0, box, plan, zAt, BOX_MARK.proud);
    for (const s of box.slots)
      addMark(slots, s.figure, s.along, box, plan, zAt, 2 * BOX_MARK.proud);
  }
  const body = ({ positions, indices }: MarkMesh): FinBody => ({
    positions: Float32Array.from(positions),
    indices: Uint32Array.from(indices),
  });
  return { mouths: body(mouths), slots: body(slots) };
}

/** One side of a board as its fins find it. What is on the right is seen as in a mirror, so `y` is outward on both. */
interface Ground {
  /** How far out the rail is at a share of the length. */
  readonly outAt: (share: number) => number;
  readonly under: (x: number, y: number) => Under;
  /** The foam straight up, cm (docs/design/core-design.md, 8). */
  readonly foam: (x: number, y: number) => number;
  /** Why a place in plan is not on the bottom. */
  readonly where: (x: number, y: number) => string;
  /** The bodies of the fins on it and of their boxes, by their record. */
  readonly bodies: Map<number, Shown>;
}

function groundOf(c: CurvesDraft, side: Side, under: Ground['under']): Ground {
  const { outline, length } = sideOf(c.board, side);
  const { outAt } = readOutline(outline, length);
  const { right, heights, channels } = c.shape;
  const depth = channels && depthOf(channels);
  /** The board's own y: on equal sides all is read on the left one. */
  const own = right ? (y: number) => (side === 'right' ? -y : y) : Math.abs;
  const start = Math.min(...((side === 'right' && right) || c.shape).samples.x);
  // a swallow's notch: in from the tail tips to where the stringer ends
  const notch = outline.points[0]!.at * length;
  const tip = outline.points[1]!.out;
  const [top, foot, floor] = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
  return {
    outAt,
    under: (x, y) => {
      const q = under(x, own(y));
      return right && side === 'right' ? { ...q, up: over(q.up) } : q;
    },
    foam: (x, y) => {
      heights.deck(x, own(y), top);
      heights.bottom(x, own(y), foot);
      depth?.(x, own(y), floor);
      return top[0]! - foot[0]! - floor[0]!;
    },
    where: (x, y) => {
      // nearer an end than the rail
      const room = outAt(x / length) - Math.abs(y);
      if (Math.min(x - start, c.length - x) < room && x >= notch) return 'the end of the board';
      if (x < start || x > c.length) return 'the end of the board';
      // nearer the wall of the notch than the rail
      const wall = x < notch ? tip * (1 - x / notch) : -Infinity;
      return Math.abs(y) - wall < room ? 'the notch of the tail' : 'the rail';
    },
    bodies: new Map(),
  };
}

/** Whether a box goes over an edge of a channel, or over the foot of its wall. */
function acrossLine(
  { lines, deepest }: Channels,
  box: readonly (readonly [x: number, y: number])[],
): boolean {
  const depth = new Float64Array(3);
  return lines.some((line) =>
    // of the other side of the stringer too, for the box of a centre fin
    [1, -1].some((side) => {
      const out = box.map(([x, y]) => side * y - outAt(line, x));
      return out.some((a, k) => {
        const next = (k + 1) % box.length;
        const b = out[next]!;
        if (a > 0 === b > 0) return false;
        deepest(box[k]![0] + (a / (a - b)) * (box[next]![0] - box[k]![0]), 0, depth);
        return depth[0]! > 0;
      });
    }),
  );
}

/** The fins of the board of a draft, standing on it. */
export function standFins(c: CurvesDraft): Standing {
  const set = c.board.fins;
  if (!set || set.fins.length === 0) return { fins: [], warnings: [] };
  const differ = c.shape.right !== undefined;
  const read = underBoard(c);
  const onLeft = groundOf(c, 'left', read);
  const grounds = { left: onLeft, right: differ ? groundOf(c, 'right', read) : onLeft };
  const plans = planFins(set, c.board.length, (share, side) => grounds[side].outAt(share));

  const warnings: FinWarning[] = [];
  const fins = plans.map((plan): StandingFin => {
    const f = set.fins[plan.fin]!;
    // a fin on the right is worked out as one on the left, which on equal sides is the other of its pair
    const mirror = plan.side === -1;
    const { under, foam, where, bodies } = grounds[mirror ? 'right' : 'left'];
    const left: FinPlan = mirror
      ? {
          ...plan,
          back: [plan.back[0], -plan.back[1]],
          front: [plan.front[0], -plan.front[1]],
          boxes: plan.boxes.map((b) => ({ ...b, y: -b.y })),
        }
      : plan;
    const one = f.where !== 'pair' || differ;
    const who = one ? plan.name : plan.name.replace(/ (left|right)/, '') + 's';
    // one thing to say of a fin: its box goes where its base goes
    let said = false;
    const warn = (text: string): void => {
      if (!said)
        warnings.push({ fin: plan.fin, text: `The ${who}: ${one ? 'its' : 'their'} ${text}.` });
      said = true;
    };
    const check = (what: string, x: number, y: number): void => {
      if (under(x, y).on) return;
      const hangs =
        what === 'base' ? (one ? 'base hangs' : 'bases hang') : one ? 'box hangs' : 'boxes hang';
      warn(`${hangs} over ${where(x, y)}`);
    };
    if (!mirror || one) {
      const [[bx, by], [fx, fy]] = [left.back, left.front];
      for (const s of [0, 0.5, 1]) check('base', bx + s * (fx - bx), by + s * (fy - by));
      const { channels } = c.shape;
      const traced = (figure: Figure, box: BoxPlan) =>
        boxOutline(figure, box, left, { chord: BOX_OUTLINE.checked, step: BOX_OUTLINE.step });
      const mouths = left.boxes.map((box) => traced(box.layers[0]!.figure, box));
      if (channels && mouths.some((mouth) => acrossLine(channels, mouth))) {
        for (const [x, y] of mouths.flat()) check('box', x, y);
        warn(`${one ? 'box lies' : 'boxes lie'} across the edge of a channel`);
      }
      // the first step of a hole is its widest, and says whether it hangs over; each has its own depth to fit
      for (const [x, y] of mouths.flat()) check('box', x, y);
      // beside the board there is no deck over it to measure to
      for (const [k, box] of said ? [] : left.boxes.entries())
        for (const [n, { figure, depth }] of box.layers.entries())
          for (const [x, y] of n === 0 ? mouths[k]! : traced(figure, box))
            if (!(foam(x, y) > depth))
              warn(`${one ? 'box is' : 'boxes are'} deeper than the board is thick there`);
    }
    let shown = bodies.get(plan.fin);
    if (!shown)
      bodies.set(plan.fin, (shown = { body: bodyOf(f, left, under), ...marksOf(left, under) }));
    const name = boxName(plan.name);
    const pockets = left.boxes.map((box, k) => {
      const label = left.boxes.length > 1 ? `${name}, ${k === 0 ? 'front' : 'back'}` : name;
      const p = pocketOf(label, box, left, under(box.x, Math.max(0, box.y)));
      return mirror ? { ...p, at: over(p.at), along: over(p.along), inward: over(p.inward) } : p;
    });
    const { body, mouths, slots } = shown;
    return mirror
      ? { ...plan, body: mirrored(body), mouths: mirrored(mouths), slots: mirrored(slots), pockets }
      : { ...plan, body, mouths, slots, pockets };
  });
  return { fins, warnings };
}
