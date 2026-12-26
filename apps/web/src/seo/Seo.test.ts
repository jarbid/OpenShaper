import { describe, expect, it } from 'vitest';
import { fullTitleFor, TITLE_BUDGET } from './Seo';

describe('fullTitleFor', () => {
  it('appends the site name when it fits', () => {
    expect(fullTitleFor('About')).toBe('About · OpenShaper');
  });

  it('leaves a title that already names the site alone', () => {
    expect(fullTitleFor('OpenShaper documentation')).toBe('OpenShaper documentation');
  });

  it('drops the suffix rather than push a long title past what Google shows', () => {
    const long = 'Surfboard Volume Calculator: Litres by Weight & Size';
    expect(fullTitleFor(long)).toBe(long);
    expect(fullTitleFor('Fins').length).toBeLessThanOrEqual(TITLE_BUDGET);
  });
});
