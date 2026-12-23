// The Daily reports page's data (CONTRACT 30, Item 4; Tests, R), pure: groups and their order By
// person and By project, hours per entry and per person, planned entries, requested projects, My
// projects and Blocked only with the pill's count, the subtitles, line extras, the task link,
// "Submitted", "Edited", "Deactivated", "No tasks in this report.", every empty state, Not in yet,
// the live words, the links and the caps; in January, last year's days gain their year. The
// attendance module (holidays) is mocked.
import { describe, expect, it, vi } from 'vitest';
import { dayjs } from '@/lib/time';

vi.mock('@/modules/attendance', () => ({ attendance: {} }));

const { DAY_LINES_SHOWN, dailyReportsView } = await import('@/modules/dashboard/dailyReportsView');

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-10'; // a Thursday
const PAST = '2026-12-09';
const PM = { id: 2, role: 'pm' };
const ADMIN = { id: 1, role: 'admin' };
const SETTINGS = { workingDays: [1, 2, 3, 4, 5], stuckTaskDays: 5, reportReminderAt: '18:30' };
const EVENING = '2026-12-10T13:22:00Z'; // 6:52 PM in Kolkata
const MORNING = '2026-12-10T04:22:00Z'; // 9:52 AM
const ctxAt = (at = EVENING) => ({ settings: SETTINGS, tz: TZ, now: dayjs.utc(at), today: TODAY });

const STORE = { projectId: 11, projectName: 'acme-store', projectColor: 'green', projectPmId: 2 };
const APP = { projectId: 12, projectName: 'acme-app', projectColor: 'blue', projectPmId: 3 };
const SEO = { projectId: 13, projectName: 'Acme-seo', projectColor: 'violet', projectPmId: 2 };
const LOGO = { requestId: 7, requestName: 'Logo refresh' };

const person = (id, name, extra = {}) => ({
  userId: id,
  name,
  designation: 'Developer',
  avatarUrl: null,
  userStatus: 'active',
  ...extra,
});
const ANKIT = person(12, 'Ankit Verma');
const KARAN = person(13, 'karan Mehta');
const ZOE = person(14, 'Zoe Das');

let ids = 0;
const nextId = () => {
  ids += 1;
  return ids;
};
const line = (title, status = 'done', extra = {}) => ({ title, status, ...extra });

/** listDayLines rows for one submitted report: entries [{ project, minutes, lines }]. */
function report(who, entries, { date = PAST, at = '2026-12-09T13:12:00Z', ...extra } = {}) {
  const reportId = nextId();
  const totalMinutes = entries.reduce((sum, entry) => sum + entry.minutes, 0);
  const base = {
    reportId,
    ...who,
    totalMinutes,
    firstSubmittedAt: new Date(at),
    submittedAt: new Date(at),
    revision: 1,
    ...extra,
  };
  return entries.flatMap(({ project, minutes, lines = [] }) => {
    const entry = {
      entryId: nextId(),
      minutes,
      projectId: null,
      projectName: null,
      projectColor: null,
      projectPmId: null,
      requestId: null,
      requestName: null,
      ...project,
    };
    const empty = { taskId: null, title: null, status: null, firstReportedOn: null };
    if (!lines.length) return [{ ...base, ...entry, ...empty, projectTaskId: null }];
    return lines.map((item) => ({
      ...base,
      ...entry,
      taskId: nextId(),
      firstReportedOn: date,
      projectTaskId: null,
      taskPriority: null,
      taskTitle: null,
      taskProjectId: null,
      carryClosedAt: null,
      carryClosedReason: null,
      ...item,
    }));
  });
}

function view({ lines = [], people = [], date = PAST, at, viewer = PM, ...rest } = {}) {
  const state = { date, group: 'person', mine: false, blocked: false, ...rest.state };
  return dailyReportsView({
    lines,
    people,
    day: rest.day ?? { isWorkingDay: true, holiday: null },
    watch: rest.watch ?? null,
    ctx: ctxAt(at),
    state,
    viewer,
    capped: rest.capped ?? false,
    previousWorkingDay: rest.previousWorkingDay ?? null,
  });
}

const titles = (data) => data.groups.map((group) => group.title);
const lineTitles = (group) => group.lines.map((item) => item.title);

const DAY = [
  ...report(KARAN, [
    { project: STORE, minutes: 270, lines: [line('Footer links'), line('Images', 'blocked')] },
    { project: APP, minutes: 195, lines: [line('Cart', 'in_progress'), line('Login', 'blocked')] },
  ]),
  ...report(ZOE, [{ project: LOGO, minutes: 150, lines: [line('Sketches')] }]),
  ...report(ANKIT, [
    { project: SEO, minutes: 0, lines: [line('Schema markup', 'blocked')] },
    { project: STORE, minutes: 420, lines: [line('Order export', 'in_progress')] },
  ]),
];

describe('By person', () => {
  it('lists people A to Z with their hours per entry and the day total', () => {
    const data = view({ lines: DAY });
    expect(titles(data)).toEqual(['Ankit Verma', 'karan Mehta', 'Zoe Das']);
    const [ankit, karan] = data.groups;
    expect(ankit).toMatchObject({
      kind: 'person',
      href: '/team/12',
      total: '7h',
      edited: false,
      noLines: false,
      project: null,
      person: {
        id: 12,
        name: 'Ankit Verma',
        initials: 'AV',
        designation: 'Developer',
        inactive: false,
      },
    });
    expect(ankit.parts).toEqual([
      {
        key: expect.any(String),
        label: { name: 'Acme-seo', color: 'violet', requested: false },
        hours: 'no hours',
      },
      {
        key: expect.any(String),
        label: { name: 'acme-store', color: 'green', requested: false },
        hours: '7h',
      },
    ]);
    expect(karan.parts.map((part) => part.hours)).toEqual(['4h 30m', '3h 15m']);
    expect(karan.total).toBe('7h 45m');
  });

  it('sorts lines Blocked, In progress, Done, then the report’s order', () => {
    const [, karan] = view({ lines: DAY }).groups;
    expect(lineTitles(karan)).toEqual(['Images', 'Login', 'Cart', 'Footer links']);
    expect(karan.lines[0]).toMatchObject({
      status: 'blocked',
      project: {
        id: 11,
        name: 'acme-store',
        color: 'green',
        requested: false,
        href: '/projects/11',
      },
      person: { id: 13, name: 'karan Mehta', initials: 'KM', href: '/team/13' },
      task: null,
      extras: [],
    });
  });

  it('breaks a name tie by the person id', () => {
    const twin = person(5, 'Ankit Verma');
    const data = view({
      lines: [
        ...report(ANKIT, [{ project: STORE, minutes: 60 }]),
        ...report(twin, [{ project: STORE, minutes: 60 }]),
      ],
    });
    expect(data.groups.map((group) => group.person.id)).toEqual([5, 12]);
  });

  it('shows a requested project as "Name (requested)", with no colour', () => {
    const zoe = view({ lines: DAY }).groups[2];
    expect(zoe.parts[0].label).toEqual({ name: 'Logo refresh', color: null, requested: true });
    expect(zoe.lines[0].project).toEqual({
      id: null,
      name: 'Logo refresh',
      color: null,
      requested: true,
      href: null,
    });
  });
});

describe('By project', () => {
  const data = view({ lines: DAY, state: { group: 'project' } });

  it('lists projects A to Z, requested projects last', () => {
    expect(titles(data)).toEqual([
      'acme-app',
      'Acme-seo',
      'acme-store',
      'Logo refresh (requested)',
    ]);
    expect(data.groups[3]).toMatchObject({
      href: null,
      project: { id: null, requested: true, color: null },
    });
    expect(data.groups[0]).toMatchObject({
      kind: 'project',
      href: '/projects/12',
      person: null,
      edited: false,
    });
  });

  it('shows the hours per person A to Z, the total and how many people', () => {
    const store = data.groups[2];
    expect(store.parts.map((part) => [part.label.name, part.hours])).toEqual([
      ['Ankit Verma', '7h'],
      ['karan Mehta', '4h 30m'],
    ]);
    expect(store.parts[0].label).toEqual({ name: 'Ankit Verma', initials: 'AV', avatarUrl: null });
    expect(store).toMatchObject({ total: '11h 30m', meta: '2 people' });
    expect(data.groups[1]).toMatchObject({ total: '0h', meta: '1 person' });
    expect(data.groups[1].parts[0].hours).toBe('no hours');
  });

  it('sorts lines by status, then person A to Z, then the report’s order', () => {
    const store = data.groups[2];
    expect(lineTitles(store)).toEqual(['Images', 'Order export', 'Footer links']);
    expect(store.lines[1].person).toMatchObject({ name: 'Ankit Verma', href: '/team/12' });
  });
});

describe('filters', () => {
  it('My projects keeps the PM’s entries; the day total stays', () => {
    const data = view({ lines: DAY, state: { mine: true } });
    expect(titles(data)).toEqual(['Ankit Verma', 'karan Mehta']);
    const karan = data.groups[1];
    expect(karan.parts.map((part) => part.label.name)).toEqual(['acme-store']);
    expect(karan.total).toBe('7h 45m');
    expect(lineTitles(karan)).toEqual(['Images', 'Footer links']);
    expect(data.counts).toEqual({ reports: 2, blocked: 2, submittedAll: 3 });
    expect(data.subtitle).toBe('2 reports on your projects · 2 blocked tasks');
    const byProject = view({ lines: DAY, state: { mine: true, group: 'project' } });
    expect(titles(byProject)).toEqual(['Acme-seo', 'acme-store']);
  });

  it('My projects is off for anyone who isn’t a PM', () => {
    const data = view({ lines: DAY, viewer: ADMIN, state: { mine: true } });
    expect(data.canMine).toBe(false);
    expect(data.state.mine).toBe(false);
    expect(titles(data)).toHaveLength(3);
    expect(view({ lines: DAY }).canMine).toBe(true);
  });

  it('Blocked only keeps blocked lines and the groups with one; hours stay', () => {
    const data = view({ lines: DAY, state: { blocked: true } });
    expect(titles(data)).toEqual(['Ankit Verma', 'karan Mehta']);
    expect(lineTitles(data.groups[0])).toEqual(['Schema markup']); // a planned entry's blocker counts
    expect(data.groups[1].parts).toHaveLength(2);
    const byProject = view({ lines: DAY, state: { blocked: true, group: 'project' } });
    expect(titles(byProject)).toEqual(['acme-app', 'Acme-seo', 'acme-store']);
  });

  it('counts the pill after My projects and before Blocked only', () => {
    expect(view({ lines: DAY }).counts.blocked).toBe(3);
    expect(view({ lines: DAY, state: { blocked: true } }).counts.blocked).toBe(3);
    expect(view({ lines: DAY, state: { mine: true, blocked: true } }).counts.blocked).toBe(2);
  });

  it('writes the subtitle', () => {
    expect(view({ lines: DAY }).subtitle).toBe('3 reports · 3 blocked tasks');
    const one = report(ZOE, [{ project: STORE, minutes: 60, lines: [line('A', 'blocked')] }]);
    expect(view({ lines: one }).subtitle).toBe('1 report · 1 blocked task');
    expect(view({ lines: report(ZOE, [{ project: STORE, minutes: 60 }]) }).subtitle).toBe(
      '1 report',
    );
  });
});

describe('lines and heads', () => {
  it('says "First reported" only before the date and only for open lines', () => {
    const rows = report(ANKIT, [
      {
        project: STORE,
        minutes: 60,
        lines: [
          line('Open since Monday', 'in_progress', { firstReportedOn: '2026-12-07' }),
          line('Blocked since Monday', 'blocked', { firstReportedOn: '2026-12-07' }),
          line('Done since Monday', 'done', { firstReportedOn: '2026-12-07' }),
          line('New today', 'in_progress'),
        ],
      },
    ]);
    const extras = Object.fromEntries(
      view({ lines: rows }).groups[0].lines.map((item) => [item.title, item.extras]),
    );
    expect(extras).toEqual({
      'Blocked since Monday': ['First reported Mon, 7 Dec'],
      'Open since Monday': ['First reported Mon, 7 Dec'],
      'New today': [],
      'Done since Monday': [],
    });
  });

  it('adds the closed note after it', () => {
    const closedAt = new Date('2026-12-10T05:00:00Z');
    const rows = report(ANKIT, [
      {
        project: STORE,
        minutes: 60,
        lines: [
          line('Alt text', 'in_progress', {
            firstReportedOn: '2026-12-07',
            carryClosedReason: 'done',
            carryClosedAt: closedAt,
          }),
          line('Old invoices', 'in_progress', {
            carryClosedReason: 'dropped',
            carryClosedAt: closedAt,
          }),
        ],
      },
    ]);
    expect(view({ lines: rows }).groups[0].lines.map((item) => item.extras)).toEqual([
      ['First reported Mon, 7 Dec', 'Marked done on Thu, 10 Dec'],
      ['Marked not needed on Thu, 10 Dec'],
    ]);
  });

  it('links a line to its priority task while the task exists', () => {
    const task = { projectTaskId: 95, taskPriority: 'p1', taskTitle: 'Go live', taskProjectId: 11 };
    const gone = { projectTaskId: 96, taskPriority: null, taskTitle: null, taskProjectId: null };
    const rows = report(ANKIT, [
      {
        project: STORE,
        minutes: 60,
        lines: [line('Launch', 'done', task), line('Old', 'done', gone)],
      },
    ]);
    const [linked, deleted] = view({ lines: rows }).groups[0].lines;
    expect(linked.task).toEqual({
      priority: 'p1',
      title: 'Go live',
      href: '/projects/11?task=95',
      label: 'Open the P1 task Go live',
    });
    expect(deleted.task).toBeNull();
  });

  it('says when the report was first submitted, and Edited', () => {
    const same = report(ANKIT, [{ project: STORE, minutes: 60 }], { at: '2026-12-09T13:12:00Z' });
    const later = report(KARAN, [{ project: STORE, minutes: 60 }], {
      at: '2026-12-10T04:10:00Z',
      revision: 2,
    });
    const firstOnly = report(ZOE, [{ project: STORE, minutes: 60 }], {
      firstSubmittedAt: null,
      submittedAt: new Date('2026-12-09T12:00:00Z'),
    });
    const groups = view({ lines: [...same, ...later, ...firstOnly] }).groups;
    expect(groups.map((group) => [group.meta, group.edited])).toEqual([
      ['Submitted 6:42 PM', false],
      ['Submitted Thu, 10 Dec, 9:40 AM', true],
      ['Submitted 5:30 PM', false],
    ]);
  });

  it('marks a person deactivated since', () => {
    const rows = report(person(20, 'Old Hand', { userStatus: 'deactivated' }), [
      { project: STORE, minutes: 60 },
    ]);
    expect(view({ lines: rows }).groups[0].person.inactive).toBe(true);
  });

  it('says "No tasks in this report." with the default filters only, and skips blank titles', () => {
    const rows = report(ANKIT, [{ project: STORE, minutes: 480, lines: [line('   ')] }]);
    expect(view({ lines: rows }).groups[0]).toMatchObject({ lines: [], noLines: true });
    expect(view({ lines: rows, state: { mine: true } }).groups[0].noLines).toBe(false);
  });
});

describe('empty states', () => {
  const none = (extra) => view({ lines: [], ...extra }).empty;

  it('offers the last working day on a morning with no report yet', () => {
    expect(none({ date: TODAY, previousWorkingDay: PAST, state: { group: 'project' } })).toEqual({
      title: 'No reports in yet today.',
      body: 'Reports come in at the end of the day.',
      action: { label: 'Show Wed, 9 Dec', href: '/daily-reports?date=2026-12-09&group=project' },
    });
    expect(none({ date: TODAY }).action).toBeNull();
  });

  it('says a past working day, a day off and a holiday had none', () => {
    expect(none({})).toEqual({
      title: 'No reports for Wed, 9 Dec.',
      body: 'Nobody submitted a report for this day.',
      action: null,
    });
    const off = { isWorkingDay: false, holiday: null };
    expect(none({ date: '2026-12-12', day: off })).toEqual({
      title: 'No reports for Sat, 12 Dec.',
      body: 'Not a working day.',
      action: null,
    });
    const diwali = { isWorkingDay: false, holiday: { id: 1, name: 'Diwali' } };
    expect(none({ day: diwali }).body).toBe('Holiday: Diwali.');
  });

  it('says what the filters left out', () => {
    const blockedFree = report(ZOE, [{ project: APP, minutes: 60, lines: [line('A')] }]);
    expect(view({ lines: blockedFree, state: { mine: true } }).empty).toEqual({
      title: 'No reports on your projects.',
      body: "Turn off My projects to see everyone's.",
      action: null,
    });
    expect(view({ lines: blockedFree, state: { blocked: true } }).empty).toEqual({
      title: 'Nothing blocked.',
      body: 'No task in these reports is marked Blocked.',
      action: null,
    });
    expect(view({ lines: blockedFree, state: { mine: true, blocked: true } }).empty).toEqual({
      title: 'Nothing blocked on your projects.',
      body: "Turn off My projects to see everyone's.",
      action: null,
    });
    expect(view({ lines: DAY }).empty).toBeNull();
  });
});

describe('Not in yet', () => {
  const tracked = (id, name, extra = {}) => ({
    id,
    name,
    avatarUrl: null,
    attendanceId: null,
    reportStatus: null,
    ...extra,
  });
  const PEOPLE = [
    tracked(30, 'Simran Kaur', { attendanceId: 1 }),
    tracked(31, 'ankit Verma', { attendanceId: 2, reportStatus: 'draft' }),
    tracked(32, 'Neha Gupta', { attendanceId: 3, reportStatus: 'submitted' }),
    tracked(33, 'Rohit Jain'), // didn't check in: never listed
  ];

  it('says Due or Draft before the report time', () => {
    const data = view({ people: PEOPLE, date: TODAY, at: MORNING }).notInYet;
    expect(data.subtitle).toBe('Checked in, report not sent yet. Due at 6:30 PM.');
    expect(data.count).toBe('2 people');
    expect(data.items).toEqual([
      {
        id: 31,
        name: 'ankit Verma',
        initials: 'AV',
        avatarUrl: null,
        href: '/team/31',
        tag: { label: 'Draft', tone: 'neutral' },
      },
      {
        id: 30,
        name: 'Simran Kaur',
        initials: 'SK',
        avatarUrl: null,
        href: '/team/30',
        tag: { label: 'Due 6:30 PM', tone: 'neutral' },
      },
    ]);
  });

  it('says Missing from the report time, and on a past date', () => {
    const evening = view({ people: PEOPLE, date: TODAY, at: EVENING }).notInYet;
    expect(evening.subtitle).toBe('Checked in, report not sent.');
    expect(evening.items.map((item) => item.tag)).toEqual([
      { label: 'Missing', tone: 'red' },
      { label: 'Missing', tone: 'red' },
    ]);
    const past = view({ people: PEOPLE.slice(0, 1), date: PAST, at: MORNING }).notInYet;
    expect(past.subtitle).toBe('Checked in on Wed, 9 Dec, no report sent.');
    expect(past.count).toBe('1 person');
    expect(past.items[0].tag).toEqual({ label: 'Missing', tone: 'red' });
  });

  it('has its own words when nobody is left', () => {
    const sent = [tracked(32, 'Neha Gupta', { attendanceId: 3, reportStatus: 'submitted' })];
    const today = view({ people: sent, date: TODAY }).notInYet;
    expect(today).toMatchObject({
      items: [],
      count: null,
      emptyText: 'Everyone who checked in has sent their report.',
    });
    expect(view({ people: [tracked(33, 'Rohit Jain')], date: TODAY }).notInYet.emptyText).toBe(
      'Nobody has checked in yet.',
    );
    expect(view({ people: sent }).notInYet.emptyText).toBe(
      'Everyone who checked in sent their report.',
    );
    const off = view({ day: { isWorkingDay: false, holiday: null } }).notInYet;
    expect(off).toMatchObject({
      subtitle: '',
      emptyText: 'Not a working day. Nobody is expected in.',
    });
    const diwali = { isWorkingDay: false, holiday: { id: 1, name: 'Diwali' } };
    expect(view({ day: diwali }).notInYet.emptyText).toBe(
      'Holiday: Diwali. Nobody is expected in.',
    );
  });

  it('is never filtered', () => {
    const filtered = view({ people: PEOPLE, date: TODAY, state: { mine: true, blocked: true } });
    expect(filtered.notInYet.items).toHaveLength(2);
  });
});

describe('the live words, links and caps', () => {
  it('says what a toolbar press shows', () => {
    expect(view({ lines: DAY }).liveText).toBe('3 reports shown.');
    expect(view({ lines: DAY, state: { group: 'project' } }).liveText).toBe('4 projects shown.');
    expect(view({ lines: DAY, state: { blocked: true } }).liveText).toBe('3 blocked tasks shown.');
    expect(
      view({ lines: DAY, state: { mine: true, blocked: true, group: 'project' } }).liveText,
    ).toBe('2 blocked tasks shown.');
    const one = report(ZOE, [{ project: STORE, minutes: 60, lines: [line('A', 'blocked')] }]);
    expect(view({ lines: one }).liveText).toBe('1 report shown.');
    expect(view({ lines: one, state: { group: 'project' } }).liveText).toBe('1 project shown.');
    expect(view({ lines: one, state: { blocked: true } }).liveText).toBe('1 blocked task shown.');
    const calm = report(ZOE, [{ project: APP, minutes: 60, lines: [line('A')] }]);
    expect(view({ lines: calm, state: { blocked: true } }).liveText).toBe('Nothing blocked.');
    expect(view({ lines: calm, state: { mine: true } }).liveText).toBe('No reports match.');
  });

  it('writes the day links with the filters kept', () => {
    const past = view({ state: { group: 'project', blocked: true } });
    expect(past.links).toEqual({
      prev: '/daily-reports?date=2026-12-08&group=project&blocked=1',
      next: '/daily-reports?group=project&blocked=1',
      today: '/daily-reports?group=project&blocked=1',
    });
    const today = view({ date: TODAY });
    expect(today.links).toEqual({
      prev: '/daily-reports?date=2026-12-09',
      next: null,
      today: '/daily-reports',
    });
    expect(today).toMatchObject({
      isToday: true,
      isWorkingDay: true,
      holidayName: null,
      today: TODAY,
    });
    const diwali = view({ day: { isWorkingDay: false, holiday: { id: 1, name: 'Diwali' } } });
    expect(diwali).toMatchObject({ isWorkingDay: false, holidayName: 'Diwali', isToday: false });
  });

  it('shows the first 3,000 lines of a day and says so', () => {
    const many = report(ANKIT, [
      {
        project: STORE,
        minutes: 60,
        lines: Array.from({ length: DAY_LINES_SHOWN + 1 }, (_, i) => line(`L${i}`)),
      },
    ]);
    const data = view({ lines: many, capped: true });
    expect(data.capped).toBe(true);
    expect(data.groups[0].lines).toHaveLength(3000);
    expect(view({ lines: DAY }).capped).toBe(false);
  });

  it('draws Tasks to watch on today only, filtered like the reports', () => {
    const open = (id, status, projectPmId) => ({
      id,
      title: `Open ${id}`,
      status,
      firstReportedOn: '2026-11-30',
      workDate: PAST,
      projectTaskId: null,
      userId: 12,
      userName: 'Ankit Verma',
      avatarUrl: null,
      projectId: 11,
      requestId: null,
      projectName: 'acme-store',
      color: 'green',
      projectPmId,
    });
    const watch = { rows: [open(1, 'in_progress', 2), open(2, 'blocked', 3)], holidays: new Set() };
    const today = view({ date: TODAY, watch }).watch;
    expect(today.items.map((item) => item.id)).toEqual([2, 1]);
    expect(today).toMatchObject({
      countText: '2 tasks',
      subtitle: 'Blocked first, then in progress for 5 days or more. Oldest first.',
      emptyBody: 'Nothing is blocked, and no task has been in progress for 5 days or more.',
      capped: false,
    });
    expect(view({ date: TODAY, watch, state: { mine: true } }).watch.countText).toBe('1 task');
    expect(
      view({ date: TODAY, watch, state: { blocked: true } }).watch.items.map((item) => item.id),
    ).toEqual([2]);
    expect(view({ date: TODAY, watch: { rows: [], holidays: new Set() } }).watch.countText).toBe(
      '',
    );
    expect(view({ date: PAST, watch }).watch).toBeNull();
  });
});

describe('a day in another year (CONTRACT 30 Copy)', () => {
  // Monday 5 January 2027, looking back at Thursday 31 December 2026.
  const JAN = '2027-01-05';
  const DEC = '2026-12-31';
  const janView = ({ lines = [], people = [], date = DEC, ...rest } = {}) =>
    dailyReportsView({
      lines,
      people,
      day: { isWorkingDay: true, holiday: null },
      watch: rest.watch ?? null,
      ctx: { settings: SETTINGS, tz: TZ, now: dayjs.utc('2027-01-05T13:22:00Z'), today: JAN },
      state: { date, group: 'person', mine: false, blocked: false },
      viewer: PM,
      capped: false,
      previousWorkingDay: rest.previousWorkingDay ?? null,
    });

  it('gives the empty state, Not in yet and the morning button the year', () => {
    expect(janView().empty.title).toBe('No reports for Thu, 31 Dec 2026.');
    const people = [{ id: 30, name: 'Simran Kaur', avatarUrl: null, attendanceId: 1 }];
    expect(janView({ people }).notInYet.subtitle).toBe(
      'Checked in on Thu, 31 Dec 2026, no report sent.',
    );
    expect(janView({ date: JAN, previousWorkingDay: DEC }).empty.action.label).toBe(
      'Show Thu, 31 Dec 2026',
    );
    expect(janView({ date: '2027-01-04' }).empty.title).toBe('No reports for Mon, 4 Jan.');
  });

  it('gives "First reported", the closed note and "Submitted" the year', () => {
    const rows = report(
      ANKIT,
      [
        {
          project: STORE,
          minutes: 60,
          lines: [
            line('Carried over', 'in_progress', {
              firstReportedOn: '2026-12-28',
              carryClosedReason: 'done',
              carryClosedAt: new Date('2026-12-30T05:00:00Z'),
            }),
          ],
        },
      ],
      { date: '2027-01-04', at: '2027-01-04T13:12:00Z' },
    ).map((item) => ({ ...item, firstReportedOn: '2026-12-28' }));
    const late = report(KARAN, [{ project: STORE, minutes: 60 }], { at: '2027-01-04T04:10:00Z' });
    const [ankit, karan] = janView({ lines: [...rows, ...late], date: DEC }).groups;
    expect(ankit.lines[0].extras).toEqual([
      'First reported Mon, 28 Dec 2026',
      'Marked done on Wed, 30 Dec 2026',
    ]);
    expect(karan.meta).toBe('Submitted Mon, 4 Jan, 9:40 AM');
    const sameYear = janView({ lines: rows, date: '2027-01-04' }).groups[0];
    expect(sameYear.meta).toBe('Submitted 6:42 PM');
  });

  it('gives Tasks to watch the year in its meta line', () => {
    const watch = {
      rows: [
        {
          id: 1,
          title: 'Schema markup',
          status: 'blocked',
          firstReportedOn: '2026-12-28',
          workDate: '2027-01-04',
          projectTaskId: null,
          userId: 12,
          userName: 'Ankit Verma',
          avatarUrl: null,
          projectId: 13,
          requestId: null,
          projectName: 'acme-seo',
          color: 'violet',
          projectPmId: 2,
        },
      ],
      holidays: new Set(),
    };
    const data = janView({ date: JAN, watch });
    expect(data.watch.items[0].meta).toBe('Reported Mon, 28 Dec 2026 to Mon, 4 Jan');
  });
});
