import { buttonVariants, cn } from '@openshaper/ui';
import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Head } from 'vite-react-ssg';
import { trackCta } from '../analytics';
import { Brandmark, WaveLines } from '../components/marks';
import { NewsletterForm } from '../components/NewsletterForm';
import { CoffeeIcon } from '../components/Support';
import { useNewsletterEnabled } from '../newsletter';
import {
  CONTACT_EMAIL,
  CONTACT_MAILTO,
  GITHUB_URL,
  INSTAGRAM_HANDLE,
  INSTAGRAM_URL,
  SITE_NAME,
} from '../seo/site';
import { SUPPORT_URL } from '../support';
import '../marketing.css';

const NAV = [
  { to: '/surfboard-design-guide', label: 'Design Guide' },
  { to: '/surfboard-construction-methods', label: 'Construction' },
  { to: '/surfboard-volume-calculator', label: 'Volume Calculator' },
  { to: '/build-a-hollow-wooden-surfboard', label: 'Wooden Build' },
  { to: '/about', label: 'About' },
];

function GithubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 .5C5.7.5.5 5.7.5 12c0 5.1 3.3 9.4 7.9 10.9.6.1.8-.2.8-.6v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.4 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.8 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.5-2.7 5.5-5.3 5.8.4.4.8 1.1.8 2.2v3.3c0 .4.2.7.8.6 4.6-1.5 7.9-5.8 7.9-10.9C23.5 5.7 18.3.5 12 .5Z" />
    </svg>
  );
}

/** Line-art camera glyph (stroke, like the rest of the marketing iconography). */
function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.4" cy="6.6" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Brand() {
  return (
    <Link to="/" className="group flex items-center gap-2.5" aria-label={`${SITE_NAME} home`}>
      <Brandmark className="h-7 w-7 shrink-0 transition-transform duration-300 group-hover:-translate-y-px group-hover:rotate-3" />
      <span className="font-display text-lg tracking-tight sm:text-xl">
        Open<span className="text-primary">Shaper</span>
      </span>
    </Link>
  );
}

export function MarketingLayout() {
  const { pathname } = useLocation();
  const listOn = useNewsletterEnabled();

  // Scroll to top on route change (and honour in-page #anchors).
  useEffect(() => {
    if (window.location.hash) return;
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="marketing grain flex min-h-screen flex-col overflow-x-clip">
      {/* The two display faces are marketing-only, so they load here rather than
          from index.html — that keeps third-party requests off the /app editor,
          which has to render with no network. Instrument Sans is self-hosted
          globally in index.css. */}
      <Head>
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700;12..96,800&family=JetBrains+Mono:wght@400;500;700&display=swap"
          rel="stylesheet"
        />
      </Head>
      {/* ---- Header ---- */}
      <header className="sticky top-0 z-30 bg-background/80 backdrop-blur-md">
        {/* swell-line bottom edge in place of a flat hairline */}
        <WaveLines className="pointer-events-none absolute inset-x-0 -bottom-[7px] h-3.5 text-primary/40" />
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:gap-4 sm:px-5">
          <Brand />

          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground',
                    isActive && 'text-foreground',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="OpenShaper on GitHub"
              className="hidden rounded-md p-2 text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
            >
              <GithubIcon className="h-5 w-5" />
            </a>
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`OpenShaper on Instagram (${INSTAGRAM_HANDLE})`}
              className="hidden rounded-md p-2 text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
            >
              <InstagramIcon className="h-5 w-5" />
            </a>
            {/* Quiet on the home page, where the hero button is the one to press; two
                solid buttons on one phone screen split the choice. */}
            <Link
              to="/app"
              onClick={() => trackCta('header')}
              className={cn(
                buttonVariants({ size: 'sm', variant: pathname === '/' ? 'outline' : 'default' }),
                'shadow-sm',
              )}
            >
              Open the app
            </Link>
          </div>
        </div>

        {/* Mobile nav row */}
        <nav className="flex items-center gap-1 overflow-x-auto border-t border-border/60 px-3 py-1.5 md:hidden">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground',
                  isActive && 'text-foreground',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>

      {/* ---- Page ---- */}
      <main className="relative z-10 flex-1">
        <Outlet />
      </main>

      {/* ---- Footer ---- */}
      <footer className="relative z-10 mt-20">
        {/* swell band as the footer crest */}
        <WaveLines className="h-12 w-full text-primary/30" />
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <Brand />
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
              A free, open-source surfboard design app that runs entirely in your browser. Built by
              a maker, for makers.
            </p>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Got feedback, a bug, a feature idea — or a board you built with it?{' '}
              <a
                href={CONTACT_MAILTO}
                className="text-foreground underline underline-offset-2 hover:text-primary"
              >
                {CONTACT_EMAIL}
              </a>
            </p>
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="group mt-4 inline-flex max-w-sm items-center gap-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <InstagramIcon className="size-5 shrink-0 text-primary transition-transform group-hover:-translate-y-px" />
              <span>
                Share and tag your board builds with{' '}
                <span className="font-medium text-foreground group-hover:text-primary">
                  {INSTAGRAM_HANDLE}
                </span>
              </span>
            </a>
            {/* The changelog page has its own, bigger sign-up; one per page is enough. */}
            {listOn && pathname !== '/changelog' && (
              <div className="mt-6 max-w-sm">
                <h3 className="label-tech mb-2">Monthly updates</h3>
                <NewsletterForm source="footer" />
              </div>
            )}
          </div>

          <div>
            <h3 className="label-tech mb-3">Learn</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  to="/surfboard-design-guide"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Surfboard design guide
                </Link>
              </li>
              <li>
                <Link
                  to="/surfboard-construction-methods"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Construction methods
                </Link>
              </li>
              <li>
                <Link
                  to="/surfboard-volume-calculator"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Volume calculator
                </Link>
              </li>
              <li>
                <Link
                  to="/build-a-hollow-wooden-surfboard"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Build a wooden surfboard
                </Link>
              </li>
              <li>
                <Link
                  to="/surfboard-templates"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Surfboard templates
                </Link>
              </li>
              <li>
                <Link
                  to="/surfboard-fin-setups"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Fin setups explained
                </Link>
              </li>
              <li>
                <Link
                  to="/surfboard-design-software"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Design software compared
                </Link>
              </li>
              <li>
                <Link to="/about" className="text-muted-foreground hover:text-foreground">
                  About the project
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="label-tech mb-3">Project</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  to="/app"
                  onClick={() => trackCta('footer')}
                  className="text-muted-foreground hover:text-foreground"
                >
                  Open the design app
                </Link>
              </li>
              <li>
                <Link to="/changelog" className="text-muted-foreground hover:text-foreground">
                  What&apos;s new
                </Link>
              </li>
              <li>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Source on GitHub
                </a>
              </li>
              <li>
                <a
                  href={INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground hover:text-foreground"
                >
                  Instagram {INSTAGRAM_HANDLE}
                </a>
              </li>
              {SUPPORT_URL && (
                <li>
                  <a
                    href={SUPPORT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center gap-2 text-muted-foreground transition-colors hover:text-primary"
                  >
                    <CoffeeIcon className="size-4 transition-transform group-hover:-translate-y-px" />
                    Buy me a coffee
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="border-t border-border/60">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-2 px-5 py-5 text-xs text-muted-foreground sm:flex-row">
            <p>
              © {new Date().getFullYear()} {SITE_NAME}. Free &amp; open-source.
            </p>
            <p>
              Licensed{' '}
              <a
                href="https://www.gnu.org/licenses/gpl-3.0.html"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-foreground"
              >
                GPL-3.0-or-later
              </a>
              . A modern rebuild of BoardCAD.{' '}
              <Link to="/privacy" className="hover:text-foreground">
                Privacy &amp; analytics
              </Link>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
