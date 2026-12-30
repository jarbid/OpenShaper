import { Link } from 'react-router-dom';
import { ArticleHero, Container, CtaBand, Faq, Toc } from '../components/content';
import { JsonLd } from '../seo/JsonLd';
import { Seo } from '../seo/Seo';
import { absUrl, AUTHOR_NAME, OG_IMAGE, SITE_NAME } from '../seo/site';

const TITLE = 'Surfboard Fin Setups Explained: Thruster, Quad, Twin, 2+1';
const PATH = '/surfboard-fin-setups';

const TOC = [
  { id: 'compare', label: 'At a glance' },
  { id: 'thruster', label: 'Thruster' },
  { id: 'quad', label: 'Quad' },
  { id: 'twin', label: 'Twin' },
  { id: 'two-plus-one', label: '2+1' },
  { id: 'single', label: 'Single fin' },
  { id: 'five', label: 'Five-fin boxes' },
  { id: 'systems', label: 'Fin systems' },
  { id: 'placement', label: 'Placement' },
];

interface Setup {
  name: string;
  fins: string;
  feel: string;
  suits: string;
}

const SETUPS: Setup[] = [
  {
    name: 'Thruster',
    fins: '3: two sides and a centre',
    feel: 'Controlled, predictable, pivots off the tail',
    suits: 'Almost every shortboard; the safe default',
  },
  {
    name: 'Quad',
    fins: '4: two per side',
    feel: 'Fast down the line, holds in hollow waves',
    suits: 'Point breaks, barrels, fish and step-ups',
  },
  {
    name: 'Twin',
    fins: '2: one per side',
    feel: 'Loose, skatey, quick through flat sections',
    suits: 'Small waves, fish and retro shapes',
  },
  {
    name: '2+1',
    fins: '3: a centre box plus two side bites',
    feel: 'Drawn-out turns with extra hold on the rail',
    suits: 'Longboards and mid-lengths',
  },
  {
    name: 'Single',
    fins: '1: a centre fin',
    feel: 'Smooth, flowing, trims well',
    suits: 'Classic longboards and retro single-fins',
  },
];

const FAQ = [
  {
    q: 'What is a 2+1 fin setup?',
    a: (
      <>
        A larger centre fin in a long box plus two small side fins (side bites). The centre fin
        slides forward or back to tune the ride, and the side bites add hold on the rail. It is the
        usual setup on longboards and mid-lengths.
      </>
    ),
    text: 'A 2+1 is a larger centre fin in a long, adjustable box plus two small side fins called side bites. Moving the centre fin tunes the ride and the side bites add rail hold. It is the usual setup on longboards and mid-lengths.',
  },
  {
    q: 'What is the fastest fin setup?',
    a: (
      <>
        Quads and twins are generally felt to be faster than a thruster, because there is no centre
        fin adding drag. A thruster trades a little of that speed for control and a predictable
        release in turns.
      </>
    ),
    text: 'Quads and twins are generally faster than a thruster because there is no centre fin adding drag. A thruster gives up a little speed for control and a predictable release.',
  },
  {
    q: 'Which fin setup is best for beginners?',
    a: (
      <>
        A thruster on a shortboard or mid-length, or a single fin or 2+1 on a longboard. Both are
        stable and forgiving; twins and quads are better tried once you can trim and turn.
      </>
    ),
    text: 'A thruster on a shortboard or mid-length, or a single fin or 2+1 on a longboard. Both are stable and forgiving. Twins and quads suit surfers who can already trim and turn.',
  },
  {
    q: 'Can I ride a five-fin board as a quad or a thruster?',
    a: (
      <>
        Yes. A five-box board has a centre box plus two boxes per side, so you can fit three fins
        for a thruster or four for a quad, and change between them as the waves change.
      </>
    ),
    text: 'Yes. A five-box board has a centre box and two boxes per side, so it can be ridden with three fins as a thruster or four as a quad.',
  },
];

export default function SurfboardFinSetups() {
  return (
    <>
      <Seo
        title={TITLE}
        path={PATH}
        type="article"
        description="Surfboard fin setups compared: thruster, quad, twin, 2+1, single and five-fin. What each feels like, which boards and waves suit it, and how fin systems differ."
      />
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: TITLE,
            image: absUrl(OG_IMAGE),
            author: { '@type': 'Person', name: AUTHOR_NAME, url: absUrl('/about') },
            publisher: { '@type': 'Organization', name: SITE_NAME },
            datePublished: '2026-12-27',
            dateModified: '2026-12-27',
            mainEntityOfPage: absUrl(PATH),
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: absUrl('/') },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Surfboard design guide',
                item: absUrl('/surfboard-design-guide'),
              },
              { '@type': 'ListItem', position: 3, name: 'Fin setups', item: absUrl(PATH) },
            ],
          },
        ]}
      />

      <ArticleHero
        eyebrow="Guide"
        title="Surfboard fin setups, explained."
        lede="The fin setup decides how a board drives, pivots and holds. A thruster is the all-round default, a quad is fast and holds in hollow waves, a twin is loose and quick in small surf, and a 2+1 suits longboards and mid-lengths."
      />

      <Container className="py-14">
        <div className="grid gap-12 lg:grid-cols-[16rem_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <Toc items={TOC} />
            </div>
          </aside>

          <article className="prose-shaper">
            <h2 id="compare">Fin setups at a glance</h2>
            <table>
              <thead>
                <tr>
                  <th>Setup</th>
                  <th>Fins</th>
                  <th>Feel</th>
                  <th>Suits</th>
                </tr>
              </thead>
              <tbody>
                {SETUPS.map((s) => (
                  <tr key={s.name}>
                    <td>
                      <strong>{s.name}</strong>
                    </td>
                    <td>{s.fins}</td>
                    <td>{s.feel}</td>
                    <td>{s.suits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Fins turn the board&apos;s shape into hold, drive and release, so the right setup
              depends on the outline and the waves as much as on taste. The{' '}
              <Link to="/surfboard-design-guide">surfboard design guide</Link> covers how outline,
              rocker and rails interact with them.
            </p>

            <h2 id="thruster">What is a thruster fin setup?</h2>
            <p>
              Three fins of similar size: two side fins angled toward the nose and a centre fin
              behind them. Popularised by Australian shaper Simon Anderson in 1981, it is the
              default on modern shortboards because it combines drive off the bottom with a tail
              that pivots and releases predictably. If you are unsure what to ride, ride this.
            </p>

            <h2 id="quad">What is a quad fin setup?</h2>
            <p>
              Four fins, two on each side and none in the centre. With nothing in the middle of the
              tail, a quad keeps speed down the line and grips well when the wave is steep or
              hollow, because two fins sit near each rail. The trade-off is less pivot than a
              thruster; quads feel best making long, drawn-out turns on open faces.
            </p>

            <h2 id="twin">What is a twin fin setup?</h2>
            <p>
              Two fins, one near each rail. Twins are loose, skatey and quick, which makes them fun
              in small or weak waves and a natural match for wide-tailed fish. They can feel slidey
              in bigger, more powerful surf, which is why some twins add a small centre trailer fin.
            </p>

            <h2 id="two-plus-one">What is a 2+1 fin setup?</h2>
            <p>
              A larger centre fin in a long box, plus two small side fins called side bites. The
              centre fin slides forward for a looser board or back for more hold, so one board can
              be tuned for different waves. It is the usual layout on longboards and mid-lengths,
              and many longboarders remove the side bites to ride it as a single fin.
            </p>

            <h2 id="single">What is a single fin?</h2>
            <p>
              One centre fin, usually large and raked. Single fins give smooth, flowing turns and
              trim well, so they suit classic longboards, noseriding and retro shapes. They are less
              willing to change direction quickly than multi-fin setups.
            </p>

            <h2 id="five">Five-fin boxes</h2>
            <p>
              A five-box board has a centre box plus two boxes per side. It is not ridden with five
              fins: you fit three for a thruster or four for a quad, and change between them as the
              waves change.
            </p>

            <h2 id="systems">Fin systems: glass-on, FCS and Futures</h2>
            <ul>
              <li>
                <strong>Glass-on:</strong> fins laminated straight onto the board. No box, so
                nothing can be swapped or knocked out, but nothing can be changed either.
              </li>
              <li>
                <strong>FCS II:</strong> a continuous routed slot per fin.
              </li>
              <li>
                <strong>FCS X2:</strong> two round plugs per fin, about 3&Prime; centre to centre.
              </li>
              <li>
                <strong>Futures:</strong> one continuous box per fin.
              </li>
            </ul>
            <p>
              The system decides what gets routed into the board, so pick it before shaping, and
              check your fins match it.
            </p>

            <h2 id="placement">Where the fins go</h2>
            <p>
              Fin positions are measured from the tail and inset from the rail, so they follow the
              outline: change the tail width and the fins should move with it. In the{' '}
              <Link to="/app">OpenShaper editor</Link> each fin is placed relative to the rail and
              rides the bottom rocker, so it moves with the board as you reshape. The positions and
              box footprints carry through to the STL, DXF and 1:1 PDF, ready to mark or route. The{' '}
              <Link to="/docs/fins">fins reference</Link> lists every setup, system and blade
              profile the editor supports.
            </p>

            <Faq items={FAQ} />
          </article>
        </div>
      </Container>

      <CtaBand
        heading="Place the fins on your own board"
        body="Pick a setup and system in the editor and export the fin positions with the rest of the board."
      />
      <div className="h-20" />
    </>
  );
}
