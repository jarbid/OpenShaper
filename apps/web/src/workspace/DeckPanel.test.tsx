// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The deck panel against the real rails store: the usual decks to pick from, and under Fine tune the crown dial (typed,
 * dragged, stepped by a key), why the dial is off, the scope and Edit curve. Each edit is the store action with the
 * arguments it should have, one undo step with its label; choosing a deck replaces a drawn one with no question, and undo
 * brings it back.
 */
import type { RailsBoard } from '@openshaper/board2';
import {
  PRESETS,
  bandAt,
  bandEdge,
  deckCrownRangeAt,
  domeFall,
  deckShapeAt,
  stationSplines,
} from '@openshaper/store/rails';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lengthUnitByKey } from '../format';
import { activeStore, boardStore, railsStore } from '../store';
import { drawDecksAsSlabs, key, sampleRailsBoard, showRails } from '../test/rails-board';
import { getDeckEditCurve, getDeckScope, getDeckStatus, resetDeckChoice } from './deck-choice';
import { DeckPanel } from './DeckPanel';

const CM = lengthUnitByKey('cm');
const MM = lengthUnitByKey('mm');
const KEYS = [key(20, 0.5), key(100, 0.5), key(170, 0.4)];

const doc = () => railsStore.getState().doc as RailsBoard;
const past = () => railsStore.getState().past;
const labels = () => past().map((p) => p.label);
/** A station with width and thickness, from the middle of the board. */
const STATION = 2;
const SLICE = STATION + 1;

const panel = () => screen.getByRole('region', { name: 'Deck panel' });
const field = () =>
  within(panel()).getByRole('textbox', { name: 'Crown number' }) as HTMLInputElement;
const slider = () => within(panel()).getByRole('slider', { name: 'Crown' }) as HTMLInputElement;
const deckButton = (id: 'flat' | 'medium' | 'domed') =>
  within(panel()).getByTestId(`preset-deck-${id}`);
const what = () => screen.getByTestId('step-what').textContent;
const reading = (index = STATION) => deckShapeAt(doc(), index)!;
const typeCrown = (value: string) => {
  fireEvent.change(field(), { target: { value } });
  fireEvent.keyDown(field(), { key: 'Enter' });
};
/** The panel with its exact numbers showing, as whoever works with them has it. */
function renderOpen(units = CM, slice = SLICE) {
  const result = render(<DeckPanel fluid units={units} slice={slice} />);
  fireEvent.click(within(panel()).getByRole('button', { name: 'Fine tune' }));
  return result;
}

beforeEach(async () => {
  localStorage.clear();
  resetDeckChoice();
  await showRails({ plus: KEYS });
});
afterEach(() => {
  resetDeckChoice();
  activeStore.use(boardStore);
});

describe('what it shows', () => {
  it('opens on the usual decks and the thickness, and no number of the curve', () => {
    render(<DeckPanel fluid units={CM} slice={SLICE} />);
    const buttons = within(within(panel()).getByRole('group', { name: 'Deck' })).getAllByRole(
      'button',
    );
    expect(buttons.map((b) => b.textContent)).toEqual(PRESETS.deck.choices.map((c) => c.label));
    expect(within(panel()).getAllByRole('slider')).toEqual([
      within(panel()).getByRole('slider', { name: 'Thickness' }),
    ]);
  });

  it('has the chosen station under Fine tune, and the deck alone at an end slice, which is no station', () => {
    const { rerender } = renderOpen();
    expect(screen.getByTestId('deck-station').textContent).toMatch(/^Station 3 of \d+$/);
    rerender(<DeckPanel fluid units={CM} slice={0} />);
    expect(within(panel()).queryByRole('button', { name: 'Fine tune' })).toBeNull();
    expect(deckButton('medium')).toBeTruthy();
  });

  it('reads a drawn deck that is close to a dome as one of the three, with the dial on at the crown it has', async () => {
    await showRails((await sampleRailsBoard()).rails);
    renderOpen();
    expect(what()).toBe('Domed');
    expect(slider().disabled).toBe(false);
    expect(Number.parseFloat(field().value)).toBeCloseTo(reading().crown, 2);
  });

  it('reads a drawn deck as its own: none is chosen, the dial is off and says why', () => {
    drawDecksAsSlabs();
    renderOpen();
    expect(what()).toBe('Your own');
    for (const id of ['flat', 'medium', 'domed'] as const)
      expect(deckButton(id).getAttribute('aria-pressed')).toBe('false');
    expect(panel().textContent).toContain('A deck of your own');
    expect(slider().disabled).toBe(true);
    expect(panel().textContent).toContain('This curve is drawn by hand');
    // it still reads the crown it has, but not as a field to type in
    expect(within(panel()).queryByRole('textbox', { name: 'Crown number' })).toBeNull();
    expect(panel().textContent).toMatch(/\d\.\d\d cm/);
  });

  it('says where the crown is measured', () => {
    renderOpen();
    expect(panel().textContent).toMatch(
      /from the stringer to where the rail starts to roll over it, \d+\.\d\d cm out/,
    );
  });

  it('fills the width it is given for a sheet', () => {
    render(<DeckPanel units={CM} slice={SLICE} fluid />);
    expect(panel().className).toContain('w-full');
  });
});

describe('choosing a deck', () => {
  it('replaces the drawn curves of the whole board, one step, and says so; undo brings them back exactly', () => {
    drawDecksAsSlabs();
    render(<DeckPanel fluid units={CM} slice={SLICE} />);
    const was = doc();
    fireEvent.click(deckButton('domed'));
    expect(labels()).toEqual(['Deck: Domed']);
    expect(what()).toBe('Domed');
    // the same share of its own thickness at every station, the thin ones at the ends too
    const entries = stationSplines(doc(), 'plus');
    const share = reading().wallFall! / entries[STATION]!.T;
    entries.forEach(({ T }, i) => {
      const r = deckShapeAt(doc(), i);
      if (r === null) return;
      expect(r.shape).toBe('domed');
      expect(r.wallFall! / T).toBeCloseTo(share, 9);
    });
    expect(screen.getByRole('status').textContent).toBe(
      'Replaced your own with Domed. Undo brings it back.',
    );
    act(() => railsStore.getState().undo());
    expect(doc()).toBe(was);
    expect(what()).toBe('Your own');
  });

  it('gives a flatter deck less crown than a domed one, at the same station', () => {
    render(<DeckPanel fluid units={CM} slice={SLICE} />);
    const crowns = (['flat', 'medium', 'domed'] as const).map((id) => {
      fireEvent.click(deckButton(id));
      return reading().crown;
    });
    expect(crowns[0]!).toBeLessThan(crowns[1]!);
    expect(crowns[1]!).toBeLessThan(crowns[2]!);
  });

  it('does not record a step for the deck it already is', () => {
    render(<DeckPanel fluid units={CM} slice={SLICE} />);
    fireEvent.click(deckButton('flat'));
    fireEvent.click(deckButton('flat'));
    expect(labels()).toEqual(['Deck: Flat']);
  });
});

describe('the crown dial', () => {
  beforeEach(() => {
    railsStore
      .getState()
      .setDeckShape({ shape: 'domed', crown: 1.5 }, { station: STATION, all: true });
  });

  it('types a crown in the display unit: this station’s number, one step named Deck crown', () => {
    renderOpen();
    typeCrown('1.8');
    expect(reading().crown).toBeCloseTo(1.8, 9);
    expect(labels()).toEqual(['Deck crown', 'Deck crown']);
    expect(field().value).toBe('1.80');
  });

  it('takes millimetres when the display unit is millimetres', () => {
    renderOpen(MM);
    typeCrown('18');
    expect(reading().crown).toBeCloseTo(1.8, 9);
  });

  it('gives every other station the same share of its thickness at the wall when it reaches all stations', () => {
    renderOpen();
    typeCrown('1.8');
    const entries = stationSplines(doc(), 'plus');
    const share = reading().wallFall! / entries[STATION]!.T;
    [1, 3].forEach((i) => {
      const range = deckCrownRangeAt(doc(), i);
      if (!range) return;
      const e = entries[i]!;
      const wanted = domeFall(
        share * e.T,
        e.w,
        bandEdge(e.w, bandAt(doc(), 'plus', doc().stations[i]!.x)),
      );
      expect(reading(i).crown).toBeCloseTo(Math.min(range.max, Math.max(range.min, wanted)), 9);
    });
  });

  it('changes only this station when the scope is this station', () => {
    renderOpen();
    fireEvent.click(within(panel()).getByRole('radio', { name: 'This station' }));
    expect(getDeckScope()).toBe('station');
    const before = doc();
    typeCrown('2');
    expect(reading().crown).toBeCloseTo(2, 9);
    expect(doc().stations[1]).toBe(before.stations[1]);
    expect(doc().stations[3]).toBe(before.stations[3]);
  });

  it('holds a crown the station cannot hold at the most it can, and says so', () => {
    renderOpen();
    typeCrown('999');
    const range = deckCrownRangeAt(doc(), STATION)!;
    expect(reading().crown).toBeCloseTo(range.max, 9);
    expect(getDeckStatus()).toMatch(/^Held at the most this station can hold, \d+\.\d\d cm\./);
    // and the field shows what it is now
    expect(Number(field().value)).toBeCloseTo(range.max, 2);
  });

  it('puts the number back for text that is not one', () => {
    renderOpen();
    const was = doc();
    typeCrown('abc');
    expect(doc()).toBe(was);
    expect(field().value).toBe('1.50');
  });

  it('steps by a millimetre with the arrow keys, ten with Shift, a held key one undo step', () => {
    renderOpen();
    const steps = past().length;
    fireEvent.keyDown(field(), { key: 'ArrowUp' });
    fireEvent.keyDown(field(), { key: 'ArrowUp' });
    expect(reading().crown).toBeCloseTo(1.7, 9);
    fireEvent.keyDown(field(), { key: 'ArrowDown', shiftKey: true });
    expect(reading().crown).toBeCloseTo(0.7, 9);
    fireEvent.keyUp(field(), { key: 'ArrowDown' });
    expect(past().length).toBe(steps + 1);
  });

  it('moves with the slider, one step for a drag, from a level deck to the most the station has', () => {
    renderOpen();
    const steps = past().length;
    const range = deckCrownRangeAt(doc(), STATION)!;
    fireEvent.pointerDown(slider());
    fireEvent.change(slider(), { target: { value: '100' } });
    fireEvent.change(slider(), { target: { value: '200' } });
    fireEvent.pointerUp(slider());
    expect(reading().crown).toBeCloseTo(range.max, 9);
    expect(past().length).toBe(steps + 1);
    fireEvent.change(slider(), { target: { value: '0' } });
    expect(reading().shape).toBe('flat');
    expect(reading().crown).toBe(0);
  });

  it('is on for a level deck, at 0, and lifts it from there', () => {
    railsStore.getState().setDeckShape({ shape: 'flat' }, { station: STATION, all: true });
    renderOpen();
    expect(slider().disabled).toBe(false);
    expect(field().value).toBe('0.00');
    typeCrown('1');
    expect(reading().shape).toBe('domed');
    expect(reading().crown).toBeCloseTo(1, 9);
  });

  it('leaves the keys of its slider to the slider, and the editor’s key handler none of them', () => {
    renderOpen();
    const seen: string[] = [];
    const on = (e: KeyboardEvent) => seen.push(e.key);
    window.addEventListener('keydown', on);
    fireEvent.keyDown(slider(), { key: 'ArrowRight' });
    fireEvent.keyUp(slider(), { key: 'ArrowRight' });
    window.removeEventListener('keydown', on);
    expect(seen).toEqual([]);
  });

  it('is undone to the exact board it was made from', () => {
    renderOpen();
    const was = doc();
    typeCrown('2');
    act(() => railsStore.getState().undo());
    expect(doc()).toBe(was);
  });
});

describe('how far the crown reaches, and Edit curve', () => {
  it('starts on every station', () => {
    render(<DeckPanel fluid units={CM} slice={SLICE} />);
    expect(within(panel()).queryByRole('radio', { name: 'All stations' })).toBeNull();
    fireEvent.click(within(panel()).getByRole('button', { name: 'Fine tune' }));
    expect(
      (within(panel()).getByRole('radio', { name: 'All stations' }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(panel().textContent).toContain('the same share of its own thickness');
  });

  it('shows the curve’s own points with Edit curve, and a drawn curve has them always', () => {
    railsStore.getState().setDeckShape({ shape: 'domed' }, { station: STATION, all: true });
    renderOpen();
    const button = within(panel()).getByRole('button', { name: 'Edit curve' }) as HTMLButtonElement;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);
    expect(getDeckEditCurve()).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(getDeckEditCurve()).toBe(false);
  });

  it('has Edit curve pressed and off while the curve is drawn, with the reason', () => {
    drawDecksAsSlabs();
    renderOpen();
    const button = within(panel()).getByRole('button', { name: 'Edit curve' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.title).toContain('always shown with its points');
  });
});

describe('a deck that is edited as a curve', () => {
  it('is the shaper’s own after a point is moved, and the panel says so', () => {
    act(() => railsStore.getState().choosePreset('deck', 'medium'));
    renderOpen();
    expect(what()).toBe('Medium');
    const knots = railsStore.getState().board!.stationCurves[STATION]!.deck.knots;
    const end = knots[knots.length - 1]!.end;
    act(() =>
      railsStore
        .getState()
        .moveControlPoint({ kind: 'stationDeck', index: STATION }, knots.length - 1, {
          x: end.x,
          y: end.y - 2,
        }),
    );
    expect(what()).toBe('Your own');
    expect(slider().disabled).toBe(true);
  });
});

describe('a station with no deck to shape', () => {
  it('says so under Fine tune, with no dial for it', () => {
    const base = railsStore.getState().doc as RailsBoard;
    // a station on the very tip of the tail: the board has no width there
    const tip = {
      ...base,
      stations: base.stations.map((s, i) => (i === 0 ? { ...s, x: 0 } : s)),
    } as RailsBoard;
    act(() => railsStore.getState().loadDoc(tip));
    expect(stationSplines(tip, 'plus')[0]!.w).toBe(0);
    renderOpen(CM, 1);
    expect(panel().textContent).toContain('no deck to shape here');
    expect(within(panel()).getAllByRole('slider')).toEqual([
      within(panel()).getByRole('slider', { name: 'Thickness' }),
    ]);
  });
});
