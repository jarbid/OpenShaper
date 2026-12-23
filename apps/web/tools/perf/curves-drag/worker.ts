// SPDX-License-Identifier: GPL-3.0-or-later
import { draw, spin } from './step';
import type { Step } from './step';

addEventListener('message', ({ data }: MessageEvent<Step | 'spin'>) => {
  if (data === 'spin') return postMessage(spin());
  const out = draw(data);
  const { mesh } = out;
  const buffers = mesh
    ? [mesh.positions, mesh.normals, mesh.indices, mesh.face, mesh.seams.positions].map(
        (a) => a.buffer as ArrayBuffer,
      )
    : [];
  postMessage(out, { transfer: buffers });
});
