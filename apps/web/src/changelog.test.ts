import { describe, expect, it } from 'vitest';
import { CHANGELOG, LATEST_CHANGELOG_ID, formatChangelogDate } from './changelog';
import { routes } from './routes';

/**
 * The changelog feeds the editor's What's new panel, the /changelog page and the
 * monthly email, and its ids drive the "New" badge. These keep it well-formed.
 */

function sitePaths(): Set<string> {
  const root = routes[0]!;
  const out = new Set<string>(['/app']);
  const marketing = root.children!.find((r) => r.path === '/')!;
  for (const r of marketing.children!) out.add(r.index ? '/' : `/${r.path as string}`);
  return out;
}

describe('changelog', () => {
  it('has entries, newest first', () => {
    expect(CHANGELOG.length).toBeGreaterThan(0);
    const dates = CHANGELOG.map((e) => e.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(LATEST_CHANGELOG_ID).toBe(CHANGELOG[0]!.id);
  });

  it('gives every entry a unique id that starts with its date', () => {
    const ids = CHANGELOG.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of CHANGELOG) {
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.id.startsWith(`${e.date}-`)).toBe(true);
      expect(e.title.trim()).not.toBe('');
      expect(e.body.trim()).not.toBe('');
    }
  });

  it('only links pages the site actually serves', () => {
    const paths = sitePaths();
    for (const e of CHANGELOG) {
      if (!e.href) continue;
      expect(paths.has(e.href.split('#')[0]!), e.href).toBe(true);
    }
  });

  it('formats dates as the calendar day, whatever the time zone', () => {
    expect(formatChangelogDate('2026-12-29')).toBe('29 Dec 2026');
    expect(formatChangelogDate('nonsense')).toBe('nonsense');
  });
});
