// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useMemo } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';
import { paintMatcap } from './matcap';

/** The matcap sphere, painted the first time the finish is `wanted`; null without it and without a DOM. */
export function useMatcap(wanted: boolean): CanvasTexture | null {
  const texture = useMemo(() => {
    if (!wanted || typeof document === 'undefined') return null;
    const t = new CanvasTexture(paintMatcap());
    t.colorSpace = SRGBColorSpace;
    return t;
  }, [wanted]);
  useEffect(() => () => texture?.dispose(), [texture]);
  return texture;
}
