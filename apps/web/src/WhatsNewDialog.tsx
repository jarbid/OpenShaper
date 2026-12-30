/**
 * What's new: the changelog, inside the editor.
 *
 * Opened from Help → What's new, or the "New" badge in the toolbar when
 * something has shipped since this browser last looked. The list is
 * `changelog.ts`, the same one the public /changelog page shows. The sign-up
 * form at the top renders only once the mailing list is set up.
 */
import { Button, Panel, PanelBody, PanelHeader, PanelTitle } from '@openshaper/ui';
import { CHANGELOG, formatChangelogDate } from './changelog';
import { Modal } from './components/modal';
import { NewsletterForm } from './components/NewsletterForm';
import { useNewsletterEnabled } from './newsletter';

/** The newest few; the rest are a link away. */
export const WHATS_NEW_SHOWN = 6;

export function WhatsNewDialog({ onClose }: { onClose: () => void }) {
  const listOn = useNewsletterEnabled();
  return (
    <Modal
      name="whats-new"
      label="What’s new"
      onClose={onClose}
      className="grid place-items-center p-4"
    >
      <Panel className="flex max-h-[min(40rem,calc(100dvh-2rem))] w-full max-w-lg flex-col">
        <PanelHeader className="flex items-center justify-between gap-2">
          <PanelTitle>What’s new</PanelTitle>
          <Button size="sm" variant="ghost" aria-label="Close" className="-mr-2" onClick={onClose}>
            ×
          </Button>
        </PanelHeader>
        <PanelBody className="min-h-0 flex-1 space-y-5 overflow-y-auto text-sm">
          {listOn && (
            <section
              aria-label="Get updates by email"
              className="rounded-lg border border-border bg-secondary/40 p-3"
            >
              <p className="mb-2 font-medium">Get these by email</p>
              <NewsletterForm source="whats_new" />
            </section>
          )}
          <ol className="space-y-4">
            {CHANGELOG.slice(0, WHATS_NEW_SHOWN).map((entry) => (
              <li key={entry.id}>
                <p className="text-xs text-muted-foreground">
                  <time dateTime={entry.date}>{formatChangelogDate(entry.date)}</time>
                </p>
                <p className="mt-0.5 font-medium">{entry.title}</p>
                <p className="mt-1 text-muted-foreground">{entry.body}</p>
                {entry.href && (
                  <a
                    href={entry.href}
                    target="_blank"
                    rel="noopener"
                    className="mt-1 inline-block text-xs text-primary underline-offset-2 hover:underline"
                  >
                    Learn more
                  </a>
                )}
              </li>
            ))}
          </ol>
        </PanelBody>
        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
          <a
            href="/changelog"
            target="_blank"
            rel="noopener"
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            All updates
          </a>
          <Button size="sm" onClick={onClose}>
            Done
          </Button>
        </div>
      </Panel>
    </Modal>
  );
}
