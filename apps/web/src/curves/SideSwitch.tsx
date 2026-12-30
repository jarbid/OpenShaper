// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The switch "Both sides the same" of the outline's and the rails' steps. Off, one side is in hand or both, and one side's
 * part can be given to the other. Turned on again, it asks which side to keep.
 */
import type { Side } from '@openshaper/board2/core';
import type { CurvesStore, SidedPart } from '@openshaper/store/curves';
import { Button } from '@openshaper/ui';
import { useState } from 'react';
import { useStore } from 'zustand';
import { differs } from './engine';
import { shownSide } from './half';

/** The switch is shown once the cross-section, the rail's drawings and the paper go by each side of its own. */
export const SIDES_ON_SCREEN: boolean = false;

const SIDES = [
  ['left', 'Left'],
  ['both', 'Both'],
  ['right', 'Right'],
] as const;
const WORDS: Readonly<Record<SidedPart, string>> = { outline: 'outline', rail: 'rails' };
const across = (side: Side): Side => (side === 'left' ? 'right' : 'left');

export function SideSwitch({ store, part }: { store: CurvesStore; part: SidedPart }) {
  const board = useStore(store, (s) => s.board);
  const side = useStore(store, (s) => s.side);
  const [asking, setAsking] = useState(false);
  const { setSide, copySide, makeSame } = store.getState();
  const same = side === 'both' && !differs(board);
  // both together have no meaning where the two already differ in this part
  const apart =
    part === 'outline'
      ? board.right?.outline !== undefined
      : board.right?.rail !== undefined || board.edges.some((e) => e.side);
  const toggle = (): void => {
    if (same) return setSide('left');
    if (differs(board)) return setAsking(!asking);
    setSide('both');
  };
  const keep = (from: Side): void => {
    makeSame(from);
    setSide('both');
    setAsking(false);
  };
  const from = shownSide(side);
  if (!SIDES_ON_SCREEN) return null;
  return (
    <section aria-label="Sides" className="flex flex-col items-start gap-1.5">
      <label className="flex items-center gap-2 text-sm pointer-coarse:min-h-11">
        <input
          type="checkbox"
          checked={same}
          onChange={toggle}
          className="accent-[var(--primary)]"
        />
        Both sides the same
      </label>
      {!same && (
        <>
          <div role="group" aria-label="Side in hand" className="flex gap-1.5">
            {SIDES.map(([id, label]) => (
              <Button
                key={id}
                size="sm"
                variant={side === id ? 'default' : 'secondary'}
                aria-pressed={side === id}
                disabled={id === 'both' && apart}
                onClick={() => setSide(id)}
              >
                {label}
              </Button>
            ))}
          </div>
          {differs(board) && (
            <Button size="sm" variant="secondary" onClick={() => copySide(part, from)}>
              Copy the {from} {WORDS[part]} to the {across(from)}
            </Button>
          )}
        </>
      )}
      {asking && !same && (
        <div role="group" aria-label="Which side to keep" className="flex gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => keep('left')}>
            Keep the left
          </Button>
          <Button size="sm" variant="secondary" onClick={() => keep('right')}>
            Keep the right
          </Button>
        </div>
      )}
    </section>
  );
}
