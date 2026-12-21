import {
  analyseMesh,
  validateMesh,
  getLength,
  getMaxRocker,
  getMaxThickness,
  getMaxWidth,
  tessellateBoard,
  type BezierBoard,
  type BoardMesh,
} from '@openshaper/kernel';
import { BufferAttribute, BufferGeometry } from 'three';
import {
  EXTRA_FIELDS,
  EXTRA_VALIDITY,
  createMeshQueue,
  type MeshExtras,
  type MeshQueue,
  type WorkerReply,
} from './mesh-queue';

export { EXTRA_FIELDS, EXTRA_VALIDITY, type MeshExtras };

// Tessellation walks many stations, each interpolating a cross-section — the
// heaviest 3D cost, and far heavier at fine target-face sizes. We offload it to a
// Web Worker (below) and memoize results by board identity + target size. The
// kernel is immutable and swaps the board reference on every edit, so a new
// reference is a new cache key.
//
// The cache is a small LRU, not a WeakMap: the undo history keeps up to 200 old
// boards alive, and a WeakMap would keep each one's mesh (1–3.4 MB) alive with it.
// A handful of entries covers what is actually reused — the current board, shared
// by hull, fins and guides, and the last few undo steps.
export const MESH_CACHE_SIZE = 8;

interface CacheEntry {
  board: BezierBoard;
  faceSize: number;
  mesh: BoardMesh;
  /** Which derived results `mesh` carries (a superset serves a smaller ask). */
  extras: MeshExtras;
}
// Most recently used last.
const meshCache: CacheEntry[] = [];

const getCached = (
  board: BezierBoard,
  faceSize: number,
  extras: MeshExtras,
): BoardMesh | undefined => {
  const i = meshCache.findIndex(
    (e) => e.board === board && e.faceSize === faceSize && (e.extras & extras) === extras,
  );
  if (i === -1) return undefined;
  const [hit] = meshCache.splice(i, 1);
  meshCache.push(hit!);
  return hit!.mesh;
};

const putCached = (
  board: BezierBoard,
  faceSize: number,
  mesh: BoardMesh,
  extras: MeshExtras = 0,
): void => {
  const i = meshCache.findIndex((e) => e.board === board && e.faceSize === faceSize);
  if (i !== -1) {
    // Never trade a mesh that carries fields for one that does not.
    if ((meshCache[i]!.extras & extras) === meshCache[i]!.extras) meshCache.splice(i, 1);
    else return;
  }
  meshCache.push({ board, faceSize, mesh, extras });
  if (meshCache.length > MESH_CACHE_SIZE) meshCache.shift();
};

/** Test hook: how many meshes the cache holds. */
export const meshCacheSize = (): number => meshCache.length;

// --- worker plumbing (lazy, client-only) ---------------------------------
let queue: MeshQueue | null = null;

const ensureQueue = (): MeshQueue => {
  if (queue) return queue;
  const worker = new Worker(new URL('./tessellate.worker.ts', import.meta.url), {
    type: 'module',
  });
  const q = createMeshQueue(
    (id, board, targetFaceSize, extras) =>
      worker.postMessage({ id, board, targetFaceSize, extras }),
    putCached,
  );
  worker.onmessage = (e: MessageEvent<WorkerReply>) => {
    const r = e.data;
    if ('error' in r) q.fail(r.id, new Error(r.error));
    else q.receive(r.id, r.mesh);
  };
  // The worker script failed to load or crashed: settle everything. The next
  // request starts a fresh worker.
  worker.onerror = (e) => {
    e.preventDefault();
    worker.terminate();
    if (queue === q) queue = null;
    q.failAll(new Error(e.message || 'Tessellation worker failed'));
  };
  queue = q;
  return q;
};

/**
 * Tessellate the board at `targetFaceSize` (cm), off the main thread when a Worker
 * is available (browser), falling back to synchronous tessellation otherwise (SSR /
 * tests). Results are cached by `(board, targetFaceSize)`.
 *
 * Pass the `signal` of the effect that asked: once every asker of a job that has
 * not started yet has aborted, the job is dropped (see mesh-queue.ts).
 */
export function tessellateAsync(
  board: BezierBoard,
  targetFaceSize: number,
  signal?: AbortSignal,
  extras: MeshExtras = 0,
): Promise<BoardMesh> {
  const cached = getCached(board, targetFaceSize, extras);
  if (cached) return Promise.resolve(cached);

  if (typeof Worker === 'undefined') {
    let mesh = tessellateBoard(board, { targetFaceSize, classify: (extras & EXTRA_FIELDS) !== 0 });
    if (extras & EXTRA_FIELDS) mesh = { ...mesh, analysis: analyseMesh(mesh) };
    if (extras & EXTRA_VALIDITY) mesh = { ...mesh, validity: validateMesh(mesh) };
    putCached(board, targetFaceSize, mesh, extras);
    return Promise.resolve(mesh);
  }

  return ensureQueue().request(board, targetFaceSize, signal, extras);
}

/**
 * Build a centered Three.js BufferGeometry from a kernel mesh. Positions are copied
 * because `center()` translates them in place — we must not mutate the cached mesh.
 */
export function meshToGeometry(mesh: BoardMesh): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(mesh.positions), 3));
  g.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
  g.setIndex(new BufferAttribute(mesh.indices, 1));
  g.computeBoundingBox();
  g.center();
  return g;
}

/**
 * Synchronous board → centered BufferGeometry (used by tests and as a non-worker
 * fallback). The interactive view uses {@link tessellateAsync} + {@link meshToGeometry}.
 */
export function boardGeometry(board: BezierBoard, targetFaceSize?: number): BufferGeometry {
  return meshToGeometry(tessellateBoard(board, targetFaceSize ? { targetFaceSize } : {}));
}

/**
 * The bounding-box centre of a board mesh — exactly what `geometry.center()`
 * subtracts in {@link meshToGeometry}.
 *
 * Anything built in board coordinates (fins, guide lines) must be wrapped in a
 * group translated by the negation of this to stay aligned with the hull.
 */
export const boardCenter = (mesh: BoardMesh): [number, number, number] => {
  const p = mesh.positions;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]!;
    const y = p[i + 1]!;
    const z = p[i + 2]!;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  return [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2];
};

/**
 * Rough board size (cm) for camera framing, computed straight from kernel getters
 * — no tessellation needed, so it stays synchronous and cheap.
 */
export function boardSpan(board: BezierBoard): number {
  const span = Math.max(
    getLength(board),
    getMaxWidth(board),
    getMaxThickness(board) + getMaxRocker(board),
  );
  return Number.isFinite(span) && span > 0 ? span : 200;
}
