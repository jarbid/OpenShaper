// SPDX-License-Identifier: GPL-3.0-or-later
import { FIN_PRESETS, FIN_PROFILE_LABELS, FIN_SYSTEM_LABELS } from '@openshaper/kernel';
import { Link } from 'react-router-dom';
import { DocsPage, Section, Term, Terms } from './DocsPage';

/**
 * Setups, systems and profiles are listed from the kernel's own records, so
 * this page cannot list a setup the app doesn't have (or miss one it does). The
 * prose below still has to be written by hand — see docs/coverage.test.ts.
 */
export default function DocsFins() {
  return (
    <DocsPage
      route="/docs/fins"
      title="Fins"
      lede="Setups, mounting systems and blade profiles — and why fin placement follows the board rather than sitting at fixed coordinates."
      toc={[
        { id: 'parametric', label: 'How placement works' },
        { id: 'setups', label: 'Setups' },
        { id: 'systems', label: 'Systems' },
        { id: 'profiles', label: 'Profiles' },
        { id: 'exports', label: 'Fins in exports' },
      ]}
    >
      <Section id="parametric" title="How placement works">
        <p>
          A fin is not pinned to fixed coordinates. Its lateral position is an inset from the rail,
          and its base rides the bottom rocker surface — so when you change the outline or the
          profile, the fins move with the board, exactly as a shaper marks a blank relative to the
          rail and the tail.
        </p>
        <p>
          What is saved is the intent — the setup, the system, the specs — and the actual geometry
          is computed against the current shape whenever it is needed.
        </p>
      </Section>

      <Section id="setups" title="Setups">
        <p>
          The fins open on the usual setups, in the Fins step of the workspace, and in the classic
          editor in Fins under the Build tab. Choose one and every fin is placed for your board.
        </p>
        <Terms>
          {FIN_PRESETS.map((p) => (
            <Term key={p.id} name={p.label}>
              {p.note}
            </Term>
          ))}
        </Terms>
        <p>
          Places are measured from the tail to the back of the fin and go with the board&rsquo;s
          length. On a 6&prime;0&Prime; a thruster&rsquo;s side fins are 11 inches up and its centre
          fin 3&frac12;; on a 9&prime;0&Prime; they are 14&frac12; and 5. Side fins stand 1&frac14;
          inches in from the rail. On a swallow or a fish the centre fin sits forward by half the
          depth of the notch. The numbers are the middle of what shapers and fin makers give.
        </p>
        <p>
          Under <strong>Fine tune</strong>, choose a fin to change its place, size, angles and
          blade. The setup keeps its name whatever you change, and choosing it again puts the usual
          places back. The <Link to="/docs/editing#rails-step">hard edge of a rail</Link> ends at
          the front fins, so choose the rails again after moving them.
        </p>
      </Section>

      <Section id="systems" title="Systems">
        <p>
          The mounting system determines the box or plug geometry routed into the board, which is
          what appears in the exports.
        </p>
        <Terms>
          {Object.entries(FIN_SYSTEM_LABELS).map(([id, label]) => (
            <Term key={id} name={label}>
              {SYSTEM_NOTES[id] ?? 'Mounting system.'}
            </Term>
          ))}
        </Terms>
      </Section>

      <Section id="profiles" title="Profiles">
        <p>Blade outline templates, used to draw and size the fin itself.</p>
        <Terms>
          {Object.entries(FIN_PROFILE_LABELS).map(([id, label]) => (
            <Term key={id} name={label}>
              {PROFILE_NOTES[id] ?? 'Blade template.'}
            </Term>
          ))}
        </Terms>
      </Section>

      <Section id="exports" title="Fins in exports">
        <p>
          Fin positions and box footprints carry through to the STL, the DXF and the 1:1 PDF, so the
          routing positions come out with the rest of the board rather than being marked separately.
        </p>
      </Section>
    </DocsPage>
  );
}

const SYSTEM_NOTES: Record<string, string> = {
  'glass-on': 'Fins laminated directly to the board. No box, so nothing is routed.',
  'fcs-ii': 'A continuous routed slot per fin.',
  'fcs-x2': 'Two round plugs per fin, about 3″ centre to centre.',
  futures: 'One continuous box per fin, deeper on the sides than the centre.',
};

const PROFILE_NOTES: Record<string, string> = {
  thruster: 'Upright, moderate rake — the general-purpose modern template.',
  single: 'Larger, more raked centre-fin outline.',
  noserider: 'Deep, heavily raked longboard fin for holding a nose ride.',
  keel: 'Short, long-based swept fin for fish and twin setups.',
};
