// SPDX-License-Identifier: GPL-3.0-or-later
import { MAX_LAYERS, type Layer } from './graphics';

/**
 * Pure edits of the layer stack (bottom first). Each returns a new array and leaves the
 * input alone; an edit that cannot apply returns the input itself, so a caller can tell
 * "nothing happened" from identity.
 */
export type LayerMove = 'up' | 'down' | 'top' | 'bottom';

/**
 * Move a layer toward the top ("up", drawn later, over more) or the bottom of the stack.
 *
 * By default one step passes one layer. With `within`, only the layers it accepts count as
 * neighbours (the layers of one face, as listed on screen): a step passes the next such
 * layer, and layers it rejects keep their relative order. That is what makes "raise" move a
 * layer past the next one the user can see, even when a layer of the other face sits between.
 */
export function moveLayer(
  layers: readonly Layer[],
  id: string,
  move: LayerMove,
  within: (l: Layer) => boolean = () => true,
): readonly Layer[] {
  const from = layers.findIndex((l) => l.id === id);
  if (from < 0) return layers;
  const peers: number[] = [];
  layers.forEach((l, i) => {
    if (i === from || within(l)) peers.push(i);
  });
  const at = peers.indexOf(from);
  const last = peers.length - 1;
  const target =
    move === 'up'
      ? Math.min(last, at + 1)
      : move === 'down'
        ? Math.max(0, at - 1)
        : move === 'top'
          ? last
          : 0;
  if (target === at) return layers;
  const to = peers[target]!;
  const out = layers.slice();
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item!);
  return out;
}

/**
 * A copy of a layer, placed just above it, with a new id, named after it, and unlocked.
 * Returns the stack unchanged when it is full or the layer is missing.
 */
export function duplicateLayer(
  layers: readonly Layer[],
  id: string,
  newId: string,
): readonly Layer[] {
  const at = layers.findIndex((l) => l.id === id);
  if (at < 0 || layers.length >= MAX_LAYERS) return layers;
  const src = layers[at]!;
  const copy: Layer = { ...src, id: newId, locked: false, name: copyName(src.name) };
  const out = layers.slice();
  out.splice(at + 1, 0, copy);
  return out;
}

const copyName = (name: string): string => (name === '' ? '' : `${name} copy`.slice(0, 40));
