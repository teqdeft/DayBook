// The period of My tasks' Completed part (CONTRACT 29, Tabs, counts and the period): how far back
// done tasks are listed, by done_at in the company's time zone. Pure.
import { addDays, localToUtc } from '@/lib/time';
import { DEFAULTS, MINE_PERIODS } from './mineKeys';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A period key as sent, or the default (Last 30 days) for anything unknown.
 * @param {unknown} period
 * @returns {'7d' | '30d' | '90d' | 'all'}
 */
export function periodKey(period) {
  return typeof period === 'string' && Object.hasOwn(MINE_PERIODS, period)
    ? period
    : DEFAULTS.period;
}

/**
 * The first moment of the period: 00:00 company time of `today − (n − 1)` days, as UTC; null for
 * All time. A task done exactly at the start is in. Example, today 2026-12-08 in Asia/Kolkata:
 * Last 7 days from 2026-12-01 18:30 UTC (2 Dec, 00:00 IST).
 * @param {'7d' | '30d' | '90d' | 'all'} period
 * @param {{ today: string, timeZone: string }} context today 'YYYY-MM-DD' (the company's date);
 *   timeZone: settings.timezone
 * @returns {Date | null}
 */
export function periodStart(period, { today, timeZone }) {
  const days = MINE_PERIODS[periodKey(period)];
  if (!days) return null;
  if (!DATE_PATTERN.test(String(today ?? ''))) throw new Error('periodStart needs today');
  return localToUtc(addDays(today, -(days - 1)), '00:00', timeZone || 'UTC').toDate();
}
