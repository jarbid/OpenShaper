# Donations: the post-export panel and the monthly support bar

OpenShaper is free and open-source, and every feature stays that way. Donations go
through Buy Me a Coffee (`BMC_HANDLE` in `apps/web/src/support.ts`). This note covers
the two pieces that ask for support inside the app, and how to turn the second one on.

## The panel after an export

`apps/web/src/support-prompt.ts` (rules) and `apps/web/src/SupportPrompt.tsx` (panel).

The panel is shared with the email updates ask: an export shows one or the other,
they take turns, and any ask holds both off for 14 days. See
[newsletter.md](newsletter.md).

- It appears after the download has started, never before or instead of it. Every
  export path already calls `markExport()`, which now also calls `noteExport()`.
- Not on a first export. From the second export on.
- Rarely. Any ask, even an ignored one, holds the next ask off for 14 days. "Not now",
  the × and a click through to Buy Me a Coffee hold it off for 60 days. "I already
  support" turns it off for good, on trust.
- Never stacked on the consent bar: while a visitor has not answered it, exports are
  not counted and nothing shows.
- Non-modal: it takes no focus, sits below dialogs, and leaves by itself after 30
  seconds unless the pointer or keyboard focus is on it.
- State is one localStorage key, `bs.supportPrompt`: an export count, a date and a
  yes/no. Blocked storage means it never shows.
- PostHog event `support_prompt` with `action` `shown`, `clicked`, `not_now`,
  `supporter` or `timed_out`, and the export count. Read `clicked / shown` against
  `not_now / shown` after a few weeks; if `not_now` dominates, ask less often.

## The monthly support bar

`apps/web/src/components/SupportBar.tsx`, shown in the panel and on the About page.
It reads `GET /api/support/stats` from the site's own Worker (`worker/support.ts`),
which totals Buy Me a Coffee webhooks:

```json
{ "month": "2027-01", "total": 42, "supporters": 5, "currency": "AUD" }
```

`total` is this month's one-off gifts plus the monthly amount of every active
membership (a yearly one counts as a twelfth). Refunds come back off. Dashboard test
events are acknowledged but never counted. Retries count once.

The Worker stores sums and counts only. Names, emails, messages and supporter ids
arrive in every webhook and are dropped; nothing that identifies a supporter is kept.

The bar hides itself whenever `SUPPORT_MONTHLY_GOAL` is 0 or the endpoint does not
answer: forks, the dev server, the desktop app and the site before setup all show the
plain ask with no bar.

## Previewing

Add `?support=preview` to a page to see both pieces with made-up numbers, before
any setup and without exporting twice: `/app?support=preview` shows the panel with
its bar, and `/about?support=preview` shows the bar on the About page. A preview
stores nothing, sends nothing to analytics and stays up until it is closed. It works
on the Cloudflare preview links on a pull request too.

## Turning the bar on

Until these steps are done, merging changes nothing on the live site except the panel:
the support routes answer 404/503 and the bar stays hidden.

1. **Create the KV namespace** (free tier is plenty):

   ```sh
   npx wrangler kv namespace create SUPPORT_KV
   ```

   Copy the `id` it prints.

2. **Bind it** by uncommenting the `[[kv_namespaces]]` block in `wrangler.toml` and
   pasting the `id`. Optionally set `SUPPORT_CURRENCY` under `[vars]` to the currency
   of your Buy Me a Coffee page, so the bar is right before the first gift arrives.

3. **Add the webhook in Buy Me a Coffee**: Integrations, then Create webhook, with
   the URL `https://<worker>.<subdomain>.workers.dev/api/support/webhook`. Use the
   Worker's own workers.dev address (Workers & Pages, the Worker, Settings, Domains &
   Routes; turn workers.dev on if it is off), not the site's domain: Cloudflare's bot
   check on the domain answers a server-to-server POST with a 403 challenge page
   before the Worker sees it. Tick the donation, membership and monthly support
   events. Copy its signing secret.

4. **Store the secret** on the Worker (never in the repo):

   ```sh
   npx wrangler secret put BMC_WEBHOOK_SECRET
   ```

5. **Deploy** as usual. Then use Buy Me a Coffee's "send test" button: it should get a
   200 back. Test events are not counted, so the bar shows 0 until a real gift.

6. **Set the goal**: `SUPPORT_MONTHLY_GOAL` in `apps/web/src/support.ts`, tied to real
   running costs (`SUPPORT_GOAL_COVERS` names them). Start small and raise it once it
   fills; a bar stuck near empty puts people off.

## Known limits

- KV has no atomic update, so two webhooks in the same instant could lose one. Fine for
  a few gifts a month; move the ledger to a Durable Object if that ever changes.
- One currency. A gift in a second currency is left out rather than added as if it
  were the same money.
- Rolling the signing secret in Buy Me a Coffee invalidates the old one at once:
  `wrangler secret put` the new one first.
