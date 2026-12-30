import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DOCS_ROUTES } from '../docs/registry';
import { routes } from '../routes';
import { CONTENT_ROUTES, SITEMAP_ROUTES } from './sitemap-routes';

/** Every path the router serves under the marketing layout, as site-root paths. */
function marketingPaths(): string[] {
  const root = routes[0]!;
  const marketing = root.children!.find((r) => r.path === '/')!;
  return marketing.children!.map((r) => (r.index ? '/' : `/${r.path as string}`));
}

describe('sitemap routes', () => {
  it('lists every page the marketing layout serves, and nothing it does not', () => {
    expect(SITEMAP_ROUTES.map((r) => r.path).sort()).toEqual(marketingPaths().sort());
  });

  it('includes every docs page', () => {
    for (const path of DOCS_ROUTES) expect(SITEMAP_ROUTES.map((r) => r.path)).toContain(path);
  });

  it('never lists the noindex editor shell', () => {
    expect(SITEMAP_ROUTES.map((r) => r.path)).not.toContain('/app');
  });

  it('has no duplicates', () => {
    const paths = SITEMAP_ROUTES.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
  });
});

describe('llms.txt', () => {
  const llms = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '../../public/llms.txt'),
    'utf8',
  );

  it('starts with the project name as its H1, per the llms.txt convention', () => {
    expect(llms.startsWith('# OpenShaper\n')).toBe(true);
  });

  it('links every content page and the docs overview', () => {
    for (const { path } of CONTENT_ROUTES) {
      expect(llms).toContain(`(https://openshaper.com${path === '/' ? '' : path})`);
    }
    expect(llms).toContain('(https://openshaper.com/docs)');
  });
});
