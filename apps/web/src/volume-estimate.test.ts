import { parseBrd } from '@openshaper/io';
import { selectSpecs } from '@openshaper/store';
import { describe, expect, it } from 'vitest';
import { BOARD_TEMPLATES } from './templates';
import { BOARD_TYPES, estimateLitres } from './volume-estimate';

const CM_PER_IN = 2.54;

describe('volume calculator shape factors', () => {
  // The page publishes these as measured. If a template's geometry changes,
  // this fails, and the factor and its label on the page must be updated.
  it.each(BOARD_TYPES.filter((t) => t.template))(
    '$label factor matches the $template template',
    ({ template, factor }) => {
      const t = BOARD_TEMPLATES.find((b) => b.name === template)!;
      const parsed = parseBrd(t.brd) as unknown as { board?: Parameters<typeof selectSpecs>[0] };
      const board = parsed.board ?? (parsed as unknown as Parameters<typeof selectSpecs>[0]);
      const s = selectSpecs(board);
      const measured = s.volume / (s.length * s.maxWidth * s.maxThickness);
      expect(Math.abs(measured - factor)).toBeLessThan(0.005);
      // The estimate reproduces the template's real volume to within 1%.
      const litres = estimateLitres(s.length, s.maxWidth, s.maxThickness, factor);
      expect(Math.abs(litres - s.volumeLiters) / s.volumeLiters).toBeLessThan(0.01);
    },
  );

  it('reproduces the worked example on the page', () => {
    const shortboard = BOARD_TYPES.find((t) => t.key === 'shortboard')!;
    const litres = estimateLitres(
      74 * CM_PER_IN,
      19.5 * CM_PER_IN,
      2.5 * CM_PER_IN,
      shortboard.factor,
    );
    expect(litres.toFixed(1)).toBe('30.7');
  });
});
