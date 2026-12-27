import { Link } from 'react-router-dom';
import { ArticleHero, Container, CtaBand, Faq, Sources, Toc } from '../components/content';
import { JsonLd } from '../seo/JsonLd';
import { Seo } from '../seo/Seo';
import { absUrl, AUTHOR_NAME, OG_IMAGE, SITE_NAME } from '../seo/site';

const TITLE = 'Free Surfboard Templates: Print a Full-Size Outline';
const PATH = '/surfboard-templates';

const TOC = [
  { id: 'options', label: 'Three ways to get one' },
  { id: 'make', label: 'Make one to your size' },
  { id: 'types', label: 'Outline, rocker & section' },
  { id: 'trace', label: 'Copy a board you have' },
  { id: 'print', label: 'Printing at 1:1' },
];

const FAQ = [
  {
    q: 'Are OpenShaper surfboard templates free?',
    a: (
      <>
        Yes. The editor and every export, including the 1:1 PDF templates, are free and open source,
        with no account and no watermark. The PDF is generated on your own device, so nothing is
        uploaded.
      </>
    ),
    text: 'Yes. OpenShaper and all its exports, including 1:1 printable PDF templates, are free and open source, with no account or watermark. The PDF is generated on your device.',
  },
  {
    q: 'Can I print a full-size surfboard template on A4 or Letter paper?',
    a: (
      <>
        Yes. The 1:1 export tiles the template across as many sheets as it needs at true scale, with
        overlap and alignment marks for joining them. Print at 100% and check the printed ruler mark
        before you cut anything.
      </>
    ),
    text: 'Yes. The 1:1 PDF export tiles the template across as many A4 or Letter sheets as needed at true scale, with overlap and alignment marks. Print at 100% and check the ruler mark.',
  },
  {
    q: 'Should a surfboard template be a half or a full outline?',
    a: (
      <>
        A half template is the shaper&apos;s standard: one rail, flipped about the stringer line to
        mark the other side, so both rails come out identical. OpenShaper prints a half outline by
        default; untick <em>Half outline</em> if you want both rails on the sheet.
      </>
    ),
    text: 'A half template is standard: you mark one rail, flip the template about the stringer line and mark the other, so both sides match. OpenShaper prints half outlines by default, with an option for both rails.',
  },
  {
    q: 'What material should a surfboard template be made from?',
    a: (
      <>
        Paper is fine for marking a blank once. For a template you will reuse, glue the print to
        thin hardboard, MDF or plywood, cut just outside the line and sand back to it, so the curve
        stays fair.
      </>
    ),
    text: 'Paper works for one use. For a reusable template, glue the print to thin hardboard, MDF or plywood, cut just outside the line and sand back to it so the curve stays fair.',
  },
];

export default function SurfboardTemplates() {
  return (
    <>
      <Seo
        title={TITLE}
        path={PATH}
        type="article"
        description="Make a free, full-size surfboard template to your own dimensions: start from a shortboard, mid-length or longboard and print it 1:1 on home paper."
      />
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'HowTo',
            name: 'How to make a full-size surfboard template',
            description:
              'Design a surfboard outline to your own dimensions in OpenShaper and print it at true scale as a tiled 1:1 PDF.',
            image: absUrl(OG_IMAGE),
            tool: [{ '@type': 'HowToTool', name: 'OpenShaper (free, in the browser)' }],
            supply: [
              { '@type': 'HowToSupply', name: 'A4 or Letter paper' },
              { '@type': 'HowToSupply', name: 'Thin hardboard, MDF or plywood (optional)' },
            ],
            step: [
              {
                '@type': 'HowToStep',
                name: 'Start from a board',
                text: 'Open the editor and start from the Shortboard, Funboard or Longboard starter board, or open a .brd or .s3dx file.',
              },
              {
                '@type': 'HowToStep',
                name: 'Set your dimensions',
                text: 'Adjust length, width, wide point and tail until the outline and live volume match what you want.',
              },
              {
                '@type': 'HowToStep',
                name: 'Export the 1:1 PDF',
                text: 'Choose the 1:1 PDF export and your paper size. Outline, rocker and section templates can be exported together or separately.',
              },
              {
                '@type': 'HowToStep',
                name: 'Print at 100% and join',
                text: 'Print with no scaling, check the ruler mark, then trim and join the sheets on their alignment marks.',
              },
              {
                '@type': 'HowToStep',
                name: 'Transfer and cut',
                text: 'Glue the print to hardboard or plywood for a reusable template, cut outside the line and sand back to it.',
              },
            ],
          },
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
                name: 'Surfboard templates',
                item: absUrl(PATH),
              },
            ],
          },
        ]}
      />

      <ArticleHero
        eyebrow="Guide"
        title="Free surfboard templates, at full size."
        lede="You can make a free, full-size surfboard template for any outline: start from a shortboard, mid-length or longboard in OpenShaper, set your own dimensions, and print the template 1:1 across ordinary A4 or Letter sheets."
      />

      <Container className="py-14">
        <div className="grid gap-12 lg:grid-cols-[16rem_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <Toc items={TOC} />
            </div>
          </aside>

          <article className="prose-shaper">
            <h2 id="options">Three ways to get a surfboard template</h2>
            <p>
              A template is the board&apos;s outline (planshape) at full size, used to mark a blank,
              a hollow frame or a CNC check. There are three ways to get one, and which suits you
              depends on whether you want a known shape or your own.
            </p>
            <table>
              <thead>
                <tr>
                  <th>Route</th>
                  <th>Good for</th>
                  <th>Limits</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Download a ready-made PDF</td>
                  <td>A proven outline from a template library, fast</td>
                  <td>Fixed sizes; outline only, usually no rocker or sections</td>
                </tr>
                <tr>
                  <td>Trace a board you own</td>
                  <td>Copying a board you already love</td>
                  <td>Hard to change the size without the curve going lumpy</td>
                </tr>
                <tr>
                  <td>Generate one to your dimensions</td>
                  <td>Your own length, width, tail and volume</td>
                  <td>You choose the shape, so you need a starting point</td>
                </tr>
              </tbody>
            </table>
            <p>
              Libraries such as Blending Curves and Almond Surfboards publish good free outlines
              (linked below). The rest of this guide covers the third route, because it is the one
              that gives you a template sized for you, plus the rocker and cross-sections that a
              downloaded outline leaves out.
            </p>

            <h2 id="make">How to make a full-size surfboard template</h2>
            <ol>
              <li>
                <strong>Start from a board.</strong> Open the <Link to="/app">editor</Link> and pick
                the Shortboard, Funboard or Longboard starter, each real board geometry, or open a
                Shape3d (<code>.s3dx</code>) or BoardCAD (<code>.brd</code>) file you already have.
              </li>
              <li>
                <strong>Set your dimensions.</strong> Drag the outline to your length, width, wide
                point and tail. Volume updates as you go, so you can aim at the litres the{' '}
                <Link to="/surfboard-volume-calculator">volume calculator</Link> suggested.
              </li>
              <li>
                <strong>Export the 1:1 PDF.</strong> Choose your paper size. Outline, rocker and
                cross-section templates can come out in one file or as separate files, which is
                easier for a longboard that runs to many pages.
              </li>
              <li>
                <strong>Print at 100%.</strong> Turn off any &ldquo;fit to page&rdquo; setting and
                check the printed ruler mark before cutting.
              </li>
              <li>
                <strong>Join and transfer.</strong> Trim and tape the sheets on their overlap and
                alignment marks. For a template you will reuse, glue the print to thin hardboard or
                plywood, cut just outside the line and sand back to it.
              </li>
            </ol>
            <p>
              The <Link to="/docs/export#pdf">1:1 printing reference</Link> covers every option in
              the export dialog.
            </p>

            <h2 id="types">Outline, rocker and cross-section templates</h2>
            <ul>
              <li>
                <strong>Outline (planshape) template:</strong> the silhouette from above, printed as
                a half template by default. Mark one rail, flip the template about the stringer
                line, and mark the other so both sides match. Station lines carry the full width,
                and fin positions are drawn on the printed rail.
              </li>
              <li>
                <strong>Rocker template:</strong> the bottom curve from nose to tail, for checking a
                blank or setting up a hollow board&apos;s spine.
              </li>
              <li>
                <strong>Cross-section templates:</strong> one page per station with the real section
                at 1:1, used as rib shapes for a{' '}
                <Link to="/build-a-hollow-wooden-surfboard">hollow wooden surfboard</Link> or as
                gauges when shaping rails.
              </li>
            </ul>
            <p>
              If you measured reference points off a real board, each one prints as a crosshair with
              its value, so the paper template can be laid against the board and checked.
            </p>

            <h2 id="trace">Copying a board you already have</h2>
            <p>
              To turn a board you own, or a printed template, into an editable one, photograph it
              square-on and load the photo behind the outline view. Calibrate it by clicking known
              points and entering a real dimension, then shape the outline over it. Once it is a
              curve rather than a photo, you can stretch it to a new size and it stays fair.
            </p>

            <h2 id="print">Printing a surfboard template at 1:1</h2>
            <ul>
              <li>Print at 100%. Scaling silently ruins the one thing the template is for.</li>
              <li>Measure the ruler mark on the first page before printing the rest.</li>
              <li>
                Join sheets on a flat table, matching the alignment marks, and tape both sides.
              </li>
              <li>
                Draw the stringer line along a straightedge, not by eye; it is the line the half
                template flips about.
              </li>
            </ul>
            <p>
              With the template on the blank, the{' '}
              <Link to="/how-to-shape-a-surfboard">surfboard shaping guide</Link> walks through
              cutting the outline, setting the foil and banding the rails.
            </p>

            <Faq items={FAQ} />

            <Sources
              items={[
                {
                  label: 'Blending Curves — free surfboard outline, fin and rocker templates',
                  href: 'https://www.blendingcurves.com/start-here',
                },
                {
                  label: 'Almond Surfboards — free downloadable surfboard templates',
                  href: 'https://almondsurfboards.com/blogs/news/free-downloadable-surfboard-templates',
                },
              ]}
            />
          </article>
        </div>
      </Container>

      <CtaBand
        heading="Print your own template"
        body="Open the editor, shape the outline to your size, and export a 1:1 PDF. Free, with nothing to install."
      />
      <div className="h-20" />
    </>
  );
}
