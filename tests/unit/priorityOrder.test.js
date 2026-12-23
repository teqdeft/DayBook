// Today's Priority tasks order (CONTRACT 30, DECIDED 3b): overdue rows first, then the rows due
// today, then the rest, each band in the order listOpenForUser gives (P1 first, then oldest); a
// Reported done row and a row without a due date are never lifted; the sort is stable and leaves
// its input as it was. priorityRows hands its rows through it.
import { describe, expect, it, vi } from 'vitest';
import { bandOf, todayOrder } from '@/app/(app)/today/priorityOrder';

vi.mock('@/modules/projectFiles', () => ({ projectFiles: {} }));
vi.mock('@/modules/projectTasks', () => ({ projectTasks: {} }));

const TODAY = '2026-12-10';

/** A row as priorityRows builds it (only what the order reads). */
const row = (id, priority, dueDate = null, status = null) => ({
  id,
  priority,
  title: `Task ${id}`,
  dueDate,
  workStatus: status ? { status } : null,
});

const ids = (rows) => rows.map((item) => item.id);

describe('bandOf', () => {
  it('puts overdue rows in band 0, due today in 1, the rest in 2', () => {
    expect(bandOf(row(1, 'p3', '2026-12-08'), TODAY)).toBe(0);
    expect(bandOf(row(2, 'p2', TODAY), TODAY)).toBe(1);
    expect(bandOf(row(3, 'p1', '2026-12-11'), TODAY)).toBe(2);
    expect(bandOf(row(4, 'p1'), TODAY)).toBe(2);
  });

  it('never lifts a Reported done row (work status done)', () => {
    expect(bandOf(row(1, 'p2', '2026-12-09', 'done'), TODAY)).toBe(2);
    expect(bandOf(row(2, 'p2', TODAY, 'done'), TODAY)).toBe(2);
    expect(bandOf(row(3, 'p2', '2026-12-09', 'blocked'), TODAY)).toBe(0);
    expect(bandOf(row(4, 'p2', TODAY, 'in_progress'), TODAY)).toBe(1);
  });

  it('lifts nothing without a company date', () => {
    expect(bandOf(row(1, 'p3', '2026-12-08'), null)).toBe(2);
    expect(bandOf(row(2, 'p3', '2026-12-08'), undefined)).toBe(2);
    expect(bandOf(null, TODAY)).toBe(2);
  });
});

describe('todayOrder', () => {
  it('lists overdue, then due today, then the rest', () => {
    const rows = [
      row(1, 'p1', '2026-12-18'),
      row(2, 'p2', TODAY),
      row(3, 'p2'),
      row(4, 'p3', '2026-12-08'),
    ];
    expect(ids(todayOrder(rows, TODAY))).toEqual([4, 2, 1, 3]);
  });

  it('puts an overdue P3 before a P1 due later (the demo: Fix the cart total first)', () => {
    const rows = [row(10, 'p1', '2026-12-11'), row(11, 'p2', TODAY), row(12, 'p3', '2026-12-08')];
    expect(ids(todayOrder(rows, TODAY))).toEqual([12, 11, 10]);
  });

  it('keeps the given order inside each band (two overdue keep P1 first)', () => {
    const rows = [
      row(1, 'p1', '2026-12-01'),
      row(2, 'p1', TODAY),
      row(3, 'p2', '2026-12-09'),
      row(4, 'p2', TODAY),
      row(5, 'p3', '2026-11-30'),
      row(6, 'p3'),
    ];
    expect(ids(todayOrder(rows, TODAY))).toEqual([1, 3, 5, 2, 4, 6]);
  });

  it('leaves a Reported done overdue row at its usual place', () => {
    const rows = [
      row(1, 'p1', '2026-12-20'),
      row(2, 'p2', '2026-12-09', 'done'),
      row(3, 'p2', '2026-12-08'),
      row(4, 'p3'),
    ];
    expect(ids(todayOrder(rows, TODAY))).toEqual([3, 1, 2, 4]);
  });

  it('leaves rows without a due date where they are', () => {
    const rows = [row(1, 'p1'), row(2, 'p2'), row(3, 'p3', TODAY)];
    expect(ids(todayOrder(rows, TODAY))).toEqual([3, 1, 2]);
  });

  it('keeps the order as it is when today is null', () => {
    const rows = [row(1, 'p1', '2026-12-20'), row(2, 'p3', '2026-12-01'), row(3, 'p2', TODAY)];
    expect(ids(todayOrder(rows, null))).toEqual([1, 2, 3]);
  });

  it('is stable for many equal rows and returns a new array, the input unchanged', () => {
    const rows = Array.from({ length: 30 }, (_, index) => row(index + 1, 'p2', TODAY));
    const before = rows.slice();
    const sorted = todayOrder(rows, TODAY);
    expect(ids(sorted)).toEqual(ids(before));
    expect(sorted).not.toBe(rows);
    expect(rows).toEqual(before);
    expect(todayOrder([], TODAY)).toEqual([]);
  });
});

describe('priorityRows', () => {
  it('returns the rows in the Today order, the Reported done overdue row in its place', async () => {
    const { priorityRows } = await import('@/app/(app)/today/priorityRows');
    const task = (id, priority, dueDate) => ({
      id,
      priority,
      title: `Task ${id}`,
      projectId: 4,
      project: { name: 'acme-store', color: null },
      assigneeId: 7,
      dueDate,
    });
    const tasks = [
      task(1, 'p1', '2026-12-11'),
      task(2, 'p2', '2026-12-09'),
      task(3, 'p2', TODAY),
      task(4, 'p3', '2026-12-08'),
    ];
    const statuses = { 2: { status: 'done', source: 'hand' } };
    const answer = priorityRows(tasks, 7, {}, TODAY, statuses);
    expect(ids(answer.rows)).toEqual([4, 3, 1, 2]);
    expect(answer.initial).toBe(6);
    expect(answer.today).toBe(TODAY);
  });
});
