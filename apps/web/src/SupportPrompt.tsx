/**
 * The thank-you panel that follows an export. It makes one of two asks — support,
 * or email updates — chosen by `support-prompt.ts`, which also keeps them from
 * crowding each other.
 *
 * Non-modal and never in the way: it appears after the download has started,
 * takes no focus, sits below every dialog (z-[45], like the consent bar), and
 * leaves on its own after a while if nobody touches it. When and how often it
 * may appear is decided in `support-prompt.ts`; this file is only the panel.
 */
import { Button, buttonVariants, cn } from '@openshaper/ui';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { NewsletterForm } from './components/NewsletterForm';
import { CoffeeIcon } from './components/Support';
import { SupportBar } from './components/SupportBar';
import { isUpdatesPreview, loadNewsletterStatus } from './newsletter';
import {
  answerSupportPrompt,
  getPromptKind,
  isSupportPromptVisible,
  previewSupportPrompt,
  subscribeSupportPrompt,
} from './support-prompt';
import { SUPPORT_URL } from './support';
import { isSupportPreview } from './support-preview';

/** Let the browser's own download indicator have the first moment. */
export const ENTER_DELAY_MS = 900;
/** Left untouched this long, the panel goes away by itself. */
export const AUTO_HIDE_MS = 30_000;
/** After a sign-up, long enough to read "check your inbox". */
export const SUBSCRIBED_HIDE_MS = 6_000;

/** Thin line-art envelope, matching the coffee mug's stroke. */
function MailIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}

export function SupportPrompt() {
  const visible = useSyncExternalStore(subscribeSupportPrompt, isSupportPromptVisible, () => false);
  const [entered, setEntered] = useState(false);
  const [held, setHeld] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const root = useRef<HTMLElement>(null);
  const kind = getPromptKind();

  useEffect(() => {
    // The updates ask can only be picked once the list is known to be on. A
    // support preview sends nothing, so it skips the check.
    if (!isSupportPreview()) void loadNewsletterStatus();
    previewSupportPrompt();
  }, []);

  useEffect(() => {
    if (!visible) {
      setEntered(false);
      setHeld(false);
      setSubscribed(false);
      return;
    }
    const t = setTimeout(() => setEntered(true), ENTER_DELAY_MS);
    return () => clearTimeout(t);
  }, [visible]);

  // Paused while the pointer or keyboard focus is on the panel: someone reading
  // it, or about to press a button, must not have it vanish under them.
  useEffect(() => {
    // A preview stays up until it is closed, so it can be looked at properly.
    if (!entered || held || subscribed || isSupportPreview() || isUpdatesPreview()) return;
    const t = setTimeout(() => answerSupportPrompt('timed_out'), AUTO_HIDE_MS);
    return () => clearTimeout(t);
  }, [entered, held, subscribed]);

  useEffect(() => {
    if (!subscribed) return;
    const t = setTimeout(() => answerSupportPrompt('subscribed'), SUBSCRIBED_HIDE_MS);
    return () => clearTimeout(t);
  }, [subscribed]);

  if (!visible) return null;
  if (kind === 'support' && !SUPPORT_URL) return null;

  return (
    <aside
      ref={root}
      aria-label={kind === 'support' ? 'Support OpenShaper' : 'Get OpenShaper updates'}
      aria-live="polite"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget as Node | null)) setHeld(false);
      }}
      className={cn(
        // Phones: full width above the bottom sheet, scrolling inside itself if a
        // landscape screen is too short. z-[46] keeps it whole over the consent bar,
        // which it only ever meets in a preview.
        'fixed inset-x-3 bottom-[calc(var(--os-sheet-inset)+1rem)] z-[46] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border border-border bg-card p-4 text-card-foreground shadow-lg',
        'sm:inset-x-auto sm:right-4 sm:w-[22rem]',
        'transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none',
        entered ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0',
      )}
    >
      {kind === 'support' ? (
        <SupportAsk />
      ) : (
        <UpdatesAsk onSubscribed={() => setSubscribed(true)} />
      )}
    </aside>
  );
}

function SupportAsk() {
  return (
    <>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-primary">
          <CoffeeIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Exported. Enjoying OpenShaper?</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Support keeps it free and ad-free, for every shaper.
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Close"
          className="-mr-2 -mt-2 shrink-0"
          onClick={() => answerSupportPrompt('not_now')}
        >
          ×
        </Button>
      </div>

      <SupportBar className="mt-3" />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a
          href={SUPPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ size: 'sm' }))}
          onClick={() => answerSupportPrompt('clicked')}
        >
          <CoffeeIcon className="size-4" />
          Buy me a coffee
        </a>
        <Button size="sm" variant="ghost" onClick={() => answerSupportPrompt('not_now')}>
          Not now
        </Button>
        <button
          type="button"
          className="ml-auto px-1 text-xs text-muted-foreground underline-offset-2 hover:underline pointer-coarse:min-h-11"
          onClick={() => answerSupportPrompt('supporter')}
        >
          I already support
        </button>
      </div>
    </>
  );
}

function UpdatesAsk({ onSubscribed }: { onSubscribed: () => void }) {
  return (
    <>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-secondary text-primary">
          <MailIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Exported. Want to hear what’s next?</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            New tools and build tips, in one short email a month.
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Close"
          className="-mr-2 -mt-2 shrink-0"
          onClick={() => answerSupportPrompt('not_now')}
        >
          ×
        </Button>
      </div>

      <NewsletterForm source="export_panel" compact className="mt-3" onSubscribed={onSubscribed} />

      <div className="mt-2 flex justify-end">
        <Button size="sm" variant="ghost" onClick={() => answerSupportPrompt('not_now')}>
          Not now
        </Button>
      </div>
    </>
  );
}
