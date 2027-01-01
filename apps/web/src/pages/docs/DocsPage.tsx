// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Shared shell for the `/docs` pages: hero, sibling navigation, and the prose
 * styling the guide pages already use.
 *
 * Reference documentation, not marketing — these pages answer "what does this do"
 * for someone already in the editor, so they are deliberately terse and have no
 * calls to action. They are prerendered like every other route and precached by
 * the service worker, so they stay readable with no connection (see
 * docs/design/offline.md).
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArticleHero, Container, Toc } from '../../components/content';
import { JsonLd } from '../../seo/JsonLd';
import { Seo } from '../../seo/Seo';
import { absUrl, AUTHOR_NAME, OG_IMAGE, SITE_NAME, SITE_URL } from '../../seo/site';
import { DOCS_ROUTES, type DocsRoute } from '../../docs/registry';

/** Nav labels for the sibling list, in reading order. */
export const DOCS_NAV: Record<DocsRoute, string> = {
  '/docs': 'Overview',
  '/docs/editing': 'Editing a board',
  '/docs/specs': 'Specs & measurements',
  '/docs/fins': 'Fins',
  '/docs/construction': 'Construction templates',
  '/docs/export': 'Exporting',
  '/docs/files': 'Files & templates',
  '/docs/offline': 'Offline & installing',
  '/docs/shortcuts': 'Keyboard shortcuts',
};

export interface DocsPageProps {
  route: DocsRoute;
  title: string;
  /**
   * Search-result title, when the on-page `title` is too short to say what the
   * page covers (Google shows about 60 characters). Defaults to `title`.
   */
  seoTitle?: string;
  lede: string;
  /**
   * Meta description. Defaults to `lede`, which is written for the page hero and
   * is often shorter than the 150–160 characters a search snippet has room for.
   */
  description?: string;
  /** In-page anchors. Ids must match the `<Section>` ids used below. */
  toc?: { id: string; label: string }[];
  children: ReactNode;
}

/** A titled documentation section with a stable anchor. */
export function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="font-display mt-12 text-2xl first:mt-0">{title}</h2>
      <div className="mt-4 space-y-4 leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

/** Definition row — the workhorse for "this control does this". */
export function Term({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-border py-3 sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-4">
      <dt className="font-medium text-foreground">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function Terms({ children }: { children: ReactNode }) {
  return <dl className="mt-2">{children}</dl>;
}

/** Home › Documentation › page — the trail search results show under the title. */
export function docsBreadcrumb(route: DocsRoute, title: string) {
  const trail = [
    { name: 'Home', path: '/' },
    { name: 'Documentation', path: '/docs' },
    ...(route === '/docs' ? [] : [{ name: title, path: route }]),
  ];
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((t, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: t.name,
      item: absUrl(t.path),
    })),
  };
}

/**
 * What the page itself is, for search engines and AI assistants: a TechArticle
 * for each reference page, and a CollectionPage listing them for the index. The
 * breadcrumb alone only describes the trail, not the page.
 */
export function docsPageSchema(route: DocsRoute, headline: string, description: string) {
  const url = absUrl(route);
  const common = {
    '@context': 'https://schema.org',
    name: headline,
    description,
    url,
    inLanguage: 'en',
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
  };
  if (route === '/docs') {
    return {
      ...common,
      '@type': 'CollectionPage',
      hasPart: DOCS_ROUTES.filter((r) => r !== '/docs').map((r) => ({
        '@type': 'TechArticle',
        name: DOCS_NAV[r],
        url: absUrl(r),
      })),
    };
  }
  return {
    ...common,
    '@type': 'TechArticle',
    headline,
    image: absUrl(OG_IMAGE),
    author: { '@type': 'Person', name: AUTHOR_NAME, url: absUrl('/about') },
    publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
    mainEntityOfPage: url,
  };
}

export function DocsPage({
  route,
  title,
  seoTitle,
  lede,
  description,
  toc,
  children,
}: DocsPageProps) {
  const metaDescription = description ?? lede;
  return (
    <>
      <Seo title={seoTitle ?? title} description={metaDescription} path={route} />
      <JsonLd
        data={[
          docsPageSchema(route, seoTitle ?? title, metaDescription),
          docsBreadcrumb(route, title),
        ]}
      />
      <ArticleHero eyebrow="Documentation" title={title} lede={lede} />
      <Container className="grid gap-12 py-12 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <nav aria-label="Documentation" className="text-sm">
            <p className="label-tech mb-3">Documentation</p>
            <ul className="space-y-2 border-l border-border">
              {DOCS_ROUTES.map((r) => (
                <li key={r}>
                  <Link
                    to={r}
                    className={
                      r === route
                        ? '-ml-px block border-l border-primary pl-4 text-foreground'
                        : '-ml-px block border-l border-transparent pl-4 text-muted-foreground transition-colors hover:border-primary hover:text-foreground'
                    }
                  >
                    {DOCS_NAV[r]}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {toc && toc.length > 0 && (
            <div className="mt-8">
              <Toc items={toc} />
            </div>
          )}
        </aside>
        <article className="min-w-0 max-w-2xl">{children}</article>
      </Container>
    </>
  );
}
