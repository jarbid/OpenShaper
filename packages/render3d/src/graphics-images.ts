// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Decoded image decals, shared by the 3D texture and the flat designer canvas.
 *
 * An image decal carries its pixels as a data URL. Decoding is asynchronous, so
 * `getDecalImage` returns the picture once it is ready and `null` until then, and
 * tells every listener when a new one arrives so the painters can run again. A bounded
 * map keeps the decoded pictures of a design the user is editing, not every image the
 * undo history has ever held.
 */
export type DecalImage = HTMLImageElement | ImageBitmap;

const MAX_CACHED = 16;
const ready = new Map<string, HTMLImageElement>();
const loading = new Set<string>();
const listeners = new Set<() => void>();

export function onDecalImageLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getDecalImage(src: string): HTMLImageElement | null {
  const hit = ready.get(src);
  if (hit) {
    // Refresh recency (Map keeps insertion order).
    ready.delete(src);
    ready.set(src, hit);
    return hit;
  }
  if (loading.has(src) || typeof Image === 'undefined') return null;
  loading.add(src);
  const img = new Image();
  img.onload = () => {
    loading.delete(src);
    ready.set(src, img);
    while (ready.size > MAX_CACHED) ready.delete(ready.keys().next().value as string);
    listeners.forEach((l) => l());
  };
  img.onerror = () => {
    loading.delete(src);
  };
  img.src = src;
  return null;
}

/** Height / width of a decoded image, or 1 while it is not ready. */
export function decalImageAspect(src: string): number {
  const img = getDecalImage(src);
  return img && img.naturalWidth > 0 ? img.naturalHeight / img.naturalWidth : 1;
}

/** Longest side, px, an imported image is scaled down to before it is stored. */
export const IMPORT_MAX_PX = 1024;

/**
 * Reads an image file, scales it to at most `IMPORT_MAX_PX` on its long side and returns
 * it as a WebP (PNG where WebP is unavailable) data URL, alpha kept. An SVG is rasterised
 * here, so no SVG, script or external reference is ever stored in a design.
 */
export async function importImageFile(
  file: Blob,
  maxPx = IMPORT_MAX_PX,
): Promise<{ dataUrl: string; aspect: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('That file is not an image the browser can read.'));
      img.src = url;
    });
    const w0 = img.naturalWidth || 512;
    const h0 = img.naturalHeight || 512;
    const k = Math.min(1, maxPx / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k));
    const h = Math.max(1, Math.round(h0 * k));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not read the image.');
    ctx.drawImage(img, 0, 0, w, h);
    return { dataUrl: canvas.toDataURL('image/webp', 0.9), aspect: h / w };
  } finally {
    URL.revokeObjectURL(url);
  }
}
