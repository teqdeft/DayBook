// The pure rules of a leave request (CONTRACT 30, L1 to L3, L6, L11): L2's order and every
// message; the company's today at 23:59 and 00:01; a year and a day; a half on two days; the type,
// reason and reply limits; the approvers' notice never holds the type or the reason; the person's
// notices; who decides in Today's words; off this morning; the request as the API shows it. Leave
// by hours (CONTRACT 32): hours on one day only, the times passed on, H29's notices, the times in
// the audit snapshot and the request. My leave (CONTRACT 33): the decision bells' link and
// differenceOf.
import { afterEach, describe, expect, it } from 'vitest';
import { setNowForTests } from '@/lib/time';
import {
  ASK_AHEAD_DAYS,
  ASK_MAX_DAYS,
  ASK_REASON_MAX,
  MINE_DECIDED_DAYS,
  REPLY_MAX,
  approvedNotice,
  approverOf,
  askNotice,
  askSnapshot,
  canAsk,
  checkAskDays,
  checkAskDetails,
  checkReply,
  declinedNotice,
  differenceOf,
  leaveRequestLink,
  offThisMorning,
  toLeaveRequest,
} from '@/modules/attendance/leaveAskRules';
import { todayFor } from '@/modules/attendance/rules';

const TODAY = '2026-12-10'; // Thursday

/** The error's code, field and message, or 'OK'. */
function failure(run) {
  try {
    run();
  } catch (error) {
    return { code: error.code, fields: error.fields, message: error.message };
  }
  return 'OK';
}

const days = (input) => failure(() => checkAskDays({ today: TODAY, ...input }));
const field = (name, message) => ({
  code: 'VALIDATION_FAILED',
  fields: { [name]: message },
  message,
});

afterEach(() => setNowForTests(null));

describe('checkAskDays (L2)', () => {
  it('checks in order, each on its field', () => {
    expect(days({ fromDate: '' })).toEqual(field('fromDate', 'Pick the first day.'));
    expect(days({ fromDate: undefined, toDate: '2026-12-01' })).toEqual(
      field('fromDate', 'Pick the first day.'),
    );
    expect(days({ fromDate: '2026-02-30' })).toEqual(field('fromDate', 'Pick the first day.'));
    expect(days({ fromDate: '2026-12-14', toDate: '14-12-2026' })).toEqual(
      field('toDate', 'Pick the last day.'),
    );
    // 3 before 4: a past first day with the last day before it answers on the last day.
    expect(days({ fromDate: '2026-12-01', toDate: '2026-11-30' })).toEqual(
      field('toDate', "The last day can't be before the first day."),
    );
    expect(days({ fromDate: '2026-12-09' })).toEqual(
      field('fromDate', 'Pick today or a later day.'),
    );
    // 4 before 7: a past day with a bad part answers on the day.
    expect(days({ fromDate: '2026-12-09', part: 'evening' })).toEqual(
      field('fromDate', 'Pick today or a later day.'),
    );
    expect(days({ fromDate: '2027-12-11' })).toEqual(
      field('fromDate', 'Pick a day within the next year.'),
    );
    expect(days({ fromDate: TODAY, toDate: '2027-12-11' })).toEqual(
      field('toDate', 'Ask for up to a year at a time.'),
    );
    expect(days({ fromDate: TODAY, part: 'evening' })).toEqual(
      field('part', 'Pick full day, first half, second half or hours.'),
    );
    expect(days({ fromDate: TODAY, toDate: '2026-12-11', part: 'first_half' })).toEqual(
      field('part', 'Half days are for one day. Pick the same first and last day.'),
    );
    expect(days({ fromDate: TODAY, toDate: '2026-12-11', part: 'hours' })).toEqual(
      field('part', 'Hours are for one day. Pick the same first and last day.'),
    );
  });

  it('passes the times on for hours only (H1; the shift checks come later)', () => {
    const hours = { fromDate: TODAY, part: 'hours', fromTime: '09:30', toTime: '11:30' };
    expect(checkAskDays({ ...hours, today: TODAY })).toEqual({
      fromDate: TODAY,
      toDate: TODAY,
      part: 'hours',
      fromTime: '09:30',
      toTime: '11:30',
    });
    expect(checkAskDays({ ...hours, part: 'first_half', today: TODAY })).toMatchObject({
      part: 'first_half',
      fromTime: null,
      toTime: null,
    });
    expect(checkAskDays({ fromDate: TODAY, part: 'hours', today: TODAY })).toMatchObject({
      fromTime: null,
      toTime: null,
    });
  });

  it('answers the days: an empty last day is the first, the part defaults to full', () => {
    const noTimes = { fromTime: null, toTime: null };
    expect(checkAskDays({ fromDate: TODAY, toDate: '', today: TODAY })).toEqual({
      fromDate: TODAY,
      toDate: TODAY,
      part: 'full',
      ...noTimes,
    });
    expect(checkAskDays({ fromDate: TODAY, toDate: null, part: null, today: TODAY })).toEqual({
      fromDate: TODAY,
      toDate: TODAY,
      part: 'full',
      ...noTimes,
    });
    expect(
      checkAskDays({
        fromDate: '2026-12-14',
        toDate: '2026-12-14',
        part: 'second_half',
        today: TODAY,
      }),
    ).toEqual({
      fromDate: '2026-12-14',
      toDate: '2026-12-14',
      part: 'second_half',
      fromTime: null,
      toTime: null,
    });
  });

  it('a year ahead and a year long are fine; a year and a day are not', () => {
    expect(ASK_AHEAD_DAYS).toBe(365);
    expect(ASK_MAX_DAYS).toBe(366);
    expect(days({ fromDate: '2027-12-10' })).toBe('OK');
    expect(days({ fromDate: '2027-12-11' })).toEqual(
      field('fromDate', 'Pick a day within the next year.'),
    );
    // 10 Dec 2026 to 10 Dec 2027: 366 days, first and last included.
    expect(days({ fromDate: TODAY, toDate: '2027-12-10' })).toBe('OK');
    expect(days({ fromDate: TODAY, toDate: '2027-12-11' })).toEqual(
      field('toDate', 'Ask for up to a year at a time.'),
    );
  });

  it("follows the company's today: 23:59 and 00:01 in India", () => {
    const settings = { timezone: 'Asia/Kolkata' };
    // 23:59 on Thursday 10 Dec in India (18:29 UTC): today is the 10th.
    setNowForTests('2026-12-10T18:29:00Z');
    const late = todayFor(settings);
    expect(late).toBe('2026-12-10');
    expect(failure(() => checkAskDays({ fromDate: '2026-12-10', today: late }))).toBe('OK');
    // 00:01 on Friday 11 Dec in India (18:31 UTC on the 10th): the 10th is past.
    setNowForTests('2026-12-10T18:31:00Z');
    const early = todayFor(settings);
    expect(early).toBe('2026-12-11');
    expect(failure(() => checkAskDays({ fromDate: '2026-12-10', today: early }))).toEqual(
      field('fromDate', 'Pick today or a later day.'),
    );
    expect(failure(() => checkAskDays({ fromDate: '2026-12-11', today: early }))).toBe('OK');
  });
});

describe('checkAskDetails and checkReply (L3, L9)', () => {
  it('the type is one of three; the reason is trimmed, blank is null, at most 500', () => {
    const details = (input) => failure(() => checkAskDetails(input));
    expect(details({ leaveType: undefined })).toEqual(
      field('leaveType', 'Pick casual, sick or other.'),
    );
    expect(details({ leaveType: 'annual' })).toEqual(
      field('leaveType', 'Pick casual, sick or other.'),
    );
    expect(checkAskDetails({ leaveType: 'casual', reason: '  Family wedding  ' })).toEqual({
      leaveType: 'casual',
      reason: 'Family wedding',
    });
    expect(checkAskDetails({ leaveType: 'other', reason: '   ' })).toEqual({
      leaveType: 'other',
      reason: null,
    });
    expect(checkAskDetails({ leaveType: 'sick' })).toEqual({ leaveType: 'sick', reason: null });
    expect(ASK_REASON_MAX).toBe(500);
    expect(details({ leaveType: 'sick', reason: 'x'.repeat(500) })).toBe('OK');
    expect(details({ leaveType: 'sick', reason: 'x'.repeat(501) })).toEqual(
      field('reason', 'Keep the reason to 500 characters or fewer.'),
    );
    expect(details({ leaveType: 'sick', reason: 'x'.repeat(501), field: 'note' })).toEqual(
      field('note', 'Keep the note to 500 characters or fewer.'),
    );
  });

  it('the reply is trimmed, blank is null, at most 300', () => {
    expect(REPLY_MAX).toBe(300);
    expect(checkReply(undefined)).toBeNull();
    expect(checkReply('  ')).toBeNull();
    expect(checkReply(' Please pick other days. ')).toBe('Please pick other days.');
    expect(failure(() => checkReply('x'.repeat(300)))).toBe('OK');
    expect(failure(() => checkReply('x'.repeat(301)))).toEqual(
      field('reply', 'Keep the reply to 300 characters or fewer.'),
    );
  });
});

describe('who asks and who decides (L1, L13)', () => {
  it('canAsk: active, tracking, attendance.self', () => {
    expect(canAsk({ role: 'employee', status: 'active', tracksAttendance: true })).toBe(true);
    expect(canAsk({ role: 'hr', status: 'active', tracksAttendance: 1 })).toBe(true);
    expect(canAsk({ role: 'admin', status: 'active', tracksAttendance: true })).toBe(true);
    expect(canAsk({ role: 'admin', status: 'active', tracksAttendance: false })).toBe(false);
    expect(canAsk({ role: 'pm', status: 'active', tracksAttendance: true })).toBe(false);
    expect(canAsk({ role: 'employee', status: 'deactivated', tracksAttendance: true })).toBe(false);
    expect(canAsk(null)).toBe(false);
  });

  it("approverOf in Today's words", () => {
    const hr = { role: 'hr' };
    const admin = { role: 'admin' };
    expect(approverOf({ role: 'employee' }, [hr, hr])).toBe('hr');
    expect(approverOf({ role: 'employee' }, [admin])).toBe('admin');
    expect(approverOf({ role: 'hr' }, [admin, admin])).toBe('admin');
    expect(approverOf({ role: 'hr' }, [hr])).toBe('hr');
    expect(approverOf({ role: 'admin' }, [admin])).toBe('other-admin');
    expect(approverOf({ role: 'employee' }, [])).toBeNull();
    expect(approverOf({ role: 'admin' }, [])).toBeNull();
  });
});

describe('the notices (L6, L11)', () => {
  it("the approvers' notice: the name and the dates, never the type or the reason", () => {
    const request = { fromDate: '2026-11-23', toDate: '2026-11-25', part: 'full' };
    expect(askNotice({ user: { name: 'Priya Sharma' }, days: request })).toEqual({
      title: 'Priya Sharma asked for leave on Mon, 23 – Wed, 25 Nov',
      body: null,
    });
    const half = { fromDate: '2026-11-20', toDate: '2026-11-20', part: 'first_half' };
    const notice = askNotice({
      user: { name: 'Priya Sharma' },
      days: { ...half, leaveType: 'sick', reason: 'Fever and a cough' },
    });
    expect(notice.title).toBe('Priya Sharma asked for leave on Fri, 20 Nov, first half');
    expect(JSON.stringify(notice)).not.toMatch(/sick|Sick|Fever|cough/);
  });

  it("the person's notices: the entry's days, the kind, and when the days differ", () => {
    const request = { fromDate: '2026-11-23', toDate: '2026-11-25', part: 'full' };
    const entry = { ...request, leaveType: 'casual', paid: true, note: 'Payroll: approved' };
    expect(approvedNotice({ request, entry })).toEqual({
      title: 'Leave approved for Mon, 23 – Wed, 25 Nov',
      body: 'Casual, paid.',
    });
    const changed = { ...entry, toDate: '2026-11-24', leaveType: 'sick', paid: false };
    expect(approvedNotice({ request, entry: changed })).toEqual({
      title: 'Leave approved for Mon, 23 – Tue, 24 Nov',
      body: 'Sick, unpaid. The days differ from your request.',
    });
    const half = { ...entry, toDate: '2026-11-23', part: 'second_half' };
    expect(
      approvedNotice({ request: { ...request, toDate: '2026-11-23' }, entry: half }).body,
    ).toBe('Casual, paid. The days differ from your request.');
    expect(JSON.stringify(approvedNotice({ request, entry }))).not.toContain('Payroll');
    // H29: on the same dates, only the times differ, or the part changed to or from Hours.
    const day = { fromDate: '2026-11-23', toDate: '2026-11-23' };
    const asked = { ...day, part: 'hours', fromTime: '10:00', toTime: '12:00' };
    const kind = { leaveType: 'casual', paid: true };
    expect(approvedNotice({ request: asked, entry: { ...asked, ...kind } })).toEqual({
      title: 'Leave approved for Mon, 23 Nov, 10:00\u00a0AM to 12:00\u00a0PM',
      body: 'Casual, paid.',
    });
    const later = { ...asked, ...kind, fromTime: '10:30', toTime: '12:30' };
    expect(approvedNotice({ request: asked, entry: later }).body).toBe(
      'Casual, paid. The hours differ from your request.',
    );
    const firstHalf = { ...day, ...kind, part: 'first_half', fromTime: null, toTime: null };
    expect(approvedNotice({ request: asked, entry: firstHalf }).body).toBe(
      'Casual, paid. The hours differ from your request.',
    );
    expect(approvedNotice({ request: { ...day, part: 'full' }, entry: later }).body).toBe(
      'Casual, paid. The hours differ from your request.',
    );
    const nextDay = { ...later, fromDate: '2026-11-24', toDate: '2026-11-24' };
    expect(approvedNotice({ request: asked, entry: nextDay }).body).toBe(
      'Casual, paid. The days differ from your request.',
    );
    expect(
      approvedNotice({
        request: asked,
        entry: { ...later, fromTime: '10:00:00', toTime: '12:00:00' },
      }).body,
    ).toBe('Casual, paid.');
    expect(declinedNotice({ request: { ...request, reply: 'Team offsite that week.' } })).toEqual({
      title: 'Leave declined for Mon, 23 – Wed, 25 Nov',
      body: 'Team offsite that week.',
    });
    expect(declinedNotice({ request }).body).toBeNull();
  });

  it('the approved and declined link opens My leave at the request (CONTRACT 33, Q43)', () => {
    expect(leaveRequestLink(41)).toBe('/leave?request=41');
  });

  it('differenceOf is exported for My leave’s Asked line (CONTRACT 33, Q7)', () => {
    const day = { fromDate: '2026-12-14', toDate: '2026-12-14', part: 'full' };
    expect(differenceOf(day, { ...day })).toBe('same');
    expect(differenceOf(day, { ...day, toDate: '2026-12-15' })).toBe('days');
    expect(differenceOf(day, { ...day, part: 'first_half' })).toBe('days');
    const hours = { ...day, part: 'hours', fromTime: '14:00', toTime: '16:00' };
    expect(differenceOf(hours, { ...hours, toTime: '16:30:00' })).toBe('hours');
    expect(differenceOf(hours, { ...hours, fromTime: '14:00:00' })).toBe('same');
    expect(differenceOf(day, hours)).toBe('hours');
  });
});

describe('small helpers', () => {
  it('offThisMorning for the three parts', () => {
    expect(offThisMorning('full')).toBe(true);
    expect(offThisMorning('first_half')).toBe(true);
    expect(offThisMorning('second_half')).toBe(false);
  });

  it('askSnapshot keeps the days, the part and the times only', () => {
    const row = {
      id: 4,
      fromDate: '2026-12-14',
      toDate: '2026-12-15',
      part: 'full',
      leaveType: 'sick',
      reason: 'Fever',
      reply: 'Get well',
    };
    expect(askSnapshot(row)).toEqual({
      fromDate: '2026-12-14',
      toDate: '2026-12-15',
      part: 'full',
      fromTime: null,
      toTime: null,
    });
    const hours = {
      ...row,
      toDate: '2026-12-14',
      part: 'hours',
      fromTime: '14:00',
      toTime: '16:00',
    };
    expect(askSnapshot(hours)).toEqual({
      fromDate: '2026-12-14',
      toDate: '2026-12-14',
      part: 'hours',
      fromTime: '14:00',
      toTime: '16:00',
    });
    expect(askSnapshot({ ...hours, part: 'full' })).toMatchObject({ fromTime: null, toTime: null });
    expect(MINE_DECIDED_DAYS).toBe(3);
  });

  it('toLeaveRequest: the own view never has the person or the entry pay; HR view adds the person', () => {
    const row = {
      id: 12,
      userId: 7,
      fromDate: '2026-12-14',
      toDate: '2026-12-16',
      part: 'full',
      leaveType: 'casual',
      reason: 'Family wedding',
      status: 'approved',
      createdAt: new Date('2026-12-10T04:42:00Z'),
      decidedAt: new Date('2026-12-10T06:00:00Z'),
      decidedBy: 3,
      deciderName: 'Neha Kapoor',
      reply: null,
      leaveEntryId: 40,
      entryId: 40,
      entryFromDate: '2026-12-14',
      entryToDate: '2026-12-15',
      entryPart: 'full',
      userName: 'Priya Sharma',
      userDesignation: 'Designer',
      userRole: 'employee',
      userStatus: 'active',
      userAvatarUrl: null,
    };
    const own = toLeaveRequest(row);
    expect(own).toEqual({
      id: 12,
      fromDate: '2026-12-14',
      toDate: '2026-12-16',
      part: 'full',
      fromTime: null,
      toTime: null,
      leaveType: 'casual',
      reason: 'Family wedding',
      status: 'approved',
      createdAt: row.createdAt,
      decidedAt: row.decidedAt,
      decidedBy: { id: 3, name: 'Neha Kapoor' },
      reply: null,
      entry: {
        id: 40,
        fromDate: '2026-12-14',
        toDate: '2026-12-15',
        part: 'full',
        fromTime: null,
        toTime: null,
      },
    });
    const hours = {
      ...row,
      part: 'hours',
      fromTime: '14:00',
      toTime: '16:00',
      entryPart: 'hours',
      entryFromTime: '14:30',
      entryToTime: '16:00',
    };
    expect(toLeaveRequest(hours)).toMatchObject({
      part: 'hours',
      fromTime: '14:00',
      toTime: '16:00',
      entry: { part: 'hours', fromTime: '14:30', toTime: '16:00' },
    });
    expect(toLeaveRequest({ ...row, entryId: null, decidedBy: null })).toMatchObject({
      entry: null,
      decidedBy: null,
    });
    expect(toLeaveRequest(row, { withUser: true }).user).toEqual({
      id: 7,
      name: 'Priya Sharma',
      initials: 'PS',
      designation: 'Designer',
      role: 'employee',
      status: 'active',
      avatarUrl: null,
    });
  });
});
