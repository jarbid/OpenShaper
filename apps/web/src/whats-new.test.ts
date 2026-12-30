import { beforeEach, describe, expect, it } from 'vitest';
import { LATEST_CHANGELOG_ID } from './changelog';
import { hasUnseenNews, markNewsSeen, readHasUnseenNews } from './whats-new';

describe('the What’s new badge', () => {
  beforeEach(() => localStorage.clear());

  it('stays quiet for someone opening the editor for the first time', () => {
    expect(readHasUnseenNews()).toBe(false);
    // …and remembers that, so the badge later means genuinely new news.
    expect(localStorage.getItem('bs.whatsNewSeen')).toBe(LATEST_CHANGELOG_ID);
  });

  it('shows once for someone who used the editor before the panel existed', () => {
    localStorage.setItem('bs.recent', '[]');
    expect(readHasUnseenNews()).toBe(true);
    markNewsSeen();
    expect(readHasUnseenNews()).toBe(false);
  });

  it('shows when something newer than what was seen has shipped', () => {
    expect(hasUnseenNews('2020-01-01-old', false, 'newer')).toBe(true);
    expect(hasUnseenNews('newer', true, 'newer')).toBe(false);
    expect(hasUnseenNews(null, true, '')).toBe(false);
  });
});
