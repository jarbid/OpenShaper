// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { assertSeo, checkPage, SeoGuardError } from './seo-guard';

const SITE = 'https://openshaper.com';

function page({
  title = 'Surfboard Fin Setups Explained',
  description = 'Surfboard fin setups compared: thruster, quad, twin, 2+1, single and five-fin.',
  canonical = `${SITE}/fins`,
  h1 = 1,
  jsonLd = '{"@context":"https://schema.org","@type":"Article"}',
  robots = '',
}: Partial<Record<'title' | 'description' | 'canonical' | 'jsonLd' | 'robots', string>> & {
  h1?: number;
} = {}) {
  return [
    '<!DOCTYPE html><html><head>',
    title && `<title data-rh="true">${title}</title>`,
    description && `<meta data-rh="true" name="description" content="${description}">`,
    canonical && `<link data-rh="true" rel="canonical" href="${canonical}">`,
    robots && `<meta data-rh="true" name="robots" content="${robots}">`,
    jsonLd && `<script data-rh="true" type="application/ld+json">${jsonLd}</script>`,
    '</head><body>',
    '<h1 class="x">Heading</h1>'.repeat(h1),
    '</body></html>',
  ].join('');
}

describe('checkPage', () => {
  it('passes a complete page', () => {
    expect(checkPage('/fins', page(), `${SITE}/fins`)).toEqual([]);
  });

  it.each([
    ['a missing title', { title: '' }, 'missing <title>'],
    ['a title Google would cut off', { title: 'x'.repeat(61) }, 'title is 61 characters'],
    ['a missing description', { description: '' }, 'missing meta description'],
    ['a too-long description', { description: 'x'.repeat(161) }, 'description is 161'],
    ['a too-short description', { description: 'Fins.' }, 'description is 5'],
    ['a missing canonical', { canonical: '' }, 'missing canonical'],
    ['a canonical pointing elsewhere', { canonical: `${SITE}/other` }, 'canonical is'],
    ['noindex', { robots: 'noindex,follow' }, 'marked noindex'],
    ['no structured data', { jsonLd: '' }, 'no JSON-LD'],
    ['broken structured data', { jsonLd: '{"@context":' }, 'not valid JSON'],
  ])('flags %s', (_, props, message) => {
    expect(checkPage('/fins', page(props), `${SITE}/fins`).join('\n')).toContain(message);
  });

  it('counts decoded characters, so &amp; is one character', () => {
    const title = `${'x'.repeat(58)} &amp;`;
    expect(checkPage('/fins', page({ title }), `${SITE}/fins`)).toEqual([]);
  });

  it.each([0, 2])('flags %i <h1> elements', (h1) => {
    expect(checkPage('/fins', page({ h1 }), `${SITE}/fins`).join('\n')).toContain(`has ${h1} <h1>`);
  });
});

describe('assertSeo', () => {
  it('passes when every page is complete', () => {
    const pages: Record<string, string> = {
      '/a': page({ title: 'Page A', canonical: `${SITE}/a` }),
      '/b': page({ title: 'Page B', canonical: `${SITE}/b` }),
    };
    expect(() => assertSeo(['/a', '/b'], SITE, (p) => pages[p] ?? null)).not.toThrow();
  });

  it('fails on a sitemap page the build did not produce', () => {
    expect(() => assertSeo(['/missing'], SITE, () => null)).toThrow(SeoGuardError);
  });

  it('fails on two pages sharing a title', () => {
    const pages: Record<string, string> = {
      '/a': page({ canonical: `${SITE}/a` }),
      '/b': page({ canonical: `${SITE}/b` }),
    };
    expect(() => assertSeo(['/a', '/b'], SITE, (p) => pages[p] ?? null)).toThrow(/same title/);
  });
});
