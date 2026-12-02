import { useCallback, useMemo, useSyncExternalStore } from 'react';

/**
 * SSR-safe media-query hook. Returns whether `query` currently matches.
 *
 * The value is read synchronously on the client, so it is right on the *first*
 * render rather than a frame later. That matters because these queries pick a
 * layout: settling in an effect meant every tier reported `false` initially, so
 * a desktop briefly painted the compact layout and a phone would briefly paint
 * a view it is not supposed to have.
 *
 * On the server there is no `window`, so `getServerSnapshot` returns `initial`
 * and the markup stays stable; React swaps to the live value after hydration.
 * Editor UI lives behind a `ClientOnly` shell, so it mounts fresh on the client
 * and never pays even that one frame.
 */
export function useMediaQuery(query: string, initial = false): boolean {
  const mql = useMemo(
    () => (typeof window === 'undefined' || !window.matchMedia ? null : window.matchMedia(query)),
    [query],
  );

  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!mql) return () => {};
      mql.addEventListener('change', onStoreChange);
      return () => mql.removeEventListener('change', onStoreChange);
    },
    [mql],
  );

  return useSyncExternalStore(
    subscribe,
    () => mql?.matches ?? initial,
    () => initial,
  );
}

const SHORT_VIEWPORT = '(max-height: 480px)';

// 639.98, not 640: Tailwind's `sm` is `min-width: 640px`, so at exactly 640px a
// `max-width: 640px` query and `sm:` styles would both apply.
const NARROW_VIEWPORT = '(max-width: 639.98px)';

/** True at the editor's desktop tier (Tailwind `lg`, ≥ 1024px). */
export function useIsDesktop(): boolean {
  return useMediaQuery('(min-width: 1024px)');
}

/**
 * True on a phone-sized viewport.
 *
 * 640px is not a new number — it is Tailwind's `sm`, already the point where the
 * menubar collapses into the command palette and the wordmark drops. The height
 * arm catches a phone held landscape (844×390 on an iPhone), which is wide
 * enough to pass a width test but far too short for a column of stacked panes.
 */
export function useIsPhone(): boolean {
  return useMediaQuery(`${NARROW_VIEWPORT}, ${SHORT_VIEWPORT}`);
}

/**
 * True where a rails board is shown and not edited: the view-only layout
 * (`workspace/ViewOnlyWorkspace.tsx`), which is the board, its looks and its specs.
 *
 * This is the one place that says which screens those are, so the answer changes in one
 * line. It is the width test alone, which is narrower than {@link useIsPhone} on purpose:
 * a screen that is wide but short (most phones held sideways, or a desktop window dragged
 * short) is a phone to `useIsPhone` and keeps the view tabs, which edit. Taking editing
 * away from a screen is a larger step than giving it a different layout, so the height arm
 * is left out.
 *
 * What the width alone cannot tell apart: a phone from a desktop window dragged narrower
 * than 640px (both get this layout), a phone held sideways from a desktop window dragged
 * short (both keep the view tabs), and a small phone held sideways (568 x 320 is under
 * 640px wide) from a narrow window: both get this layout, so turning that phone does not
 * bring the tabs.
 */
export function useViewOnlyLayout(): boolean {
  return useMediaQuery(NARROW_VIEWPORT);
}

/**
 * A viewport with very little height — a phone held landscape, mostly.
 *
 * Height is the scarce axis there, not width: at 844x390 the two header rows and
 * the sheet's peek take more than half the screen. Chrome that collapses on this
 * query must be gated on height and not on width, because the merged single
 * header row needs ~399px, which 844 has and 360 does not.
 */
export function useIsShortViewport(): boolean {
  return useMediaQuery(SHORT_VIEWPORT);
}

/**
 * True where the primary input is a finger or a stylus rather than a mouse.
 *
 * This is the same condition Tailwind's `pointer-coarse:` variant tests, so UI that
 * has to *restructure* for touch flips together with the sizing that grows for it.
 * It is deliberately not a size tier: a tablet is a large coarse viewport and a
 * narrow desktop window is a small fine one, and 44px targets are owed to the first
 * and not the second.
 */
export function useIsCoarsePointer(): boolean {
  return useMediaQuery('(pointer: coarse)');
}

/** The same query, for a `useState` initialiser that cannot call a hook. */
export function isShortViewport(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia(SHORT_VIEWPORT).matches;
}
