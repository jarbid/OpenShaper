import { Link } from 'react-router-dom';
import { ArticleHero, Container, CtaBand, Faq, Sources, Toc } from '../components/content';
import { JsonLd } from '../seo/JsonLd';
import { Seo } from '../seo/Seo';
import { absUrl, AUTHOR_NAME, OG_IMAGE, SITE_NAME } from '../seo/site';

const TITLE = 'How to Shape a Surfboard: A Step-by-Step Guide';
const PATH = '/how-to-shape-a-surfboard';

const TOC = [
  { id: 'before', label: 'Before you start' },
  { id: 'tools', label: 'Tools' },
  { id: 'steps', label: 'The steps' },
  { id: 'rails', label: 'Rail banding in detail' },
  { id: 'check', label: 'Checking your work' },
  { id: 'eps', label: 'Shaping EPS vs PU' },
  { id: 'first-board', label: 'First-board tips' },
];

/** Nose and tail thickness measured 12" in from each tip, from Dave Parmenter via Swaylocks. */
const FOIL_ROWS = [
  { board: 'Contemporary tri-fin shortboard', nose: '1.25"', thick: '2.2"', tail: '1.55"' },
  { board: 'Funboard', nose: '1.75"', thick: '2.75"', tail: '1.75"' },
  { board: 'Modern tri-fin longboard (9\u20190")', nose: '1.65"', thick: '2.4"', tail: '1.5"' },
  { board: 'Classic longboard', nose: '1.7"', thick: '3.0"', tail: '1.9"' },
];

const FAQ = [
  {
    q: 'How long does it take to shape a surfboard?',
    a: (
      <>
        Greenlight Surf Co. puts a first board at about three hours to a full day of shaping, later
        boards at two to four hours, and a professional shortboard at under an hour. Dave Allee of
        Almond Surfboards suggests spreading a first board over several sessions of an hour or two
        rather than forcing it through in one sitting.
      </>
    ),
    text: 'Greenlight Surf Co. puts a first board at about three hours to a full day of shaping, later boards at two to four hours, and a pro shortboard at under an hour. Almond Surfboards suggests spreading a first board over several short sessions.',
  },
  {
    q: 'Can you shape a surfboard without a power planer?',
    a: (
      <>
        Yes. Greenlight Surf Co. recommends hand tools for early boards (rasps, a trim plane and
        sanding blocks) and no power planer at all. A planer saves hours once you can control it,
        but it also removes foam fast enough to ruin a blank in one pass.
      </>
    ),
    text: 'Yes. Greenlight Surf Co. recommends hand tools (rasps, a trim plane and sanding blocks) for early boards and no power planer. A planer is faster once you can control it.',
  },
  {
    q: 'What tools do you need to shape a surfboard?',
    a: (
      <>
        At minimum: a hand saw for the outline, a rasp or Surform, a small trim or block plane for
        the stringer, a hard sanding block, a soft pad with sanding screens, calipers or a tape
        measure, and a dust mask and glasses. An electric planer, a shaper&apos;s square and side
        lighting make the job faster and more accurate. The <a href="#tools">tools section</a> lists
        what each one is for.
      </>
    ),
    text: 'A hand saw, a rasp or Surform, a trim or block plane for the stringer, a hard sanding block, a soft pad with screens, calipers, and a dust mask and glasses. An electric planer, shaper’s square and side lights speed things up.',
  },
  {
    q: 'What grit should I finish a blank with before glassing?',
    a: (
      <>
        There is no single answer, which is why shapers argue about it. Greenlight works from 80
        through 100 and 150 to 220. On PU, one Swaylocks shaper stops at about 100 grit on the flats
        and 120 on the rails; others go to 150&ndash;220. EPS tears with coarse paper, so move
        through the grits sooner and finish finer. Whatever you use, dust the blank off completely
        before it goes to the glasser.
      </>
    ),
    text: 'Shapers vary. A common PU finish is about 100 grit on the flats and 120 on the rails, with some going to 150-220. EPS tears with coarse grits, so step through them sooner and finish finer.',
  },
  {
    q: 'How much does it cost to shape your own surfboard?',
    a: (
      <>
        The blank is the main material cost; Surfertoday puts it at about US$35&ndash;50, and
        estimates a whole first project at under about US$150. The Inertia&apos;s backyard build,
        including tools, glassing resin and cloth, came to just over US$300. Prices vary a lot by
        country and blank type.
      </>
    ),
    text: 'Surfertoday puts a blank at about US$35-50 and a first project at under about US$150; The Inertia’s backyard build including tools and glassing came to just over US$300. Prices vary by country and blank.',
  },
  {
    q: 'Should my first board have concave or a flat bottom?',
    a: (
      <>
        Keep it simple. Experienced shapers on Swaylocks steer first-timers toward a flat bottom,
        perhaps with a little vee through the last third, because contours are easy to get uneven
        and hard to fix. You can add concaves on the next board.
      </>
    ),
    text: 'Shapers usually advise a flat bottom for a first board, perhaps with a little vee in the last third, because contours are easy to get uneven. Add concave on a later board.',
  },
];

const STEPS = [
  {
    name: 'Design the board and print a template',
    text: 'Decide the outline, rocker and thickness, then print a full-size half template and check it has no bumps or flat spots.',
  },
  {
    name: 'Choose a blank and set up the space',
    text: 'Pick a blank a little larger than the finished board with close to the right rocker. Shape under side lights at blank height and wear a dust respirator, eye and ear protection.',
  },
  {
    name: 'Plane the stringer and check for twist',
    text: 'Take the stringer down flush with the foam and sight the blank for twist before cutting anything.',
  },
  {
    name: 'Mill to thickness',
    text: 'Take one skin pass off the deck, then plane the bottom from the outside in, measuring with calipers after every pass.',
  },
  {
    name: 'Cut the outline',
    text: 'Trace the half template on each side of the stringer, saw just outside the line, and true back to the line with a Surform and sanding block.',
  },
  {
    name: 'Shape the rocker',
    text: 'Measure rocker along the stringer with a rocker stick and level, and take it in with a trim plane in steps from the tail, then rasp the foam to the stringer.',
  },
  {
    name: 'Set the foil',
    text: 'Plane the nose and tail down toward their target thicknesses, usually measured 12 inches in from each tip, checking with calipers.',
  },
  {
    name: 'Band the rails',
    text: 'Pencil the band marks, plane each rail in flat facets that stop short of the rail apex, then the tuck, and match both rails.',
  },
  {
    name: 'Shape the bottom',
    text: 'Keep a first board flat or add a little vee in the tail, then blend it into the rail.',
  },
  {
    name: 'Blend and sand',
    text: 'Break the bands with a Surform or block, then sand with long nose-to-tail strokes through finer grits and screens, staying off the stringer.',
  },
  {
    name: 'Check, measure and record',
    text: 'Feel the rails, sight along the board for symmetry, measure the finished dimensions and sign the blank before glassing.',
  },
];

export default function HowToShapeASurfboard() {
  return (
    <>
      <Seo
        title={TITLE}
        path={PATH}
        type="article"
        description="How to shape a surfboard from a foam blank, step by step: template, thickness, outline, foil, rail bands and finish sanding, with tips from working shapers."
      />
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'HowTo',
            name: 'How to shape a surfboard',
            description:
              'Shape a surfboard from a PU or EPS foam blank, from template and milling to rail bands and finish sanding, ready for glassing.',
            image: absUrl(OG_IMAGE),
            tool: [
              'Electric planer',
              'Hand saw',
              'Surform',
              'Block plane and spokeshave',
              'Sanding blocks, pads and screens',
              'Calipers and shaper\u2019s square',
              'Dust respirator, eye and ear protection',
            ].map((name) => ({ '@type': 'HowToTool', name })),
            supply: [
              { '@type': 'HowToSupply', name: 'PU or EPS surfboard blank' },
              { '@type': 'HowToSupply', name: 'Full-size template' },
              { '@type': 'HowToSupply', name: 'Sandpaper (36\u2013220 grit) and screens' },
            ],
            step: STEPS.map((s) => ({ '@type': 'HowToStep', name: s.name, text: s.text })),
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
                name: 'How to shape a surfboard',
                item: absUrl(PATH),
              },
            ],
          },
        ]}
      />

      <ArticleHero
        eyebrow="Guide"
        title="How to shape a surfboard."
        lede="To shape a surfboard you take an oversized foam blank down to a finished shape before it is glassed: plane it to thickness, cut the outline from a template, set the nose and tail foil, cut the rails in flat bands and blend them, then sand it smooth. This guide follows that order, using what working shapers say about each step."
      />

      <Container className="py-14">
        <div className="grid gap-12 lg:grid-cols-[16rem_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <Toc items={TOC} />
            </div>
          </aside>

          <article className="prose-shaper">
            <h2 id="before">Before you start</h2>
            <p>
              <strong>Know the board you are making.</strong> Dave Allee of Almond Surfboards tells
              first-time shapers to study around ten different shapers&apos; versions of the board
              they want, and to go and handle boards in shops to feel the rails. Settle the outline,
              rocker, thickness and fins on paper or screen first; the{' '}
              <Link to="/surfboard-design-guide">surfboard design guide</Link> covers what each
              choice does, and the <Link to="/surfboard-volume-calculator">volume calculator</Link>{' '}
              gives you a target in litres.
            </p>
            <p>
              <strong>Get the template right.</strong> Allee&apos;s advice is to spend extra time on
              the outline, because everything after it goes better when it is fair. A{' '}
              <Link to="/surfboard-templates">full-size half template</Link> is the standard: you
              mark one rail, flip it about the stringer line and mark the other. Greenlight cuts its
              templates from 1/8&Prime; Masonite and writes the widths at 12&Prime; from the nose,
              the widest point and 12&Prime; from the tail on them. Check the curve for bumps before
              it touches foam; a bump on the template becomes a bump on the board.
            </p>
            <p>
              <strong>Choose the blank.</strong> Greenlight&apos;s rule is a blank at least
              1/4&Prime; longer than the finished board but no more than 6&Prime; longer, wide
              enough at 12&Prime; from the nose, at the widest point and 12&Prime; from the tail,
              and with a stock rocker that matches your design. PU is the traditional shop foam.
              Greenlight recommends EPS for beginners, but it must be glassed with epoxy, because
              polyester resin melts it, and it needs a gentler hand when sanding (see{' '}
              <a href="#eps">below</a>, and{' '}
              <Link to="/surfboard-construction-methods">construction methods</Link>).
            </p>
            <p>
              <strong>Light the space from the side.</strong> Shapers light the blank with long
              lights at blank height along both sides of the bay, because low light throws shadows
              across the foam and shows every high and low spot. Overhead light flattens the shadows
              and hides them, and Swaylocks shapers warn that daylight does the same. Darker walls
              (blue or green is common) help the shadows read. Working outside, late-afternoon light
              is the closest substitute.
            </p>
            <p>
              <strong>Protect yourself.</strong> Planing and sanding make fine foam dust. Wear a
              properly fitted dust respirator every time (Swaylocks shapers use valved particle
              masks or a half-mask with particle filters), plus eye and ear protection, and vacuum
              the dust up rather than sweeping or blowing it back into the air.
            </p>

            <h2 id="tools">Surfboard shaping tools</h2>
            <p>
              Most shaping tools come from woodworking, and there is no fixed kit. Greenlight steers
              first-timers to hand tools only; shop shapers lean on the planer. This is what the
              sources below use:
            </p>
            <ul>
              <li>
                <strong>Electric planer:</strong> takes the blank to thickness, bands the rails and
                roughs in contours. Hangtime&apos;s notes use a Skil 100, for its weight, long base
                and even cut.
              </li>
              <li>
                <strong>Hand saw:</strong> cuts the outline. A thin-bladed or Japanese pull saw
                works well.
              </li>
              <li>
                <strong>Rasp or Surform:</strong> trues the outline back to the line, takes foam
                down to the stringer, and breaks the planer bands on PU. Greenlight&apos;s hand-tool
                kit uses a long rasp for rocker and foil and a smaller one for rails.
              </li>
              <li>
                <strong>Block plane and spokeshave:</strong> bring the wooden stringer down flush
                with the foam, including the tight nose and tail rocker.
              </li>
              <li>
                <strong>Sanding blocks, flexible pads and screens:</strong> a hard block for fair
                lines, a soft pad for curves, screens for the final finish.
              </li>
              <li>
                <strong>Calipers and a shaper&apos;s square:</strong> calipers for thickness
                anywhere on the blank, the square for widths and marks across the stringer.
              </li>
            </ul>

            <h2 id="steps">How to shape a surfboard, step by step</h2>
            <ol>
              <li>
                <strong>Plane the stringer and check for twist.</strong> Take the stringer down
                flush with the foam first, then sight down the blank for twist, which can develop in
                storage even on a blank that left the factory straight.
              </li>
              <li>
                <strong>Mill to thickness.</strong> Hangtime&apos;s shaping notes take one pass off
                the deck to clean the skin, without going so deep that you reach the softer core,
                then plane the bottom from the outside in, measuring with calipers after every pass.
                Their Skil 100 removes about 1/8&Prime; (3 mm) a pass with the shoe fully open, so
                divide what you need to remove by that to plan the passes. Greenlight stops about
                1/8&Prime; over the finished thickness (1/4&Prime; if a concave is coming) to leave
                room for the rest of the shape. Shapers differ on order: Hangtime mills before the
                outline so there is less foam to saw, while Greenlight cuts and squares the outline
                first. Either works.
              </li>
              <li>
                <strong>Cut the outline.</strong> Trace the half template on the bottom, both sides
                of the stringer at the same fore-and-aft position. Saw at least 1/8&Prime; outside
                the line, with long smooth strokes. Greenlight keeps the saw square; one Swaylocks
                shaper leans it slightly toward the scrap so a wander never undercuts the bottom.
                Cutting inside the line can only be fixed by making the board narrower. Then true it
                back to the line with a Surform and a sanding block, going &ldquo;just to the
                line&rdquo; and no further. Some shapers treat the bottom outline as the reference,
                since the deck side gets shaped away anyway.
              </li>
              <li>
                <strong>Shape the rocker.</strong> Measure rocker along the stringer with a straight
                rocker stick and a level. Greenlight takes it in with a trim plane in steps: a first
                cut about 3&Prime; from the tail, then 6&Prime;, 9&Prime;, 12&Prime; and on, before
                rasping the foam down to the stringer. As their guide puts it, &ldquo;Water flow
                doesn&apos;t care about numbers, only curves.&rdquo;
              </li>
              <li>
                <strong>Set the foil.</strong> The foil is how thickness runs from nose to tail:
                thin at the nose, thickest under the chest, thin again at the tail. Bring the nose
                and tail down toward your targets, checking with calipers; at the nose Greenlight
                turns the trim plane about 45&deg; to reach the stringer. Thickness disappears
                faster near the tips than you expect, so take short, light passes there. Typical
                figures are in the <a href="#foil">foil table</a> below.
              </li>
              <li>
                <strong>Band the rails.</strong> Pencil the band lines, then plane each rail in a
                sequence of flat facets that stop short of the rail apex, and cut the tuck on the
                bottom. This is the step that makes or breaks the board; it has its own{' '}
                <a href="#rails">section below</a>.
              </li>
              <li>
                <strong>Shape the bottom.</strong> For a first board, keep it flat, or add a little
                vee through the last third for easier rail-to-rail turns. If you do cut a single
                concave, Greenlight keeps the stringer as the lowest point and checks depth and
                symmetry with a straightedge.
              </li>
              <li>
                <strong>Blend the bands.</strong> Break the facets with a long-based Surform (on PU)
                or go straight to a hard sanding block with about 60 grit, then a flexible pad with
                80 and 100 grit. Sand nose to tail with long, light strokes, never in circles, which
                leaves the surface uneven.
              </li>
              <li>
                <strong>Finish with screens.</strong> Work through finer screens on a soft pad with
                light pressure; Greenlight goes from 80 through 100 and 150 to 220. Stay off the
                stringer as you sand, or the foam beside it wears away and leaves &ldquo;railroad
                tracks&rdquo;; bring the stringer down with the block plane instead. Dust the blank
                off between grits, because loose dust scratches.
              </li>
              <li>
                <strong>Check, measure and sign.</strong> Run your thumb and finger along each rail
                from nose to tail, sight along the board for symmetry, measure the finished
                dimensions and write them down, then sign the blank in pencil before it goes to the
                glasser.
              </li>
            </ol>

            <h3 id="foil">Nose and tail thickness</h3>
            <p>
              Thickness is usually quoted at the thickest point, but the nose and tail matter as
              much. They are conventionally measured 12&Prime; in from each tip. These figures come
              from Dave Parmenter, as posted on Swaylocks; treat them as starting points, not rules.
            </p>
            <table>
              <thead>
                <tr>
                  <th>Board</th>
                  <th>Nose (12&Prime; in)</th>
                  <th>Thickest</th>
                  <th>Tail (12&Prime; in)</th>
                </tr>
              </thead>
              <tbody>
                {FOIL_ROWS.map((r) => (
                  <tr key={r.board}>
                    <td>{r.board}</td>
                    <td>{r.nose}</td>
                    <td>{r.thick}</td>
                    <td>{r.tail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Cory Russell&apos;s foil explainer on Swellnet puts the trade-off simply: thickness
              carried forward paddles easily, a thinner tail holds better at speed, and too thin a
              nose sinks.
            </p>

            <h2 id="rails">How to shape surfboard rails</h2>
            <p>
              A rail is not carved as a curve. You plane a few flat bands into the square edge of
              the blank, each one taking off the corner left by the last, and then blend them into a
              round. The bands are what keep both rails the same.
            </p>
            <ol>
              <li>
                <strong>Mark with a square, not by eye.</strong> One Swaylocks first-timer traced
                lopsided rails back to marking bands with a ruler and a marker; the replies all
                pointed to a shaper&apos;s square. Each band gets a mark up the rail from the bottom
                corner and one in on the deck. Leave a buffer around the rail apex, the widest point
                of the rail, which no band may cut.
              </li>
              <li>
                <strong>Start short.</strong> Hangtime&apos;s first band does not run tip to tip:
                take a short pass in the middle, then ease into the last 1&ndash;1.5 ft at each end,
                because the thin tips lose thickness fastest. Make each later pass a little longer.
              </li>
              <li>
                <strong>Cut in order.</strong> You cannot mark the second band until the first is
                cut: its lower edge sits in the middle of the first band&apos;s face. A traditional
                ladder runs 45&deg;, then roughly halves the angle for each band after it.
              </li>
              <li>
                <strong>Scale the marks toward the tips.</strong> Rail band marks shrink as the
                board thins. Greenlight&apos;s example: a 1 5/8&Prime; rail mark on a 2 1/2&Prime;
                thick middle drops to about 1&Prime; at 12&Prime; from the nose, where the board is
                1 5/8&Prime; thick.
              </li>
              <li>
                <strong>Keep the planer off the nose.</strong> Greenlight stops the planer about
                10&Prime; from the nose and finishes that area by hand.
              </li>
              <li>
                <strong>Hold the planer slightly across the rail line</strong>, rather than parallel
                to it, for a cleaner cut, and take shallow passes as the bands get smaller.
              </li>
              <li>
                <strong>Do the tuck.</strong> The tuck is the band under the rail on the bottom. An
                egg rail, for example, can be a single bottom band from a mark about 1/2&Prime; up
                and 7/8&Prime; in from the bottom corner, from GreenlightGreenlight Surf
                Supply&apos;sapos;s instructions as quoted on Swaylocks.
              </li>
              <li>
                <strong>Match the other rail</strong> before blending, while you still have the band
                lines to compare.
              </li>
              <li>
                <strong>Blend, but keep the edge.</strong> Blend the bands with 60&ndash;80 grit on
                a hard block, then round the rail with a screen: Greenlight does the top first, then
                the bottom, then the whole rail with a light touch. Leave about 1/2&Prime; of the
                vertical band, because sanding into it changes the outline.
              </li>
            </ol>
            <p>
              Shapers disagree on whether to cut the bottom or the deck bands first. Greenlight,
              Hangtime&apos;s notes and one Swaylocks reply all start with the bottom and the tuck.
              Others cut the deck bands first and leave the tuck until last, because the tuck
              removes the bottom corner every deck mark is measured up from. Either works if you
              stay consistent and keep a way to measure from.
            </p>
            <p>
              OpenShaper&apos;s <Link to="/docs/export#rail-bands">rail band sheets</Link> take the
              guesswork out of the marks: they work out where each band should sit from your own
              cross-sections, station by station, and print each station at 1:1 with the facets
              drawn and the finished rail ghosted behind, so you can see what is left to blend.
              Practise a band on an offcut first if you have never run a planer along a rail.
            </p>

            <h2 id="check">Checking your work as you go</h2>
            <ul>
              <li>
                <strong>Read the shadows.</strong> With the side lights on and the room otherwise
                dim, sight along the blank at deck height. Flats and bumps show as breaks in the
                shadow.
              </li>
              <li>
                <strong>Measure, then trust your eye.</strong> Calipers and the square set the
                limits, but experienced shapers say the final rail is judged by eye and hand.
                Swaylocks shapers suggest a hard template (Masonite or similar) and working the line
                with a sanding block until there are no flats or breaks.
              </li>
              <li>
                <strong>Gauge the rails.</strong> Printed{' '}
                <Link to="/surfboard-templates">cross-section templates</Link> make simple rail
                gauges, and a contour gauge copies a rail you like from a finished board.
              </li>
              <li>
                <strong>Walk away.</strong> Allee&apos;s advice when you fixate on one spot is to
                put the tools down and come back with fresh eyes; fixation makes small faults look
                worse and leads to over-shaping.
              </li>
            </ul>

            <h2 id="eps">Shaping EPS vs PU foam</h2>
            <p>
              PU planes and sands predictably, and its dust falls to the floor. EPS is made of fused
              beads that tear out under coarse abrasives, and its dust floats and clings. Swaylocks
              shapers working EPS:
            </p>
            <ul>
              <li>
                Stay on the planer longer, with shallow cuts, and plane off as much as you can.
              </li>
              <li>
                Avoid a standard Surform, which tears beads; some use fine micro-blade Surforms.
              </li>
              <li>
                Use finer paper than on PU; one shaper says 80 grit &ldquo;just rips EPS&rdquo;.
                Move through the grits sooner, leaving more for the next one.
              </li>
              <li>Clean tools often, since foam build-up makes them cut unevenly.</li>
            </ul>

            <h2 id="first-board">Tips for your first surfboard</h2>
            <ul>
              <li>
                <strong>Go slowly.</strong> As The Inertia&apos;s backyard build puts it, you can
                always take more foam off, but you can never put it back.
              </li>
              <li>
                <strong>Work in short sessions.</strong> An hour or two at a time over several days.
              </li>
              <li>
                <strong>Shape the wood first on a swallow tail.</strong> Cut the stringer to shape
                before the foam around it, or you end up fighting a block of wood at the end.
              </li>
              <li>
                <strong>Keep a notebook.</strong> Surfertoday suggests photographing each step and
                recording the dimensions, so the next board starts from what you learned.
              </li>
              <li>
                <strong>Build it like it is the only board you will ever make.</strong> Allee&apos;s
                line, and his suggestion to write it on the wall.
              </li>
            </ul>
            <p>
              Before the blank goes to the glasser, pencil in the fin positions; the{' '}
              <Link to="/surfboard-fin-setups">fin setups guide</Link> covers placement. If you
              would rather build from timber than foam, see{' '}
              <Link to="/build-a-hollow-wooden-surfboard">
                how to build a hollow wooden surfboard
              </Link>
              .
            </p>

            <Faq items={FAQ} />

            <Sources
              items={[
                {
                  label: 'Greenlight Surf Co.: Surfboard building guide, how to shape a surfboard',
                  href: 'https://greenlightsurfsupply.com/pages/surfboard-building-guide-how-to-shape-surf-board',
                },
                {
                  label: 'Greenlight Surf Co.: Surfboard building guide, getting started',
                  href: 'https://greenlightsurfsupply.com/pages/greenlight-surfboard-building-guide',
                },
                {
                  label: 'Greenlight Surf Co.: More info on shaping rail bands',
                  href: 'https://greenlightsurfsupply.com/pages/more-info-on-shaping-rail-bands',
                },
                {
                  label: 'Almond Surfboards: Q+A, advice to a first-time shaper (Dave Allee)',
                  href: 'https://almondsurfboards.com/blogs/news/q-a-advice-to-first-time-shaper',
                },
                {
                  label: 'Surfertoday: How to shape a surfboard',
                  href: 'https://www.surfertoday.com/surfing/how-to-shape-a-surfboard',
                },
                {
                  label: 'The Inertia: Shaping a backyard surfboard for dummies',
                  href: 'https://www.theinertia.com/surf/shaping-a-backyard-surfboard-for-dummies/',
                },
                {
                  label: 'The Inertia: Learn the tools of the trade for shaping surfboards',
                  href: 'https://www.theinertia.com/surf/learn-the-tools-of-the-trade-for-shaping-surfboards/',
                },
                {
                  label: 'Hangtime shaping notes: Mill to thickness',
                  href: 'https://red-wolf-h4jx.squarespace.com/blog/mill-to-thickness',
                },
                {
                  label: 'Hangtime shaping notes: Rail banding',
                  href: 'https://red-wolf-h4jx.squarespace.com/blog/rail-banding',
                },
                {
                  label: 'Hangtime shaping notes: Refining the deck',
                  href: 'https://red-wolf-h4jx.squarespace.com/blog/refining-the-deck',
                },
                {
                  label: 'Swellnet Boarding School: Foils (Cory Russell)',
                  href: 'https://www.swellnet.com/news/design-outline/2016/11/29/boarding-school-foils',
                },
                {
                  label: 'Swaylocks: Nose/tail thickness',
                  href: 'https://forum.swaylocks.com/t/nose-tail-thickness/39701',
                },
                {
                  label: 'Swaylocks: First shaping, so many mistakes (rails)',
                  href: 'https://forum.swaylocks.com/t/first-shaping-so-many-mistakes-rails-specifically/51195',
                },
                {
                  label: 'Swaylocks: Shaping rails',
                  href: 'https://forum.swaylocks.com/t/shaping-rails/35805',
                },
                {
                  label: 'Swaylocks: Hand sawing the outline of a board',
                  href: 'https://forum.swaylocks.com/t/hand-sawing-the-outline-of-a-board/45511',
                },
                {
                  label: 'Swaylocks: Shaping bay lights',
                  href: 'https://forum.swaylocks.com/t/shaping-bay-lights/47118',
                },
                {
                  label: 'Swaylocks: Shaping first EPS blank',
                  href: 'https://forum.swaylocks.com/t/shaping-first-eps-blank/50528',
                },
                {
                  label: 'Swaylocks: First board, concave or make it flat?',
                  href: 'https://forum.swaylocks.com/t/first-board-concave-make-it-flat/45530',
                },
              ]}
            />
          </article>
        </div>
      </Container>

      <CtaBand
        heading="Design it before you cut foam"
        body="Draw the outline, rocker and sections, then print 1:1 templates and rail band sheets. Free, with nothing to install."
      />
      <div className="h-20" />
    </>
  );
}
