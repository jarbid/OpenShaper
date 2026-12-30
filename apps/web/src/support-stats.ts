/**
 * This month's support total, read from the site's own Worker (worker/support.ts),
 * which totals Buy Me a Coffee's webhooks. Public, aggregate numbers only: a sum,
 * a count and a currency. Nothing about who gave.
 *
 * Every failure — no endpoint yet, a dev server, the desktop app, a timeout, a
 * malformed answer, no goal configured — comes back as `null`, and the bar hides.
 * The bar is a nice-to-have beside the ask; it must never be the thing that breaks.
 */
import { useEffect, useState } from 'react';
import { SUPPORT_MONTHLY_GOAL, SUPPORT_STATS_PATH } from './support';
import { isSupportPreview } from './support-preview';

export interface SupportStats {
  /** `YYYY-MM`, UTC. */
  month: string;
  /** One-off gifts this month plus active monthly support. */
  total: number;
  /** People behind `total`. */
  supporters: number;
  /** ISO 4217, as Buy Me a Coffee reports it. */
  currency: string;
}

const TIMEOUT_MS = 4000;

export function parseSupportStats(raw: unknown): SupportStats | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  if (typeof r.month !== 'string' || !/^\d{4}-\d{2}$/.test(r.month)) return null;
  if (!finite(r.total) || !finite(r.supporters)) return null;
  if (typeof r.currency !== 'string' || !/^[A-Z]{3}$/.test(r.currency)) return null;
  return {
    month: r.month,
    total: r.total,
    supporters: Math.floor(r.supporters),
    currency: r.currency,
  };
}

export async function fetchSupportStats(path = SUPPORT_STATS_PATH): Promise<SupportStats | null> {
  if (typeof fetch !== 'function') return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    });
    if (!res.ok) return null;
    return parseSupportStats(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** One request per page load, shared by every bar on the page. */
let pending: Promise<SupportStats | null> | null = null;

/** Test seam. */
export function resetSupportStatsCache(): void {
  pending = null;
}

/** This month's stats, or null while loading, on any failure, or with no goal set. */
export function useSupportStats(goal = SUPPORT_MONTHLY_GOAL): SupportStats | null {
  const [stats, setStats] = useState<SupportStats | null>(null);
  useEffect(() => {
    if (!(goal > 0)) return;
    let live = true;
    pending ??= isSupportPreview() ? Promise.resolve(previewStats(goal)) : fetchSupportStats();
    void pending.then((s) => {
      if (live) setStats(s);
    });
    return () => {
      live = false;
    };
  }, [goal]);
  return goal > 0 ? stats : null;
}

/** Made-up numbers for `?support=preview`: a bar a little over half full. */
function previewStats(goal: number): SupportStats {
  const month = new Date().toISOString().slice(0, 7);
  return { month, total: Math.round(goal * 0.6), supporters: 3, currency: 'AUD' };
}

/** "$42" in the page's locale, whole units. Falls back to "42 AUD". */
export function formatMoney(amount: number, currency: string): string {
  // A plain sign ("$50"), not one that names the currency ("A$50").
  for (const currencyDisplay of ['narrowSymbol', 'symbol'] as const) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
        currencyDisplay,
        maximumFractionDigits: 0,
      }).format(amount);
    } catch {
      // Older browsers lack narrowSymbol; try the next display.
    }
  }
  return `${Math.round(amount)} ${currency}`;
}
