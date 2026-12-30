/**
 * Non-blocking, site-wide consent bar. Shown to every visitor until they
 * decide; never re-shown once a choice is made. Doesn't gate access to
 * anything — the anonymous analytics baseline (see analytics.ts) keeps
 * running whether or not the visitor ever interacts with this.
 *
 * Slides into view rather than appearing instantly, so the movement is what
 * catches the eye — `FIRST_DELAY_MS` after the first page load of a browsing
 * session. On any later page (still undecided) it is already up: a
 * sessionStorage flag covers hard reloads, on top of this component naturally
 * staying mounted across in-app navigation (it lives in RootLayout, which React
 * Router keeps mounted while only the routed page content underneath it
 * changes).
 *
 * Once up it stays up — there is no auto-dismiss and no "maybe later". Only
 * Accept or Reject removes it, and ignoring it leaves it in place from page to
 * page until one of the two is clicked. Pinned by `ConsentBanner.test.tsx`.
 *
 * `bottom-28` (matching `Toast`'s clearance) keeps this above the /app
 * editor's mobile bottom sheet, which is always present below `lg` at a
 * minimum height of `PEEK_PX` (`packages/ui/src/components/sheet.tsx`) —
 * same anchor and z-order otherwise, so without this offset the banner sits
 * directly on top of it.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button, cn } from '@openshaper/ui';
import { getConsent, setConsent, subscribeConsent } from './consent';
import { track, upgradeToFullTracking } from './analytics';

const SEEN_KEY = 'bs.consentBannerSeen';
const FIRST_DELAY_MS = 2000;

export function ConsentBanner() {
  const consent = useSyncExternalStore(subscribeConsent, getConsent, () => null);
  const { pathname } = useLocation();
  const [visible, setVisible] = useState(() => {
    try {
      return sessionStorage.getItem(SEEN_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (visible) return;
    const timer = setTimeout(() => {
      setVisible(true);
      try {
        sessionStorage.setItem(SEEN_KEY, '1');
      } catch {
        // sessionStorage unavailable (private browsing, quota) — the delay
        // just resets on the next mount, which is a harmless fallback.
      }
    }, FIRST_DELAY_MS);
    return () => clearTimeout(timer);
  }, [visible]);

  // Report that the banner was actually put in front of someone. Without this
  // a low acceptance rate is uninterpretable — there's no way to tell a copy
  // problem from a banner that is never seen (it slides in on a delay, and on
  // mobile it sits above the editor's bottom sheet). The ref guards against
  // StrictMode's double-invoked effects in dev.
  const reportedShown = useRef(false);
  useEffect(() => {
    if (!visible || consent !== null || reportedShown.current) return;
    reportedShown.current = true;
    track('consent_banner', { action: 'shown' });
  }, [visible, consent]);

  if (consent !== null) return null;

  return (
    // z-[45]: above the editor and the phone sheet (z-40), but below the menus and
    // dialogs (z-50). At z-50 it won on DOM order and covered a dialog's footer on a
    // 1280×720 screen — Export in the PDF 1:1 dialog could not be clicked until the
    // banner was answered. What the user opened outranks what is waiting on them.
    <div
      role="region"
      aria-label="Analytics consent"
      className={cn(
        'fixed inset-x-0 bottom-[var(--os-sheet-inset)] z-[45] border-t border-border bg-card px-4 py-3 text-card-foreground shadow-lg transition-transform duration-500 ease-out',
        visible ? 'translate-y-0 pointer-events-auto' : 'translate-y-full pointer-events-none',
      )}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-2 sm:flex-row sm:justify-between sm:gap-3">
        {/* The full message runs to five lines on a phone, and at that height the bar
            covered the bottom third of the first screen, which is where the landing
            page's main button sat. Phones get the same choice in two
            lines; wider screens keep the original wording. */}
        <p className="text-xs text-muted-foreground sm:text-sm">
          <span className="sm:hidden">
            I&apos;m building OpenShaper solo. Accept to share richer usage data, or Reject to stay
            anonymous.
          </span>
          <span className="hidden sm:inline">
            Hi — I&apos;m building OpenShaper solo, and seeing how it&apos;s really used helps me
            know what to build next. Accepting lets me see richer usage data to guide that; Reject
            keeps things anonymous and aggregate-only, same as today.
          </span>{' '}
          <Link to="/privacy" className="text-foreground underline underline-offset-2">
            Learn more
          </Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              // Safe to record on the anonymous baseline: rejecting means
              // "stay anonymous", which is where this event already lives.
              track('consent_banner', { action: 'rejected' });
              setConsent('rejected');
            }}
          >
            Reject
          </Button>
          {/* Outline rather than solid on the home page, so it doesn't look like a
              second call to action next to the hero button. Everywhere else it stays
              the primary style. */}
          <Button
            size="sm"
            variant={pathname === '/' ? 'outline' : 'default'}
            onClick={() => {
              track('consent_banner', { action: 'accepted' });
              setConsent('accepted');
              upgradeToFullTracking();
            }}
          >
            Accept
          </Button>
        </div>
      </div>
    </div>
  );
}
