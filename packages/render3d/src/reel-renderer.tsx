// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The share video's board for a board of the kernel, on the turntable of `reel-stage.tsx`.
 *
 * It draws the board with the SAME pieces the live 3D view uses — `SurfaceMaterial`
 * (the gloss finish and its stringer pattern) and `Fins3D`. No second material or second
 * surface exists: the hull comes from `tessellateAsync` like everywhere else.
 */
import { getLength, type BezierBoard } from '@openshaper/kernel';
import { useEffect, useRef, useState } from 'react';
import type { BufferGeometry, Group } from 'three';
import { Fins3D } from './Fins3D';
import { Guides3D } from './Guides3D';
import { meshToGeometry, tessellateAsync } from './geometry';
import { createReelStage, type ReelFrame, type ReelRenderer } from './reel-stage';
import { SurfaceMaterial } from './SurfaceMaterial';
import type { LightingPreset } from './studio-presets';

export type { ReelRenderer };

export interface ReelRendererOptions extends ReelFrame {
  board: BezierBoard;
  /** Hull colour (the same swatch the live view takes). */
  color?: string;
  finColor?: string;
  lighting?: LightingPreset;
  /** Cm per mesh face; finer than the live view because a frame is a still. */
  targetFaceSize?: number;
  /** Give up (rejecting) if the board is not meshed and in the scene by then. */
  timeoutMs?: number;
}

interface SceneProps {
  board: BezierBoard;
  color: string;
  finColor: string | undefined;
  targetFaceSize: number;
  onReady: () => void;
  onError: (error: Error) => void;
}

function ReelScene({ board, color, finColor, targetFaceSize, onReady, onError }: SceneProps) {
  const [geometry, setGeometry] = useState<BufferGeometry | null>(null);
  const finsGroup = useRef<Group>(null);

  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();
    tessellateAsync(board, targetFaceSize, abort.signal).then(
      (mesh) => {
        if (!cancelled) setGeometry(meshToGeometry(mesh));
      },
      (e: unknown) => {
        // A failed or superseded mesh must end the wait, not leave it hanging.
        if (!cancelled) onError(e instanceof Error ? e : new Error('Could not mesh the board'));
      },
    );
    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [board, targetFaceSize, onError]);
  useEffect(() => () => geometry?.dispose(), [geometry]);

  // Tell the caller when the hull and every fin are in the scene.
  const expectedFins = board.fins.fins.length;
  const readyFired = useRef(false);
  useEffect(() => {
    if (!geometry || readyFired.current) return;
    let frame = 0;
    const poll = () => {
      const placed = finsGroup.current?.children[0]?.children.length ?? 0;
      if (placed >= expectedFins) {
        readyFired.current = true;
        onReady();
      } else if (frame++ < 600) {
        setTimeout(poll, 10);
      } else {
        readyFired.current = true;
        onReady(); // draw without fins rather than hang
      }
    };
    poll();
  }, [geometry, expectedFins, onReady]);

  return (
    <>
      {geometry && (
        <mesh geometry={geometry}>
          <SurfaceMaterial preset="gloss" color={color} wireframe={false} />
        </mesh>
      )}
      {/* The stringer, drawn as in the editor's 3D view: an amber line down the centre of
            the deck and bottom. The glass finish alone only tints a 5 mm band, which is
            faint at reel size. It rolls with the board. */}
      <Guides3D
        board={board}
        targetFaceSize={targetFaceSize}
        showStringer
        showSections={false}
        showApex={false}
        activeSectionX={null}
      />
      <group ref={finsGroup}>
        {board.fins.setup !== 'none' && (
          <Fins3D board={board} targetFaceSize={targetFaceSize} color={finColor} />
        )}
      </group>
    </>
  );
}

export function createReelRenderer({
  board,
  color = '#F4F7FA',
  finColor,
  targetFaceSize = 0.5,
  ...stage
}: ReelRendererOptions): Promise<ReelRenderer> {
  return createReelStage({
    ...stage,
    length: getLength(board),
    board: (onReady, onError) => (
      <ReelScene
        board={board}
        color={color}
        finColor={finColor}
        targetFaceSize={targetFaceSize}
        onReady={onReady}
        onError={onError}
      />
    ),
  });
}
