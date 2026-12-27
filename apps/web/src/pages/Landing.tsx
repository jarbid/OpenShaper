import { buttonVariants, cn } from '@openshaper/ui';
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { BoardOutline } from '../components/marks';
import { Container, CtaBand, Eyebrow, Faq } from '../components/content';
import { trackCta } from '../analytics';
import { JsonLd } from '../seo/JsonLd';
import { Seo } from '../seo/Seo';
import {
  absUrl,
  AUTHOR_NAME,
  DEFAULT_DESCRIPTION,
  GITHUB_URL,
  INSTAGRAM_URL,
  OG_IMAGE,
  SITE_NAME,
  SITE_TAGLINE,
} from '../seo/site';

/** Right arrow for the hero button, drawn like the rest of the line-art icons. */
function ArrowRight({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

const FEATURES = [
  {
    title: 'Outline, rocker & cross-sections',
    body: 'Draw the planshape, tune the rocker, and sculpt rail-to-rail cross-sections with bézier control points — the three views every shape is built from.',
  },
  {
    title: 'Live volume & weight',
    body: 'Volume in litres and an estimated blank weight update as you shape, so you can dial a board to your weight and ability without guesswork.',
  },
  {
    title: 'Real-time 3D preview',
    body: 'A lofted 3D model rebuilds as you edit. Spin it, check the foil, and catch problems before they reach foam or timber.',
  },
  {
    title: 'Export STEP, STL, DXF & PDF',
    body: 'Send a STEP solid or an STL mesh to CAM software, DXF outlines to a cutter, or print 1:1 PDF templates and shape it by hand.',
  },
  {
    title: 'Works offline',
    body: 'Install it once and the editor keeps working with no connection — on a plane, in the shaping bay, anywhere the wi-fi gives up.',
  },
  {
    title: 'Free & open-source',
    body: 'Every feature and every export format is free. The source is on GitHub under the GPL-3.0 — read it, fork it, build on it.',
  },
];

const STEPS = [
  {
    n: '01',
    title: 'Sketch the outline',
    body: 'Start from a template or a blank, then pull the curve to your length, width and tail.',
  },
  {
    n: '02',
    title: 'Refine rocker & rails',
    body: 'Adjust the rocker profile and cross-sections while volume and weight track every move.',
  },
  {
    n: '03',
    title: 'Export & build',
    body: 'Send G-code-ready geometry to a CNC, or print templates and shape it by hand.',
  },
];

const AUDIENCE = [
  'Backyard & garage shapers cutting their first blanks',
  'Hollow-wooden & timber builders planning frames and panels',
  'Students and tinkerers learning how board design works',
  'Working shapers who want a free second tool for quick ideas',
];

const FAQ = [
  {
    q: 'Is OpenShaper really free?',
    a: (
      <>
        Yes — completely. It&apos;s open-source under the GPL-3.0 with no paywall, no tiers and no
        account. <Link to="/about">Read why</Link>.
      </>
    ),
    text: 'Yes. OpenShaper is free and open-source under the GPL-3.0 licence. There is no paywall, no subscription tier and no account required.',
  },
  {
    q: 'Do I need to install anything?',
    a: <>No. It runs in any modern browser. There is also an optional desktop build.</>,
    text: 'No. OpenShaper runs entirely in a modern web browser. An optional desktop build is also available.',
  },
  {
    q: 'Can I use it to drive a CNC machine?',
    a: (
      <>
        Export STEP or STL for CAM software and 3D printers, DXF outlines for a cutter, or 1:1 PDF
        templates for hand-shaping. See the{' '}
        <Link to="/surfboard-construction-methods">construction guide</Link>.
      </>
    ),
    text: 'Yes. OpenShaper exports STEP solids and STL meshes for CAM software and 3D printers, DXF outlines for cutters, and 1:1 PDF templates for hand-shaping.',
  },
  {
    q: 'Where is my design stored?',
    a: (
      <>
        In your browser, plus whatever you save or export. Clearing your browser&apos;s site data
        clears saved boards too, so export a <code>.board.json</code> for anything you want to keep.
      </>
    ),
    text: "Boards are saved in your browser, plus any files you save or export yourself. Clearing your browser's site data also clears saved boards, so export a .board.json file for anything you want to keep.",
  },
];

export default function Landing() {
  return (
    <>
      <Seo title={`${SITE_NAME} — ${SITE_TAGLINE.toLowerCase()}`} path="/" type="website" />
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'SoftwareApplication',
            name: SITE_NAME,
            applicationCategory: 'DesignApplication',
            applicationSubCategory: 'Surfboard CAD',
            operatingSystem: 'Web, Windows, macOS, Linux',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
            url: absUrl('/app'),
            image: absUrl(OG_IMAGE),
            screenshot: absUrl(OG_IMAGE),
            description: DEFAULT_DESCRIPTION,
            license: 'https://www.gnu.org/licenses/gpl-3.0.html',
            isAccessibleForFree: true,
            // Named features give search engines and AI answer engines specific,
            // quotable facts about what the app does. Keep in step with /docs.
            featureList: [
              'Outline, rocker and cross-section editing',
              'Live volume, area and weight',
              'Fin placement: single, twin, thruster, quad, 2+1 and 5-fin',
              'Opens Shape3d (.s3dx, .s3d) and BoardCAD (.brd) files',
              'STEP, STL and DXF export for CAD and CNC',
              '1:1 printable PDF templates, tiled across home paper',
              'Hollow wooden surfboard frame templates',
              'Works offline; nothing is uploaded',
            ],
            softwareHelp: { '@type': 'CreativeWork', url: absUrl('/docs') },
            codeRepository: GITHUB_URL,
            author: { '@type': 'Person', name: AUTHOR_NAME, url: absUrl('/about') },
            sameAs: [GITHUB_URL, INSTAGRAM_URL],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: SITE_NAME,
            url: absUrl('/'),
            description: SITE_TAGLINE,
          },
        ]}
      />

      {/* ---- Hero ---- */}
      <section className="relative overflow-hidden border-b border-border">
        {/* oversized faint blueprint plate index */}
        <span
          aria-hidden
          className="plate-index pointer-events-none absolute -right-6 -top-16 select-none text-[13rem] opacity-[0.07] sm:text-[20rem]"
        >
          01
        </span>

        <Container className="grid gap-12 pb-14 pt-8 sm:py-24 lg:grid-cols-[1.08fr_0.92fr] lg:items-center">
          {/* On a phone the button comes straight after the headline. Before this the
              lede ran to seven lines and pushed it below the first screen, where the
              consent bar then slides in over it: 31% of phone visitors who landed here
              reached the editor against 55% on desktop (last 60 days to 27 Dec 2026),
              and most left without scrolling. `order` only applies below `sm`, so the
              desktop hero reads exactly as before. The stagger delays follow source
              order, not visual order, which is fine: the button is still in the first
              half-second. */}
          <div className="stagger flex flex-col sm:block">
            <Eyebrow>Free, open-source surfboard CAD</Eyebrow>
            <h1 className="font-display mt-4 text-[2.75rem] leading-[0.92] sm:mt-6 sm:text-[4.75rem]">
              Design surfboards,
              <br />
              right in your{' '}
              <span className="relative whitespace-nowrap text-primary">
                browser
                <svg
                  className="absolute -bottom-1 left-0 h-2 w-full text-primary/70"
                  viewBox="0 0 200 8"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden
                >
                  <path
                    d="M1 5 C 40 2, 160 2, 199 5"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="draw-line"
                    style={{ ['--len' as string]: 220 } as CSSProperties}
                  />
                </svg>
              </span>
              .
            </h1>
            <div className="order-3 mt-6 flex flex-wrap items-center gap-3 sm:order-none sm:mt-9">
              <Link
                to="/app"
                onClick={() => trackCta('hero')}
                className={cn(
                  buttonVariants({ size: 'lg' }),
                  'group w-full shadow-lg shadow-primary/25 transition active:scale-[0.98] sm:w-auto',
                )}
              >
                Start designing for free
                <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
              </Link>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'lg' }),
                  'hidden sm:inline-flex',
                )}
              >
                View source
              </a>
              {/* The doubts a first-time visitor has at the moment of tapping, answered
                  where they decide rather than further down the page. */}
              <p className="w-full text-sm text-muted-foreground">
                No sign-up · nothing to install · works on your phone
              </p>
            </div>
            {/* Phones only: the board the button opens, on the first screen. The full
                "instrument" panel below is hidden on phones instead, so the board is
                shown once rather than twice. */}
            <div className="order-4 mt-6 sm:hidden" aria-hidden>
              <BoardOutline className="h-auto w-full text-primary" animate fit />
              <p className="fig-label mt-3">FIG.01 — SHORTBOARD 5′8″ · 28.4 L</p>
            </div>
            <p className="order-5 mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:order-none sm:mt-7 sm:text-lg">
              Draw outlines, rocker and cross-sections, watch volume and weight update as you go,
              and export files you can actually build from — STEP, STL, DXF and 1:1 printable PDF.
              Free and open-source. Nothing to install, nothing to sign up for.
            </p>
            {/* On a phone "View source" is a text link, so it doesn't compete with the
                main button as a second box. */}
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="order-6 mt-4 text-sm font-medium text-primary underline underline-offset-4 sm:hidden"
            >
              View the source on GitHub
            </a>
            <p className="font-mono-tech order-7 mt-6 text-xs tracking-wider text-muted-foreground sm:order-none">
              FREE · OPEN-SOURCE (GPL-3.0) · STEP · STL · DXF · 1:1 PDF
            </p>
          </div>

          {/* Hero blueprint "instrument" panel */}
          <div className="reveal hidden sm:block" style={{ animationDelay: '0.5s' }}>
            <div className="glow-ocean crop-frame relative rounded-xl border border-border bg-card/85 p-6 backdrop-blur-sm sm:p-7">
              <div className="flex items-center justify-between">
                <span className="fig-label">FIG.01 — SHORTBOARD 5′8″</span>
                <span className="font-mono-tech flex items-center gap-1.5 text-[0.7rem] text-muted-foreground">
                  <span className="pulse-ocean inline-block h-1.5 w-1.5 rounded-full bg-primary" />
                  LIVE
                </span>
              </div>

              <BoardOutline className="mt-7 h-auto w-full text-primary" animate fit />

              {/* length dimension callout */}
              <div className="mt-3 flex items-center gap-3">
                <span className="dim-line flex-1" />
                <span className="font-mono-tech text-[0.7rem] text-muted-foreground">5′08″</span>
                <span className="dim-line flex-1" />
              </div>

              <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border pt-6 sm:grid-cols-4">
                {[
                  ['Length', '5′08″'],
                  ['Width', '19¾″'],
                  ['Thick', '2¼″'],
                  ['Volume', '28.4 L'],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="font-mono-tech text-[0.62rem] uppercase tracking-wider text-muted-foreground">
                      {k}
                    </dt>
                    <dd className="font-display mt-1 text-xl tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </Container>
      </section>

      {/* ---- Features ---- */}
      <section className="py-16 sm:py-20">
        <Container>
          <Eyebrow>What it does</Eyebrow>
          <h2 className="font-display mt-3 max-w-2xl text-3xl sm:text-4xl">
            Everything you need to take a board from idea to blank.
          </h2>
          <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="group relative overflow-hidden bg-card p-6 transition-colors hover:bg-accent/30"
              >
                <span className="absolute inset-x-0 top-0 h-px origin-left scale-x-0 bg-primary transition-transform duration-300 group-hover:scale-x-100" />
                <h3 className="font-display text-lg">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* ---- How it works ---- */}
      <section className="border-y border-border bg-secondary/40 py-16 sm:py-20">
        <Container>
          <Eyebrow>How it works</Eyebrow>
          <h2 className="font-display mt-3 text-3xl sm:text-4xl">Three views, one shape.</h2>
          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n}>
                <span className="font-display text-4xl text-primary/70 tabular-nums">{s.n}</span>
                <div className="rule-tech my-4" />
                <h3 className="font-display text-xl">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.body}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* ---- Who it's for ---- */}
      <section className="py-16 sm:py-20">
        <Container className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <Eyebrow>Who it&apos;s for</Eyebrow>
            <h2 className="font-display mt-3 text-3xl sm:text-4xl">
              Built for people who make things.
            </h2>
            <p className="mt-4 text-muted-foreground">
              Whether you&apos;re gluing up a hollow timber frame or roughing out your first PU
              blank, OpenShaper gives you the numbers and the shape before you commit a cut.
            </p>
            <Link
              to="/about"
              className="mt-6 inline-block text-sm font-medium text-primary underline underline-offset-4"
            >
              The story behind the project →
            </Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {AUDIENCE.map((a) => (
              <li
                key={a}
                className="rounded-xl border border-border bg-card p-4 text-sm leading-relaxed"
              >
                {a}
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* ---- Learn / content cross-links ---- */}
      <section className="border-t border-border py-16 sm:py-20">
        <Container>
          <Eyebrow>Learn the craft</Eyebrow>
          <h2 className="font-display mt-3 text-3xl sm:text-4xl">New to board design?</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {[
              {
                to: '/surfboard-design-guide',
                kicker: 'Guide',
                title: 'Surfboard design explained',
                body: 'Outline, rocker, rails, foil, volume and fin setups — what each one does and how it changes the way a board rides.',
              },
              {
                to: '/surfboard-construction-methods',
                kicker: 'Guide',
                title: 'Construction methods compared',
                body: 'PU/PE, EPS/epoxy, hollow wooden, chambered and more — weight, feel, durability, cost and how to build each.',
              },
              {
                to: '/surfboard-volume-calculator',
                kicker: 'Tool',
                title: 'Surfboard volume calculator',
                body: 'Enter your weight and ability for a litre range, see the full volume chart, and learn what shifts the number.',
              },
              {
                to: '/build-a-hollow-wooden-surfboard',
                kicker: 'Build guide',
                title: 'Build a hollow wooden surfboard',
                body: 'The skin-on-frame method step by step — from CAD templates to frame, skins, rails and a proper vent.',
              },
            ].map((c) => (
              <Link
                key={c.to}
                to={c.to}
                className="group rounded-2xl border border-border bg-card p-7 transition-colors hover:bg-accent/40"
              >
                <span className="label-tech">{c.kicker}</span>
                <h3 className="font-display mt-2 text-2xl">{c.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{c.body}</p>
                <span className="mt-4 inline-block text-sm font-medium text-primary">
                  Read more →
                </span>
              </Link>
            ))}
          </div>
          <div className="mt-12">
            <Faq items={FAQ} />
          </div>
        </Container>
      </section>

      <CtaBand />
      <div className="h-20" />
    </>
  );
}
