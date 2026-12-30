// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Build-time guard over the prerendered pages' search metadata.
 *
 * Rankings rest on a handful of tags that are easy to lose without noticing: a
 * layout refactor drops the <title>, a new page ships with no description, a
 * component change adds a second <h1>. The site still works, so nothing looks
 * wrong, and search traffic slides for weeks before anyone sees it. So the
 * invariants are asserted instead: `assertSeo` throws, which fails `pnpm build`,
 * which fails CI.
 *
 * Every page the sitemap lists must have: a title Google will show in full, a
 * description of a sensible length, exactly one <h1>, a canonical URL pointing
 * at itself, no noindex, and at least one block of valid JSON-LD.
 *
 * Pure functions over HTML strings, so they can be unit-tested without a build.
 */

/** Google truncates titles at about 600 px, roughly 60 characters. */
export const MAX_TITLE = 60;
/** Google truncates descriptions at about 155–160 characters. */
export const MAX_DESCRIPTION = 160;
/** Shorter than this and Google usually writes its own snippet instead. */
export const MIN_DESCRIPTION = 50;

export class SeoGuardError extends Error {
  constructor(problems: string[]) {
    super(`SEO guard failed:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'SeoGuardError';
  }
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'");

/** Problems with one page's HTML; an empty list means it passes. */
export function checkPage(path: string, html: string, canonical: string): string[] {
  const problems: string[] = [];
  const at = (msg: string) => problems.push(`${path}: ${msg}`);
  const head = html.slice(0, html.indexOf('</head>') + 1 || undefined);

  const title = /<title[^>]*>([\s\S]*?)<\/title>/.exec(head)?.[1];
  if (!title?.trim()) at('missing <title>');
  else if (decode(title).length > MAX_TITLE)
    at(`title is ${decode(title).length} characters (max ${MAX_TITLE}): "${decode(title)}"`);

  const desc = /<meta[^>]*name="description"[^>]*content="([^"]*)"/.exec(head)?.[1];
  if (desc === undefined) at('missing meta description');
  else {
    const n = decode(desc).length;
    if (n > MAX_DESCRIPTION) at(`description is ${n} characters (max ${MAX_DESCRIPTION})`);
    if (n < MIN_DESCRIPTION) at(`description is ${n} characters (min ${MIN_DESCRIPTION})`);
  }

  const h1s = html.match(/<h1[\s>]/g)?.length ?? 0;
  if (h1s !== 1) at(`has ${h1s} <h1> elements (expected exactly 1)`);

  const href = /<link[^>]*rel="canonical"[^>]*href="([^"]*)"/.exec(head)?.[1];
  if (href === undefined) at('missing canonical link');
  else if (href !== canonical) at(`canonical is ${href}, expected ${canonical}`);

  if (/<meta[^>]*name="robots"[^>]*content="[^"]*noindex/.test(head))
    at('is in the sitemap but marked noindex');

  const blocks = [
    ...head.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
  ];
  if (blocks.length === 0) at('has no JSON-LD structured data');
  for (const [, json] of blocks) {
    try {
      const parsed = JSON.parse(json ?? '') as Record<string, unknown>;
      if (parsed['@context'] !== 'https://schema.org')
        at('JSON-LD block without schema.org @context');
    } catch {
      at('JSON-LD block is not valid JSON');
    }
  }
  return problems;
}

/**
 * Check every sitemap page. `readPage` returns a page's prerendered HTML, or
 * null when the build produced no file for it.
 */
export function assertSeo(
  paths: string[],
  siteUrl: string,
  readPage: (path: string) => string | null,
): void {
  const problems: string[] = [];
  const titles = new Map<string, string>();
  for (const path of paths) {
    const html = readPage(path);
    if (html === null) {
      problems.push(`${path}: listed in the sitemap but not prerendered`);
      continue;
    }
    problems.push(...checkPage(path, html, `${siteUrl}${path}`));
    const title = /<title[^>]*>([\s\S]*?)<\/title>/.exec(html)?.[1];
    if (title) {
      const other = titles.get(title);
      if (other) problems.push(`${path}: same title as ${other}`);
      else titles.set(title, path);
    }
  }
  if (problems.length > 0) throw new SeoGuardError(problems);
}
