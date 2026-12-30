import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import * as analytics from './analytics';
import { setConsent } from './consent';
import { resetNewsletter } from './newsletter';
import {
  IGNORED_DAYS,
  INITIAL_STATE,
  SNOOZE_DAYS,
  afterExport,
  answerSupportPrompt,
  getPromptKind,
  isSupportPromptVisible,
  noteExport,
  pickAsk,
  readState,
  resetSupportPrompt,
  shouldAsk,
} from './support-prompt';
import type { SupportPromptState } from './support-prompt';

/**
 * The support ask is only acceptable if it stays rare and never comes back
 * after a clear answer. These pin the rules in support-prompt.ts, because a
 * regression here reads to a shaper as nagging, not as a bug.
 */

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2027, 0, 1);

describe('when to ask (pure)', () => {
  it('never asks on a first export', () => {
    expect(afterExport(INITIAL_STATE, T0).ask).toBe(false);
  });

  it('asks on the second export', () => {
    const first = afterExport(INITIAL_STATE, T0).state;
    expect(afterExport(first, T0).ask).toBe(true);
  });

  it('holds the next ask off even if this one is ignored', () => {
    let s = afterExport(INITIAL_STATE, T0).state;
    s = afterExport(s, T0).state; // asked
    expect(afterExport(s, T0 + DAY).ask).toBe(false);
    expect(afterExport(s, T0 + IGNORED_DAYS * DAY).ask).toBe(true);
  });

  it('never asks someone who already supports', () => {
    expect(shouldAsk({ exports: 50, snoozedUntil: 0, supporter: true }, T0)).toBe(false);
  });
});

describe('the panel’s life cycle', () => {
  let track: MockInstance<typeof analytics.track>;

  beforeEach(() => {
    localStorage.clear();
    resetSupportPrompt();
    track = vi.spyOn(analytics, 'track').mockImplementation(() => {});
    setConsent('rejected');
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows from the second export and reports it', () => {
    noteExport(T0);
    expect(isSupportPromptVisible()).toBe(false);
    noteExport(T0);
    expect(isSupportPromptVisible()).toBe(true);
    expect(track).toHaveBeenCalledWith('support_prompt', { action: 'shown', exports: 2 });
  });

  it('"Not now" snoozes for about two months', () => {
    noteExport(T0);
    noteExport(T0);
    answerSupportPrompt('not_now', T0);
    expect(isSupportPromptVisible()).toBe(false);
    expect(readState().snoozedUntil).toBe(T0 + SNOOZE_DAYS * DAY);
    noteExport(T0 + 30 * DAY);
    expect(isSupportPromptVisible()).toBe(false);
    noteExport(T0 + SNOOZE_DAYS * DAY);
    expect(isSupportPromptVisible()).toBe(true);
  });

  it('"I already support" turns it off for good', () => {
    noteExport(T0);
    noteExport(T0);
    answerSupportPrompt('supporter', T0);
    for (let i = 1; i < 20; i++) noteExport(T0 + i * 100 * DAY);
    expect(isSupportPromptVisible()).toBe(false);
    expect(track).toHaveBeenLastCalledWith('support_prompt', { action: 'supporter', exports: 2 });
  });

  it('waits while the consent bar is still up, without using up the export', () => {
    setConsent(null);
    noteExport(T0);
    noteExport(T0);
    expect(isSupportPromptVisible()).toBe(false);
    expect(readState().exports).toBe(0);
  });

  it('survives storage that refuses to save, by never asking', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    for (let i = 0; i < 5; i++) noteExport(T0);
    expect(isSupportPromptVisible()).toBe(false);
  });
});

describe('sharing the slot with the email updates ask', () => {
  const both = { support: true, updates: true };
  const asked = (s: SupportPromptState, now: number) => afterExport(s, now, both);

  it('asks for support first, then updates, never both at once', () => {
    let r = asked(INITIAL_STATE, T0);
    expect(r.kind).toBeNull();
    r = asked(r.state, T0);
    expect(r.kind).toBe('support');
    r = asked(r.state, T0 + DAY);
    expect(r.kind, 'inside the shared gap').toBeNull();
    r = asked(r.state, T0 + IGNORED_DAYS * DAY);
    expect(r.kind).toBe('updates');
    r = asked(r.state, T0 + 2 * IGNORED_DAYS * DAY);
    expect(r.kind).toBe('support');
  });

  it('keeps a "Not now" to one ask from silencing the other', () => {
    const s: SupportPromptState = {
      ...INITIAL_STATE,
      exports: 5,
      snoozedUntil: T0 + SNOOZE_DAYS * DAY,
      lastAskAt: T0,
      lastKind: 'support',
    };
    expect(pickAsk(s, T0 + IGNORED_DAYS * DAY, both)).toBe('updates');
    expect(pickAsk(s, T0 + IGNORED_DAYS * DAY, { support: true, updates: false })).toBeNull();
  });

  it('asks for updates alone once someone already supports', () => {
    const s = { ...INITIAL_STATE, exports: 1, supporter: true };
    expect(asked(s, T0).kind).toBe('updates');
  });

  it('treats a support ask saved before this change as the last ask', () => {
    localStorage.setItem(
      'bs.supportPrompt',
      JSON.stringify({ exports: 3, snoozedUntil: T0 + IGNORED_DAYS * DAY, supporter: false }),
    );
    const s = readState();
    expect(s.lastAskAt).toBe(T0);
    expect(s.lastKind).toBe('support');
    expect(pickAsk(s, T0 + DAY, both)).toBeNull();
    expect(pickAsk(s, T0 + IGNORED_DAYS * DAY, both)).toBe('updates');
    localStorage.clear();
  });

  describe('in the app', () => {
    let track: MockInstance<typeof analytics.track>;

    beforeEach(() => {
      localStorage.clear();
      resetSupportPrompt();
      resetNewsletter(true);
      track = vi.spyOn(analytics, 'track').mockImplementation(() => {});
      setConsent('rejected');
    });
    afterEach(() => {
      resetNewsletter();
      vi.restoreAllMocks();
    });

    it('shows the updates ask, and its own "Not now" holds only it off', () => {
      localStorage.setItem(
        'bs.supportPrompt',
        JSON.stringify({ ...INITIAL_STATE, exports: 1, supporter: true }),
      );
      noteExport(T0);
      expect(isSupportPromptVisible()).toBe(true);
      expect(getPromptKind()).toBe('updates');
      expect(track).toHaveBeenCalledWith('newsletter', {
        action: 'shown',
        source: 'export_panel',
        exports: 2,
      });
      answerSupportPrompt('not_now', T0);
      expect(readState().updatesSnoozedUntil).toBe(T0 + SNOOZE_DAYS * DAY);
      expect(readState().supporter).toBe(true);
    });

    it('never asks for updates once this browser has signed up', () => {
      localStorage.setItem('bs.newsletter', JSON.stringify({ subscribed: true }));
      localStorage.setItem(
        'bs.supportPrompt',
        JSON.stringify({ ...INITIAL_STATE, exports: 5, supporter: true }),
      );
      for (let i = 0; i < 5; i++) noteExport(T0 + i * 100 * DAY);
      expect(isSupportPromptVisible()).toBe(false);
    });
  });
});
