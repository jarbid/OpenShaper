// SPDX-License-Identifier: GPL-3.0-or-later
/** The steps of a board, in the order a shaper works: the plan first, the outline and then its tail, and after it the profile. */
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Fish,
  PenTool,
  Triangle,
  Waves,
  Waypoints,
  type LucideIcon,
} from 'lucide-react';

export type StepId = 'outline' | 'rocker' | 'deck' | 'bottom' | 'rails' | 'tail' | 'fins';

export interface Step {
  readonly id: StepId;
  readonly label: string;
  readonly icon: LucideIcon;
  /** The key that chooses it. */
  readonly key: string;
}

export const STEPS: readonly Step[] = [
  { id: 'outline', label: 'Outline', icon: PenTool, key: '1' },
  { id: 'tail', label: 'Tail', icon: Fish, key: '2' },
  { id: 'rocker', label: 'Rocker and foil', icon: Waves, key: '3' },
  { id: 'deck', label: 'Deck', icon: ArrowUpToLine, key: '4' },
  { id: 'bottom', label: 'Bottom', icon: ArrowDownToLine, key: '5' },
  { id: 'rails', label: 'Rails', icon: Waypoints, key: '6' },
  { id: 'fins', label: 'Fins', icon: Triangle, key: '7' },
];
