// SPDX-License-Identifier: GPL-3.0-or-later
import { Link } from 'react-router-dom';
import { DocsPage, Section, Term, Terms } from './DocsPage';

export default function DocsLayers() {
  return (
    <DocsPage
      route="/docs/layers"
      title="Layers & comparison"
      lede="Compare a board with another or with an earlier version of itself, and choose what each editing view shows."
      toc={[
        { id: 'ghost', label: 'The ghost board' },
        { id: 'versions', label: 'Saved versions' },
        { id: 'layers', label: 'The Layers menu' },
        { id: 'rails', label: 'Rail lines in 2D' },
        { id: 'navigation', label: 'Moving around the 3D view' },
        { id: 'images', label: 'Image export' },
      ]}
    >
      <Section id="ghost" title="The ghost board">
        <p>
          Board → Open ghost loads a second board as a reference. It is drawn dashed in the outline
          and rocker views, as the matching cross-section in the section view, and as a translucent
          shell over the live board in 3D, placed at its true position (tail at the same origin), so
          the two overlap exactly where they agree. Board → Clear ghost removes it. The ghost is
          read-only: it can be looked at and compared, never edited.
        </p>
      </Section>

      <Section id="versions" title="Saved versions">
        <p>
          Board → Save version stores a named snapshot of the board in this browser (the newest 20
          are kept). Board → Saved versions lists them; choose one and pick Compare to show it as
          the ghost, or Delete to remove it. Saving a version does not change the board or its file,
          and versions never leave your machine.
        </p>
      </Section>

      <Section id="layers" title="The Layers menu">
        <p>
          View → Layers controls what the editing views draw. None of it changes the board, and the
          choice is remembered.
        </p>
        <Terms>
          <Term name="Board curves">
            Editable (the default), Locked (view only — curves are shown but nothing can be grabbed,
            so you can look and measure without moving a point by accident) or Hidden handles
            (curves only, no control points).
          </Term>
          <Term name="Grid & guides">
            The grid overlay, when it is turned on in the Overlays list.
          </Term>
          <Term name="Reference points">The measured reference points.</Term>
          <Term name="Ghost board">Show or hide the comparison board in 2D and 3D.</Term>
          <Term name="Rail lines">See below.</Term>
          <Term name="Saved versions">
            Overlays the two newest saved versions faintly in the outline and rocker views, so you
            can see how far the board has moved since you saved them.
          </Term>
        </Terms>
      </Section>

      <Section id="rails" title="Rail lines in 2D">
        <p>
          With the Rail lines layer on, the rail apex, deck edge and tuck lines are projected into
          the outline (plan) and rocker (side) views in the same colours as in 3D: lime, pink and
          sky blue. They come from the same section rings as the 3D surface.
        </p>
      </Section>

      <Section id="navigation" title="Moving around the 3D view">
        <p>
          The bar along the bottom of the 3D view shows the zoom as a percentage of the default
          framing of the whole board, and holds the navigation controls:
        </p>
        <Terms>
          <Term name="Board-up / Free orbit">
            Board-up orbit turns about the vertical axis and tilts, and never rolls the board; Free
            orbit turns any way. Level removes any roll and returns to board-up.
          </Term>
          <Term name="Glide">
            Keeps turning for a moment after a flick, then settles. It is off automatically if your
            system asks for reduced motion.
          </Term>
          <Term name="Pivot">
            Orbiting turns about the board centre. Double-click or double-tap a point on the board
            to turn about it instead (a marker shows it); Reset pivot, or a double-click on empty
            space, returns to the centre.
          </Term>
          <Term name="Fit and Fit selection">
            Frame the whole board, or the active cross-section or selected reference point, in the
            part of the view not covered by panels.
          </Term>
          <Term name="Back / forward">Step through the views you have settled on.</Term>
          <Term name="Saved views">
            Save the current view by name (up to eight) and return to it from the list. They are
            remembered in this browser.
          </Term>
        </Terms>
        <p>
          Mouse, touch and keyboard controls are in the table at the end of{' '}
          <Link to="/docs/shortcuts">Keyboard shortcuts</Link>, and under the ? button in the view.
        </p>
      </Section>

      <Section id="images" title="Image export">
        <p>
          Export → Image (PNG, transparent) saves the deck, bottom, rocker or an angled 3D view as a
          PNG with a transparent background. It is drawn by a separate renderer at a fixed size, so
          it does not depend on the size or state of the on-screen view, and it includes any{' '}
          <Link to="/docs/graphics">graphics</Link> you have turned on. It is lit with the lighting
          rig chosen in the 3D view (Studio, Shaping bay, Neutral or Outdoor), so the file matches
          what you see; only the rig&apos;s backdrop is left out.
        </p>
      </Section>
    </DocsPage>
  );
}
