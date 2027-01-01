// SPDX-License-Identifier: GPL-3.0-or-later
import { Link } from 'react-router-dom';
import { DocsPage, Section, Term, Terms } from './DocsPage';

export default function DocsSpecs() {
  return (
    <DocsPage
      route="/docs/specs"
      title="Specs & measurements"
      lede="Volume, dimensions, weight and the analysis overlays — what each number means and how it is worked out."
      description="What every number in OpenShaper means: volume, length, width, thickness and weight, how each is worked out from the board’s surface, and the analysis overlays."
      toc={[
        { id: 'readout', label: 'The spec readout' },
        { id: 'volume', label: 'Volume' },
        { id: 'units', label: 'Units' },
        { id: 'weight', label: 'Weight estimate' },
        { id: 'overlays', label: 'Analysis overlays' },
        { id: 'ghost', label: 'Comparing two boards' },
      ]}
    >
      <Section id="readout" title="The spec readout">
        <p>
          The sidebar shows length, width and thickness continuously as you edit, along with nose
          and tail measurements at the standard stations (12″ and 24″ from each end) and the wide
          point. Clicking the headline dimensions copies them to the clipboard.
        </p>
        <p>
          These are computed in a background worker, so dragging a control point never stutters
          while the numbers catch up.
        </p>
        <p>
          The readout is written in four bands — Nose, Center, Tail and Overall — and each one
          collapses. Overall starts open; the other three start shut, with the number that band is
          usually consulted for on its header, so the whole readout fits a laptop screen without
          scrolling. Open as many as you want; the choice is remembered.
        </p>
        <p>
          Specs has its own tab, so it is always one click away, and the headline dimensions and
          volume stay on the tab strip even when the panel is folded away — the numbers you check
          most are never more than a glance from wherever you are working.
        </p>
      </Section>

      <Section id="volume" title="Volume">
        <p>
          Volume is integrated from the actual surface rather than estimated from a formula, and it
          accounts for a concave tail if the outline has one. It is always shown in litres, to one
          decimal place (27.4L) — which is how boards are specified everywhere, regardless of
          whether you work in inches or millimetres.
        </p>
        <p>
          The integration refines adaptively until the result stops changing, instead of using a
          fixed number of slices — so a longboard and a fish are both accurate, rather than one
          being accurate and the other approximate.
        </p>
      </Section>

      <Section id="units" title="Units">
        <p>
          The unit selector in the toolbar switches every length in the interface at once —
          millimetres, centimetres, inches, or feet and inches with fractions. Nothing is shown in a
          fixed unit, and exports follow the same selection.
        </p>
        <p>
          Beside it, <strong>x-axis / o/curve</strong> chooses how positions along the board are
          measured: straight from the tail, or over the bottom curve, the way a tape laid along the
          stringer reads. On <strong>o/curve</strong> the cursor position, cross-section positions
          (typed and dragged), the wide point and the centre of mass are measured over the curve and
          marked <code>o/c</code>. The 12&quot; and 24&quot; stations, control points and fins stay
          straight-line, and the board itself never moves.
        </p>
        <p>Volume is the deliberate exception: always litres.</p>
      </Section>

      <Section id="weight" title="Weight estimate">
        <p>
          An estimate of the finished board's weight from its volume, the foam type and the glassing
          schedule you pick. It is a planning figure — useful for comparing two designs, not a
          promise about the board that comes out of the glassing bay.
        </p>
      </Section>

      <Section id="overlays" title="Analysis overlays">
        <Terms>
          <Term name="Grid & guides">Scale reference and station lines.</Term>
          <Term name="Curvature comb">
            Quills drawn normal to every edited curve in the outline, rocker and cross-section
            views, longer where the curve bends tighter, with the line through their tips (the
            envelope) drawn solid and the area under it lightly shaded, so the comb reads as one
            shape. This is the fastest way to find a flat spot in a rail that looks fine to the eye.
            How to read it: a smooth envelope means the curvature flows smoothly; a dip in the shape
            is a flat spot, a swell is a bump. Where the envelope steps at a smooth control point,
            the curve keeps its direction there but its curvature jumps, which you feel as a hard or
            flat spot under a sanding block; an <strong>amber bar</strong> marks every such step of
            more than 10%, and the Control point section of the sidebar gives its size for the
            selected point (see{' '}
            <Link to="/docs/editing#curvature-at-a-point">curvature at a point</Link>). Corner
            points are not marked, because the break there is meant. Each comb stays outside the
            board — deck quills above the deck, bottom quills below the bottom, outline quills away
            from the stringer — so it never cuts through the foam. Where a curve turns from convex
            to concave (a deck flowing into a kicked nose, a concave running into the rail) a small
            ring on the curve marks the inflection. Curves in one view share a scale (deck and
            bottom quills compare directly); the tightest spots, such as a pinched nose tip, are
            capped so they do not shrink the rest of the comb. With the comb on, the{' '}
            <strong>Comb size</strong> slider under its checkbox in the sidebar makes the quills
            longer for a gentle curve or shorter for a tight one, from a quarter to four times the
            default; double-click it to reset. The setting is remembered.
          </Term>
          <Term name="Volume distribution">
            How volume is spread along the length — where the board carries its float.
          </Term>
        </Terms>
      </Section>

      <Section id="ghost" title="Comparing two boards">
        <p>
          Load a second board as a reference and it is drawn dashed underneath the one you are
          editing, in every view, with its specs shown alongside yours. The cross-section ghost is
          interpolated to whatever station you are looking at, so the comparison is like-for-like.
        </p>
        <p>
          This is the practical way to answer "what did I actually change from the one that worked".
        </p>
      </Section>
    </DocsPage>
  );
}
