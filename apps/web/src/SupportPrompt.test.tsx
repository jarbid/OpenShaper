import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as analytics from './analytics';
import { SupportBar } from './components/SupportBar';
import { setConsent } from './consent';
import { AUTO_HIDE_MS, ENTER_DELAY_MS, SUBSCRIBED_HIDE_MS, SupportPrompt } from './SupportPrompt';
import { resetNewsletter } from './newsletter';
import { INITIAL_STATE, noteExport, readState, resetSupportPrompt } from './support-prompt';
import { formatMoney, parseSupportStats, resetSupportStatsCache } from './support-stats';

const panel = () => screen.queryByRole('complementary', { name: 'Support OpenShaper' });

describe('the post-export support panel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    resetSupportPrompt();
    setConsent('accepted');
    vi.spyOn(analytics, 'track').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function twoExports() {
    act(() => {
      noteExport();
      noteExport();
    });
  }

  it('slides in after the second export, without taking focus', () => {
    render(<SupportPrompt />);
    act(() => noteExport());
    expect(panel()).toBeNull();
    const before = document.activeElement;
    twoExports();
    expect(panel()).not.toBeNull();
    act(() => vi.advanceTimersByTime(ENTER_DELAY_MS));
    expect(panel()?.textContent).toContain('free and ad-free');
    expect(document.activeElement).toBe(before);
  });

  it('links to the donation page in a new tab, and snoozes once clicked', () => {
    render(<SupportPrompt />);
    twoExports();
    const link = screen.getByRole('link', { name: /buy me a coffee/i });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    fireEvent.click(link);
    expect(panel()).toBeNull();
    expect(readState().snoozedUntil).toBeGreaterThan(Date.now());
  });

  it('"Not now" and "I already support" both close it', () => {
    render(<SupportPrompt />);
    twoExports();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(panel()).toBeNull();
    expect(readState().supporter).toBe(false);

    localStorage.clear();
    setConsent('accepted');
    twoExports();
    fireEvent.click(screen.getByRole('button', { name: 'I already support' }));
    expect(panel()).toBeNull();
    expect(readState().supporter).toBe(true);
  });

  it('leaves by itself if nobody touches it, but not while it is being read', () => {
    render(<SupportPrompt />);
    twoExports();
    act(() => vi.advanceTimersByTime(ENTER_DELAY_MS));
    fireEvent.pointerEnter(panel()!);
    act(() => vi.advanceTimersByTime(AUTO_HIDE_MS * 2));
    expect(panel(), 'held open under the pointer').not.toBeNull();
    fireEvent.pointerLeave(panel()!);
    act(() => vi.advanceTimersByTime(AUTO_HIDE_MS));
    expect(panel()).toBeNull();
  });
});

describe('the post-export updates ask', () => {
  const updates = () => screen.queryByRole('complementary', { name: 'Get OpenShaper updates' });

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    resetSupportPrompt();
    resetNewsletter(true);
    setConsent('accepted');
    vi.spyOn(analytics, 'track').mockImplementation(() => {});
    // Someone who already supports gets the updates ask instead.
    localStorage.setItem(
      'bs.supportPrompt',
      JSON.stringify({ ...INITIAL_STATE, exports: 1, supporter: true }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetNewsletter();
  });

  it('offers an email field, and says how often and how to leave', () => {
    render(<SupportPrompt />);
    act(() => noteExport());
    expect(updates()).not.toBeNull();
    expect(screen.getByLabelText('Email address')).toBeTruthy();
    expect(updates()?.textContent).toMatch(/once a month/i);
    expect(updates()?.textContent).toMatch(/unsubscribe/i);
  });

  it('signs up, says to check the inbox, then leaves by itself', async () => {
    // A plain object, not a Response: reading a real body can wait on timers,
    // which are fake here.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) })),
    );
    render(<SupportPrompt />);
    act(() => noteExport());
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'shaper@example.com' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Get updates' }));
      for (let i = 0; i < 10; i++) await Promise.resolve();
    });
    expect(screen.getByRole('status').textContent).toMatch(/check your inbox/i);
    act(() => vi.advanceTimersByTime(SUBSCRIBED_HIDE_MS));
    expect(updates()).toBeNull();
  });

  it('"Not now" closes it', () => {
    render(<SupportPrompt />);
    act(() => noteExport());
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(updates()).toBeNull();
    expect(readState().updatesSnoozedUntil).toBeGreaterThan(Date.now());
  });
});

describe('?support=preview', () => {
  beforeEach(() => {
    localStorage.clear();
    resetSupportPrompt();
    resetSupportStatsCache();
    window.history.replaceState({}, '', '/app?support=preview');
  });
  afterEach(() => {
    window.history.replaceState({}, '', '/');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the panel and a sample bar at once, and stores and sends nothing', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const track = vi.spyOn(analytics, 'track').mockImplementation(() => {});
    render(<SupportPrompt />);
    expect(panel()).not.toBeNull();
    expect(await screen.findByRole('progressbar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I already support' }));
    expect(panel()).toBeNull();
    expect(readState().supporter).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });
});

describe('the monthly support bar', () => {
  beforeEach(() => {
    resetSupportStatsCache();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows this month against the goal', async () => {
    const stats = { month: '2027-01', total: 30, supporters: 4, currency: 'USD' };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(stats)),
    );
    render(<SupportBar goal={60} covers="hosting" />);
    const bar = await screen.findByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    expect(screen.getByText(/4 supporters/)).toBeTruthy();
    expect(screen.getByText(/of .*60 monthly costs/)).toBeTruthy();
    expect(screen.getByText(/a month to cover hosting\.$/)).toBeTruthy();
  });

  it('shows amounts with a plain sign, not the currency code', () => {
    expect(formatMoney(50, 'AUD')).toBe('$50');
    expect(formatMoney(50, 'AUD')).not.toContain('A$');
  });

  it('hides itself when the endpoint is not there', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', fetch);
    const { container } = render(<SupportBar goal={60} />);
    await act(async () => {});
    expect(fetch).toHaveBeenCalledOnce();
    expect(container.innerHTML).toBe('');
  });

  it('never asks the network with no goal set', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { container } = render(<SupportBar goal={0} />);
    expect(fetch).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe('');
  });

  it('rejects a malformed answer rather than drawing nonsense', () => {
    const good = { month: '2027-01', total: 1, supporters: 1, currency: 'USD' };
    expect(parseSupportStats(good)).toEqual(good);
    expect(parseSupportStats({ ...good, total: -1 })).toBe(null);
    expect(parseSupportStats({ ...good, month: 'Jan' })).toBe(null);
    expect(parseSupportStats({ ...good, currency: 'dollars' })).toBe(null);
    expect(parseSupportStats('<html>')).toBe(null);
  });
});
