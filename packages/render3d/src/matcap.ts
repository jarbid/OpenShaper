// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A procedural matcap: one sphere's worth of shading, painted to a canvas.
 *
 * A matcap maps the view-space normal straight to a colour, so the board looks the same
 * lit from every orbit angle — no rig, no reflections to wash it out. Painting it here
 * (rather than shipping a PNG) keeps the viewport free of fetched assets.
 *
 * `shade(u, v)` is pure so the look is testable: (u, v) are 0..1 across the sphere image,
 * the result is a grey level 0..1.
 */

/** Light from the upper left: soft key, gentle falloff, a faint cool rim at the edge. */
export function matcapShade(u: number, v: number): number {
  // Sphere-image coordinates in [-1, 1], y up.
  const x = u * 2 - 1;
  const y = 1 - v * 2;
  const r2 = x * x + y * y;
  if (r2 >= 1) return 0.35; // outside the sphere: edge colour, never sampled
  const z = Math.sqrt(1 - r2);
  // Key light direction, normalised (upper left, toward the viewer).
  const lx = -0.45;
  const ly = 0.55;
  const lz = 0.7;
  const len = Math.hypot(lx, ly, lz);
  const diffuse = Math.max(0, (x * lx + y * ly + z * lz) / len);
  const wrap = 0.35 + 0.65 * diffuse; // wrapped: shadows never go black
  const rim = Math.pow(1 - z, 3) * 0.12; // light catching the silhouette
  return Math.min(1, 0.18 + 0.78 * wrap + rim);
}

/** Paint the matcap to a square canvas. Browser-only; the caller guards `document`. */
export function paintMatcap(size = 256): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const g = Math.round(matcapShade((i + 0.5) / size, (j + 0.5) / size) * 255);
      const o = (j * size + i) * 4;
      img.data[o] = g;
      img.data[o + 1] = g;
      img.data[o + 2] = g;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
