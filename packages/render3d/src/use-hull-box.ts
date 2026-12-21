// SPDX-License-Identifier: GPL-3.0-or-later
import type { BezierBoard } from '@openshaper/kernel';
import { useEffect, useState } from 'react';
import { tessellateAsync } from './geometry';
import type { Box } from './navigation';

/**
 * The hull's bounding box in the centred scene frame (the frame the camera lives in),
 * from the same cached tessellation as the hull. Null until the first mesh arrives; a
 * failed or superseded tessellation keeps the previous box.
 */
export function useHullBox(board: BezierBoard | null, targetFaceSize: number): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    if (!board) return;
    let cancelled = false;
    const abort = new AbortController();
    tessellateAsync(board, targetFaceSize, abort.signal)
      .then((mesh) => {
        if (cancelled) return;
        const p = mesh.positions;
        const min: [number, number, number] = [Infinity, Infinity, Infinity];
        const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < p.length; i += 3) {
          for (let k = 0; k < 3; k++) {
            const v = p[i + k]!;
            if (v < min[k]!) min[k] = v;
            if (v > max[k]!) max[k] = v;
          }
        }
        if (!Number.isFinite(min[0])) return;
        const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] as const;
        setBox({
          min: [min[0] - c[0], min[1] - c[1], min[2] - c[2]],
          max: [max[0] - c[0], max[1] - c[1], max[2] - c[2]],
        });
      })
      .catch(() => {
        /* keep the previous box */
      });
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [board, targetFaceSize]);
  return box;
}
