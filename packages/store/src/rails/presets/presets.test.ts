import type { RailsBoard } from '@openshaper/board2';
import { FIN_PRESETS } from '@openshaper/kernel';
import { describe, expect, it } from 'vitest';
import { sameData } from '../../same-data';
import { createRailsStore } from '../rails-store';
import { MADE_NAMES, TEMPLATE_NAMES, fixtureBoard } from '../test-support/fixtures';
import { tailWidthRange } from '../tail-shapes';
import {
  PRESETS,
  choiceOf,
  presetsOf,
  withPresets,
  type PresetChoices,
  type PresetFeature,
} from './index';
import { widthOf } from './preset';

const FEATURES = Object.keys(PRESETS) as PresetFeature[];
const BOARDS = [...TEMPLATE_NAMES, ...MADE_NAMES];

/** Every choice of every list, on every board of the tests. */
const everyChoice = (run: (doc: RailsBoard, feature: PresetFeature, id: string) => void) => {
  for (const name of BOARDS)
    for (const feature of FEATURES)
      for (const { id } of PRESETS[feature].choices) {
        try {
          run(fixtureBoard(name), feature, id);
        } catch (e) {
          throw new Error(`${name}, ${feature}: ${id}`, { cause: e });
        }
      }
};

const put = (doc: RailsBoard, feature: PresetFeature, id: string): RailsBoard =>
  presetsOf(feature).apply(doc, id as never);
const read = (doc: RailsBoard, feature: PresetFeature): string | null =>
  presetsOf(feature).read(doc);

describe('the pick lists', () => {
  it('name every choice once, with a sentence on what it is for', () => {
    for (const feature of FEATURES) {
      const { name, choices } = PRESETS[feature];
      expect(name).not.toBe('');
      expect(new Set(choices.map((c) => c.id)).size).toBe(choices.length);
      expect(new Set(choices.map((c) => c.label)).size).toBe(choices.length);
      for (const c of choices) expect(c.note).toMatch(/^[A-Z].*\.$/);
    }
  });

  it('read a board as the choice that was put on it, whatever the board was before', () => {
    let held = 0;
    everyChoice((doc, feature, id) => {
      // two of the made boards have an outline point 30 cm from the tail that holds it wider than a rounded pin
      const wide = id === 'rounded-pin' && tailWidthRange(doc, 'round').min > 0.53 * widthOf(doc);
      if (wide) held++;
      expect(read(put(doc, feature, id), feature)).toBe(wide ? 'round' : id);
    });
    expect(held).toBe(2);
  });

  it('change nothing the second time', () => {
    everyChoice((doc, feature, id) => {
      const once = put(doc, feature, id);
      expect(put(once, feature, id)).toBe(once);
    });
  });

  it('give the same tail, fins, rails, bottom and deck whichever choice the board had before', () => {
    for (const name of TEMPLATE_NAMES) {
      const doc = fixtureBoard(name);
      for (const feature of ['tail', 'fins', 'deck', 'rails', 'bottom'] as const) {
        const { choices } = PRESETS[feature];
        const last = put(doc, feature, choices.at(-1)!.id);
        for (const { id } of choices) {
          const by = put(put(doc, feature, id), feature, choices.at(-1)!.id);
          const part = { tail: 'outline', deck: 'stations', bottom: 'features' } as const;
          const key = feature in part ? part[feature as keyof typeof part] : (feature as 'rails');
          if (!sameData(by[key], last[key])) throw new Error(`${name}, ${feature}: ${id}`);
        }
      }
    }
  });

  it('name every starter board, so that no step opens on a board of no name but where its tail or deck was drawn', () => {
    const names = TEMPLATE_NAMES.map((name) => {
      const doc = fixtureBoard(name);
      return [name, ...FEATURES.map((f) => `${f}: ${read(doc, f)}`)].join(', ');
    });
    expect(names).toMatchInlineSnapshot(`
      [
        "fish-shortboard, tail: fish, fins: none, noseRocker: high, tailRocker: high, deck: domed, rails: 50-50-soft, bottom: flat",
        "funboard, tail: round, fins: none, noseRocker: high, tailRocker: high, deck: medium, rails: 50-50-soft, bottom: flat",
        "longboard, tail: null, fins: none, noseRocker: high, tailRocker: medium, deck: domed, rails: 50-50-soft, bottom: flat",
        "shortboard, tail: null, fins: none, noseRocker: high, tailRocker: high, deck: domed, rails: 50-50-soft, bottom: flat",
        "swallow-shortboard, tail: swallow, fins: none, noseRocker: high, tailRocker: high, deck: domed, rails: 50-50-soft, bottom: flat",
      ]
    `);
  });
});

describe('a choice of every list at once, as a new board has', () => {
  const choices: PresetChoices = {
    tail: 'swallow',
    fins: 'quad',
    noseRocker: 'low',
    tailRocker: 'high',
    deck: 'flat',
    rails: 'down-hard',
    bottom: 'single-double',
  };

  it('is what every list then reads, on every board, and changes nothing the second time', () => {
    for (const name of BOARDS) {
      const made = withPresets(fixtureBoard(name), choices);
      for (const feature of FEATURES) expect(read(made, feature), name).toBe(choices[feature]);
      expect(withPresets(made, choices), name).toBe(made);
    }
  });

  it('puts the fins on before the rails, whose hard edge ends at the front fins', () => {
    const doc = fixtureBoard('shortboard');
    const made = withPresets(doc, choices);
    expect(made.rails).toEqual(
      put(put(put(doc, 'tail', 'swallow'), 'fins', 'quad'), 'rails', 'down-hard').rails,
    );
    expect(made.rails).not.toEqual(withPresets(doc, { ...choices, fins: 'single' }).rails);
  });
});

describe('choosing one in the store', () => {
  it('is one undo step, named after the list and the choice', () => {
    const doc = fixtureBoard('shortboard');
    const store = createRailsStore();
    store.getState().loadDoc(doc);
    const s = () => store.getState();
    const steps = [
      ['tail', 'swallow', 'Tail: Swallow'],
      ['fins', 'quad', 'Fins: Quad'],
      ['noseRocker', 'high', 'Nose rocker: High'],
      ['tailRocker', 'low', 'Tail rocker: Low'],
      ['deck', 'domed', 'Deck: Domed'],
      ['rails', '60-40-hard', 'Rails: 60/40, hard tail'],
      ['bottom', 'single-double', 'Bottom: Single to double'],
    ] as const;
    for (const [feature, id, label] of steps) {
      const before = s().doc;
      const depth = s().past.length;
      s().choosePreset(feature, id as never);
      expect(s().past.length).toBe(depth + 1);
      expect(s().past.at(-1)!.label).toBe(label);
      expect(read(s().doc!, feature)).toBe(id);
      // choosing it again changes nothing, and is no step
      s().choosePreset(feature, id as never);
      expect(s().past.length).toBe(depth + 1);
      s().undo();
      expect(s().doc).toBe(before);
      s().redo();
    }
    expect(s().past.length).toBe(steps.length);
  });

  it('leaves everything but its own feature alone', () => {
    const own: Record<PresetFeature, readonly (keyof RailsBoard)[]> = {
      // the ends of the bottom contours and the corners go with the tail's outline
      tail: ['outline', 'corners', 'features', 'stations', 'rocker', 'deck', 'rails'],
      fins: ['fins'],
      noseRocker: ['rocker', 'deck'],
      tailRocker: ['rocker', 'deck'],
      deck: ['stations'],
      rails: ['rails'],
      bottom: ['features'],
    };
    everyChoice((doc, feature, id) => {
      const next = put(doc, feature, id);
      for (const key of Object.keys(next) as (keyof RailsBoard)[])
        if (!own[feature].includes(key)) expect(next[key]).toBe(doc[key]);
    });
  });
});

it('lists the fins once: the same choices whichever engine a board is for', () => {
  expect(PRESETS.fins.choices).toBe(FIN_PRESETS);
  expect(choiceOf(PRESETS.fins, 'keel-twin').label).toBe('Keel twin');
});
