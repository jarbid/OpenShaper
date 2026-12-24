// SPDX-License-Identifier: GPL-3.0-or-later
/** The usual decks by name, the same for every store that edits a board. What each is made of is the store's own. */
export type DeckPresetId = 'flat' | 'medium' | 'domed';

export interface DeckChoice {
  readonly id: DeckPresetId;
  /** Its name, as a button and an undo step write it. */
  readonly label: string;
  /** What it is and who it is for, in a sentence or two of a shaper's words. */
  readonly note: string;
}

export const DECK_CHOICES: readonly DeckChoice[] = [
  {
    id: 'flat',
    label: 'Flat',
    note: 'Thick out to the rails: more volume and more stable. Usual on longboards and mid-lengths.',
  },
  {
    id: 'medium',
    label: 'Medium',
    note: 'Falls gently to the rails. The usual shortboard deck.',
  },
  {
    id: 'domed',
    label: 'Domed',
    note: 'High in the middle with thin rails, so the board tips onto its rail easily.',
  },
];
