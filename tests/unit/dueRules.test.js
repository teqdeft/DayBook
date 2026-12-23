// The due bell's rules (CONTRACT 30, Words: Opens Today, Opens My tasks; Rules, The due bell):
// the page each person's bell opens, the page rule that counts their tasks, off this morning, the
// overdue and due-today split and people who haven't joined yet. Pure.
import { describe, expect, it } from 'vitest';
import {
  countsOnPage,
  duePageOf,
  notYetJoined,
  offThisMorning,
  splitDue,
} from '@/modules/projectTasks/dueRules';

const person = (role, more = {}) => ({
  id: 7,
  role,
  status: 'active',
  tracksAttendance: role !== 'pm',
  ...more,
});
const row = (more = {}) => ({ projectStatus: 'active', pmId: 2, isMember: 1, ...more });

describe('duePageOf', () => {
  it('opens Today for people with Today: employees, HR and tracked Admins', () => {
    expect(duePageOf(person('employee'))).toBe('today');
    expect(duePageOf(person('employee', { tracksAttendance: false }))).toBe('today');
    expect(duePageOf(person('hr'))).toBe('today');
    expect(duePageOf(person('admin', { tracksAttendance: true }))).toBe('today');
  });

  it('opens My tasks for PMs and Admins who do not track attendance', () => {
    expect(duePageOf(person('pm'))).toBe('mine');
    expect(duePageOf(person('admin', { tracksAttendance: false }))).toBe('mine');
  });

  it('opens nothing for inactive people or no one', () => {
    expect(duePageOf(person('employee', { status: 'inactive' }))).toBeNull();
    expect(duePageOf(person('pm', { status: 'inactive' }))).toBeNull();
    expect(duePageOf(person('employee', { status: undefined }))).toBeNull();
    expect(duePageOf(null)).toBeNull();
    expect(duePageOf(person('guest'))).toBeNull();
  });
});

describe('countsOnPage: the Today rule', () => {
  const employee = person('employee');
  const admin = person('admin');

  it('counts Active projects the person is a member of', () => {
    expect(countsOnPage('today', { person: employee, row: row() })).toBe(true);
    expect(countsOnPage('today', { person: employee, row: row({ isMember: 0 }) })).toBe(false);
  });

  it('counts any Active project for an Admin', () => {
    expect(countsOnPage('today', { person: admin, row: row({ isMember: 0 }) })).toBe(true);
  });

  it('never counts On hold or Completed projects', () => {
    expect(
      countsOnPage('today', { person: employee, row: row({ projectStatus: 'on_hold' }) }),
    ).toBe(false);
    expect(countsOnPage('today', { person: admin, row: row({ projectStatus: 'on_hold' }) })).toBe(
      false,
    );
    expect(
      countsOnPage('today', { person: employee, row: row({ projectStatus: 'completed' }) }),
    ).toBe(false);
  });
});

describe('countsOnPage: the Mine rule', () => {
  const pm = person('pm', { id: 2 });
  const otherPm = person('pm', { id: 9 });
  const admin = person('admin', { tracksAttendance: false });

  it('counts Active and On hold projects', () => {
    expect(countsOnPage('mine', { person: pm, row: row({ isMember: 0 }) })).toBe(true);
    expect(
      countsOnPage('mine', { person: pm, row: row({ isMember: 0, projectStatus: 'on_hold' }) }),
    ).toBe(true);
  });

  it('counts any project for an Admin', () => {
    expect(countsOnPage('mine', { person: admin, row: row({ isMember: 0, pmId: 5 }) })).toBe(true);
  });

  it('counts a PM by pm_id or as a member, never another PM', () => {
    expect(countsOnPage('mine', { person: otherPm, row: row({ isMember: 1 }) })).toBe(true);
    expect(countsOnPage('mine', { person: otherPm, row: row({ isMember: 0 }) })).toBe(false);
  });

  it('never counts Completed projects', () => {
    expect(countsOnPage('mine', { person: admin, row: row({ projectStatus: 'completed' }) })).toBe(
      false,
    );
  });

  it('counts nothing without a page', () => {
    expect(countsOnPage(null, { person: admin, row: row() })).toBe(false);
  });
});

describe('offThisMorning', () => {
  it('is true for a full day and the first half, false for the second half', () => {
    expect(offThisMorning('full')).toBe(true);
    expect(offThisMorning('first_half')).toBe(true);
    expect(offThisMorning('second_half')).toBe(false);
    expect(offThisMorning(undefined)).toBe(false);
    expect(offThisMorning(null)).toBe(false);
  });
});

describe('splitDue', () => {
  it('splits overdue and due today, each in the given order', () => {
    const rows = [
      { id: 1, dueDate: '2026-12-01' },
      { id: 2, dueDate: '2026-12-10' },
      { id: 3, dueDate: '2026-12-09' },
      { id: 4, dueDate: '2026-12-10' },
    ];
    const { overdue, dueToday } = splitDue(rows, '2026-12-10');
    expect(overdue.map((item) => item.id)).toEqual([1, 3]);
    expect(dueToday.map((item) => item.id)).toEqual([2, 4]);
  });
});

describe('notYetJoined', () => {
  it('is true only when the person joins after today', () => {
    expect(notYetJoined({ joinedOn: '2026-12-11' }, '2026-12-10')).toBe(true);
    expect(notYetJoined({ joinedOn: '2026-12-10' }, '2026-12-10')).toBe(false);
    expect(notYetJoined({ joinedOn: null }, '2026-12-10')).toBe(false);
    expect(notYetJoined({}, '2026-12-10')).toBe(false);
  });
});
