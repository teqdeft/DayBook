// Tasks to watch (CONTRACT 30, item 2): watchLine labels one open line the same way for the person
// page and the Daily reports page; blocked lines read "Blocked" (red) whatever their age, in
// progress lines "In progress N days" (the first day counted), marigold once stuck. tasksToWatch
// lists the person page's card: every blocked line first, then the in-progress lines as 1.14.
// Pure, so the attendance module (holidaysSince's read) is mocked.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/modules/attendance', () => ({ attendance: {} }));

const { TASK_LOOKBACK_DAYS, tasksToWatch, watchLine } =
  await import('@/modules/dashboard/employeeTasks');

// Thursday 10 December 2026, Monday to Friday, stuck at 5 working days.
const ctx = { today: '2026-12-10', settings: { workingDays: [1, 2, 3, 4, 5], stuckTaskDays: 5 } };

function row(overrides = {}) {
  return {
    id: 7,
    title: 'Schema markup for the product pages',
    status: 'in_progress',
    firstReportedOn: '2026-12-03',
    workDate: '2026-12-09',
    projectTaskId: 41,
    userId: 12,
    userName: 'Ankit Verma',
    avatarUrl: null,
    projectId: 3,
    requestId: null,
    projectName: 'seo',
    color: '#2563eb',
    projectPmId: 2,
    ...overrides,
  };
}

describe('watchLine (CONTRACT 30)', () => {
  it('gives every field of a stuck in-progress line', () => {
    expect(watchLine(row(), ctx, new Set())).toEqual({
      id: 7,
      title: 'Schema markup for the product pages',
      status: 'in_progress',
      blocked: false,
      stuck: true,
      days: 6,
      passed: 5,
      label: 'In progress 6 days',
      tone: 'marigold',
      project: { id: 3, name: 'seo', color: '#2563eb' },
      projectTaskId: 41,
      userId: 12,
      firstReportedOn: '2026-12-03',
      lastReportedOn: '2026-12-09',
    });
  });

  it('reads an in-progress line not stuck yet as neutral', () => {
    const line = watchLine(row({ firstReportedOn: '2026-12-04' }), ctx, new Set());
    expect(line).toMatchObject({ stuck: false, days: 5, passed: 4, tone: 'neutral' });
    expect(line.label).toBe('In progress 5 days');
  });

  it('says "1 day" on the first day', () => {
    const line = watchLine(row({ firstReportedOn: '2026-12-10' }), ctx, new Set());
    expect(line).toMatchObject({ days: 1, passed: 0, label: 'In progress 1 day', tone: 'neutral' });
  });

  it('never ages a line on a company holiday', () => {
    const line = watchLine(row(), ctx, new Set(['2026-12-08']));
    expect(line).toMatchObject({ stuck: false, days: 5, passed: 4, tone: 'neutral' });
  });

  it('reads a blocked line as red "Blocked" on its first day and when old, never stuck', () => {
    const fresh = watchLine(row({ status: 'blocked', firstReportedOn: '2026-12-10' }), ctx);
    expect(fresh).toMatchObject({ blocked: true, stuck: false, label: 'Blocked', tone: 'red' });
    const old = watchLine(row({ status: 'blocked', firstReportedOn: '2026-11-02' }), ctx);
    expect(old).toMatchObject({ blocked: true, stuck: false, label: 'Blocked', tone: 'red' });
    expect(old.days).toBeGreaterThan(5);
  });

  it('follows the stuck setting', () => {
    const one = { ...ctx, settings: { ...ctx.settings, stuckTaskDays: 1 } };
    expect(watchLine(row({ firstReportedOn: '2026-12-09' }), one).stuck).toBe(true);
    expect(watchLine(row({ firstReportedOn: '2026-12-10' }), one).stuck).toBe(false);
  });

  it('keeps a request line without a project id or task link', () => {
    const line = watchLine(
      row({ projectId: null, requestId: 5, projectTaskId: null, projectName: 'Logo refresh' }),
      ctx,
    );
    expect(line.project).toEqual({ id: null, name: 'Logo refresh', color: '#2563eb' });
    expect(line.projectTaskId).toBeNull();
  });

  it('leaves its input as it was', () => {
    const input = row();
    const copy = structuredClone(input);
    watchLine(input, ctx, new Set());
    expect(input).toEqual(copy);
  });

  it('looks back 30 calendar days', () => {
    expect(TASK_LOOKBACK_DAYS).toBe(30);
  });
});

describe('tasksToWatch on the person page (CONTRACT 30)', () => {
  // Rows in the read's order: oldest first report first, then the latest day, then the id.
  const rows = [
    row({ id: 1, title: 'Old stuck', firstReportedOn: '2026-12-01', workDate: '2026-12-09' }),
    row({ id: 2, title: 'Old blocked', status: 'blocked', firstReportedOn: '2026-12-02' }),
    row({ id: 3, title: 'Stuck too', firstReportedOn: '2026-12-03' }),
    row({ id: 4, title: 'Three days', firstReportedOn: '2026-12-08' }),
    row({ id: 5, title: 'Blocked today', status: 'blocked', firstReportedOn: '2026-12-10' }),
    row({ id: 6, title: 'Fresh', firstReportedOn: '2026-12-09' }),
  ];

  it('lists every blocked line first, red "Blocked", oldest first, even from today', () => {
    const watch = tasksToWatch(rows, ctx, new Set());
    expect(watch.items.map((item) => [item.title, item.label, item.tone])).toEqual([
      ['Old blocked', 'Blocked', 'red'],
      ['Blocked today', 'Blocked', 'red'],
      ['Old stuck', 'In progress 8 days', 'marigold'],
      ['Stuck too', 'In progress 6 days', 'marigold'],
      ['Three days', 'In progress 3 days', 'neutral'],
    ]);
    expect(watch.blockedCount).toBe(2);
    expect(watch.stuckCount).toBe(2);
  });

  it('keeps the in-progress lines as 1.14: from 2 working days, most days first, then id', () => {
    const same = [
      row({ id: 9, title: 'B', firstReportedOn: '2026-12-08' }),
      row({ id: 8, title: 'A', firstReportedOn: '2026-12-08' }),
      row({ id: 7, title: 'C', firstReportedOn: '2026-12-09' }),
    ];
    const watch = tasksToWatch(same, ctx, new Set());
    expect(watch.items.map((item) => [item.id, item.stuck, item.tone])).toEqual([
      [8, false, 'neutral'],
      [9, false, 'neutral'],
    ]);
  });

  it('counts stuck lines among the in-progress ones only', () => {
    const watch = tasksToWatch(
      [row({ id: 1, status: 'blocked', firstReportedOn: '2026-11-20' })],
      ctx,
      new Set(),
    );
    expect(watch).toMatchObject({ stuckCount: 0, blockedCount: 1 });
  });

  it('gives each item the watchLine fields without `passed`', () => {
    const [item] = tasksToWatch([rows[1]], ctx, new Set()).items;
    expect(item).toEqual({
      id: 2,
      title: 'Old blocked',
      status: 'blocked',
      blocked: true,
      stuck: false,
      days: 7,
      label: 'Blocked',
      tone: 'red',
      project: { id: 3, name: 'seo', color: '#2563eb' },
      projectTaskId: 41,
      userId: 12,
      firstReportedOn: '2026-12-02',
      lastReportedOn: '2026-12-09',
    });
  });

  it('words the subtitle and the empty text for the 5-day setting', () => {
    const watch = tasksToWatch([], ctx, new Set());
    expect(watch.items).toEqual([]);
    expect(watch.subtitle).toBe('Blocked first. In progress for 5 days or more are flagged');
    expect(watch.emptyText).toBe(
      'Nothing is blocked, and no task has been in progress for 3 working days or more.',
    );
    expect(watch.stuckTaskDays).toBe(5);
  });

  it('words them for the 1-day setting', () => {
    const one = { ...ctx, settings: { ...ctx.settings, stuckTaskDays: 1 } };
    const watch = tasksToWatch(rows, one, new Set());
    expect(watch.subtitle).toBe('Blocked first. In progress for 1 day or more are flagged');
    expect(watch.emptyText).toBe(
      'Nothing is blocked, and no task has been in progress for 2 working days or more.',
    );
    expect(watch.items.map((item) => item.id)).toEqual([2, 5, 1, 3, 4, 6]);
    expect(watch.stuckCount).toBe(4);
  });

  it('skips company holidays when it ages a line', () => {
    const watch = tasksToWatch([rows[2]], ctx, new Set(['2026-12-08']));
    expect(watch.items[0]).toMatchObject({ label: 'In progress 5 days', stuck: false });
  });
});
