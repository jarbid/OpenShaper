# Returning-visitor signal (proposal — not implemented)

**Status:** draft for owner approval. Nothing here is built. It changes what the
anonymous baseline reads from the browser, so it needs a decision before code.

## Problem

Tier 1 identity is a server-side hash that resets every UTC day
([analytics.md](analytics.md#what-the-data-can-and-cannot-say)). A visitor who
returns tomorrow is a new person, so "are people coming back?" cannot be
answered for anyone who has not clicked Accept. `recent_board_opened` is the
only return signal that survives, and it only fires for people who reopen from
the recent list.

## Proposal

Two signals, scoped by consent. Neither is an identifier: every browser with the
same value looks identical to PostHog, and nothing is generated, stored or sent
that is unique to a visitor.

### 1. `returning` — everyone (Tier 1)

A boolean super property, registered once at init, **derived from data the app
already keeps for its own function**. Nothing new is written.

- `true` if `localStorage['bs.recent']` holds at least one entry
  (`recent-boards.ts`), i.e. this browser has opened or saved a board before.
- `false` otherwise.
- Read **once, in `initAnalytics()`, before anything in the session can write
  the key**, so a first-time visitor does not flip to `true` halfway through
  their first edit.
- Any storage failure (private mode, quota) reads as `false`. Never throws.

`bs.session` is deliberately not used: it lives in IndexedDB (`session-store.ts`),
which is async, and init should not wait on it.

### 2. `days_since_last_visit` — consenting visitors only (Tier 2)

A coarse bucket, `'0' | '1' | '2-7' | '8-30' | '31+'`, registered alongside
`tracking_tier: 'full'`.

- Needs one new key, `bs.lastVisit` (a UTC date, `YYYY-MM-DD`, not a time).
- **Written only when consent is `accepted`.** Never written for undecided or
  rejected visitors.
- Read before it is overwritten at init, then updated to today.
- Removed by `downgradeFromFullTracking()`, with the rest of Tier 2 state.
- Sent as a bucket, never the date or the raw day count.

## What it can and cannot say

| Question                                                              | Answerable?                                                                                |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Share of sessions from browsers that have edited before               | Yes, from `returning` (Tier 1)                                                             |
| Rough return cadence                                                  | Only for consenting visitors, from `days_since_last_visit`                                 |
| Distinct returning _people_ across days                               | **No** — the hash still resets, so this is a share, not a headcount                        |
| D1/D7/D30 cohort retention for everyone                               | **No** — needs an ID; still Tier 2 only                                                    |
| Visitors who cleared storage, use a private window, or switch browser | **Under-counted** — they read as new                                                       |
| Visitors who only browsed marketing pages                             | Read as `returning: false`; the signal means "has edited before", not "has visited before" |

## Privacy position and the open question

- No identifier is created or sent. Values are shared by everyone in the same
  segment.
- Signal 1 reads existing functional storage and writes nothing. Signal 2 writes
  one key, and only after explicit consent.
- **Open question for the owner:** ePrivacy rules (EU/UK) concern storing or
  _accessing_ information on a device, not only identifiers. Reading
  `bs.recent` for analytics is arguably access for a non-essential purpose even
  though the app already stores it. This note is not legal advice. If the
  audience is mainly EU/UK, either get this checked, or ship only signal 2
  (consent-gated) and skip signal 1.

## Changes required if approved

1. `analytics.ts`: `resolveReturning()` and `resolveDaysSinceLastVisit()` as
   small pure, unit-tested functions (like `resolveDisplayMode`); register in
   `initAnalytics()` and `upgradeToFullTracking()`.
2. `downgradeFromFullTracking()`: unregister `days_since_last_visit`, remove
   `bs.lastVisit`.
3. `analytics.md`: document both properties next to `display_mode`; correct the
   "nothing written to the browser" and "cross-day … unmeasurable" statements
   to say what is now measurable and what is not.
4. `/privacy`: one sentence on each signal.
5. Tests: first visit is `false`; reading precedes writing; storage failure is
   `false`; `bs.lastVisit` is never written without consent; bucket boundaries;
   downgrade removes the key.

## Failure modes

- A tab opened before the first board is saved reads `false`, then the same
  browser reads `true` next visit. That is correct, not a bug.
- Shared or family computers read as returning for every user of the browser.
- Clock changes or a future-dated `bs.lastVisit` must clamp to bucket `'0'`
  rather than yield a negative count.
