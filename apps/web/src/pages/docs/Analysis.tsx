// SPDX-License-Identifier: GPL-3.0-or-later
import { Link } from 'react-router-dom';
import { DocsPage, Section, Term, Terms } from './DocsPage';

export default function DocsAnalysis() {
  return (
    <DocsPage
      route="/docs/analysis"
      title="Surface analysis"
      lede="Colour the 3D board by curvature, slope or concave depth, check the surface with zebra stripes, and verify that the mesh is sound."
      toc={[
        { id: 'enable', label: 'Turning it on' },
        { id: 'curvature', label: 'Curvature' },
        { id: 'slope', label: 'Slope' },
        { id: 'concave', label: 'Concave depth' },
        { id: 'zebra', label: 'Zebra stripes' },
        { id: 'scale', label: 'Scale, contours and readout' },
        { id: 'mesh-check', label: 'Mesh check' },
        { id: 'skeleton', label: 'Skeleton and shaping lines' },
        { id: 'limits', label: 'Limits' },
      ]}
    >
      <Section id="enable" title="Turning it on">
        <p>
          Open the 3D view and pick a mode from the analysis menu (it reads &ldquo;No
          analysis&rdquo; until you do). The overlay blends over the lit board; the Opacity slider
          in the options panel sets how strongly. Switching modes never rebuilds the board, so it is
          instant.
        </p>
        <p>
          Analysis reads a finer mesh than the Draft mesh quality: while it is on, the viewer
          refines to at least Standard (about 0.9 cm faces) and everything drawn on the board —
          fins, guides, lines — follows, so they stay aligned. If the mesh is still too coarse to
          trust a reading, the panel says so.
        </p>
        <p>
          Every value is worked out from the same surface the specs and exports use, not from a
          separate fitted copy, and is shown in the unit you have selected in the toolbar.
        </p>
      </Section>

      <Section id="curvature" title="Curvature">
        <p>Curvature shows how tightly the surface bends, as a radius. Two channels:</p>
        <Terms>
          <Term name="Signed (convex / concave)">
            Blue to orange through white: convex (bulging out, like a rail) one way, concave
            (hollow, like a channel or a deck dip) the other. Flat is white. Use it to find a flat
            spot in a rail or a ripple in a deck that looks fine from the side.
          </Term>
          <Term name="Maximum magnitude">
            How sharp the surface is in its tightest direction, whichever way it bends, on a single
            sequential scale. Use it to find hard edges and tight corners.
          </Term>
        </Terms>
        <p>
          The scale defaults to automatic, set so a few extreme spots (a tip, a hard edge) do not
          wash out everything else. Turn Auto range off to set the tightest radius yourself.
        </p>
      </Section>

      <Section id="slope" title="Slope">
        <p>
          Slope is how steeply the surface leans away from flat, in degrees: 0° is horizontal
          (looking straight down on it), 90° is vertical. It is the quickest way to see where the
          deck falls into the rail and how wide the flat panel is. The options panel has a button
          that snaps the camera to the top view for reading it.
        </p>
      </Section>

      <Section id="concave" title="Concave depth">
        <p>
          Concave depth maps the bottom contour as a depth in your length unit. Orange is hollow
          (the surface is cut in relative to the rail), blue is belly (it bulges below the tuck).
          Zero is flat. It is measured from the <em>tuck</em> — the point where the section profile
          reaches 45° — and fades out over about 1 cm past it, so the rail and deck are left blank
          rather than given a meaningless value. A snap-to-bottom-view button sits in the panel.
        </p>
        <p>
          Concave depth is for the underside; on the deck and rails it is shown as no data (grey).
        </p>
      </Section>

      <Section id="zebra" title="Zebra stripes">
        <p>
          Zebra paints reflected stripes across the board, like the lines a surface shows under a
          strip light. Kinks and ripples show as breaks and wiggles in the stripes long before you
          can see them in the shading. Choose the stripe direction (horizontal, vertical or
          diagonal), the stripe size, and the frame: Fixed to board keeps the stripes on the board
          as you orbit; Follows view keeps them fixed on screen, so orbiting sweeps the reflection
          across the surface the way you would tilt a blank under a light.
        </p>
      </Section>

      <Section id="scale" title="Scale, contours and readout">
        <Terms>
          <Term name="Legend">The colour bar with its minimum and maximum, in your units.</Term>
          <Term name="Contour step">
            Draws constant-value lines across the board at the step you set (a radius step, an angle
            step or a depth step), so you can count levels instead of judging colour.
          </Term>
          <Term name="Hover readout">
            Move the pointer over the board to read the value under it and its distance from the
            tail.
          </Term>
        </Terms>
      </Section>

      <Section id="mesh-check" title="Mesh check">
        <p>
          The Mesh check button tests the tessellated surface that the viewer, the volume and the
          exports are built from. A badge reports &ldquo;closed&rdquo; for a sound surface;
          otherwise it counts, and marks on the board, each of:
        </p>
        <Terms>
          <Term name="Open edges">
            An edge used by one triangle only: a hole or an unsealed seam.
          </Term>
          <Term name="Non-manifold edges">An edge shared by more than two triangles.</Term>
          <Term name="Inconsistent winding">
            Neighbouring triangles facing opposite ways: a flipped patch.
          </Term>
          <Term name="Zero-area triangles">Collapsed triangles.</Term>
        </Terms>
        <p>The setting is remembered between visits.</p>
      </Section>

      <Section id="skeleton" title="Skeleton and shaping lines">
        <p>
          Skeleton hides the hull and shows the section rings, the shaping lines and the fin
          outlines instead, which makes the underlying structure plain. It combines with analysis.
        </p>
        <p>
          The Lines menu draws the lines a shaper reads a board by, from the same section rings the
          surface is built from, on either rail or both:
        </p>
        <Terms>
          <Term name="Rail apex">The outermost point of each section (lime).</Term>
          <Term name="Deck edge">Where the deck turns down into the rail (pink).</Term>
          <Term name="Tuck">Where the rail turns under onto the bottom (sky blue).</Term>
          <Term name="Plan inset lines">
            Lines parallel to the outline at a distance you type, on the deck (purple), like a rail
            line pencilled on a blank. Up to six.
          </Term>
        </Terms>
        <p>
          The same apex, deck-edge and tuck lines can be shown in the outline and rocker panes; see{' '}
          <Link to="/docs/layers">Layers &amp; comparison</Link>.
        </p>
      </Section>

      <Section id="limits" title="Limits">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Analysis needs a board with at least three cross-sections; with fewer it is switched off
            and the menu says why.
          </li>
          <li>
            Where the nose or tail comes to a point the surface has no defined curvature, so those
            spots show as no data rather than a spike.
          </li>
          <li>
            Boards with a swallow or fish tail can show a few Mesh check warnings within about 1 cm
            of the tail tips, where the surface is built from two coincident zero-width sheets. They
            do not affect the other readings.
          </li>
          <li>Analysis never changes the board: it is a view of the existing surface.</li>
        </ul>
      </Section>
    </DocsPage>
  );
}
