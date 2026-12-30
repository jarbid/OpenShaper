/**
 * The thank-you panel that follows an export.
 *
 * Non-modal and never in the way: it appears after the download has started,
 * takes no focus, sits below every dialog (z-[45], like the consent bar), and
 * leaves on its own after a while if nobody touches it. When and how often it
 * may appear is decided in `support-prompt.ts`; this file is only the panel.
 */
import { Button, buttonVariants, cn } from '@openshaper/ui';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CoffeeIcon } from './components/Support';
import { SupportBar } from './components/SupportBar';
import {
  answerSupportPrompt,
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

export function SupportPrompt() {
  const visible = useSyncExternalStore(subscribeSupportPrompt, isSupportPromptVisible, () => false);
  const [entered, setEntered] = useState(false);
  const [held, setHeld] = useState(false);
  const root = useRef<HTMLElement>(null);

  useEffect(() => previewSupportPrompt(), []);

  useEffect(() => {
    if (!visible) {
      setEntered(false);
      setHeld(false);
      return;
    }
    const t = setTimeout(() => setEntered(true), ENTER_DELAY_MS);
    return () => clearTimeout(t);
  }, [visible]);

  // Paused while the pointer or keyboard focus is on the panel: someone reading
  // it, or about to press a button, must not have it vanish under them.
  useEffect(() => {
    // A preview stays up until it is closed, so it can be looked at properly.
    if (!entered || held || isSupportPreview()) return;
    const t = setTimeout(() => answerSupportPrompt('timed_out'), AUTO_HIDE_MS);
    return () => clearTimeout(t);
  }, [entered, held]);

  if (!visible || !SUPPORT_URL) return null;

  return (
    <aside
      ref={root}
      aria-label="Support OpenShaper"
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
    </aside>
  );
}
