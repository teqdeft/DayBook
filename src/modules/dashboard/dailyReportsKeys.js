// The Daily reports page address (CONTRACT 30, Item 4, The page address): which date, grouping
// and filters the page shows, read from `?date=2026-12-09&group=project&blocked=1` and written
// back with the defaults left out (the plain /daily-reports is today, By person, My projects and
// Blocked only off). The page reads it on every render (page.js) and the toolbar writes it
// (ReportsUrlProvider). Invalid values never error: they fall back to their defaults. A future
// date is the service's job (it shows today), not the parser's. Also the page's day words, with
// the year outside the company's current year. Pure and safe in the browser: zod and dayjs only.
import { z } from 'zod';
import { dayjs, formatDay, formatDayShort } from '@/lib/time';

export const DAILY_REPORTS_PATH = '/daily-reports';

/** The two groupings, the default first. */
export const REPORT_GROUPS = Object.freeze(['person', 'project']);

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date 'YYYY-MM-DD' ("2026-02-30" and "12/09/2026" aren't). */
export function isRealDate(value) {
  return (
    typeof value === 'string' && DATE.test(value) && dayjs(value, 'YYYY-MM-DD', true).isValid()
  );
}

/** " 2025" when the date's year isn't today's (the company's current year), else nothing. */
function yearOf(date, today) {
  const year = String(date).slice(0, 4);
  return !today || year === String(today).slice(0, 4) ? '' : ` ${year}`;
}

/**
 * "Wed, 31 Dec" for the page's sentences and meta lines, with the year outside the company's
 * current year ("Wed, 31 Dec 2025", CONTRACT 30 Copy, the CONTRACT 29 rule).
 * @param {string} date 'YYYY-MM-DD'
 * @param {string} [today] the company's date; without it, no year
 */
export function dayShortWords(date, today) {
  return `${formatDayShort(date)}${yearOf(date, today)}`;
}

/**
 * "Wednesday, 31 December" for the top bar's subtitle and the arrows' names, with the year as
 * dayShortWords ("Wednesday, 31 December 2025").
 * @param {string} date 'YYYY-MM-DD'
 * @param {string} [today] the company's date; without it, no year
 */
export function dayLongWords(date, today) {
  return `${formatDay(date)}${yearOf(date, today)}`;
}

/** A key given twice (an array) counts by its first item. */
const firstOf = (value) => (Array.isArray(value) ? value[0] : value);

/** "1" turns a switch on; anything else (missing, "yes", "true") leaves it off. */
const switchKey = z
  .preprocess(
    firstOf,
    z.literal('1').transform(() => true),
  )
  .catch(false);

/** The page's query: every key falls back to its default, so it never errors. */
export const dailyReportsQuerySchema = z.object({
  date: z.preprocess(firstOf, z.string().refine(isRealDate)).catch(null),
  group: z.preprocess(firstOf, z.enum(REPORT_GROUPS)).catch(REPORT_GROUPS[0]),
  mine: switchKey,
  blocked: switchKey,
});

/** URLSearchParams (every value of a key, as an array) or the page's plain `searchParams`. */
function plainOf(params) {
  if (!params) return {};
  if (typeof params.getAll === 'function' && typeof params.keys === 'function') {
    return Object.fromEntries([...new Set(params.keys())].map((key) => [key, params.getAll(key)]));
  }
  return params;
}

/**
 * The page's state from its address.
 * @param {URLSearchParams | Record<string, string | string[] | undefined> | null | undefined} params
 * @returns {{ date: string | null, group: 'person' | 'project', mine: boolean, blocked: boolean }}
 *   date: null when missing or not a real date (the service shows today)
 */
export function parseDailyReportsParams(params) {
  const parsed = dailyReportsQuerySchema.safeParse(plainOf(params));
  const value = parsed.success ? parsed.data : {};
  return {
    date: value.date ?? null,
    group: value.group ?? REPORT_GROUPS[0],
    mine: value.mine === true,
    blocked: value.blocked === true,
  };
}

/**
 * The page's address for a state, with the defaults (today, By person, both filters off) and
 * anything invalid left out. Key order: date, group, mine, blocked.
 * @param {{ date?: string | null, group?: string, mine?: boolean, blocked?: boolean }} state
 * @param {string} today the company's date
 * @returns {string} e.g. '/daily-reports?date=2026-12-09&group=project&blocked=1'
 */
export function dailyReportsHref({ date, group, mine, blocked } = {}, today) {
  const query = new URLSearchParams();
  if (isRealDate(date) && date !== today) query.set('date', date);
  if (REPORT_GROUPS.includes(group) && group !== REPORT_GROUPS[0]) query.set('group', group);
  if (mine === true) query.set('mine', '1');
  if (blocked === true) query.set('blocked', '1');
  const text = query.toString();
  return text ? `${DAILY_REPORTS_PATH}?${text}` : DAILY_REPORTS_PATH;
}
