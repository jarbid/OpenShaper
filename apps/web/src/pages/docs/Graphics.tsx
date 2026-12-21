// SPDX-License-Identifier: GPL-3.0-or-later
import { DocsPage, Section, Term, Terms } from './DocsPage';

export default function DocsGraphics() {
  return (
    <DocsPage
      route="/docs/graphics"
      title="Graphics designer"
      lede="Design colours, rail stripes and decals on the board in 3D, and export the result as an image."
      toc={[
        { id: 'open', label: 'Opening the designer' },
        { id: 'zones', label: 'Colour zones' },
        { id: 'stripes', label: 'Stripes' },
        { id: 'decals', label: 'Decals' },
        { id: 'presets', label: 'Presets' },
        { id: 'saving', label: 'Saving and exporting' },
      ]}
    >
      <Section id="open" title="Opening the designer">
        <p>
          Click Graphics in the 3D view&apos;s toolbar. The designer opens over the view; Show
          graphics turns the whole design on or off, and Strength sets how strongly it covers the
          lit board underneath (at less than 100% the gloss shows through).
        </p>
        <p>
          Graphics are looks only. They are drawn over the board and never change its shape, its
          specs, the surface analysis or any export other than the image export. The design is
          hidden while a surface analysis or the skeleton view is on, so it cannot colour a reading.
        </p>
      </Section>

      <Section id="zones" title="Colour zones">
        <p>
          Deck, Bottom and Rails each take a colour: tick the box and choose it. The rails zone is
          where the surface turns edge-on to the plan view, so it wraps the whole rail and the deck
          and bottom colours meet it there.
        </p>
      </Section>

      <Section id="stripes" title="Stripes">
        <p>Add stripe adds a band that follows the rail apex. Each stripe has:</p>
        <Terms>
          <Term name="Face">Deck or bottom.</Term>
          <Term name="Rails">Both rails, or just the left or right.</Term>
          <Term name="In from rail apex">
            How far toward the stringer, measured on the plan view. It follows the outline as the
            board is edited, so a stripe stays parallel to the rail. A stripe stops where it would
            reach the stringer.
          </Term>
          <Term name="Width and colour">The band&apos;s width and its colour.</Term>
        </Terms>
        <p>Lengths are in the unit selected in the toolbar. Up to 12 stripes.</p>
      </Section>

      <Section id="decals" title="Decals">
        <p>
          Add decal adds a circle, rectangle or line of text, and arms it: click the board where it
          should go, on the deck or the bottom. Press Place on board to move one again. Each decal
          has its position (from the tail, and across the board — plus on one rail, minus on the
          other), size, rotation, colour, and for text the wording. Text reads correctly when
          looking at that face. Up to 24 decals.
        </p>
        <p>
          Positions are board coordinates, so a decal stays at the same place on the board when you
          reshape it. Decals are drawn flat in plan view, so on the steeply curved part of a rail
          they stretch.
        </p>
      </Section>

      <Section id="presets" title="Presets">
        <p>
          Start from a preset: Clear, Rail stripes, Colour-blocked rails or Sun logo. A preset
          replaces the current design (your Strength setting is kept), so edit from there.
        </p>
      </Section>

      <Section id="saving" title="Saving and exporting">
        <p>
          The design is part of the board: Save writes it into the <code>.board</code> file, opening
          that file brings it back, and it travels with a share link, a saved version and the
          autosaved session. Opening another board replaces it with that board&apos;s design (or
          none). The older <code>.brd</code>, <code>.s3dx</code> and <code>.srf</code> formats
          cannot hold it. Changes to the design are not on the undo list.
        </p>
        <p>
          To use the picture elsewhere, export an image: Export → Image (PNG, transparent) includes
          the design when graphics are on.
        </p>
      </Section>
    </DocsPage>
  );
}
