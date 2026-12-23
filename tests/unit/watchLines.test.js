// Tasks to watch across the team (CONTRACT 30, Item 4; Tests, R): every open blocked line is kept
// at any age; an in-progress line only once it is stuck (the 5-day setting: 4 working days not, 5
// yes; a holiday in between doesn't count); labels through watchLine; the meta line for one day
// and for two; blocked first, then the stuck lines, each band oldest first with ties by the latest
// day and the id; the title links to the task, else to the person (who then isn't linked again);
// My projects and Blocked only; the cap; a day in another year gains its year; the tags are worked
// out once per status and first day, not once per row (the page redraws every minute). Pure, so
// the attendance module is mocked; watchLine is watched, not changed.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '@/lib/time';

vi.mock('@/modules/attendance', () => ({ attendance: {} }));
vi.mock('@/modules/dashboard/employeeTasks', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, watchLine: vi.fn(real.watchLine) };
});

const { WATCH_LIMIT, reportedMeta, watchList } = await import('@/modules/dashboard/watchLines');
const { watchLine } = await import('@/modules/dashboard/employeeTasks');

// Thursday 10 December 2026, Monday to Friday, stuck at 5 working days.
const TODAY = '2026-12-10';
const SETTINGS = { workingDays: [1, 2, 3, 4, 5], stuckTaskDays: 5 };
const PM = 2;

let nextId = 100;
function row(overrides = {}) {
  nextId += 1;
  return {
    id: nextId,
    title: `Line ${nextId}`,
    status: 'in_progress',
    firstReportedOn: '2026-12-03',
    workDate: '2026-12-09',
    projectTaskId: null,
    userId: 12,
    userName: 'Ankit Verma',
    avatarUrl: null,
    projectId: 3,
    requestId: null,
    projectName: 'acme-seo',
    color: 'violet',
    projectPmId: PM,
    ...overrides,
  };
}

const list = (rows, options = {}) =>
  watchList(rows, { today: TODAY, settings: SETTINGS, holidays: new Set(), ...options });
const ids = (result) => result.items.map((item) => item.id);

describe('watchList: what is kept', () => {
  it('keeps a blocked line at any age, even reported today', () => {
    const today = row({ status: 'blocked', firstReportedOn: TODAY, workDate: TODAY });
    const old = row({ status: 'blocked', firstReportedOn: '2026-11-20' });
    const result = list([old, today]);
    expect(ids(result)).toEqual([old.id, today.id]);
    expect(result.items[1].tag).toEqual({ label: 'Blocked', tone: 'red' });
    expect(result.items[1].status).toBe('blocked');
  });

  it('keeps an in-progress line only once it is stuck (5 working days)', () => {
    const four = row({ firstReportedOn: '2026-12-04' }); // Fri: Mon, Tue, Wed, Thu passed
    const five = row({ firstReportedOn: '2026-12-03' }); // Thu: five working days passed
    const result = list([five, four]);
    expect(ids(result)).toEqual([five.id]);
    expect(result.items[0].tag).toEqual({ label: 'In progress 6 days', tone: 'marigold' });
    expect(result.items[0].status).toBe('in_progress');
  });

  it("doesn't count a holiday in between", () => {
    const holidays = new Set(['2026-12-08']);
    const notYet = row({ firstReportedOn: '2026-12-03' }); // 4 working days with the holiday
    const stuck = row({ firstReportedOn: '2026-12-02' });
    const result = list([stuck, notYet], { holidays });
    expect(ids(result)).toEqual([stuck.id]);
    expect(result.items[0].tag.label).toBe('In progress 6 days');
  });

  it('follows the setting in the words', () => {
    const result = list([], { settings: { ...SETTINGS, stuckTaskDays: 1 } });
    expect(result.subtitle).toBe(
      'Blocked first, then in progress for 1 day or more. Oldest first.',
    );
    expect(result.emptyBody).toBe(
      'Nothing is blocked, and no task has been in progress for 1 day or more.',
    );
    expect(list([]).subtitle).toBe(
      'Blocked first, then in progress for 5 days or more. Oldest first.',
    );
    expect(list([]).emptyBody).toBe(
      'Nothing is blocked, and no task has been in progress for 5 days or more.',
    );
    expect(list([])).toMatchObject({ items: [], total: 0, capped: false });
  });

  it('leaves out a line with a blank title', () => {
    expect(list([row({ status: 'blocked', title: '   ' })]).items).toEqual([]);
  });
});

describe('watchList: order', () => {
  it('puts blocked lines first, then the stuck ones, each band oldest first', () => {
    const stuckOld = row({ firstReportedOn: '2026-11-25' });
    const stuckNew = row({ firstReportedOn: '2026-12-03' });
    const blockedNew = row({ status: 'blocked', firstReportedOn: '2026-12-09' });
    const blockedOld = row({ status: 'blocked', firstReportedOn: '2026-12-01' });
    const result = list([stuckOld, blockedOld, stuckNew, blockedNew]);
    expect(ids(result)).toEqual([blockedOld.id, blockedNew.id, stuckOld.id, stuckNew.id]);
    expect(result.total).toBe(4);
  });

  it('breaks ties by the latest day, then the line id', () => {
    const a = row({ status: 'blocked', firstReportedOn: '2026-12-01', workDate: '2026-12-09' });
    const b = row({ status: 'blocked', firstReportedOn: '2026-12-01', workDate: '2026-12-08' });
    const c = row({ status: 'blocked', firstReportedOn: '2026-12-01', workDate: '2026-12-08' });
    expect(ids(list([a, c, b]))).toEqual([b.id, c.id, a.id]);
  });
});

describe('watchList: links and words', () => {
  it('says "Reported" with one day or two', () => {
    expect(reportedMeta('2026-12-09', '2026-12-09')).toBe('Reported Wed, 9 Dec');
    expect(reportedMeta('2026-12-01', '2026-12-09')).toBe('Reported Tue, 1 Dec to Wed, 9 Dec');
    const one = row({ status: 'blocked', firstReportedOn: '2026-12-09', workDate: '2026-12-09' });
    const two = row({ status: 'blocked', firstReportedOn: '2026-12-01', workDate: '2026-12-09' });
    const result = list([one, two]);
    expect(result.items.map((item) => item.meta)).toEqual([
      'Reported Tue, 1 Dec to Wed, 9 Dec',
      'Reported Wed, 9 Dec',
    ]);
  });

  it('links the title to the task, and the person by name', () => {
    const linked = row({ status: 'blocked', projectTaskId: 41, avatarUrl: 'https://x/a.png' });
    const [item] = list([linked]).items;
    expect(item).toEqual({
      id: linked.id,
      status: 'blocked',
      tag: { label: 'Blocked', tone: 'red' },
      title: linked.title,
      href: '/projects/3?task=41',
      meta: 'Reported Thu, 3 Dec to Wed, 9 Dec',
      person: {
        id: 12,
        name: 'Ankit Verma',
        initials: 'AV',
        avatarUrl: 'https://x/a.png',
        href: '/team/12',
        linked: true,
      },
      project: { name: 'acme-seo', color: 'violet', requested: false },
    });
  });

  it('links the title to the person without a task, and then not the name', () => {
    const [item] = list([row({ status: 'blocked' })]).items;
    expect(item.href).toBe('/team/12');
    expect(item.person).toMatchObject({ href: '/team/12', linked: false });
  });

  it('marks a requested project, with no colour', () => {
    const request = row({ status: 'blocked', projectId: null, requestId: 4, color: null });
    const [item] = list([{ ...request, projectName: 'Logo refresh', projectPmId: null }]).items;
    expect(item.project).toEqual({ name: 'Logo refresh', color: null, requested: true });
    expect(item.href).toBe('/team/12');
  });
});

describe('watchList: a day in another year', () => {
  it('gives the year to a day outside the current year only', () => {
    expect(reportedMeta('2025-12-28', '2026-01-02', '2026-01-05')).toBe(
      'Reported Sun, 28 Dec 2025 to Fri, 2 Jan',
    );
    expect(reportedMeta('2025-12-31', '2025-12-31', '2026-01-05')).toBe(
      'Reported Wed, 31 Dec 2025',
    );
    expect(reportedMeta('2026-01-02', null, '2026-01-05')).toBe('Reported Fri, 2 Jan');
    expect(reportedMeta('2025-12-31', '2025-12-31')).toBe('Reported Wed, 31 Dec');
  });

  it('writes it on the card in January', () => {
    const late = row({ status: 'blocked', firstReportedOn: '2025-12-28', workDate: '2026-01-02' });
    const [item] = watchList([late], {
      today: '2026-01-05',
      settings: SETTINGS,
      holidays: new Set(),
    }).items;
    expect(item.meta).toBe('Reported Sun, 28 Dec 2025 to Fri, 2 Jan');
  });
});

describe('watchList: the work per render', () => {
  // a block body: a function returned from beforeEach would run as its clean-up
  beforeEach(() => {
    watchLine.mockClear();
  });

  /** 500 lines over 30 first days, blocked and in progress, as a busy team's minute redraw. */
  function busyTeam() {
    return Array.from({ length: WATCH_LIMIT }, (_, index) =>
      row({
        status: index % 3 === 0 ? 'blocked' : 'in_progress',
        firstReportedOn: addDays(TODAY, -(index % 30)),
        workDate: addDays(TODAY, -(index % 4)),
        projectTaskId: index % 2 ? 900 + index : null,
      }),
    );
  }

  it('labels each status and first day once, not each row', () => {
    const rows = busyTeam();
    const result = list(rows);
    // 30 first days x 2 statuses at most, never once per row (500)
    expect(watchLine.mock.calls.length).toBeLessThanOrEqual(60);
    expect(result.total).toBeGreaterThan(100);
  });

  it('gives every row the tag, flags and link watchLine gives it alone', () => {
    const rows = busyTeam();
    const ctx = { today: TODAY, settings: SETTINGS };
    const byId = new Map(list(rows).items.map((item) => [item.id, item]));
    for (const one of rows) {
      const line = watchLine(one, ctx, new Set());
      const item = byId.get(one.id);
      expect(Boolean(item), `row ${one.id} kept`).toBe(line.blocked || line.stuck);
      if (!item) continue;
      expect(item.tag).toEqual({ label: line.label, tone: line.tone });
      const task = line.projectTaskId ? `/projects/3?task=${line.projectTaskId}` : '/team/12';
      expect(item.href).toBe(task);
    }
  });
});

describe('watchList: filters and the cap', () => {
  const mine = row({ status: 'blocked' });
  const other = row({ status: 'blocked', projectPmId: 9 });
  const request = row({ status: 'blocked', projectId: null, requestId: 4, projectPmId: null });
  const stuck = row({ firstReportedOn: '2026-11-30' });

  it('keeps only the viewer’s projects with My projects', () => {
    const result = list([mine, other, request, stuck], { viewerId: PM, mine: true });
    expect(ids(result)).toEqual([mine.id, stuck.id]);
    expect(ids(list([mine, other, request], { viewerId: null, mine: true }))).toEqual([]);
  });

  it('keeps only blocked lines with Blocked only', () => {
    expect(ids(list([stuck, mine, other], { blocked: true }))).toEqual([mine.id, other.id]);
    expect(ids(list([stuck, mine, other], { viewerId: PM, mine: true, blocked: true }))).toEqual([
      mine.id,
    ]);
  });

  it('reads the oldest 500 and says it was cut', () => {
    const rows = Array.from({ length: WATCH_LIMIT + 1 }, () => row({ status: 'blocked' }));
    const result = list(rows);
    expect(result.capped).toBe(true);
    expect(result.items).toHaveLength(500);
    expect(list(rows.slice(0, 500)).capped).toBe(false);
  });
});
