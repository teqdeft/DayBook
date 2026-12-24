// The kinds of request (CONTRACT 33, Q26, Q29, Q34): kindsFor per role (PM edits and projects, HR
// leave, WFH and corrections, Admin all five, employees and inactive people none); kindOfType
// gives a type's kind only when the viewer has it, else null (All); seenSinceOf reads the 1.16
// entry's `since`, null without it. Also the Seen body (schemas.js) and the Seen by rule
// (views.js mayDecideNow, Q24) and first names, which need no database.
import { describe, expect, it } from 'vitest';
import {
  ATTENDANCE_KINDS,
  HANDLED_DAYS,
  KIND_LIMIT,
  REQUEST_KINDS,
  TYPE_FILTERS,
  kindOfType,
  kindsFor,
  seenSinceOf,
} from '@/modules/requests/kinds';
import { viewsBody } from '@/modules/requests/schemas';
import { firstNameOf, mayDecideNow } from '@/modules/requests/views';

const ACTIVE = (role) => ({ role, status: 'active' });

describe('kindsFor [Q29]', () => {
  it('gives each role its kinds, in filter order', () => {
    expect(kindsFor(ACTIVE('pm'))).toEqual(['edit', 'project']);
    expect(kindsFor(ACTIVE('hr'))).toEqual(['leave', 'wfh', 'correction']);
    expect(kindsFor(ACTIVE('admin'))).toEqual(['leave', 'wfh', 'correction', 'edit', 'project']);
    expect(kindsFor(ACTIVE('employee'))).toEqual([]);
  });

  it('gives nobody, an inactive person and an unknown role nothing', () => {
    expect(kindsFor(null)).toEqual([]);
    expect(kindsFor(undefined)).toEqual([]);
    expect(kindsFor({ role: 'admin', status: 'deactivated' })).toEqual([]);
    expect(kindsFor({ role: 'hr', status: 'deactivated' })).toEqual([]);
    expect(kindsFor(ACTIVE('owner'))).toEqual([]);
  });

  it('keeps the constants of section 33', () => {
    expect(REQUEST_KINDS).toEqual(['leave', 'wfh', 'correction', 'edit', 'project']);
    expect(ATTENDANCE_KINDS).toEqual(['leave', 'wfh', 'correction']);
    expect(Object.keys(TYPE_FILTERS)).toEqual(['leave', 'wfh', 'corrections', 'edits', 'projects']);
    expect(Object.values(TYPE_FILTERS).map((filter) => filter.label)).toEqual([
      'Leave',
      'Work from home',
      'Corrections',
      'Report edits',
      'New projects',
    ]);
    expect([HANDLED_DAYS, KIND_LIMIT]).toEqual([30, 100]);
    expect(Object.isFrozen(REQUEST_KINDS) && Object.isFrozen(TYPE_FILTERS)).toBe(true);
  });
});

describe('kindOfType [Q34]', () => {
  const admin = kindsFor(ACTIVE('admin'));
  const hr = kindsFor(ACTIVE('hr'));
  const pm = kindsFor(ACTIVE('pm'));

  it("gives a type's kind when the viewer has it", () => {
    expect(kindOfType('leave', admin)).toBe('leave');
    expect(kindOfType('wfh', hr)).toBe('wfh');
    expect(kindOfType('corrections', hr)).toBe('correction');
    expect(kindOfType('edits', pm)).toBe('edit');
    expect(kindOfType('projects', admin)).toBe('project');
  });

  it('falls back to All (null) for a type the viewer lacks, an unknown one or none', () => {
    expect(kindOfType('edits', hr)).toBeNull();
    expect(kindOfType('leave', pm)).toBeNull();
    expect(kindOfType('correction', hr)).toBeNull(); // the kind, not the type key
    expect(kindOfType('toString', admin)).toBeNull();
    expect(kindOfType('', admin)).toBeNull();
    expect(kindOfType(undefined, admin)).toBeNull();
    expect(kindOfType(['leave'], admin)).toBeNull();
  });
});

describe('seenSinceOf [Q26]', () => {
  it("gives the 1.16 entry's since", () => {
    const entries = [
      { version: '1.16', since: '2026-12-24' },
      { version: '1.15', since: '2026-12-22' },
    ];
    expect(seenSinceOf(entries)).toBe('2026-12-24');
  });

  it('is null without a 1.16 entry', () => {
    expect(seenSinceOf([{ version: '1.15', since: '2026-12-22' }])).toBeNull();
    expect(seenSinceOf([])).toBeNull();
  });

  it("reads WHATS_NEW by default: its 1.16 since, or null until RJ's entry lands", () => {
    const since = seenSinceOf();
    expect(since === null || /^\d{4}-\d{2}-\d{2}$/.test(since)).toBe(true);
  });
});

describe('viewsBody (POST /api/request-views)', () => {
  const item = (kind, id) => ({ kind, id });

  it('takes 1 to 20 requests of the five kinds, ids as numbers', () => {
    expect(viewsBody.parse({ items: [item('leave', '41')] })).toEqual({
      items: [{ kind: 'leave', id: 41 }],
    });
    const twenty = Array.from({ length: 20 }, (_, i) => item('correction', 123456789 + i));
    expect(viewsBody.parse({ items: twenty }).items).toHaveLength(20);
    // 20 of the longest are under the route's 1 KB.
    expect(JSON.stringify({ items: twenty }).length).toBeLessThan(1024);
  });

  it('refuses none, 21, an unknown kind, a bad id and extra keys', () => {
    const issue = (body) => viewsBody.safeParse(body).error?.issues[0];
    expect(issue({ items: [] })).toMatchObject({
      path: ['items'],
      message: 'Send at least one request.',
    });
    const many = Array.from({ length: 21 }, (_, i) => item('leave', i + 1));
    expect(issue({ items: many })).toMatchObject({
      path: ['items'],
      message: 'Send at most 20 requests.',
    });
    expect(issue({ items: [item('holiday', 1)] })?.path).toEqual(['items', 0, 'kind']);
    expect(issue({ items: [item('leave', 0)] })?.path).toEqual(['items', 0, 'id']);
    expect(issue({ items: [item('leave', 1.5)] })?.path).toEqual(['items', 0, 'id']);
    expect(viewsBody.safeParse({ items: [{ ...item('leave', 1), at: 1 }] }).success).toBe(false);
    expect(viewsBody.safeParse({ items: [item('leave', 1)], extra: true }).success).toBe(false);
    expect(viewsBody.safeParse({}).success).toBe(false);
  });
});

describe('Seen by: who may still decide it now [Q24]', () => {
  const view = (viewerId, role, status = 'active') => ({ viewerId, role, status });
  const item = (kind, person) => ({ kind, person: { reportsToId: null, ...person } });
  const employee = { id: 11, role: 'employee' };
  const adminPerson = { id: 2, role: 'admin' };

  it('counts an active HR person or Admin on an employee attendance request', () => {
    for (const kind of ATTENDANCE_KINDS) {
      expect(mayDecideNow(view(5, 'hr'), item(kind, employee)), kind).toBe(true);
      expect(mayDecideNow(view(6, 'admin'), item(kind, employee)), kind).toBe(true);
      expect(mayDecideNow(view(7, 'pm'), item(kind, employee)), kind).toBe(false);
    }
  });

  it('drops someone who became an employee, a deactivated person and the requester', () => {
    expect(mayDecideNow(view(5, 'employee'), item('leave', employee))).toBe(false);
    expect(mayDecideNow(view(5, 'hr', 'deactivated'), item('leave', employee))).toBe(false);
    expect(mayDecideNow(view(11, 'admin'), item('leave', employee))).toBe(false);
  });

  it("counts only Admins on an Admin's leave, WFH or correction", () => {
    expect(mayDecideNow(view(5, 'hr'), item('leave', adminPerson))).toBe(false);
    expect(mayDecideNow(view(6, 'admin'), item('wfh', adminPerson))).toBe(true);
  });

  it("counts a report edit's Admins and the requester's current manager only", () => {
    const edit = item('edit', { id: 11, role: 'employee', reportsToId: 30 });
    expect(mayDecideNow(view(30, 'pm'), edit)).toBe(true);
    expect(mayDecideNow(view(31, 'pm'), edit)).toBe(false);
    expect(mayDecideNow(view(6, 'admin'), edit)).toBe(true);
    expect(mayDecideNow(view(5, 'hr'), edit)).toBe(false);
  });

  it('counts every PM and Admin on a project request, never HR', () => {
    const project = item('project', { id: 11, role: 'employee' });
    expect(mayDecideNow(view(31, 'pm'), project)).toBe(true);
    expect(mayDecideNow(view(6, 'admin'), project)).toBe(true);
    expect(mayDecideNow(view(5, 'hr'), project)).toBe(false);
  });

  it('uses first names', () => {
    expect(firstNameOf('Neha Gupta')).toBe('Neha');
    expect(firstNameOf('  Anjali  Bose ')).toBe('Anjali');
    expect(firstNameOf('Meera')).toBe('Meera');
    expect(firstNameOf(null)).toBe('');
  });
});
