/**
 * What's new in OpenShaper: one entry per change a shaper would notice, newest
 * first.
 *
 * One list feeds three places: the What's new panel in the editor, the public
 * /changelog page, and the monthly email (written from the month's entries).
 * Add an entry when a user-facing change merges. Keep it to a plain title and
 * one or two sentences on what it lets you do, and link the docs section that
 * explains it when there is one.
 *
 * `id` must be unique and never change: the editor remembers the newest id a
 * browser has seen, to know when to show the "New" badge.
 */
export interface ChangelogEntry {
  /** Stable, unique: `YYYY-MM-DD-short-slug`. */
  id: string;
  /** `YYYY-MM-DD`, the day it went live. */
  date: string;
  title: string;
  body: string;
  /** A site path (starting with `/`) that explains it further. */
  href?: string;
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    id: '2026-12-31-clearer-controls',
    date: '2026-12-31',
    title: 'Clearer feedback from the editor',
    body: 'Analysis overlays now say which views they show in, exports confirm the download has started, and the 3D Flip button has a label. Hold the slice position arrows to keep moving (Shift moves ten times as far), and the editor no longer breaks when your browser translates the page.',
  },
  {
    id: '2026-12-29-curvature-comb',
    date: '2026-12-29',
    title: 'A curvature comb you can fair by',
    body: 'The comb is now one shaded shape, and an amber bar marks every point where the curvature jumps. Select a point to see its bend radius on each side and the size of the step, live while you drag, and use the Comb size slider in the sidebar to make it bigger or smaller.',
    href: '/docs/specs#overlays',
  },
  {
    id: '2026-12-27-support-panel',
    date: '2026-12-27',
    title: 'A thank-you after exports',
    body: 'Now and then, after an export, a small panel offers a way to support OpenShaper and shows how much of the monthly running costs supporters have covered. It never blocks or delays a download.',
    href: '/about',
  },
  {
    id: '2026-12-27-phone-start',
    date: '2026-12-27',
    title: 'Quicker start on phones',
    body: 'On a phone, the home page puts "Start designing for free" on the first screen, and the privacy bar takes up less room.',
  },
  {
    id: '2026-12-26-volume-and-guides',
    date: '2026-12-26',
    title: 'Volume from dimensions, plus three new guides',
    body: 'The volume calculator now estimates a board’s litres from its length, width and thickness. New guides cover full-size templates, fin setups, and how surfboard design software compares.',
    href: '/surfboard-volume-calculator',
  },
  {
    id: '2026-12-17-share-video',
    date: '2026-12-17',
    title: 'Share video',
    body: 'Make a 12-second video of your board rolling one full turn, sized for Instagram Reels. It is made in your browser and nothing is uploaded.',
    href: '/docs/export',
  },
  {
    id: '2026-11-15-reference-points',
    date: '2026-11-15',
    title: 'Reference points',
    body: 'Measure a real board, place those measurements as points in any 2D view, and shape against them.',
    href: '/docs/editing#reference-points',
  },
  {
    id: '2026-10-09-tunni-and-reference-curves',
    date: '2026-10-09',
    title: 'Tunni controls and reference curves',
    body: 'Drag the line between a segment’s two handles to change both at once. Set a reference curve to keep a faint copy of a curve underneath while you change it.',
    href: '/docs/editing#views',
  },
  {
    id: '2026-10-07-handle-locks',
    date: '2026-10-07',
    title: 'Lock handle angles',
    body: 'Lock a control point (press L) and its handles keep their direction while you change their length, so you can make a curve fuller without tipping it.',
    href: '/docs/editing#locks',
  },
  {
    id: '2026-10-04-over-curve',
    date: '2026-10-04',
    title: 'Measure over the curve',
    body: 'Switch the position readout from straight-line to over-curve, so section positions match a tape laid along the bottom of the board.',
    href: '/docs/specs#units',
  },
];

/** The newest entry's id: what "seen everything" means. */
export const LATEST_CHANGELOG_ID = CHANGELOG[0]?.id ?? '';

/** "29 Dec 2026". Dates are calendar days, so they are read as UTC to stay put. */
export function formatChangelogDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
