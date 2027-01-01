# Email updates: the mailing list and What's new

OpenShaper has no accounts, so before this a shaper who exported a board and left
had no way to hear about the next feature. This note covers the sign-up forms, the
What's new log they promise, and how to connect the list.

## The pieces

- **The log:** `apps/web/src/changelog.ts`, one entry per change a shaper would
  notice, newest first. It feeds the What's new panel in the editor, the public
  `/changelog` page and the monthly email. Add an entry when a user-facing change
  merges; `changelog.test.ts` keeps it sorted, unique and linking real pages.
- **What's new panel:** `apps/web/src/WhatsNewDialog.tsx`, opened from Help → What's
  new, or the "What's new" badge in the toolbar while there is news this browser
  has not seen (`whats-new.ts`). First-time visitors start "seen", so the badge
  only means new news; browsers that used the editor before the panel existed see
  it once.
- **Sign-up form:** `apps/web/src/components/NewsletterForm.tsx`, in four places:
  the export panel, the What's new panel, `/changelog` and the site footer.
- **Client:** `apps/web/src/newsletter.ts` — the status check, the sign-up call and
  the `newsletter` analytics event.
- **Worker:** `worker/newsletter.ts` — `GET /api/newsletter/status` and
  `POST /api/newsletter/subscribe`, which call the provider with a secret key.

## Off until connected

`/api/newsletter/status` answers `{ "enabled": false }` until the provider settings
below exist, and every form renders nothing while it does. Merging changes nothing a
visitor can see except the What's new panel, the `/changelog` page and the footer
link. Forks, the dev server and the desktop app never show a form.

`?updates=preview` shows every form and the export panel's updates ask before the
list is connected (`/app?updates=preview`, `/changelog?updates=preview`). A preview
sign-up only pretends: nothing is sent, stored or tracked.

## Sharing the export panel with the support ask

The export panel is one slot with two asks (see `support-prompt.ts`):

- From the second export, an eligible export shows support **or** updates, never
  both. When both are due they take turns, support first.
- Any ask holds every other ask off for 14 days.
- "Not now" (or ×) on one ask holds that ask off for 60 days; the other can still
  come up after the 14-day gap.
- "I already support" ends the support ask; a sign-up from this browser
  (`bs.newsletter` in localStorage) ends the updates ask.
- State saved before this change only knew about support asks; its snooze is read
  as the last ask, so nobody who just saw one gets the other straight away.

Any future post-export prompt (a survey invite, for example) belongs in this slot
too, so nobody sees several asks in one session.

The footer, `/changelog` and What's new forms never pop up, so they do not use the
slot.

## Consent and privacy

- Double opt-in: the Worker creates the subscriber as unconfirmed and the provider
  sends its own confirmation email. Nobody is mailed until they click it, which
  also stops anyone signing up an address that isn't theirs.
- Every form says what people get and how often, and links the privacy page. Every
  email must name the sender and carry an unsubscribe link (the provider does this).
  That covers the Australian Spam Act and GDPR consent rules.
- The address goes from the form to the Worker to the provider and nowhere else.
  The field is `ph-no-capture`, so autocapture and session replay never see it,
  and the `newsletter` event carries no address.
- Only the site's own pages can post: the Worker refuses a cross-site `Origin`. A
  hidden honeypot field drops simple bots. There is no rate limit beyond the
  provider's own; add Cloudflare rate limiting if abuse ever shows up.

## Analytics

One event, `newsletter`:

| Property  | Values                                                               |
| --------- | -------------------------------------------------------------------- |
| `action`  | `shown`, `submitted`, `subscribed`, `failed`, `not_now`, `timed_out` |
| `source`  | `export_panel`, `whats_new`, `footer`, `changelog_page`              |
| `reason`  | on `failed`: `invalid`, `not_configured`, `provider`, `network`      |
| `exports` | on export-panel events: the export count                             |

`shown`, `not_now` and `timed_out` are export-panel only; the passive forms only
send `submitted` onwards. `whats_new` with `action: opened` and `via`
(`menu` | `badge`) counts panel opens. Read sign-ups per `shown` for the export
panel, and `subscribed` by `source` for the rest. The provider's confirmed count is
the last step; the gap is the double opt-in drop-off.

## Connecting the list (Kit)

1. Create a free Kit account and a form (any style; it is never shown). In the
   form's settings, turn on double opt-in ("Send incentive email") and edit the
   confirmation email.
2. Create a v4 API key in Kit's developer settings.
3. On the `openshaper` Worker:
   - `wrangler secret put NEWSLETTER_API_KEY` with the key.
   - Add to `[vars]` in `wrangler.toml`: `NEWSLETTER_PROVIDER = "kit"` and
     `NEWSLETTER_FORM_ID = "<the form's id>"`, then deploy.
4. Check `https://openshaper.com/api/newsletter/status` says `"enabled": true`, sign
   up from the footer with your own address, and confirm the email arrives.

### Pausing

`NEWSLETTER_PAUSED = "true"` in `[vars]` hides every form while the rest of the
setup stays in place, for when the provider can't send yet. Kit holds all email
from a new account until its team has reviewed it, so the list was paused on
Dec 31, 2026 and switched back on on Jan 1, 2027 once Kit approved the account
and openshaper.com was verified as its sending domain. To switch back on, set it to `"false"` (or
delete the line) and deploy; the status answer is cached for five minutes.

Buttondown works the same way with `NEWSLETTER_PROVIDER = "buttondown"` and its API
key; it needs no form id, and sign-ups are tagged with their `source`.

## Sending

One email a month, in the first week, built from that month's changelog entries:
the headline feature with a picture or the share video, two to four smaller changes
linking to `/changelog`, a board from the community (with permission), one build
tip from the guides, and a quiet support line at the bottom. Skip a month rather
than send a thin one; the forms promise about once a month.
