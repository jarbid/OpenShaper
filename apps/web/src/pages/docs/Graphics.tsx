// SPDX-License-Identifier: GPL-3.0-or-later
import { DocsPage, Section, Term, Terms } from './DocsPage';

export default function DocsGraphics() {
  return (
    <DocsPage
      route="/docs/graphics"
      title="Graphics designer"
      lede="Design colours, rail stripes, borders, pinlines, logos and artwork on the board, see it flat and in 3D, and export the result as an image."
      toc={[
        { id: 'open', label: 'The Graphics view' },
        { id: 'zones', label: 'Colours and rails' },
        { id: 'layers', label: 'The layer stack' },
        { id: 'stripes', label: 'Stripes and borders' },
        { id: 'pinline', label: 'The pinline tool' },
        { id: 'images', label: 'Logos and images' },
        { id: 'presets', label: 'Presets' },
        { id: 'undo', label: 'Undo' },
        { id: 'saving', label: 'Saving and exporting' },
        { id: 'limits', label: 'Limits' },
      ]}
    >
      <Section id="open" title="The Graphics view">
        <p>
          Open it from the Graphics tab (key 7) or the Graphics button in the 3D toolbar. It is a
          desktop layout, three columns: the designer on the left, a flat canvas of the deck or
          bottom in the middle (switch face with the Deck and Bottom buttons) and the live 3D board
          on the right. Use the flat canvas for precise work and the 3D view to judge the result.
        </p>
        <p>
          Show graphics turns the whole design on or off, and Strength sets how strongly it covers
          the lit board underneath (at less than 100% the gloss shows through). Graphics are looks
          only: they are drawn over the board and never change its shape, its specs, the surface
          analysis or any export other than the image export. The design is hidden in 3D while a
          surface analysis or the skeleton view is on, so it cannot colour a reading.
        </p>
      </Section>

      <Section id="zones" title="Colours and rails">
        <p>
          Deck, Bottom and Rails each take a colour: tick the box and choose it. The rails zone is
          where the surface turns edge-on to the plan view, so it wraps the whole rail and the deck
          and bottom colours meet it there. Rail width sets how far round the rail that colour
          reaches. On the flat canvas the rail colour is drawn as an approximate band along the
          outline; the 3D view shows the true result.
        </p>
      </Section>

      <Section id="layers" title="The layer stack">
        <p>
          Everything you add to a face — stripes, borders, pinlines, decals, logos and images — is a{' '}
          <strong>layer</strong>, and the layers of the face you are working on are listed in the
          designer with the top of the stack first. A layer is drawn over the ones beneath it, so
          the order decides what covers what: a logo above a stripe hides the part of the stripe
          under it, and below it the stripe shows through. New layers go on top.
        </p>
        <Terms>
          <Term name="Select">
            Click a layer in the list, or a decal on the flat canvas, to edit it. Selecting a layer
            switches the flat canvas to its face.
          </Term>
          <Term name="Eye">
            Hides or shows the layer. A hidden layer stays in the design and is not drawn, in 3D or
            in the exported image.
          </Term>
          <Term name="Lock">
            A locked layer cannot be edited, dragged, moved in the stack or removed until you unlock
            it. You can still rename it, hide it and unlock it.
          </Term>
          <Term name="Raise and Lower">
            Move the layer up or down among the layers of that face.
          </Term>
          <Term name="Name">
            Give a layer a name to find it in the list; left empty it is called by what it is
            (Border, Pinline, Image…).
          </Term>
          <Term name="Blend">
            How the layer combines with what is beneath it. Normal simply covers. Multiply darkens,
            so a dark stripe tints the colour below rather than hiding it; Screen lightens; Overlay
            and Soft light add contrast; Darken and Lighten keep whichever of the two is darker or
            lighter. Blends act on the layers below and on the Deck or Bottom colour, not on the
            bare foam, so tick the face colour for them to have something to work on.
          </Term>
          <Term name="Opacity">How much of the layer shows, 0 to 100%, after its blend.</Term>
          <Term name="Duplicate">Copies the layer just above itself.</Term>
        </Terms>
        <p>
          A design holds up to 40 layers in all (16 stripes, borders and pinlines and 24 decals, at
          most 8 of them images).
        </p>
      </Section>

      <Section id="stripes" title="Stripes and borders">
        <p>
          Stripe adds a band that follows the rail apex; Border adds a band that follows the whole
          planshape outline, round the nose and tail, so it makes a frame. Each has:
        </p>
        <Terms>
          <Term name="Face">Deck or bottom.</Term>
          <Term name="Rails">
            For a stripe: both rails, or just the left or right. A border always goes all the way
            round.
          </Term>
          <Term name="In from rail apex / In from the edge">
            How far toward the stringer the band sits, measured on the plan view. It follows the
            outline as the board is edited, so it stays parallel to the rail. A stripe stops where
            it would reach the stringer; a border is measured as true distance from the edge, so it
            stays an even width round the tips.
          </Term>
          <Term name="Width, colour and opacity">
            The band&apos;s width and colour, and how much of the colour shows (100% is solid).
          </Term>
        </Terms>
        <p>
          Use a narrow border with a gap next to a wider one for the classic double rail line.
          Lengths are in the unit selected in the toolbar. Stripes and borders are drawn on the deck
          or bottom face; they stop where the surface turns into the rail, so the rail colour shows
          round the edge.
        </p>
      </Section>

      <Section id="pinline" title="The pinline tool">
        <p>
          Pinline (in the designer, or in the flat canvas header) draws a freehand-style line on the
          flat canvas. Click points along the path you want, then double-click, press Enter or press
          Finish to commit it. Backspace removes the last point and Escape cancels. The line passes
          smoothly through every point you place; a pinline is thin by default and can be given any
          width, colour and opacity afterwards.
        </p>
        <p>
          Tick Mirror across the stringer to draw the same line reflected on the other side. A
          pinline sits on the face that was showing when you drew it, and its points are in board
          coordinates, so it stays where you put it on the board when the shape is edited. A pinline
          has at most 200 points.
        </p>
      </Section>

      <Section id="images" title="Logos and images">
        <p>
          Shape adds a circle, rectangle or line of text and arms it: click the board where it
          should go, on the flat canvas or in 3D. Image… adds a logo, decal or picture of artwork
          from a PNG, JPEG, WebP or SVG file. Select anything in the list, or click it on the flat
          canvas, to edit it, and drag a selected decal on the flat canvas to move it.
        </p>
        <Terms>
          <Term name="Opacity">
            Like any layer, a decal has an Opacity (0 to 100%). A semi-transparent logo lets the
            colour beneath through; transparent areas of a PNG or SVG stay transparent.
          </Term>
          <Term name="Fill board / Fit inside">
            For an image: Fill board scales it to cover the whole face, and the board edge crops it
            (use it to map a picture of artwork over the board); Fit inside shows the whole picture.
          </Term>
          <Term name="Flip">Mirrors the image left to right.</Term>
          <Term name="Position, size and rotation">
            From the tail, across the board (plus on one rail, minus on the other), width, height
            and rotation. Text reads correctly when looking at that face.
          </Term>
        </Terms>
        <p>
          Positions are board coordinates, so a decal stays at the same place on the board when you
          reshape it. Decals are drawn flat in plan view, so on the steeply curved part of a rail
          they stretch, and nothing is drawn on the rail itself, where the rail colour shows.
        </p>
      </Section>

      <Section id="presets" title="Presets">
        <p>
          Start from a preset: Clear, Rail stripes, Colour-blocked rails, Border and pinline or Sun
          logo. A preset replaces the colours and all the layers (your Strength setting is kept), so
          edit from there, and Undo brings your previous design back.
        </p>
      </Section>

      <Section id="undo" title="Undo">
        <p>
          The Graphics view has its own Undo and Redo, separate from undoing a change to the board
          shape (the buttons in the designer, or Ctrl/⌘Z with the flat canvas focused). A slider
          drag or a drag of a decal is one step. Opening another board clears this history.
        </p>
      </Section>

      <Section id="saving" title="Saving and exporting">
        <p>
          The design is part of the board: Save writes it into the <code>.board</code> file, opening
          that file brings it back, and it travels with a saved version and the autosaved session.
          Opening another board replaces it with that board&apos;s design (or none). The older{' '}
          <code>.brd</code>, <code>.s3dx</code> and <code>.srf</code> formats cannot hold it.
        </p>
        <p>
          A share link carries the colours, stripes, borders, pinlines and shape decals, but{' '}
          <strong>not image decals</strong>: the pictures would make the link far too long. Save the
          board file to keep them.
        </p>
        <p>
          To use the picture elsewhere, export an image: Export → Image (PNG, transparent) includes
          the design when graphics are on.
        </p>
      </Section>

      <Section id="limits" title="Limits">
        <p>
          Up to 24 decals, of which at most 8 can be images, and 16 stripes, borders and pinlines.
          An imported image is scaled to at most 1024 pixels on its long side and stored inside the
          board file, so each image adds to its size; SVGs are turned into pictures on import. Only
          PNG, JPEG and WebP pictures are kept, never links to other sites, so a design never loads
          anything from the network.
        </p>
      </Section>
    </DocsPage>
  );
}
