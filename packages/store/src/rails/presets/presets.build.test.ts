/** Every choice of every list that shapes the board, built by the engine on every starter board. */
import { describe, expect, it } from 'vitest';
import { closedVerdict } from '../test-support/closed';
import { TEMPLATE_NAMES, fixtureBoard } from '../test-support/fixtures';
import { PRESETS, presetsOf, type PresetFeature } from './index';

const SHAPING = (Object.keys(PRESETS) as PresetFeature[]).filter((f) => f !== 'fins');

describe.each(TEMPLATE_NAMES)('on the %s', (name) => {
  it.each(SHAPING)('every choice of the %s list builds, closed', (feature) => {
    const doc = fixtureBoard(name);
    for (const { id } of PRESETS[feature].choices) {
      const verdict = closedVerdict(presetsOf(feature).apply(doc, id as never), true);
      expect(`${id}: ${verdict.why}`).toBe(`${id}: `);
    }
  });
});
