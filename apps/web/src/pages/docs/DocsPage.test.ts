// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { DOCS_ROUTES } from '../../docs/registry';
import { docsPageSchema } from './DocsPage';

describe('docsPageSchema', () => {
  // A breadcrumb alone says where a page sits, not what it is; search engines
  // and AI assistants read the page type from this node.
  it('marks each reference page as a TechArticle', () => {
    const node = docsPageSchema('/docs/fins', 'Fins', 'About fins.');
    expect(node['@type']).toBe('TechArticle');
    expect(node).toMatchObject({
      headline: 'Fins',
      description: 'About fins.',
      url: 'https://openshaper.com/docs/fins',
      mainEntityOfPage: 'https://openshaper.com/docs/fins',
    });
  });

  it('marks the index as a CollectionPage listing every other docs page', () => {
    const node = docsPageSchema('/docs', 'Docs', 'All of them.');
    expect(node['@type']).toBe('CollectionPage');
    const parts = (node as { hasPart: { url: string }[] }).hasPart.map((p) => p.url);
    expect(parts).toHaveLength(DOCS_ROUTES.length - 1);
    expect(parts).not.toContain('https://openshaper.com/docs');
  });
});
