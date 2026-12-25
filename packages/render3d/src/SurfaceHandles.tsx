// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The dots of the handles, and the pull of one. `HandleDots` draws them in the scene and says how it is projected;
 * `HandleTouch` lies over the canvas and takes a pointer that goes down on one before anything else hears of it, so the
 * board does not turn under a pull and a pull is never a tap.
 */
import { useFrame, useThree } from '@react-three/fiber';
import {
  useEffect,
  useMemo,
  useRef,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { CanvasTexture, SRGBColorSpace, Vector3, type Sprite } from 'three';
import {
  alongSeen,
  handlesAt,
  placeOnLine,
  seen,
  xNearest,
  type Outward,
  type SurfaceHandle,
} from './handles';

/** How the scene is on the screen now: a place of the board in the pane's px, and the way to the camera. */
export interface Projection {
  readonly project: (x: number, y: number, z: number) => [number, number];
  readonly toCamera: () => Outward;
}

/** A pull that has begun: where the handle goes, and its end. */
export interface Pull {
  move(x: number): void;
  release(): void;
}

/** A dot's width, px. */
const DOT = 13;
/** How near a pointer must be to take a dot, px: a target of 24 across for a mouse, 44 for a finger. */
const REACH = { mouse: 12, touch: 22 } as const;
/** A first move this far says which of two dots on one another is meant, px. */
const DECIDED = 3;

function dotTexture(color: string): CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.arc(size / 2, size / 2, size / 2 - 5, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function HandleDots({
  handles,
  centre,
  projection,
  report,
}: {
  handles: readonly SurfaceHandle[];
  /** The board's place that is the scene's origin. */
  centre: readonly [number, number, number];
  projection: RefObject<Projection | null>;
  /** The element that says where the dots are on the screen, for a test to take hold of. */
  report: RefObject<HTMLElement | null>;
}) {
  const { camera, size, invalidate } = useThree();
  const sprites = useRef<(Sprite | null)[]>([]);
  const textures = useMemo(() => new Map<string, CanvasTexture>(), []);
  useEffect(() => () => textures.forEach((t) => t.dispose()), [textures]);
  const texture = (color: string): CanvasTexture => {
    const made = textures.get(color) ?? dotTexture(color);
    textures.set(color, made);
    return made;
  };
  useEffect(() => {
    const v = new Vector3();
    projection.current = {
      project: (x, y, z) => {
        v.set(x - centre[0], y - centre[1], z - centre[2]).project(camera);
        return [((v.x + 1) * size.width) / 2, ((1 - v.y) * size.height) / 2];
      },
      toCamera: () => {
        const to = camera.getWorldDirection(v).negate();
        return [to.x, to.y, to.z];
      },
    };
    invalidate();
    return () => {
      projection.current = null;
    };
  }, [camera, size, centre, projection, invalidate]);

  // on each frame that is drawn: the camera may have turned, which React does not hear of
  useFrame(() => {
    const p = projection.current;
    if (!p) return;
    const toCamera = p.toCamera();
    const places: [string, number, number][] = [];
    handles.forEach((h, i) => {
      const sprite = sprites.current[i];
      if (!sprite) return;
      sprite.visible = alongSeen(toCamera) && h.faces.some((n) => seen(n, toCamera));
      sprite.scale.setScalar(DOT / camera.zoom);
      if (sprite.visible) places.push([h.id, ...p.project(...placeOnLine(h.line, h.x))]);
    });
    if (report.current) report.current.dataset.handles = JSON.stringify(places);
  });

  return (
    <>
      {handles.map((h, i) => {
        const [x, y, z] = placeOnLine(h.line, h.x);
        return (
          <sprite
            key={i}
            ref={(s) => {
              sprites.current[i] = s;
            }}
            position={[x - centre[0], y - centre[1], z - centre[2]]}
            renderOrder={10}
            raycast={() => undefined}
          >
            <spriteMaterial map={texture(h.color)} depthTest={false} depthWrite={false} />
          </sprite>
        );
      })}
    </>
  );
}

interface Held {
  readonly pointer: number;
  readonly from: [number, number];
  /** One, or the two that lie on one another, until the first move says. */
  choice: readonly SurfaceHandle[];
  pull: Pull | null;
  /** The line as it was on the screen when taken, and how far along it the handle was from the pointer. */
  along: { line: Float32Array; screen: number[]; off: number } | null;
}

export function HandleTouch({
  handles,
  onGrab,
  projection,
  corner,
  host,
  children,
}: {
  handles: readonly SurfaceHandle[];
  onGrab: ((id: string) => Pull) | undefined;
  projection: RefObject<Projection | null>;
  /** A pointer this near the bottom right corner is the view cube's, px. */
  corner: number;
  host: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const held = useRef<Held | null>(null);
  const letGo = useRef(() => {
    held.current?.pull?.release();
    held.current = null;
  }).current;
  // another step under the hand, say by a key
  useEffect(() => letGo, [letGo]);

  const placeOf = (e: PointerEvent): [number, number] => {
    const r = host.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const under = (e: PointerEvent, at: [number, number]): SurfaceHandle[] => {
    const p = projection.current;
    const r = host.current!.getBoundingClientRect();
    if (!p || !onGrab || (at[0] > r.width - corner && at[1] > r.height - corner)) return [];
    const reach = e.pointerType === 'mouse' ? REACH.mouse : REACH.touch;
    return handlesAt(handles, p.project, p.toCamera(), at, reach);
  };
  const along = (h: SurfaceHandle, from: [number, number]): Held['along'] => {
    const screen: number[] = [];
    for (let i = 0; i < h.line.length; i += 3)
      screen.push(...projection.current!.project(h.line[i]!, h.line[i + 1]!, h.line[i + 2]!));
    return { line: h.line, screen, off: h.x - xNearest(h.line, screen, from) };
  };
  const take = (h: Held, choice: SurfaceHandle): void => {
    h.pull = onGrab!(choice.id);
    h.along = along(choice, h.from);
  };

  const down = (e: PointerEvent) => {
    // a second finger must not turn the board under the first one's pull
    if (held.current) return e.stopPropagation();
    if (e.button !== 0 || !e.isPrimary) return;
    const at = placeOf(e);
    const choice = under(e, at);
    if (choice.length === 0) return;
    e.stopPropagation();
    e.preventDefault();
    host.current!.setPointerCapture(e.pointerId);
    held.current = { pointer: e.pointerId, from: at, choice, pull: null, along: null };
    if (choice.length === 1) take(held.current, choice[0]!);
  };
  const move = (e: PointerEvent) => {
    const h = held.current;
    const at = placeOf(e);
    if (!h) {
      if (e.buttons === 0) host.current!.style.cursor = under(e, at).length ? 'grab' : '';
      return;
    }
    if (h.pointer !== e.pointerId) return;
    if (!h.pull) {
      if (Math.hypot(at[0] - h.from[0], at[1] - h.from[1]) < DECIDED) return;
      // toward the nose, the last of them; toward the tail, the first
      const first = along(h.choice[0]!, h.from)!;
      const up = xNearest(first.line, first.screen, at) > h.choice[0]!.x - first.off;
      take(h, h.choice[up ? h.choice.length - 1 : 0]!);
    }
    const { line, screen, off } = h.along!;
    h.pull!.move(xNearest(line, screen, at) + off);
  };
  const up = (e: PointerEvent) => {
    if (held.current?.pointer === e.pointerId) letGo();
  };

  return (
    <div
      ref={host}
      style={{ position: 'relative', width: '100%', height: '100%', touchAction: 'none' }}
      onPointerDownCapture={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
    >
      {children}
    </div>
  );
}
