// SPDX-License-Identifier: GPL-3.0-or-later
import { Link } from 'react-router-dom';
import { BOARD_TYPES } from '../../board-types';
import type { Range } from '../../board-types';
import { fmtLen, lengthUnitByKey } from '../../format';
import { BOARD_TEMPLATES, NURBS_TEMPLATES } from '../../templates';
import { DocsPage, Section, Term, Terms } from './DocsPage';

/** Starter templates are listed from BOARD_TEMPLATES and NURBS_TEMPLATES so the list can't go stale. */
const TEMPLATE_NAMES = [...new Set([...BOARD_TEMPLATES, ...NURBS_TEMPLATES].map((t) => t.name))];

const FEET_INCHES = lengthUnitByKey('ftin');
const MILLIMETRES = lengthUnitByKey('mm');

/** A range in the shaper's feet and inches and in millimetres, from the kind's own numbers so it cannot go stale. */
const rangeText = (r: Range): string =>
  `${fmtLen(r.least, FEET_INCHES)} to ${fmtLen(r.greatest, FEET_INCHES)} (${fmtLen(r.least, MILLIMETRES)} to ${fmtLen(r.greatest, MILLIMETRES)})`;

export default function DocsFiles() {
  return (
    <DocsPage
      route="/docs/files"
      title="Files & templates"
      lede="Starter templates, saving and opening, sharing a link, importing from Shape3d and BoardCAD, and where your work is kept."
      toc={[
        { id: 'templates', label: 'Starter templates' },
        { id: 'new-board', label: 'A new board' },
        { id: 'saving', label: 'Saving & opening' },
        { id: 'nurbs-files', label: 'NURBS boards' },
        { id: 'share', label: 'Sharing a link' },
        { id: 'import', label: 'Importing from other tools' },
        { id: 'warnings', label: 'Import warnings' },
        { id: 'storage', label: 'Where your work is kept' },
        { id: 'trace', label: 'Tracing from an image' },
      ]}
    >
      <Section id="templates" title="Starter templates">
        <p>
          Three boards to start from, each real geometry rather than an approximation — inherited
          from BoardCAD, which OpenShaper descends from. With the NURBS engine on (it is, unless you
          turned it off in Settings), the New menu lists the same three already converted to NURBS,
          and two more with a concave tail. With the rails engine on as well, File → New board… is
          the way to start a board (next section), and the five stay in the File menu below it. In
          the classic editor, with both engines off, the menu lists the three.
        </p>
        <Terms>
          {TEMPLATE_NAMES.map((name) => (
            <Term key={name} name={name}>
              {TEMPLATE_NOTES[name] ?? 'Starter board.'}
            </Term>
          ))}
        </Terms>
      </Section>

      <Section id="new-board" title="A new board">
        <p>
          With the NURBS and rails engines on, <strong>File → New board…</strong> opens a gallery:
          one card for each kind of board, with its plan outline, a line on how it rides and the
          size it is drawn at. Choose a kind with a click, or with the arrow keys and Enter, and the{' '}
          <strong>Size</strong> step asks for its length, width and thickness in the units chosen in
          the top bar. Each field shows the range the kind allows. A number typed past an end is
          held to that end rather than refused, the up and down arrow keys nudge a value (Shift for
          ten times as much), and feet and inches typed as <code>6'2"</code> are read in any unit.
          Enter in a field, or <strong>Create board</strong>, opens the board; Esc closes the
          gallery without making one.
        </p>
        <p>
          The board opens ready to look at: it has the usual tail, fins, rails, deck, rocker and
          bottom of its kind (<Link to="/docs/editing#presets">each kind's are listed here</Link>),
          and every one is yours to change in its design step. Its outline and its lines are the
          starter template's, stretched to the size as <strong>Board → Resize…</strong> does. The
          thickness is the one the specs show, at the middle of the board. The File menu's own five
          boards are the same ones at the size their cards name.
        </p>
        <p>
          The new board replaces the one that is open, as choosing a template does, without asking,
          and starts with an empty undo history, so save a board you want to keep first.
        </p>
        <Terms>
          {BOARD_TYPES.map((t) => (
            <Term key={t.name} name={t.name}>
              {t.description} Length {rangeText(t.ranges.length)}, width {rangeText(t.ranges.width)}
              , thickness {rangeText(t.ranges.thickness)}.
            </Term>
          ))}
        </Terms>
        <p>
          The ranges are the usual sizes for each kind. The engine builds every kind well past them
          (from half to 1.7 times the size it is drawn at, in each dimension), so a range says what
          the board is, not what the program can do.
        </p>
      </Section>

      <Section id="saving" title="Saving & opening">
        <Terms>
          <Term name=".board.json">
            OpenShaper's own format. Plain JSON, so it stays readable and diffable, and it
            round-trips everything the app knows about a board.
          </Term>
          <Term name=".brd">
            The legacy BoardCAD format. Written for compatibility with the older tool, though some
            OpenShaper-specific detail has nowhere to live in it.
          </Term>
        </Terms>
        <p>
          Saving downloads a file through the browser. Recently opened boards are listed so you can
          get back to them without hunting through a downloads folder.
        </p>
      </Section>

      <Section id="nurbs-files" title="NURBS boards">
        <p>
          With the <strong>NURBS engine</strong> on, as it is by default (see{' '}
          <Link to="/docs/editing#nurbs">Editing</Link>), Save writes the NURBS board itself, a{' '}
          <code>.board</code> file: a rails board&rsquo;s own model, or, with the rails engine off,
          a section board&rsquo;s file of version 3. It holds both halves of an asymmetric board,
          the tail type and the bottom features, which the classic format cannot, and opening it
          gives the same board back, to the last digit. The file is plain JSON, like the classic
          one, and opening a <code>.board</code> file tells the kinds apart by their model and
          version.
        </p>
        <Terms>
          <Term name="Opening a classic file">
            A <code>.brd</code>, <code>.s3dx</code>, <code>.srf</code> or classic{' '}
            <code>.board</code> file is converted to NURBS when the engine is on. If the converter
            cannot hold the board, a notice says why and the classic editor stays in charge.
          </Term>
          <Term name="Opening a NURBS file with the engine off">
            You are asked: turn the engine on and open it, or open a classic copy. The copy is the
            classic projection of the board (the plus half of an asymmetric board, no bottom
            features, no smooth blend between stations). The file is not changed either way, and
            saving the copy writes a classic file.
          </Term>
          <Term name="Autosave and restore">
            The autosave keeps both the classic board you opened and the NURBS document you are
            editing, so a reload brings back your NURBS edits. The engine setting picks the one
            shown.
          </Term>
          <Term name="A saved rails board that will not read">
            If the rails board saved in your browser cannot be read (it may be from a newer
            OpenShaper, it may be damaged, or the engine&rsquo;s code did not load), the classic
            board you opened is shown and a notice says so, with the way to go on. The saved board
            is kept exactly as it was: the autosave writes it back unchanged and nothing is
            converted over it, so saving writes a classic file. Reloading tries to read it again;
            opening or starting another board replaces it.
          </Term>
          <Term name="Not in the file">
            STL, DXF, PDF 1:1 and STEP are made from the NURBS board itself, with its bottom
            features, both halves of an asymmetric board, a swallow or fish tail and the smooth
            blend between stations. Rail bands and the legacy <code>.brd</code> still use the
            classic projection for now, so those are not in them.
          </Term>
        </Terms>
      </Section>

      <Section id="share" title="Sharing a link">
        <p>
          <strong>Share</strong> — in the top bar, or File → Share… — turns the board on screen into
          a link. The whole board travels <em>inside</em> the link, so there is no upload, no
          account and nothing stored on a server. Anyone who opens it gets an editable copy in their
          own browser.
        </p>
        <p>
          It is a snapshot, not a shared document. Editing your board afterwards does not change
          what the link opens, and a link cannot be updated or revoked once you have sent it. If you
          need someone to see a later version, send a new link.
        </p>
        <p>
          <strong>Share video</strong> — in the top bar, or File → Share video… — makes a 12-second
          video of the board rolling, with its size on it. It is made in your browser; nothing is
          uploaded.
        </p>
        <Terms>
          <Term name="What travels">
            The outline, rocker and every cross-section; the interpolation type and the fin setup;
            and the full Board Info — designer, model, surfer, comments, fin and foam type, glass
            schedule. Anyone with the link can read all of it, so treat the designer and surfer
            fields as public.
          </Term>
          <Term name="What does not">
            Trace images and any other image data, the comparison ghost board, undo history, your
            recent boards, and your own settings — units, camera, overlays and appearance. Opening a
            shared board also hides your own trace images so they do not sit under someone else's
            outline; they are hidden, not deleted, and the Trace image section turns them back on.
            That section opens by itself in the outline and rocker views, and carries a dot on its
            header whenever an image is loaded.
          </Term>
        </Terms>
        <p>
          A normal board makes a link of roughly three kilobytes, and so does a NURBS board (the
          same link format carries its version 3 file; an asymmetric board with bottom features
          measures about 3.4 kilobytes). With the NURBS engine on, the link carries the whole NURBS
          board and someone with the engine off is asked how to open it, as for a file. Past 30,000
          characters the app warns that some forums may truncate or reject it, and past 50,000 it
          will not make one at all — send the <code>.board</code> file instead. A URL shortener such
          as TinyURL may help with a long link, but be aware it receives the complete board link,
          and may not accept or preserve it; OpenShaper never submits your link anywhere by itself.
        </p>
        <p>
          Share links need a current browser (they use the built-in Compression Streams APIs). In an
          older one the app says so and offers the <code>.board</code> file instead. Link previews
          show the generic OpenShaper card — a preview image of the board itself is not something a
          link-only design can produce.
        </p>
      </Section>

      <Section id="import" title="Importing from other tools">
        <p>
          The editor reads Shape3d files (<code>.s3dx</code> and the older <code>.s3d</code>) and
          BoardCAD <code>.brd</code> files, including the weakly-encrypted variant. The intent is
          that a design you already own is not stranded in software you have stopped using.
        </p>
        <p>
          Real-world files vary, so imported geometry is repaired where it is safe to do so — for
          example reconciling a deck curve stored as thickness rather than an absolute height, which
          would otherwise produce a visible bulge in the rocker.
        </p>
        <p>
          A Shape3d board also brings its fin boxes: a centre box becomes a centre fin and a
          mirrored pair becomes a port and a starboard fin, placed where the box sits and toed in by
          its angle. The setup is named from the fin count and the blade shapes are the setup's
          usual ones, since Shape3d stores the hardware rather than the blade. Leash plugs and other
          plug boxes are not fins and are listed in the import warnings instead.
        </p>
      </Section>

      <Section id="warnings" title="Import warnings">
        <p>
          When a file contains something that cannot be represented exactly, you are told rather
          than left to notice later. Two levels: a notice when the file was repaired
          non-destructively, and a confirmation you have to accept when detail will actually be
          dropped.
        </p>
      </Section>

      <Section id="storage" title="Where your work is kept">
        <p>
          On your device. The board you are working on is saved continuously to browser storage, so
          closing the tab and returning restores it — along with your view, camera position, trace
          images and settings. A phone is the one exception to the view: it does not offer the quad
          view, so it opens on the outline instead and leaves your stored preference alone.
        </p>
        <p>
          Boards are saved in your browser, not to an account. That also means clearing your
          browser's site data clears your working board, so export anything you want to keep.
        </p>
      </Section>

      <Section id="trace" title="Tracing from an image">
        <p>
          You can load a photo or scan behind the outline or the rocker and shape to it:{' '}
          <strong>Trace image</strong> at the foot of the Outline and the Rocker and foil steps, or
          in the classic editor in the sidebar&rsquo;s Reference tab. Calibrate by clicking four
          known points and entering a real dimension, then move, rotate and flip the image to line
          it up. Trace images are stored per view on your device and are not part of the board file.
        </p>
      </Section>
    </DocsPage>
  );
}

const TEMPLATE_NOTES: Record<string, string> = {
  Shortboard:
    'A performance shortboard. The editor opens on it the first time, plain, with no fins.',
  Funboard: 'A mid-length, between a shortboard and a longboard.',
  Longboard: 'A traditional longboard outline and rocker.',
  'Swallow shortboard': 'The shortboard with a swallow tail (NURBS engine only).',
  'Fish shortboard': 'The shortboard with a fish tail, a rounded notch (NURBS engine only).',
};
