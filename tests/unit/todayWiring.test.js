// Today's 1.15 reads (CONTRACT 30, Screens "Today, all together" and Query cost): loadToday asks
// todayLeave.loadLeaveAsk({ user, today, mine }) and reports.missedReportFor({ user, today, day })
// only for people who can use them (tracked, with attendance.self or report.self), answers
// `leaveAsk` and `missedReport` (null when nothing shows or a read fails), and reads the week's
// calendar from yesterday on Mondays so the person's yesterday comes from it. The modules and the
// other Today helpers are faked: no database.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { setNowForTests } from '@/lib/time';

const SETTINGS = {
  timezone: 'Asia/Kolkata',
  officeStart: '09:30',
  officeEnd: '18:30',
  reportReminderAt: '18:30',
  reportLock: 'next_day_12:00',
  workingDays: [1, 2, 3, 4, 5],
  activityTrackingEnabled: false,
};
const MINE = {
  row: null,
  presentMinutes: 0,
  workedMinutes: 0,
  breaks: [],
  breakMinutes: 0,
  onOfficeNetwork: true,
  officeAnywhere: false,
  openBreak: null,
  day: { isWorkingDay: true, employed: true, leave: null },
  upcoming: {},
  missing: [],
};
const LEAVE_ASK = {
  today: '2026-12-10',
  approver: 'hr',
  nextDay: '2026-12-11',
  lines: [],
  sickToday: true,
  askedToday: null,
  split: '2:00',
};
const MISSED = {
  date: '2026-12-09',
  locksAt: new Date('2026-12-10T06:30:00Z'),
  text: "Your report for Wed, 9 Dec isn't in. It locks at 12:00 PM.",
  href: '/report?date=2026-12-09',
  hiddenText: ': your report for Wed, 9 Dec',
};

const fakes = vi.hoisted(() => ({
  loadLeaveAsk: vi.fn(),
  missedReportFor: vi.fn(),
  loadCalendar: vi.fn(),
  dayFor: vi.fn(),
}));

vi.mock('@/modules/settings', () => ({ settings: { getAll: async () => SETTINGS } }));
vi.mock('@/modules/activity', () => ({ activity: { getDay: async () => null } }));
vi.mock('@/modules/projects', () => ({ projects: { listUrgentForMember: async () => [] } }));
vi.mock('@/modules/projectTasks', () => ({ projectTasks: { listOpenForUser: async () => [] } }));
vi.mock('@/modules/attendance', () => ({
  attendance: {
    getMyToday: async () => MINE,
    loadCalendar: fakes.loadCalendar,
    listCorrections: async () => ({ items: [] }),
  },
}));
vi.mock('@/modules/reports', () => ({
  reports: {
    getDayStatus: async () => ({ status: 'none', totalMinutes: 0 }),
    getSubmittedMinutesByDay: async () => ({}),
    listReports: async () => ({ rows: [] }),
    missedReportFor: fakes.missedReportFor,
  },
}));
vi.mock('@/app/(app)/today/todayLeave.js', () => ({ loadLeaveAsk: fakes.loadLeaveAsk }));
vi.mock('@/app/(app)/today/priorityRows.js', () => ({
  priorityExtras: async () => ({ fileCounts: {}, workStatuses: {} }),
  priorityRows: () => ({ rows: [] }),
}));
vi.mock('@/app/(app)/today/todayTimers.js', () => ({
  loadTimerParts: async () => ({ state: null, picker: null, tasks: [] }),
  pickerWithTasks: async () => ({ picker: null, tasks: [] }),
  timerCard: () => null,
  timersShownFor: () => false,
}));
vi.mock('@/app/(app)/today/todayTodo.js', () => ({ loadTodo: async () => null }));
vi.mock('@/app/(app)/today/todayWfh.js', () => ({
  loadWfh: async () => ({ wfh: {}, wfhLinks: null }),
}));
vi.mock('@/app/(app)/today/todayDay.js', () => ({
  comingUpLines: () => [],
  weekDayLabel: () => null,
}));

const { loadToday } = await import('@/app/(app)/today/todayData.js');

const person = (role, tracksAttendance = true) => ({
  id: { employee: 7, hr: 8, admin: 9, pm: 10 }[role],
  name: 'Simran Kaur',
  role,
  status: 'active',
  tracksAttendance,
});

beforeEach(() => {
  // Thu, 10 Dec 2026, 10:00 in Kolkata.
  setNowForTests('2026-12-10T04:30:00Z');
  fakes.loadLeaveAsk.mockReset().mockResolvedValue(LEAVE_ASK);
  fakes.missedReportFor.mockReset().mockResolvedValue(MISSED);
  fakes.dayFor.mockReset().mockImplementation((user, date) => ({ date, userId: user.id }));
  fakes.loadCalendar.mockReset().mockImplementation(async () => ({ dayFor: fakes.dayFor }));
});

afterAll(() => {
  setNowForTests(null);
});

describe('loadToday: leave requests and the missed report (CONTRACT 30)', () => {
  it('reads both for a tracked employee and answers them', async () => {
    const user = person('employee');
    const data = await loadToday({ user, ip: null });
    expect(fakes.loadLeaveAsk.mock.calls).toEqual([[{ user, today: '2026-12-10', mine: MINE }]]);
    expect(fakes.missedReportFor.mock.calls).toEqual([
      [{ user, today: '2026-12-10', day: { date: '2026-12-09', userId: user.id } }],
    ]);
    expect(data.leaveAsk).toBe(LEAVE_ASK);
    expect(data.missedReport).toBe(MISSED);
  });

  it('keeps the week calendar from Monday on other days', async () => {
    await loadToday({ user: person('employee'), ip: null });
    expect(fakes.loadCalendar.mock.calls[0][0]).toMatchObject({
      from: '2026-12-07',
      to: '2026-12-13',
      userIds: [7],
      withWfh: false,
    });
  });

  it('reads the calendar from Sunday on a Monday, so yesterday comes from it', async () => {
    setNowForTests('2026-12-14T04:30:00Z'); // Mon, 14 Dec, 10:00 in Kolkata
    await loadToday({ user: person('hr'), ip: null });
    expect(fakes.loadCalendar.mock.calls[0][0]).toMatchObject({
      from: '2026-12-13',
      to: '2026-12-20',
    });
    expect(fakes.missedReportFor.mock.calls[0][0]).toMatchObject({
      today: '2026-12-14',
      day: { date: '2026-12-13', userId: 8 },
    });
  });

  it('reads neither for an Admin who does not track attendance', async () => {
    const data = await loadToday({ user: person('admin', false), ip: null });
    expect(fakes.loadLeaveAsk).not.toHaveBeenCalled();
    expect(fakes.missedReportFor).not.toHaveBeenCalled();
    expect(data).toMatchObject({ leaveAsk: null, missedReport: null });
  });

  it('reads neither for someone without attendance.self or report.self (a PM)', async () => {
    const data = await loadToday({ user: person('pm', true), ip: null });
    expect(fakes.loadLeaveAsk).not.toHaveBeenCalled();
    expect(fakes.missedReportFor).not.toHaveBeenCalled();
    expect(data).toMatchObject({ leaveAsk: null, missedReport: null });
  });

  it('answers null when nothing shows or a read fails, and Today still loads', async () => {
    fakes.loadLeaveAsk.mockResolvedValue(null);
    fakes.missedReportFor.mockResolvedValue(null);
    expect(await loadToday({ user: person('employee'), ip: null })).toMatchObject({
      leaveAsk: null,
      missedReport: null,
    });
    fakes.loadLeaveAsk.mockRejectedValue(new Error('down'));
    fakes.missedReportFor.mockRejectedValue(new Error('down'));
    const data = await loadToday({ user: person('employee'), ip: null });
    expect(data).toMatchObject({ leaveAsk: null, missedReport: null, today: '2026-12-10' });
    expect(data.week.days).toHaveLength(5);
  });
});
