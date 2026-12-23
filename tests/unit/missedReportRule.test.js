// The missed report rule (CONTRACT 30, item 5; Tests, missedReportRule): each of the rule's steps
// 1 to 7 alone turns the answer off (a PM, an inactive person, tracking off, a Monday, a holiday,
// full-day leave yesterday, not checked in, submitted, the setting's lock, a stored lock passed),
// a draft and a half day keep it on, an approved edit's unlocked_until is used, and the words: the
// strip's and the bell's text with today's lock, another day's lock and last year's date, the
// link and the DM (the date and the link only). Pure: no database.
import { describe, expect, it } from 'vitest';
import { localToUtc, dayjs } from '@/lib/time';
import { personDay } from '@/modules/attendance/calendar';
import {
  MISSED_REPORT_TYPE,
  missedDayWords,
  missedReportDmText,
  missedReportHref,
  missedReportOf,
  missedReportText,
  offThisMorning,
} from '@/modules/reports/missedReportRule';

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-10'; // Thursday
const YESTERDAY = '2026-12-09'; // Wednesday
const SETTINGS = {
  timezone: TZ,
  reportLock: 'next_day_12:00',
  workingDays: [1, 2, 3, 4, 5],
  officeStart: '09:30',
  officeEnd: '18:30',
  lateAfter: '09:30',
};
const at = (clock, date = TODAY) => dayjs.utc(localToUtc(date, clock, TZ));

const SIMRAN = { id: 7, role: 'employee', status: 'active', tracksAttendance: true };

/** The person's PersonDay for a date (the attendance rule, as Today's calendar builds it). */
function dayOf(person, date, { holiday = null, leave = null } = {}) {
  return personDay({ date, person, settings: SETTINGS, holiday, leave });
}

/** The rule for Simran on Thursday at 10:00, checked in Wednesday with no report, with changes. */
function rule(changes = {}) {
  const person = changes.person ?? SIMRAN;
  const today = changes.today ?? TODAY;
  return missedReportOf({
    person,
    today,
    now: changes.now ?? at('10:00', today),
    settings: { ...SETTINGS, ...changes.settings },
    day: changes.day === undefined ? dayOf(person, changes.yesterday ?? YESTERDAY) : changes.day,
    checkedIn: changes.checkedIn ?? true,
    report: changes.report ?? null,
  });
}

const draft = (extra = {}) => ({
  status: 'draft',
  locksAt: localToUtc(TODAY, '12:00', TZ).toDate(),
  unlockedUntil: null,
  ...extra,
});

describe('missedReportOf', () => {
  it("answers yesterday and the setting's lock for a checked-in person with no report", () => {
    expect(rule()).toEqual({ date: YESTERDAY, locksAt: localToUtc(TODAY, '12:00', TZ).toDate() });
  });

  it("holds for a draft (a draft is not in) and gives the row's own lock", () => {
    expect(rule({ report: draft() })).toEqual({
      date: YESTERDAY,
      locksAt: localToUtc(TODAY, '12:00', TZ).toDate(),
    });
  });

  it('step 1: never a PM, an inactive person, someone with tracking off, or no report.self', () => {
    const pm = { id: 3, role: 'pm', status: 'active', tracksAttendance: false };
    expect(rule({ person: pm, day: dayOf(SIMRAN, YESTERDAY) })).toBeNull();
    expect(rule({ person: { ...SIMRAN, status: 'inactive' } })).toBeNull();
    expect(
      rule({ person: { ...SIMRAN, tracksAttendance: false }, day: dayOf(SIMRAN, YESTERDAY) }),
    ).toBeNull();
    // An untracked Admin (the CEO) has report.self but doesn't track.
    expect(rule({ person: { ...SIMRAN, role: 'admin', tracksAttendance: false } })).toBeNull();
    // A tracked Admin and an HR person write reports.
    expect(rule({ person: { ...SIMRAN, role: 'admin' } })).not.toBeNull();
    expect(rule({ person: { ...SIMRAN, role: 'hr' } })).not.toBeNull();
  });

  it('step 2: only yesterday; a Monday looks at Sunday, which is never a working day', () => {
    const monday = '2026-12-14';
    expect(rule({ today: monday, yesterday: '2026-12-13' })).toBeNull();
    // Even with Friday's PersonDay passed in, the rule never looks past yesterday.
    expect(rule({ today: monday, day: dayOf(SIMRAN, '2026-12-11') })).toBeNull();
  });

  it('step 3: yesterday a holiday or full-day leave turns it off; a half day keeps it on', () => {
    const holiday = { id: 1, name: 'Founders Day' };
    expect(rule({ day: dayOf(SIMRAN, YESTERDAY, { holiday }) })).toBeNull();
    expect(rule({ day: dayOf(SIMRAN, YESTERDAY, { leave: { id: 4, part: 'full' } }) })).toBeNull();
    for (const part of ['first_half', 'second_half']) {
      expect(rule({ day: dayOf(SIMRAN, YESTERDAY, { leave: { id: 4, part } }) }), part).toEqual({
        date: YESTERDAY,
        locksAt: localToUtc(TODAY, '12:00', TZ).toDate(),
      });
    }
    // Someone who joined today wasn't employed yesterday; no PersonDay means no answer.
    expect(rule({ day: dayOf({ ...SIMRAN, joinedOn: TODAY }, YESTERDAY) })).toBeNull();
    expect(rule({ day: null })).toBeNull();
  });

  it('step 4: not checked in yesterday turns it off', () => {
    expect(rule({ checkedIn: false })).toBeNull();
  });

  it('step 5: a submitted report turns it off', () => {
    expect(rule({ report: draft({ status: 'submitted' }) })).toBeNull();
  });

  it("step 6: off at and after the setting's lock, on just before it", () => {
    expect(rule({ now: at('11:59') })).not.toBeNull();
    expect(rule({ now: at('12:00') })).toBeNull();
    expect(rule({ now: at('15:00') })).toBeNull();
    expect(rule({ now: at('11:59'), report: draft() })).not.toBeNull();
    expect(rule({ now: at('12:00'), report: draft() })).toBeNull();
  });

  it('step 6: a stored locks_at earlier than the setting turns it off', () => {
    const report = draft({ locksAt: localToUtc(TODAY, '09:00', TZ).toDate() });
    expect(rule({ report, now: at('08:59') })).toEqual({
      date: YESTERDAY,
      locksAt: localToUtc(TODAY, '09:00', TZ).toDate(),
    });
    expect(rule({ report })).toBeNull();
  });

  it("step 7: an approved edit's unlocked_until keeps it on and is the lock it gives", () => {
    const until = localToUtc(TODAY, '11:30', TZ).toDate();
    const report = draft({
      locksAt: localToUtc(TODAY, '09:00', TZ).toDate(),
      unlockedUntil: until,
    });
    expect(rule({ report })).toEqual({ date: YESTERDAY, locksAt: until });
    // An edit that runs past the setting's lock: still on before the setting's lock, off after.
    const later = localToUtc('2026-12-11', '18:00', TZ).toDate();
    const long = draft({ locksAt: localToUtc(TODAY, '09:00', TZ).toDate(), unlockedUntil: later });
    expect(rule({ report: long })).toEqual({ date: YESTERDAY, locksAt: later });
    expect(rule({ report: long, now: at('12:00') })).toBeNull();
    // An expired edit is off.
    expect(rule({ report, now: at('11:45') })).toBeNull();
  });

  it("a same-day lock (same_day_23:59) has locked yesterday's report before today starts", () => {
    expect(rule({ settings: { reportLock: 'same_day_23:59' }, now: at('00:01') })).toBeNull();
    expect(rule({ settings: { reportLock: 'next_day_23:59' }, now: at('23:58') })).toEqual({
      date: YESTERDAY,
      locksAt: localToUtc(TODAY, '23:59', TZ).toDate(),
    });
  });
});

describe('the words', () => {
  it("the strip's and the bell's words with today's lock", () => {
    const locksAt = localToUtc(TODAY, '12:00', TZ).toDate();
    expect(missedReportText({ date: YESTERDAY, locksAt, today: TODAY, tz: TZ })).toBe(
      "Your report for Wed, 9 Dec isn't in. It locks at 12:00 PM.",
    );
  });

  it("another day's lock names that day", () => {
    const locksAt = localToUtc('2026-12-11', '18:00', TZ).toDate();
    expect(missedReportText({ date: YESTERDAY, locksAt, today: TODAY, tz: TZ })).toBe(
      "Your report for Wed, 9 Dec isn't in. It locks at 6:00 PM on Fri, 11 Dec.",
    );
  });

  it("last year's date gains its year", () => {
    const today = '2027-01-01';
    const locksAt = localToUtc(today, '12:00', TZ).toDate();
    expect(missedReportText({ date: '2026-12-31', locksAt, today, tz: TZ })).toBe(
      "Your report for Thu, 31 Dec 2026 isn't in. It locks at 12:00 PM.",
    );
    expect(missedDayWords('2026-12-31', today)).toBe('Thu, 31 Dec 2026');
    expect(missedDayWords(YESTERDAY, TODAY)).toBe('Wed, 9 Dec');
  });

  it('stays under the 200 characters of a notification title', () => {
    const locksAt = localToUtc('2026-12-11', '18:00', TZ).toDate();
    expect(
      missedReportText({ date: YESTERDAY, locksAt, today: TODAY, tz: TZ }).length,
    ).toBeLessThan(200);
  });

  it("the link opens that day's report", () => {
    expect(missedReportHref(YESTERDAY)).toBe('/report?date=2026-12-09');
  });

  it('the DM holds only the date and the link, never the lock time', () => {
    const text = missedReportDmText({ date: YESTERDAY, origin: 'https://daybook.example' });
    expect(text).toBe(
      "Your report for Wed, 9 Dec isn't in yet. <https://daybook.example/report?date=2026-12-09|Write it now>",
    );
    expect(text).not.toMatch(/locks|12:00|PM/);
    expect(
      missedReportDmText({ date: '2026-12-31', origin: 'https://d.example', today: '2027-01-01' }),
    ).toBe(
      "Your report for Thu, 31 Dec 2026 isn't in yet. <https://d.example/report?date=2026-12-31|Write it now>",
    );
  });

  it('the type is the important report.missing_yesterday', () => {
    expect(MISSED_REPORT_TYPE).toBe('report.missing_yesterday');
  });
});

describe('offThisMorning', () => {
  it('is true for a full day and the first half, false for the second half and none', () => {
    expect(offThisMorning('full')).toBe(true);
    expect(offThisMorning('first_half')).toBe(true);
    expect(offThisMorning('second_half')).toBe(false);
    expect(offThisMorning(null)).toBe(false);
    expect(offThisMorning(undefined)).toBe(false);
  });
});
