// SPDX-License-Identifier: GPL-3.0-or-later
/** Tiny tuple vector maths for the navigation core (no three.js, no DOM). */
export type V3 = readonly [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: V3): number => Math.sqrt(dot(a, a));
export const normalize = (a: V3): V3 => {
  const l = length(a);
  return l === 0 ? [0, 0, 0] : scale(a, 1 / l);
};

/** Rodrigues rotation of `v` about the unit `axis` by `angle` radians. */
export function rotate(v: V3, axis: V3, angle: number): V3 {
  const k = normalize(axis);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}

/** `p` rotated about the line through `pivot` along `axis`. */
export const rotateAbout = (p: V3, pivot: V3, axis: V3, angle: number): V3 =>
  add(pivot, rotate(sub(p, pivot), axis, angle));
