// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Every indexable route, in one place.
 *
 * `vite.config.ts` writes `sitemap.xml` from this list at build time, and
 * `sitemap-routes.test.ts` checks it against the router and against
 * `public/llms.txt`, so a page cannot ship without being advertised to search
 * engines and AI crawlers. The editor (`/app`) is deliberately absent: it is a
 * `noindex` hydration shell, not content.
 *
 * Plain data with no `import.meta` access, so the Node-side Vite config can
 * import it.
 */
import { DOCS_ROUTES } from '../docs/registry';

export interface SitemapRoute {
  path: string;
  priority: string;
  changefreq: 'weekly' | 'monthly' | 'yearly';
}

/** Marketing, guide and tool pages, most important first. */
export const CONTENT_ROUTES: SitemapRoute[] = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/surfboard-volume-calculator', priority: '0.9', changefreq: 'monthly' },
  { path: '/surfboard-design-guide', priority: '0.8', changefreq: 'monthly' },
  { path: '/how-to-shape-a-surfboard', priority: '0.8', changefreq: 'monthly' },
  { path: '/surfboard-templates', priority: '0.8', changefreq: 'monthly' },
  { path: '/surfboard-fin-setups', priority: '0.8', changefreq: 'monthly' },
  { path: '/surfboard-design-software', priority: '0.8', changefreq: 'monthly' },
  { path: '/surfboard-construction-methods', priority: '0.8', changefreq: 'monthly' },
  { path: '/build-a-hollow-wooden-surfboard', priority: '0.7', changefreq: 'monthly' },
  { path: '/about', priority: '0.6', changefreq: 'monthly' },
  { path: '/privacy', priority: '0.3', changefreq: 'yearly' },
];

/** Everything the sitemap lists: content pages, then the reference docs. */
export const SITEMAP_ROUTES: SitemapRoute[] = [
  ...CONTENT_ROUTES,
  ...DOCS_ROUTES.map((path) => ({
    path,
    priority: path === '/docs' ? '0.6' : '0.5',
    changefreq: 'monthly' as const,
  })),
];
