// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * A drawing with a picture to trace under it. While the picture is being placed it is shown by itself, to be tapped on;
 * after that the drawing is drawn over it, where the taps put it.
 */
import type { CurvesStore } from '@openshaper/store/curves';
import { Button } from '@openshaper/ui';
import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { CurveCanvas, type CurveCanvasProps } from './CurveCanvas';
import { drawHandle, drawNote, drawPicture, INK, type Underlay } from './paper';
import { worldToScreen } from '@openshaper/render2d/viewport';
import { frameOf, OWN_FRAME, placeIn, type Mark, type PictureView } from './picture-placing';
import type { Pictures, Placing } from './picture-store';

/** A second tap this near the first, px, is the first one again. */
const SAME_PLACE = 10;

/** What to tap next, in one line. */
export function tapNext({ view, by, taps }: Placing): string {
  const n = taps.length;
  if (by !== 'ends') {
    const on = view === 'side' ? 'on the bottom' : 'along the middle line';
    return n === 0
      ? `Tap the first of your two places ${on}, the one nearer the tail.`
      : 'Now tap the second.';
  }
  if (view === 'outline')
    return n === 0
      ? 'Tap the middle of the tail end in the picture.'
      : 'Now tap the tip of the nose.';
  if (n === 0) return 'Tap the tip of the tail in the picture.';
  return n === 1 ? 'Now tap the tip of the nose.' : 'Now tap where the bottom is lowest.';
}

function Marking({
  store,
  pictures,
  placing,
}: {
  store: CurvesStore;
  pictures: Pictures;
  placing: Placing;
}) {
  const { image, taps } = placing;
  const tall = image.height / image.width;
  const bounds = useCallback(() => ({ minX: 0, maxX: 1, minY: -tall, maxY: 0 }), [tall]);
  const draw = useCallback<CurveCanvasProps['draw']>(
    (ctx, vp, width, height) => {
      ctx.fillStyle = INK.paper;
      ctx.fillRect(0, 0, width, height);
      drawPicture(ctx, vp, { image, frame: OWN_FRAME, strength: 1 });
      taps.forEach((mark, i) => {
        const p = worldToScreen(vp, placeIn(OWN_FRAME, mark));
        drawHandle(ctx, p, INK.chosen, true);
        drawNote(ctx, String(i + 1), { x: p.x, y: p.y - 12 }, width);
      });
    },
    [image, taps],
  );
  return (
    <CurveCanvas
      store={store}
      label="The picture, to tap on"
      testId="picture-view"
      editable
      bounds={bounds}
      draw={draw}
      pointAt={() => null}
      onAdd={() => {}}
      onChoose={() => {}}
      onTap={({ x, y }, vp) => {
        const mark: Mark = { u: x, v: -y };
        if (!(mark.u >= 0 && mark.u <= 1 && mark.v >= 0 && mark.v <= tall)) return;
        const near = taps.some((t) => Math.hypot(t.u - x, t.v + y) * vp.scale < SAME_PLACE);
        if (!near) pictures.getState().tap(mark, store.getState().board);
      }}
    />
  );
}

export function Traced({
  view,
  store,
  pictures,
  onPlacing,
  children,
}: {
  view: PictureView;
  store: CurvesStore;
  pictures: Pictures;
  /** The drawing is about to be taken up with placing a picture. */
  onPlacing: () => void;
  children: (picture: Underlay | undefined) => ReactNode;
}) {
  const picture = useStore(pictures, (s) => s.pictures[view]);
  const placing = useStore(pictures, (s) => (s.placing?.view === view ? s.placing : null));
  const said = useStore(pictures, (s) => s.said);
  const length = useStore(store, (s) => s.board.length);
  const under = useMemo<Underlay | undefined>(() => {
    if (!picture?.shown) return undefined;
    const marks = picture.byEnds ? { ...picture.marks, to: length } : picture.marks;
    const frame = frameOf(view, marks, picture);
    return frame ? { image: picture.image, frame, strength: picture.strength } : undefined;
  }, [view, picture, length]);
  const on = placing !== null;

  // placing ends with Escape, another step or another board
  useEffect(() => {
    const { cancel } = pictures.getState();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancel();
    let { name } = store.getState();
    const stop = store.subscribe((s) => {
      if (s.name !== name) cancel();
      name = s.name;
    });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      stop();
      cancel();
    };
  }, [store, pictures]);
  useEffect(() => {
    if (on) onPlacing();
  }, [on, onPlacing]);

  return (
    <>
      {placing ? (
        <Marking key={placing.id} store={store} pictures={pictures} placing={placing} />
      ) : (
        children(under)
      )}
      {(placing || said) && (
        <div className="absolute left-2 right-40 top-2 flex w-fit items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm shadow-sm">
          <p role="status" data-testid="picture-next">
            {said ?? tapNext(placing!)}
          </p>
          <Button size="sm" variant="secondary" onClick={() => pictures.getState().cancel()}>
            {placing ? 'Cancel' : 'OK'}
          </Button>
        </div>
      )}
    </>
  );
}
