/**
 * Optional "support the project" donation link (Buy Me a Coffee) shown in the toolbar.
 *
 * OpenShaper is free and open-source — this is a voluntary tip jar, never a
 * paywall or a gate on any feature.
 *
 * To turn it on, set BMC_HANDLE to your Buy Me a Coffee username — i.e. the
 * `<handle>` in buymeacoffee.com/<handle>. Leave it '' (empty) and the Support
 * link is hidden, so nothing broken ships before you've filled in a real handle.
 */
export const BMC_HANDLE = 'Jaredg';

/** Donation URL, derived from the handle. Empty when no handle is set. */
export const SUPPORT_URL = BMC_HANDLE ? `https://www.buymeacoffee.com/${BMC_HANDLE}` : '';

/** Toolbar label for the donation link. */
export const SUPPORT_LABEL = '♥ Support';

/**
 * Monthly support goal, in the currency your Buy Me a Coffee page is set to.
 *
 * Tie it to something real and reachable — the running costs it pays for (see
 * SUPPORT_GOAL_COVERS) — so a visitor can see it fill. A bar stuck near empty
 * puts people off; start small and raise it once it fills.
 *
 * 0 hides the bar everywhere. It also hides itself whenever the support stats
 * endpoint (worker/support.ts) is not set up or does not answer.
 */
export const SUPPORT_MONTHLY_GOAL = 50;

/** What the goal pays for, shown under the bar: "My goal: … a month to cover <this>." */
export const SUPPORT_GOAL_COVERS = 'running and developing openshaper.com';

/**
 * Same-origin endpoint served by the site's Worker once its SUPPORT_KV binding
 * exists (see docs/design/donations.md). Relative on purpose: previews and the
 * production site each read their own Worker, and a dev server simply 404s,
 * which hides the bar.
 */
export const SUPPORT_STATS_PATH = '/api/support/stats';
