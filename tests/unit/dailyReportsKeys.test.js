// The Daily reports page address (CONTRACT 30, Item 4, The page address; Tests, R): defaults left
// out of links, the key order, a key given twice counts by its first item, invalid values fall
// back to their defaults (never an error), and the switches round-trip. A future date is the
// service's job, so the parser keeps it. The page's day words gain the year outside the current
// year.
import { describe, expect, it } from 'vitest';
import {
  DAILY_REPORTS_PATH,
  REPORT_GROUPS,
  dailyReportsHref,
  dailyReportsQuerySchema,
  dayLongWords,
  dayShortWords,
  parseDailyReportsParams,
} from '@/modules/dashboard/dailyReportsKeys';

const TODAY = '2026-12-10';
const DEFAULTS = { date: null, group: 'person', mine: false, blocked: false };

describe('parseDailyReportsParams', () => {
  it('gives the defaults for an empty address', () => {
    expect(parseDailyReportsParams({})).toEqual(DEFAULTS);
    expect(parseDailyReportsParams(new URLSearchParams())).toEqual(DEFAULTS);
    expect(parseDailyReportsParams(null)).toEqual(DEFAULTS);
    expect(parseDailyReportsParams(undefined)).toEqual(DEFAULTS);
  });

  it('reads every key', () => {
    const params = { date: '2026-12-09', group: 'project', mine: '1', blocked: '1' };
    expect(parseDailyReportsParams(params)).toEqual({
      date: '2026-12-09',
      group: 'project',
      mine: true,
      blocked: true,
    });
    const search = new URLSearchParams('date=2026-12-09&group=project&mine=1&blocked=1');
    expect(parseDailyReportsParams(search)).toEqual(parseDailyReportsParams(params));
  });

  it('gives a null date for a date that is not real', () => {
    for (const date of ['2026-02-30', '12/09/2026', '', '2026-13-01', '2026-1-5', 'today', ' ']) {
      expect(parseDailyReportsParams({ date }).date).toBeNull();
    }
    expect(parseDailyReportsParams({ date: '2028-02-29' }).date).toBe('2028-02-29');
  });

  it('keeps a future date (the service shows today instead)', () => {
    expect(parseDailyReportsParams({ date: '2027-01-15' }).date).toBe('2027-01-15');
  });

  it('falls back to By person for an unknown group', () => {
    expect(parseDailyReportsParams({ group: 'table' }).group).toBe('person');
    expect(parseDailyReportsParams({ group: 'PROJECT' }).group).toBe('person');
    expect(parseDailyReportsParams({ group: 'project' }).group).toBe('project');
    expect(REPORT_GROUPS).toEqual(['person', 'project']);
  });

  it('turns a switch on for "1" only', () => {
    for (const value of ['yes', 'true', 'on', '0', '', '11']) {
      expect(parseDailyReportsParams({ mine: value, blocked: value })).toMatchObject({
        mine: false,
        blocked: false,
      });
    }
    expect(parseDailyReportsParams({ mine: '1' })).toMatchObject({ mine: true, blocked: false });
    expect(parseDailyReportsParams({ blocked: '1' })).toMatchObject({ mine: false, blocked: true });
  });

  it('takes the first item of a key given twice', () => {
    expect(
      parseDailyReportsParams({
        date: ['2026-12-08', '2026-12-09'],
        group: ['project', 'person'],
        mine: ['1', '0'],
        blocked: ['0', '1'],
      }),
    ).toEqual({ date: '2026-12-08', group: 'project', mine: true, blocked: false });
    const search = new URLSearchParams('date=bad&date=2026-12-09&group=project&group=person');
    expect(parseDailyReportsParams(search)).toMatchObject({ date: null, group: 'project' });
  });

  it('never errors (the schema catches every key)', () => {
    const odd = { date: 42, group: { a: 1 }, mine: ['1'], blocked: null, other: 'x' };
    expect(dailyReportsQuerySchema.safeParse(odd).success).toBe(true);
    expect(parseDailyReportsParams(odd)).toEqual({ ...DEFAULTS, mine: true });
  });
});

describe('dailyReportsHref', () => {
  it('leaves the defaults out', () => {
    expect(DAILY_REPORTS_PATH).toBe('/daily-reports');
    expect(dailyReportsHref(DEFAULTS, TODAY)).toBe('/daily-reports');
    expect(dailyReportsHref({ ...DEFAULTS, date: TODAY }, TODAY)).toBe('/daily-reports');
    expect(dailyReportsHref({}, TODAY)).toBe('/daily-reports');
  });

  it('writes the keys in the order date, group, mine, blocked', () => {
    expect(
      dailyReportsHref({ blocked: true, mine: true, group: 'project', date: '2026-12-09' }, TODAY),
    ).toBe('/daily-reports?date=2026-12-09&group=project&mine=1&blocked=1');
    expect(dailyReportsHref({ date: '2026-12-09', group: 'project', blocked: true }, TODAY)).toBe(
      '/daily-reports?date=2026-12-09&group=project&blocked=1',
    );
    expect(dailyReportsHref({ group: 'project', mine: true }, TODAY)).toBe(
      '/daily-reports?group=project&mine=1',
    );
  });

  it('leaves invalid values out', () => {
    expect(dailyReportsHref({ date: '2026-02-30', group: 'table', mine: 'yes' }, TODAY)).toBe(
      '/daily-reports',
    );
  });

  it('round-trips through the parser', () => {
    const states = [
      { date: '2026-12-09', group: 'project', mine: true, blocked: true },
      { date: '2026-12-01', group: 'person', mine: false, blocked: true },
      { date: null, group: 'project', mine: true, blocked: false },
    ];
    for (const state of states) {
      const href = dailyReportsHref(state, TODAY);
      const search = new URLSearchParams(href.split('?')[1] ?? '');
      expect(parseDailyReportsParams(search)).toEqual(state);
    }
  });
});

describe('the day words', () => {
  it('say the day as the page does, with the year outside the current year', () => {
    expect(dayShortWords('2026-12-09', TODAY)).toBe('Wed, 9 Dec');
    expect(dayLongWords('2026-12-09', TODAY)).toBe('Wednesday, 9 December');
    expect(dayShortWords('2025-12-31', '2026-01-05')).toBe('Wed, 31 Dec 2025');
    expect(dayLongWords('2025-12-31', '2026-01-05')).toBe('Wednesday, 31 December 2025');
    expect(dayShortWords('2026-01-02', '2026-01-05')).toBe('Fri, 2 Jan');
  });

  it('leave the year out without a today', () => {
    expect(dayShortWords('2025-12-31')).toBe('Wed, 31 Dec');
    expect(dayLongWords('2025-12-31')).toBe('Wednesday, 31 December');
  });
});
