/**
 * Whether this browser has seen the newest What's new entry.
 *
 * One localStorage string: the id of the newest entry when the panel was last
 * opened. The editor's "New" badge shows while that is behind CHANGELOG[0].
 *
 * Someone opening the editor for the first time has nothing to catch up on, so
 * they start "seen" and the badge first appears when something ships after
 * their visit. A browser that has used the editor before this panel existed
 * (it has recent boards) is the exception: it starts one entry behind, so the
 * people who would most like to know what changed see the badge once.
 */
import { useCallback, useState } from 'react';
import { LATEST_CHANGELOG_ID } from './changelog';
import { readRaw, writeRaw } from './persisted';

const KEY = 'bs.whatsNewSeen';
/** recent-boards.ts's key, named here so this tiny module does not pull in the board reader. */
const RECENT_KEY = 'bs.recent';

/** Pure: is there news this browser has not seen? */
export function hasUnseenNews(
  seen: string | null,
  returning: boolean,
  latest = LATEST_CHANGELOG_ID,
): boolean {
  if (!latest) return false;
  if (seen === null) return returning;
  return seen !== latest;
}

export function readHasUnseenNews(): boolean {
  const seen = readRaw(KEY);
  const unseen = hasUnseenNews(seen, readRaw(RECENT_KEY) !== null);
  // First visit: remember what "everything" was today, so the badge means new news.
  if (seen === null && !unseen) writeRaw(KEY, LATEST_CHANGELOG_ID);
  return unseen;
}

export function markNewsSeen(): void {
  writeRaw(KEY, LATEST_CHANGELOG_ID);
}

/** `[unseen, markSeen]`, read once on mount. */
export function useWhatsNewBadge(): [boolean, () => void] {
  const [unseen, setUnseen] = useState(() =>
    typeof window === 'undefined' ? false : readHasUnseenNews(),
  );
  const markSeen = useCallback(() => {
    markNewsSeen();
    setUnseen(false);
  }, []);
  return [unseen, markSeen];
}
