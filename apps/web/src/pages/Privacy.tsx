import { useSyncExternalStore } from 'react';
import { Button } from '@openshaper/ui';
import { ArticleHero, Container, CtaBand } from '../components/content';
import { JsonLd } from '../seo/JsonLd';
import { Seo } from '../seo/Seo';
import { CONTACT_EMAIL, CONTACT_MAILTO, SITE_NAME, SITE_URL, absUrl } from '../seo/site';
import { getConsent, setConsent, subscribeConsent } from '../consent';
import { downgradeFromFullTracking, upgradeToFullTracking } from '../analytics';

function TrackingControls() {
  const consent = useSyncExternalStore(subscribeConsent, getConsent, () => null);

  const accept = () => {
    setConsent('accepted');
    upgradeToFullTracking();
  };

  // Autocapture's DOM listeners have no clean live "detach" once attached, so
  // turning full tracking back off reloads the page — the next load's
  // initAnalytics() reads the new (rejected) consent and never attaches them.
  const turnOff = () => {
    downgradeFromFullTracking();
    setConsent('rejected');
    window.location.reload();
  };

  return (
    <aside className="reveal mt-8 rounded-2xl border border-border bg-card p-7 sm:p-8">
      <h2 className="font-display text-2xl sm:text-3xl">Your choice</h2>
      <p className="mt-3 max-w-xl text-muted-foreground">
        {consent === 'accepted' &&
          "Full tracking is on for this browser — thank you. You can turn it off any time; we'll go back to the anonymous baseline above."}
        {consent === 'rejected' &&
          "You're on the anonymous baseline only. You can switch to full tracking any time — it takes effect immediately, no reload needed."}
        {consent === null &&
          "You haven't made a choice yet — you're on the anonymous baseline until you do."}
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        {consent !== 'accepted' && <Button onClick={accept}>Accept full tracking</Button>}
        {consent === 'accepted' && (
          <Button variant="outline" onClick={turnOff}>
            Turn off full tracking
          </Button>
        )}
      </div>
    </aside>
  );
}

export default function Privacy() {
  return (
    <>
      <Seo
        title="Privacy & analytics"
        path="/privacy"
        description="What OpenShaper tracks, why, and how to change your choice — anonymous by default, full tracking only with your consent."
      />
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: 'Privacy & analytics',
            description:
              'What OpenShaper tracks, why, and how to change your choice: anonymous by default, full tracking only with your consent.',
            url: absUrl('/privacy'),
            inLanguage: 'en',
            isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: absUrl('/') },
              { '@type': 'ListItem', position: 2, name: 'Privacy', item: absUrl('/privacy') },
            ],
          },
        ]}
      />

      <ArticleHero
        eyebrow="Privacy"
        title="What we track, and why."
        lede="Anonymous by default, with fuller tracking only if you accept. Here is exactly what each mode collects, and how to change your choice at any time."
      />

      <Container className="py-14">
        <div className="prose-shaper reveal">
          <h2>Anonymous by default</h2>
          <p>
            Every visitor starts here, and it never changes unless you say so. Nothing is stored in
            your browser — no cookies, no localStorage, no id following you around. To count visits
            without storing anything, our analytics provider works out a temporary identifier on its
            own servers; it resets daily and can&apos;t be traced back to you. We only see:
            anonymous pageviews, a handful of feature-usage events (loading a starter template,
            saving, exporting a board, and copying a share link), and lightweight UX health signals
            (page load speed, rapid frustrated clicks, clicks on things that don&apos;t respond).
            Sharing is counted and nothing more: the link, the board inside it and its board info
            never leave your browser, and the board is removed from the address bar before analytics
            starts. We also get a report when something breaks — a crash, or a part of the app that
            failed to load — so it can be fixed; that report is the error message and the line of
            our own code it came from, never anything from a board you opened. It never leaves this
            anonymous mode on its own.
          </p>
          <p>
            After a few exports the editor may ask, once in a while, whether you&apos;d like to
            support the project. To know when to ask, it keeps a count of your exports and your
            answer in this browser&apos;s localStorage, which stays on your device. We only count
            that the ask was shown and what was pressed. The monthly support total it may show is
            the same public number for everyone.
          </p>

          <h2>Email updates, only if you sign up</h2>
          <p>
            You can sign up for an email about what&apos;s new in OpenShaper, about once a month,
            from the footer, the What&apos;s new page or the editor. Nothing is sent until you click
            the link in the confirmation email, and every email has an unsubscribe link. Your
            address goes from the form to our email provider, Kit, and is used for these updates
            only: it is never sold or shared, and it is never sent to our analytics, which only
            counts that a sign-up form was shown or sent. After a sign-up, this browser remembers in
            localStorage that you signed up, so it stops asking. To be removed, use the unsubscribe
            link or write to <a href={CONTACT_MAILTO}>{CONTACT_EMAIL}</a>.
          </p>
          <p>
            The editor may sometimes offer the updates instead of the support ask after an export.
            The two take turns and share the same limit, so you won&apos;t see both, or either one
            more than once every couple of weeks.
          </p>

          <h2>Full tracking, only if you accept</h2>
          <p>
            If you accept via the banner (or the button below), your browser gets a persistent id (a
            cookie, so we can recognize you across visits), full click/interaction tracking, and
            session replay so we can see how people actually use the editor. This is genuinely more
            data — worth being upfront about. Session replay masks form input values by default; a
            few known plain-text fields (like an imported file&apos;s name) are masked explicitly
            too.
          </p>
          <p>
            Accepting is also the only way you&apos;ll ever be asked a question here — an occasional
            short in-app survey, like what you&apos;re building or what&apos;s missing. There are no
            accounts, so an in-app survey is the only way to ask. Answers are yours to give: every
            survey can be dismissed, and dismissing one doesn&apos;t bring it back.
          </p>
          <p>
            A survey may end with an optional question asking for your email, in case you&apos;d
            like to try new features early or have a quick chat. Leave it blank and nothing in your
            answers identifies you. If you fill it in, it is kept with your survey answers in our
            analytics provider and used only to get back to you about OpenShaper. It is never added
            to a mailing list or shared. The same survey is sometimes posted as a link, for example
            on surfing forums, and answers given there are kept the same way. To have an email you
            left removed, write to <a href={CONTACT_MAILTO}>{CONTACT_EMAIL}</a>.
          </p>

          <h2>Rejecting is a real choice</h2>
          <p>
            Reject and full tracking simply never turns on — you stay on the anonymous baseline
            above, indefinitely. It doesn&apos;t disable analytics entirely; the anonymous,
            aggregate counts keep going, the same as if you hadn&apos;t decided yet.
          </p>

          <h2>Do Not Track</h2>
          <p>
            We no longer treat a browser Do Not Track signal as an override. It is sent by default
            in some browsers, which meant it silently cancelled the choice of people who had
            deliberately clicked Accept. Your answer to the banner — and the button below — is what
            decides, and you can change it whenever you like.
          </p>

          <h2>Remembering your choice</h2>
          <p>
            Your answer is stored in your browser in a small cookie (and in localStorage) so you are
            not asked again on every visit. That is all it holds: accepted or rejected. It is set
            whichever way you answer, including Reject.
          </p>
        </div>

        <TrackingControls />
      </Container>

      <CtaBand
        heading="Build your own board"
        body="Open the app and start shaping — then take it to foam, foil or timber."
      />
      <div className="h-20" />
    </>
  );
}
