// SPDX-License-Identifier: GPL-3.0-or-later
import { beforeEach, describe, expect, it } from 'vitest';
import { keepAnswers, NO_ANSWERS, readAnswers, reportText, type Answers } from './tester-report';

const answers: Answers = {
  marks: { start: 'worked', outline: 'failed' },
  notes: { outline: 'The point jumped.\nTwice.', miss: ' Templates. ' },
  board: true,
};

const facts = {
  version: 'abc1234',
  date: '2030-01-02',
  browser: 'A browser',
  screen: '800 × 600',
  graphics: 'A card',
  lastDrag: '20 ms, slowest 30 ms',
  units: 'mm',
  link: 'https://example.test/app#curves=v1.x',
};

describe('the tester’s report', () => {
  beforeEach(() => localStorage.clear());

  it('says the facts, every task with its mark and note, the questions and the board', () => {
    const lines = reportText(answers, facts).split('\n');
    expect(lines).toEqual(
      expect.arrayContaining([
        'Version: abc1234',
        'Graphics: A card',
        'Last drag: 20 ms, slowest 30 ms',
        '2. [DID NOT WORK] Change the outline: drag a point, and pick another tail.',
        '   The point jumped.',
        '   Twice.',
        '3. [Not tried] Change the rocker, and the thickness along the board.',
        '   Templates.',
        `The board: ${facts.link}`,
      ]),
    );
    expect(lines.filter((l) => /^\d+\. \[/.test(l))).toHaveLength(10);
    expect(reportText(answers, { ...facts, link: null })).not.toContain('The board:');
  });

  it('keeps what was said, and reads nothing odd back', () => {
    expect(readAnswers()).toEqual(NO_ANSWERS);
    keepAnswers(answers);
    expect(readAnswers()).toEqual(answers);
    localStorage.setItem('bs.curves.tryit', '{"marks":{"start":"yes"},"notes":{"a":1}}');
    expect(readAnswers()).toEqual(NO_ANSWERS);
  });
});
