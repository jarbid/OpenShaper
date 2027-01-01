import { Link } from 'react-router-dom';
import { CHANGELOG, formatChangelogDate } from '../changelog';
import { ArticleHero, Container, CtaBand } from '../components/content';
import { NewsletterForm } from '../components/NewsletterForm';
import { JsonLd } from '../seo/JsonLd';
import { Seo } from '../seo/Seo';
import { GITHUB_URL, SITE_NAME, SITE_URL, absUrl } from '../seo/site';
import { useNewsletterEnabled } from '../newsletter';

/**
 * The public changelog: every entry in `changelog.ts`, newest first, with the
 * email sign-up beside it. Linked from the site footer and the editor's What's
 * new panel, and the page to share when posting about an update.
 */
export default function Changelog() {
  const listOn = useNewsletterEnabled();
  return (
    <>
      <Seo
        title="What’s new"
        path="/changelog"
        description="Every new feature and fix in OpenShaper, the free surfboard design app, newest first. Sign up to get the updates by email about once a month."
      />
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: 'What’s new in OpenShaper',
            description: 'Every new feature and fix in OpenShaper, newest first.',
            url: absUrl('/changelog'),
            inLanguage: 'en',
            isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
            ...(CHANGELOG[0] && { dateModified: CHANGELOG[0].date }),
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: absUrl('/') },
              { '@type': 'ListItem', position: 2, name: 'What’s new', item: absUrl('/changelog') },
            ],
          },
        ]}
      />

      <ArticleHero
        eyebrow="Changelog"
        title="What’s new in OpenShaper."
        lede="New tools, fixes and guides, as they ship. OpenShaper is free and open-source, and most of these started as a shaper’s request."
      />

      <Container className="py-14">
        {listOn && (
          <aside className="reveal mb-12 max-w-xl rounded-2xl border border-border bg-card p-6 sm:p-7">
            <h2 className="font-display text-2xl">Get updates by email</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              One short email a month with what’s new, a board from the community and a build tip.
            </p>
            <NewsletterForm source="changelog_page" className="mt-4" />
          </aside>
        )}

        <ol className="reveal max-w-2xl space-y-10">
          {CHANGELOG.map((entry) => (
            <li key={entry.id} id={entry.id} className="scroll-mt-24">
              <p className="label-tech">
                <time dateTime={entry.date}>{formatChangelogDate(entry.date)}</time>
              </p>
              <h2 className="font-display mt-2 text-2xl">{entry.title}</h2>
              <p className="mt-2 leading-relaxed text-muted-foreground">{entry.body}</p>
              {entry.href && (
                <Link
                  to={entry.href}
                  className="mt-2 inline-block text-sm text-primary underline-offset-2 hover:underline"
                >
                  Learn more
                </Link>
              )}
            </li>
          ))}
        </ol>

        <p className="mt-12 max-w-2xl text-sm text-muted-foreground">
          The full history, down to every commit, is on{' '}
          <a
            href={`${GITHUB_URL}/pulls?q=is%3Apr+is%3Amerged`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            GitHub
          </a>
          .
        </p>
      </Container>

      <CtaBand
        heading="Try what’s new"
        body="Open the editor and try the latest tools. Free, in your browser, nothing to install."
      />
      <div className="h-20" />
    </>
  );
}
