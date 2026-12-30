import { Link } from 'react-router-dom';
import { ArticleHero, Container, CtaBand, Faq, Sources, Toc } from '../components/content';
import { JsonLd } from '../seo/JsonLd';
import { Seo } from '../seo/Seo';
import { absUrl, AUTHOR_NAME, GITHUB_URL, OG_IMAGE, SITE_NAME } from '../seo/site';

const TITLE = 'Surfboard Design Software Compared (Free & Paid)';
const PATH = '/surfboard-design-software';
/** The day the other tools' own pages were read. Update when re-checked. */
const CHECKED = '27 December 2026';

const TOC = [
  { id: 'compare', label: 'At a glance' },
  { id: 'choose', label: 'How to choose' },
  { id: 'openshaper', label: 'OpenShaper' },
  { id: 'shape3d', label: 'Shape3d X' },
  { id: 'akushaper', label: 'AkuShaper' },
  { id: 'boardcad', label: 'BoardCAD' },
  { id: 'cnc', label: 'Files for a CNC shop' },
];

const FAQ = [
  {
    q: 'What is the best shaping software for surfboards?',
    a: (
      <>
        It depends on where the board will be made. For a factory that cuts on Shape3d or AKU
        machines, use the software it runs. For designing your own board, printing templates or
        sending a STEP or DXF file to a CNC shop, a free tool such as OpenShaper covers it with
        nothing to install.
      </>
    ),
    text: 'It depends on where the board will be made. If a factory cuts on Shape3d or AKU machines, use the software it runs. For designing your own board, printing 1:1 templates or sending a STEP or DXF file to a CNC shop, a free tool such as OpenShaper covers it with nothing to install.',
  },
  {
    q: 'Is there free surfboard design software?',
    a: (
      <>
        Yes. OpenShaper is free and open source and runs in the browser. Shape3d X Lite is a free
        version of Shape3d, AkuShaper has a free demo mode with no time limit, and BoardCAD is a
        free, open-source desktop program.
      </>
    ),
    text: 'Yes. OpenShaper is free and open source and runs in the browser. Shape3d X Lite is a free version of Shape3d, AkuShaper has a free demo mode with no time limit, and BoardCAD is a free, open-source desktop program.',
  },
  {
    q: 'Can I design a surfboard in Fusion 360, Rhino or SolidWorks?',
    a: (
      <>
        You can, but general CAD has no surfboard tools: no outline, rocker and section workflow, no
        live litres, no shaping templates. A common route is to design the board in surfboard
        software and open its STEP export in the general CAD package for detailing or machining.
      </>
    ),
    text: 'You can, but general CAD has no surfboard-specific tools such as outline, rocker and section editing or live volume. A common route is to design in surfboard software and open its STEP export in Fusion 360, Rhino or SolidWorks for detailing or machining.',
  },
  {
    q: 'Is there a free alternative to Shape3d or AkuShaper?',
    a: (
      <>
        OpenShaper is free and open source, opens Shape3d (<code>.s3dx</code>, <code>.s3d</code>)
        and BoardCAD (<code>.brd</code>) files, and exports STEP, STL, DXF and 1:1 PDF. It does not
        write Shape3d or AKU files or machine G-code, so a factory running those systems will still
        import a STEP or DXF.
      </>
    ),
    text: 'OpenShaper is a free, open-source alternative that opens Shape3d (.s3dx, .s3d) and BoardCAD (.brd) files and exports STEP, STL, DXF and 1:1 PDF. It does not write Shape3d or AKU files or G-code, so factories on those systems import a STEP or DXF instead.',
  },
];

interface Tool {
  name: string;
  runsOn: string;
  free: string;
  paid: string;
  files: string;
}

const TOOLS: Tool[] = [
  {
    name: 'OpenShaper',
    runsOn: 'Any modern browser; installs for offline use',
    free: 'Everything (open source, GPL-3.0)',
    paid: 'None',
    files: 'Opens .s3dx, .s3d, .brd; exports STEP, STL, DXF, 1:1 PDF',
  },
  {
    name: 'Shape3d X',
    runsOn: 'Windows; macOS port',
    free: 'Lite: outline, stringer, slices, 3D view',
    paid: 'Design option and further modules',
    files: 'Native .s3dx; opens .s3d, .brd, .srf and others',
  },
  {
    name: 'AkuShaper',
    runsOn: 'Windows 10/11, macOS 10.13+',
    free: 'Demo mode: design and save, no time limit',
    paid: 'From $9/month; CNC and advanced exports',
    files: 'Manufacturing exports on paid plans',
  },
  {
    name: 'BoardCAD',
    runsOn: 'Desktop (Java)',
    free: 'Everything (open source)',
    paid: 'None',
    files: 'Native .brd',
  },
];

export default function SurfboardDesignSoftware() {
  return (
    <>
      <Seo
        title={TITLE}
        path={PATH}
        type="article"
        description="Surfboard design software compared: OpenShaper, Shape3d X, AkuShaper and BoardCAD. What each costs, where it runs, which files it handles and who it suits."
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
            '@type': 'ItemList',
            name: 'Surfboard design software',
            itemListElement: TOOLS.map((t, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              name: t.name,
            })),
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: absUrl('/') },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Surfboard design software',
                item: absUrl(PATH),
              },
            ],
          },
        ]}
      />

      <ArticleHero
        eyebrow="Comparison"
        title="Surfboard design software, compared."
        lede="OpenShaper is the free option that runs in a browser and exports STEP, STL, DXF and 1:1 PDF; Shape3d X and AkuShaper are the established desktop tools many CNC factories run; BoardCAD is the original open-source desktop program."
      />

      <Container className="py-14">
        <div className="grid gap-12 lg:grid-cols-[16rem_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <Toc items={TOC} />
            </div>
          </aside>

          <article className="prose-shaper">
            <p>
              <em>
                OpenShaper is this site&apos;s own project, so read this as a comparison by an
                interested party. Facts about the other tools come from their own websites, read on{' '}
                {CHECKED}; prices and features change, so check before you buy.
              </em>
            </p>

            <h2 id="compare">Surfboard design software at a glance</h2>
            <table>
              <thead>
                <tr>
                  <th>Software</th>
                  <th>Runs on</th>
                  <th>Free</th>
                  <th>Paid</th>
                  <th>Files</th>
                </tr>
              </thead>
              <tbody>
                {TOOLS.map((t) => (
                  <tr key={t.name}>
                    <td>
                      <strong>{t.name}</strong>
                    </td>
                    <td>{t.runsOn}</td>
                    <td>{t.free}</td>
                    <td>{t.paid}</td>
                    <td>{t.files}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <h2 id="choose">How to choose</h2>
            <ul>
              <li>
                <strong>Your board will be cut at a factory:</strong> ask what the shop runs. Many
                run Shape3d or AKU machines and are happiest with their native files; most also
                accept STEP or DXF.
              </li>
              <li>
                <strong>You are shaping by hand or building hollow wood:</strong> you need 1:1
                templates, rocker and sections, and rib layouts more than machine files.
              </li>
              <li>
                <strong>You are on a Chromebook, iPad or a shared computer:</strong> a browser tool
                avoids the install.
              </li>
              <li>
                <strong>You want to change the software itself:</strong> OpenShaper and BoardCAD are
                open source.
              </li>
            </ul>

            <h2 id="openshaper">OpenShaper</h2>
            <p>
              A free, open-source surfboard CAD app that runs in the browser and works offline once
              installed. You draw the outline, rocker and cross-sections, see volume, area and
              weight update as you shape, and place fins (single, twin, thruster, quad, 2+1 and
              five-fin). It opens Shape3d and BoardCAD files and exports STEP (true surfaces for CAD
              and CAM), STL, DXF, tiled <Link to="/surfboard-templates">1:1 PDF templates</Link>,
              rail-band shaping sheets and hollow-wood frame templates. Everything runs on your
              device; there are no accounts.
            </p>
            <p>
              Limits: it does not write Shape3d or AKU files or generate machine G-code, and STEP
              export is not yet available for boards with a concave tail such as a swallow. The
              source is on <a href={GITHUB_URL}>GitHub</a>.
            </p>

            <h2 id="shape3d">Shape3d X</h2>
            <p>
              The long-established surfboard design program for Windows, with a macOS port. The free{' '}
              <strong>Lite</strong> version designs outlines, stringers (rocker) and slices
              (sections) with a curvature view and a solid 3D view, opens <code>.s3dx</code>,{' '}
              <code>.s3d</code>, <code>.brd</code>, <code>.srf</code> and other formats, and saves
              in its own <code>.s3dx</code> format, and can send a design to a factory for cutting.
              A paid Design option and further modules add more.
            </p>

            <h2 id="akushaper">AkuShaper</h2>
            <p>
              Surfboard design software for Windows and macOS, made by the maker of AKU shaping
              machines. Its <strong>demo mode</strong> is free with no time limit: design and save
              as many boards as you like and use the tutorials. Subscriptions, listed from $9/month
              (Backyarder) and $23/month (Up and Comer), unlock the manufacturing features: CNC
              machine compatibility and advanced exports.
            </p>

            <h2 id="boardcad">BoardCAD</h2>
            <p>
              The original free, open-source surfboard CAD program, a Java desktop application. Its{' '}
              <code>.brd</code> file format is still widely read, Shape3d included. OpenShaper began
              as a modern rebuild of BoardCAD-LE and opens its files.
            </p>

            <h2 id="cnc">What file does a CNC shop need?</h2>
            <p>
              Ask first. Shops running Shape3d or AKU machines often prefer those native files.
              Otherwise <strong>STEP</strong> is the best general format for 3D machining, because
              it carries true curved surfaces that CAM software can offset and toolpath;{' '}
              <strong>DXF</strong> suits 2D work such as outlines, ribs and templates; and{' '}
              <strong>STL</strong> is a mesh, fine for 3D printing but harder to machine cleanly.
              The <Link to="/docs/export#cnc">export reference</Link> explains each in detail.
            </p>

            <Faq items={FAQ} />

            <Sources
              items={[
                {
                  label: 'Shape3d — Shape3d X Lite',
                  href: 'https://shape3d.com/Products/Shape3dLite.aspx',
                },
                { label: 'AkuShaper — FAQ', href: 'https://akushaper.com/faq' },
                {
                  label: 'BoardCAD LE — project site',
                  href: 'https://havardnj.github.io/boardcad-le/',
                },
              ]}
            />
          </article>
        </div>
      </Container>

      <CtaBand
        heading="Try the free option"
        body="Open OpenShaper in your browser, start from a starter board or one of your .brd or .s3dx files, and export what your shop needs."
      />
      <div className="h-20" />
    </>
  );
}
