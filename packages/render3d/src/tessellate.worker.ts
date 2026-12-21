/**
 * Off-main-thread board tessellation. The kernel mesh build walks every station
 * interpolating a cross-section — heavy at fine target-face sizes — so we run it in
 * a worker to keep editing responsive (project principle #4: the UI never blocks).
 *
 * `BezierBoard` is plain readonly data, so it travels by structured clone with no
 * manual serialization. The resulting typed arrays are transferred back (zero-copy).
 */
import {
  analyseMesh,
  tessellateBoard,
  validateMesh,
  type BezierBoard,
  type BoardMesh,
} from '@openshaper/kernel';
import { EXTRA_FIELDS, EXTRA_VALIDITY, type WorkerReply } from './mesh-queue';

const post = (msg: WorkerReply, transfer: Transferable[] = []): void =>
  (self as unknown as Worker).postMessage(msg, transfer);

interface Req {
  id: number;
  board: BezierBoard;
  targetFaceSize: number;
  extras?: number;
}

/** Every buffer a mesh owns, so one postMessage transfers them all. */
export const meshBuffers = (mesh: BoardMesh): Transferable[] => {
  const out: ArrayBufferLike[] = [mesh.positions.buffer, mesh.normals.buffer, mesh.indices.buffer];
  for (const a of [mesh.tuckZ, mesh.bottomWeight, mesh.masked]) if (a) out.push(a.buffer);
  const f = mesh.analysis;
  if (f)
    out.push(
      f.mean.buffer,
      f.gaussian.buffer,
      f.maxCurvature.buffer,
      f.slope.buffer,
      f.concave.buffer,
    );
  const v = mesh.validity;
  if (v) {
    out.push(
      v.boundarySegments.buffer,
      v.nonManifoldSegments.buffer,
      v.inconsistentSegments.buffer,
      v.zeroAreaSegments.buffer,
    );
  }
  return out as Transferable[];
};

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, board, targetFaceSize, extras = 0 } = e.data;
  let mesh;
  try {
    const wantFields = (extras & EXTRA_FIELDS) !== 0;
    mesh = tessellateBoard(board, { targetFaceSize, classify: wantFields });
    if (wantFields) mesh = { ...mesh, analysis: analyseMesh(mesh) };
    if (extras & EXTRA_VALIDITY) mesh = { ...mesh, validity: validateMesh(mesh) };
  } catch (err) {
    // Report it, so the caller's promise settles and the queue moves on to the
    // next board instead of waiting for a reply that will never come.
    post({ id, error: err instanceof Error ? err.message : String(err) });
    return;
  }
  post({ id, mesh }, meshBuffers(mesh));
};
