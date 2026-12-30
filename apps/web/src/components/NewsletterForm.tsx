/**
 * The email updates sign-up form, used in the export panel, the What's new
 * panel, the /changelog page and the site footer.
 *
 * Renders nothing until the site's Worker says the list is set up (see
 * newsletter.ts), so it can sit in a page before the account exists. The field
 * is `ph-no-capture`, so analytics and session replay never see what is typed.
 *
 * It says what people get and how often, that they confirm by email, and links
 * the privacy page: the consent the Spam Act and GDPR ask for is the person
 * typing their own address in and then clicking the confirmation link.
 */
import { Button, Input, cn } from '@openshaper/ui';
import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { isSubscribed, subscribe, useNewsletterEnabled } from '../newsletter';
import type { SignupSource, SubscribeError } from '../newsletter';

const ERRORS: Record<SubscribeError, string> = {
  invalid: 'That email doesn’t look right. Check it and try again.',
  not_configured: 'Sign-ups aren’t open just yet. Please try again later.',
  provider: 'That didn’t go through. Please try again in a minute.',
  network: 'Couldn’t reach the server. Check your connection and try again.',
};

export function NewsletterForm({
  source,
  className,
  compact = false,
  onSubscribed,
}: {
  source: SignupSource;
  className?: string;
  /** One line of small print instead of two; for the export panel. */
  compact?: boolean;
  onSubscribed?: () => void;
}) {
  const enabled = useNewsletterEnabled();
  const id = useId();
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>(() =>
    typeof window !== 'undefined' && isSubscribed() ? 'done' : 'idle',
  );
  const [error, setError] = useState<SubscribeError | null>(null);

  if (!enabled) return null;

  if (state === 'done') {
    return (
      <p role="status" className={cn('text-sm text-muted-foreground', className)}>
        <span className="font-medium text-foreground">Nearly there.</span> Check your inbox and
        click the link to confirm. If it isn’t there, look in spam.
      </p>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === 'sending') return;
    setState('sending');
    setError(null);
    const result = await subscribe(email.trim(), source, company);
    if (result.ok) {
      setState('done');
      onSubscribed?.();
    } else {
      setState('idle');
      setError(result.error);
    }
  };

  const errorId = `${id}-error`;

  return (
    <form onSubmit={submit} className={cn('ph-no-capture', className)} noValidate>
      <label htmlFor={`${id}-email`} className="sr-only">
        Email address
      </label>
      <div className="flex gap-2">
        <Input
          id={`${id}-email`}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          required
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error === 'invalid' || undefined}
          aria-describedby={error ? errorId : undefined}
          className="min-w-0 flex-1"
        />
        <Button type="submit" size="sm" disabled={state === 'sending' || !email.trim()}>
          {state === 'sending' ? 'Signing up…' : 'Get updates'}
        </Button>
      </div>
      {/* Honeypot: hidden from people and screen readers, filled in by bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${id}-company`}>Company</label>
        <input
          id={`${id}-company`}
          type="text"
          name="company"
          tabIndex={-1}
          autoComplete="off"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
        />
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-xs text-destructive">
          {ERRORS[error]}
        </p>
      )}
      <p className="mt-1.5 text-xs text-muted-foreground">
        {compact
          ? 'New features, about once a month. Unsubscribe any time. '
          : 'What’s new in OpenShaper, about once a month. You’ll get an email to confirm, and every update has an unsubscribe link. '}
        <a
          href="/privacy"
          target="_blank"
          rel="noopener"
          className="underline underline-offset-2 hover:text-foreground"
        >
          Privacy
        </a>
      </p>
    </form>
  );
}
