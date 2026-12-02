import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { setTier, setViewport } from './test/viewport';
import { useIsDesktop, useIsPhone, useViewOnlyLayout } from './useMediaQuery';

/** Record what the hook returned on every render, first render included. */
function trackTier(hook: () => boolean) {
  const seen: boolean[] = [];
  function Probe() {
    seen.push(hook());
    return null;
  }
  const view = render(<Probe />);
  return { seen, rerender: () => view.rerender(<Probe />) };
}

describe('layout tiers', () => {
  it('is right on the first render, not a frame later', () => {
    // The whole point of reading matchMedia synchronously: a tier that settles
    // in an effect reports `false` first, so a desktop paints the compact layout
    // for a frame and a phone paints a view it should not have.
    setTier('phone');
    const { seen } = trackTier(useIsPhone);
    expect(seen[0], 'phone tier should be known on the very first render').toBe(true);
    expect(seen.every(Boolean), 'the value should never flip after mount').toBe(true);
  });

  it('treats a narrow portrait phone as a phone', () => {
    setTier('phone');
    expect(trackTier(useIsPhone).seen.at(-1)).toBe(true);
    expect(trackTier(useIsDesktop).seen.at(-1)).toBe(false);
  });

  it('treats a landscape phone as a phone — it is short, not narrow', () => {
    // 844x390: wide enough to pass a width-only test, far too short for a
    // column of stacked panes.
    setTier('phoneLandscape');
    expect(trackTier(useIsPhone).seen.at(-1)).toBe(true);
  });

  it('hands over to Tailwind sm exactly at 640px, with no overlap (P18)', () => {
    // `sm:` styles start at min-width 640px, so 640 itself must not be a phone.
    setViewport(640, 900);
    expect(trackTier(useIsPhone).seen.at(-1)).toBe(false);
    setViewport(639, 900);
    expect(trackTier(useIsPhone).seen.at(-1)).toBe(true);
  });

  it('does not treat a tablet as a phone', () => {
    setTier('tablet');
    expect(trackTier(useIsPhone).seen.at(-1)).toBe(false);
    expect(trackTier(useIsDesktop).seen.at(-1)).toBe(false);
  });

  it('treats a desktop as desktop and not a phone', () => {
    setTier('desktop');
    expect(trackTier(useIsPhone).seen.at(-1)).toBe(false);
    expect(trackTier(useIsDesktop).seen.at(-1)).toBe(true);
  });

  it('follows the viewport when it changes', () => {
    setTier('desktop');
    const { seen } = trackTier(useIsPhone);
    expect(seen.at(-1)).toBe(false);
    act(() => setViewport(360, 780));
    expect(seen.at(-1), 'rotating or resizing should re-tier without a remount').toBe(true);
  });
});

describe('the view-only layout', () => {
  // Three windows the layout has to tell apart. Only the first loses editing; the other two are
  // "a phone" to `useIsPhone` (they are short) and keep the view tabs, which edit.
  it('is a portrait phone (390 x 844)', () => {
    setViewport(390, 844);
    expect(trackTier(useViewOnlyLayout).seen.at(-1)).toBe(true);
    expect(trackTier(useIsPhone).seen.at(-1)).toBe(true);
  });

  it('is not a landscape phone (844 x 390), which is short and not narrow', () => {
    setViewport(844, 390);
    expect(trackTier(useViewOnlyLayout).seen.at(-1)).toBe(false);
    expect(trackTier(useIsPhone).seen.at(-1), 'still a phone to the tier').toBe(true);
  });

  it('is not a short desktop window (1280 x 480), which is a phone to the tier only by height', () => {
    setViewport(1280, 480);
    expect(trackTier(useViewOnlyLayout).seen.at(-1)).toBe(false);
    expect(trackTier(useIsPhone).seen.at(-1), 'still a phone to the tier').toBe(true);
  });

  it('cannot tell a narrow desktop window from a phone: both are narrower than 640px', () => {
    setViewport(500, 800);
    expect(trackTier(useViewOnlyLayout).seen.at(-1)).toBe(true);
  });

  it('cannot tell a small phone held sideways (568 x 320) from a narrow window: both are under 640px wide', () => {
    setViewport(568, 320);
    expect(trackTier(useViewOnlyLayout).seen.at(-1)).toBe(true);
    expect(trackTier(useIsPhone).seen.at(-1)).toBe(true);
  });

  it('is a width test and nothing else: a narrow window is view-only however tall or short', () => {
    for (const height of [300, 480, 481, 900, 2000]) {
      setViewport(390, height);
      expect(trackTier(useViewOnlyLayout).seen.at(-1), `390 x ${height}`).toBe(true);
    }
    for (const width of [640, 844, 1024, 1280]) {
      setViewport(width, 300);
      expect(trackTier(useViewOnlyLayout).seen.at(-1), `${width} x 300`).toBe(false);
    }
  });

  it('hands over to Tailwind sm exactly at 640px, as the phone tier does', () => {
    setViewport(640, 900);
    expect(trackTier(useViewOnlyLayout).seen.at(-1)).toBe(false);
    setViewport(639, 900);
    expect(trackTier(useViewOnlyLayout).seen.at(-1)).toBe(true);
  });

  it('is right on the first render, and follows the window when it changes', () => {
    setViewport(390, 844);
    const { seen } = trackTier(useViewOnlyLayout);
    expect(seen[0]).toBe(true);
    act(() => setViewport(1280, 800));
    expect(seen.at(-1)).toBe(false);
    act(() => setViewport(844, 390));
    expect(seen.at(-1), 'turning the phone sideways leaves the layout').toBe(false);
  });
});
