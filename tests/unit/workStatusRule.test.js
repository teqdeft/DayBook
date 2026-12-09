// The work status rule (CONTRACT 29, Rules): the hand status against the latest counted line (ties
// to the hand status), the line time, whose hand status counts now, who may set it and what stops
// it, and the privacy cut a viewer without team.view gets.
import { describe, expect, it } from 'vitest';
import {
  WORK_STATUSES,
  canSetWorkStatus,
  handCounts,
  lineTimeOf,
  mayChangeWorkStatus,
  viewOfWorkStatus,
  workStatusLocked,
  workStatusOf,
} from '@/modules/projectTasks/workStatusRule';

const person = (id, name, role = 'employee', extra = {}) => ({
  id,
  name,
  role,
  status: 'active',
  ...extra,
});
const riya = person(1, 'Riya Kapoor', 'pm');
const simran = person(2, 'Simran Kaur');
const vishal = person(3, 'Vishal Saini');
const neha = person(4, 'Neha Kapoor', 'hr');
const arvind = person(5, 'Arvind Menon', 'admin');
const sanjay = person(6, 'Sanjay Kulkarni', 'pm');

const acme = { id: 12, pmId: riya.id, status: 'active' };
const simransTask = { id: 88, assigneeId: simran.id, status: 'open' };
const anyoneTask = { id: 89, assigneeId: null, status: 'open' };

const at = (clock) => new Date(`2026-12-07T${clock}Z`);
const hand = (status, clock, by = simran) => ({
  status,
  at: at(clock),
  byId: by.id,
  byName: by.name,
});
const line = (status, clock, by = simran, workDate = '2026-12-07') => ({
  status,
  at: at(clock),
  byId: by.id,
  byName: by.name,
  workDate,
});

describe('WORK_STATUSES', () => {
  it("lists the four statuses in the Status control's order", () => {
    expect(WORK_STATUSES).toEqual(['pending', 'in_progress', 'blocked', 'done']);
  });
});

describe('workStatusOf', () => {
  it('reads pending from nothing: no hand status and no line', () => {
    expect(workStatusOf({ hand: null, line: null })).toEqual({
      status: 'pending',
      source: 'none',
      at: null,
      byId: null,
      byName: null,
      workDate: null,
    });
    expect(workStatusOf()).toMatchObject({ status: 'pending', source: 'none' });
  });

  it('takes the hand status alone', () => {
    expect(workStatusOf({ hand: hand('blocked', '10:00:00') })).toEqual({
      status: 'blocked',
      source: 'hand',
      at: at('10:00:00'),
      byId: simran.id,
      byName: 'Simran Kaur',
      workDate: null,
    });
  });

  it('takes the line alone, with its author and day', () => {
    expect(workStatusOf({ line: line('in_progress', '10:00:00') })).toEqual({
      status: 'in_progress',
      source: 'report',
      at: at('10:00:00'),
      byId: simran.id,
      byName: 'Simran Kaur',
      workDate: '2026-12-07',
    });
  });

  it('takes the hand status when it is newer than the line', () => {
    const result = workStatusOf({
      hand: hand('blocked', '12:00:00', riya),
      line: line('done', '10:00:00'),
    });
    expect(result).toMatchObject({ status: 'blocked', source: 'hand', byId: riya.id });
  });

  it('takes the line when it is newer than the hand status', () => {
    const result = workStatusOf({
      hand: hand('blocked', '10:00:00', riya),
      line: line('done', '12:00:00'),
    });
    expect(result).toMatchObject({ status: 'done', source: 'report', byId: simran.id });
  });

  it('gives a tie in the same second to the hand status', () => {
    const result = workStatusOf({
      hand: hand('in_progress', '10:00:00', riya),
      line: line('done', '10:00:00'),
    });
    expect(result).toMatchObject({ status: 'in_progress', source: 'hand' });
  });

  it('reads pending when a manager set Pending after a Done line', () => {
    const result = workStatusOf({
      hand: hand('pending', '11:00:00', riya),
      line: line('done', '10:00:00'),
    });
    expect(result).toMatchObject({ status: 'pending', source: 'hand', byId: riya.id });
  });

  it('compares the moments, not the way they are written', () => {
    const result = workStatusOf({
      hand: { ...hand('blocked', '10:00:00', riya), at: '2026-12-07 10:00:01' },
      line: line('done', '10:00:00'),
    });
    expect(result.status).toBe('blocked');
  });
});

describe('lineTimeOf', () => {
  const first = at('10:00:00');
  const resubmit = at('15:00:00');

  it('keeps the first submit time for a line untouched since then', () => {
    const time = lineTimeOf({
      firstSubmittedAt: first,
      submittedAt: resubmit,
      updatedAt: at('09:59:58'),
    });
    expect(time).toEqual(first);
  });

  it('takes the re-submit time when the line changed in it', () => {
    const time = lineTimeOf({
      firstSubmittedAt: first,
      submittedAt: resubmit,
      updatedAt: resubmit,
    });
    expect(time).toEqual(resubmit);
  });

  it('caps a later bump (a timer note) at the last submit', () => {
    const time = lineTimeOf({
      firstSubmittedAt: first,
      submittedAt: resubmit,
      updatedAt: at('18:00:00'),
    });
    expect(time).toEqual(resubmit);
  });

  it('takes the submit time without a first submit time', () => {
    const time = lineTimeOf({
      firstSubmittedAt: null,
      submittedAt: first,
      updatedAt: at('09:00:00'),
    });
    expect(time).toEqual(first);
    expect(lineTimeOf({ submittedAt: first })).toEqual(first);
  });

  it('reads UTC strings as the moments they are', () => {
    const time = lineTimeOf({
      firstSubmittedAt: '2026-12-07 10:00:00',
      submittedAt: '2026-12-07 15:00:00',
      updatedAt: '2026-12-07 12:30:00',
    });
    expect(time).toEqual(at('12:30:00'));
  });

  it('answers null without a submit time, as the SQL', () => {
    expect(lineTimeOf({ firstSubmittedAt: first, submittedAt: null, updatedAt: first })).toBeNull();
  });
});

describe('handCounts', () => {
  const counts = (by, setterRole, task = simransTask, project = acme) =>
    handCounts({ hand: hand('blocked', '10:00:00', by), task, project, setterRole });

  it("counts a status set by the task's person now, by an Admin, by the PM with role PM", () => {
    expect(counts(simran, 'employee')).toBe(true);
    expect(counts(arvind, 'admin')).toBe(true);
    expect(counts(riya, 'pm')).toBe(true);
    expect(counts(riya, 'pm', anyoneTask)).toBe(true);
    expect(counts(neha, 'hr', { ...simransTask, assigneeId: neha.id })).toBe(true);
  });

  it('reads as never set after a reassign, for a PM taken off, for a pm_id holder now employee', () => {
    expect(counts(simran, 'employee', { ...simransTask, assigneeId: vishal.id })).toBe(false);
    expect(counts(simran, 'employee', anyoneTask)).toBe(false);
    expect(counts(riya, 'pm', simransTask, { ...acme, pmId: sanjay.id })).toBe(false);
    expect(counts(riya, 'employee')).toBe(false);
    expect(counts(riya, 'hr')).toBe(false);
  });

  it('reads nothing set as nothing', () => {
    expect(handCounts({ hand: null, task: simransTask, project: acme, setterRole: 'admin' })).toBe(
      false,
    );
    const unset = { status: null, at: null, byId: null };
    expect(handCounts({ hand: unset, task: simransTask, project: acme, setterRole: null })).toBe(
      false,
    );
  });
});

describe('mayChangeWorkStatus', () => {
  const may = (viewer, isMember, task = simransTask, project = acme) =>
    mayChangeWorkStatus({ viewer, task, project, isMember });

  it("lets the project's PM and any Admin set any task, Anyone tasks too", () => {
    expect(may(riya, false)).toBe(true);
    expect(may(riya, false, anyoneTask)).toBe(true);
    expect(may(arvind, false)).toBe(true);
    expect(may(arvind, false, anyoneTask)).toBe(true);
  });

  it("lets the task's person set it while a member, in any role", () => {
    expect(may(simran, true)).toBe(true);
    expect(may(simran, false)).toBe(false); // no longer a member
    expect(may(neha, true, { ...simransTask, assigneeId: neha.id })).toBe(true); // HR as the person
    expect(may(sanjay, true, { ...simransTask, assigneeId: sanjay.id })).toBe(true); // a PM member
  });

  it('refuses a member on an Anyone task, another PM, someone else, a pm_id holder now employee', () => {
    expect(may(simran, true, anyoneTask)).toBe(false);
    expect(may(sanjay, false)).toBe(false);
    expect(may(sanjay, true)).toBe(false); // a member, but not the person
    expect(may(vishal, true)).toBe(false);
    expect(may({ ...riya, role: 'employee' }, false)).toBe(false);
    expect(may({ ...riya, role: 'hr' }, false, anyoneTask)).toBe(false);
  });

  it('refuses inactive people, even an Admin or the person', () => {
    expect(may({ ...arvind, status: 'deactivated' }, false)).toBe(false);
    expect(may({ ...simran, status: 'deactivated' }, true)).toBe(false);
    expect(may(null, true)).toBe(false);
  });

  it("ignores the task's and the project's status (workStatusLocked says those)", () => {
    expect(may(simran, true, { ...simransTask, status: 'done' })).toBe(true);
    expect(may(riya, false, simransTask, { ...acme, status: 'completed' })).toBe(true);
  });
});

describe('workStatusLocked and canSetWorkStatus', () => {
  it('locks a done task and a Completed project, not an On hold one', () => {
    expect(workStatusLocked({ task: { status: 'done' }, project: acme })).toBe('completed');
    const completed = { ...acme, status: 'completed' };
    expect(workStatusLocked({ task: simransTask, project: completed })).toBe('project_completed');
    expect(workStatusLocked({ task: { status: 'done' }, project: completed })).toBe('completed');
    const onHold = { ...acme, status: 'on_hold' };
    expect(workStatusLocked({ task: simransTask, project: onHold })).toBeNull();
    expect(workStatusLocked({ task: simransTask, project: acme })).toBeNull();
  });

  it('needs both: someone who may change it and nothing that stops it', () => {
    const args = { viewer: simran, task: simransTask, project: acme, isMember: true };
    expect(canSetWorkStatus(args)).toBe(true);
    expect(canSetWorkStatus({ ...args, project: { ...acme, status: 'on_hold' } })).toBe(true);
    expect(canSetWorkStatus({ ...args, task: { ...simransTask, status: 'done' } })).toBe(false);
    expect(canSetWorkStatus({ ...args, project: { ...acme, status: 'completed' } })).toBe(false);
    expect(canSetWorkStatus({ ...args, viewer: vishal })).toBe(false);
    expect(canSetWorkStatus({ ...args, viewer: riya, isMember: false })).toBe(true);
  });
});

describe('viewOfWorkStatus', () => {
  const timeZone = 'Asia/Kolkata';
  const fromLine = (by) => workStatusOf({ line: line('done', '10:00:00', by, '2026-12-07') });

  it("gives a viewer without team.view only the word for another person's line", () => {
    expect(viewOfWorkStatus(vishal, fromLine(simran), { timeZone })).toEqual({
      status: 'done',
      source: 'report',
      on: null,
      byId: null,
      byName: null,
    });
    expect(viewOfWorkStatus(neha, fromLine(simran), { timeZone })).toMatchObject({
      on: null,
      byName: null,
    });
  });

  it('gives everything for their own line, and to PMs and Admins for any line', () => {
    const full = {
      status: 'done',
      source: 'report',
      on: '2026-12-07',
      byId: simran.id,
      byName: 'Simran Kaur',
    };
    expect(viewOfWorkStatus(simran, fromLine(simran), { timeZone })).toEqual(full);
    expect(viewOfWorkStatus(riya, fromLine(simran), { timeZone })).toEqual(full);
    expect(viewOfWorkStatus(arvind, fromLine(simran), { timeZone })).toEqual(full);
  });

  it("shows a hand status's setter and its company day to everyone who sees the task", () => {
    const late = workStatusOf({
      hand: { status: 'blocked', at: at('20:00:00'), byId: riya.id, byName: 'Riya Kapoor' },
    });
    const view = { status: 'blocked', source: 'hand', on: '2026-12-08', byId: riya.id };
    expect(viewOfWorkStatus(simran, late, { timeZone })).toEqual({
      ...view,
      byName: 'Riya Kapoor',
    });
    expect(viewOfWorkStatus(simran, late, { timeZone: 'UTC' }).on).toBe('2026-12-07');
  });

  it('says nothing of the source for Pending never set, and null for a done task', () => {
    expect(viewOfWorkStatus(vishal, workStatusOf({}), { timeZone })).toEqual({
      status: 'pending',
      source: 'none',
      on: null,
      byId: null,
      byName: null,
    });
    expect(viewOfWorkStatus(vishal, null, { timeZone })).toBeNull();
  });
});
