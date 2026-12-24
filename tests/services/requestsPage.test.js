// The Requests page's list (CONTRACT 33, Q29 to Q33, Q41): HR gets leave, WFH and corrections,
// never an Admin's or their own; an Admin all five kinds, never their own (project requests too);
// a PM the report edits of their people and every project request, newest sent first; 101
// waiting leave requests give 100; Handled reaches 30 days back and not 31, with an expired WFH
// request in it; waitingTotal is the sidebar badge's number (getNavBadges(user).requests).
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { dashboard } from '@/modules/dashboard';
import { requests } from '@/modules/requests';
import { resetDatabase } from '../helpers/db.js';
import {
  NOW,
  TODAY,
  addCorrection,
  addEdit,
  addLeave,
  addProject,
  addWfh,
  at,
  clearRequests,
  makePeople,
} from './requestsKit.js';

let p;
let ids;

/** The waiting set: one or more of each kind, from employees, an Admin, HR, a PM and the viewer. */
async function waitingSet() {
  return {
    leaveHarsh: await addLeave(p.harsh, '2026-12-24'),
    leaveRahul: await addLeave(p.rahul, '2026-12-24', { createdAt: at('2026-12-22', '19:05') }),
    leavePooja: await addLeave(p.pooja, '2026-12-31', { toDate: '2027-01-01' }),
    leaveMeera: await addLeave(p.meera, '2026-12-28'),
    leaveNeha: await addLeave(p.neha, '2026-12-29'),
    leaveRiya: await addLeave(p.riya, '2026-12-30'), // a PM can't ask now: never listed
    wfhHarsh: await addWfh(p.harsh, '2026-12-29', { toDate: '2026-12-30' }),
    wfhMeera: await addWfh(p.meera, '2026-12-29'),
    wfhNeha: await addWfh(p.neha, '2026-12-28'),
    wfhOld: await addWfh(p.deepak, '2026-12-22'), // its last day is over: not waiting
    corrDeepak: await addCorrection(p.deepak, '2026-12-22'),
    corrRahul: await addCorrection(p.rahul, '2026-12-23', { createdAt: at(TODAY, '10:15') }),
    corrMeera: await addCorrection(p.meera, '2026-12-21'),
    corrAnjali: await addCorrection(p.anjali, '2026-12-21'),
    editHarsh: await addEdit(p.harsh, '2026-12-18', { createdAt: at(TODAY, '10:12') }),
    editPooja: await addEdit(p.pooja, '2026-12-17'),
    editMeera: await addEdit(p.meera, '2026-12-16'),
    projDeepak: await addProject(p.deepak),
    projMeera: await addProject(p.meera, { createdAt: at(TODAY, '08:00') }),
    projRiya: await addProject(p.riya, { createdAt: at(TODAY, '09:00') }),
  };
}

const keysOf = (page) => page.items.map((item) => item.key);
const key = (kind, name) => `${kind}-${ids[name]}`;

beforeAll(async () => {
  await resetDatabase();
  p = await makePeople();
});

beforeEach(async () => {
  setNowForTests(NOW);
  await clearRequests();
  ids = await waitingSet();
});

describe('Waiting, per role [Q29, Q31, Q32]', () => {
  it("gives HR leave, WFH and corrections, soonest day first, never an Admin's or their own", async () => {
    const page = await requests.listFor(p.neha);
    expect(page.kinds).toEqual(['leave', 'wfh', 'correction']);
    expect(page.view).toBe('waiting');
    expect(keysOf(page)).toEqual([
      key('correction', 'corrAnjali'),
      key('correction', 'corrDeepak'),
      key('correction', 'corrRahul'),
      key('leave', 'leaveHarsh'),
      key('leave', 'leaveRahul'),
      key('wfh', 'wfhHarsh'),
      key('leave', 'leavePooja'),
    ]);
    expect(page.counts).toEqual({ leave: 3, wfh: 1, correction: 3 });
    expect(page.waitingTotal).toBe(7);
  });

  it('gives an Admin all five kinds, never their own (project requests included)', async () => {
    const page = await requests.listFor(p.meera);
    expect(page.kinds).toEqual(['leave', 'wfh', 'correction', 'edit', 'project']);
    expect(page.counts).toEqual({ leave: 4, wfh: 2, correction: 3, edit: 2, project: 2 });
    const keys = keysOf(page);
    const own = [
      ['leave', 'leaveMeera'],
      ['wfh', 'wfhMeera'],
      ['correction', 'corrMeera'],
      ['edit', 'editMeera'],
      ['project', 'projMeera'],
    ];
    for (const [kind, name] of own) expect(keys).not.toContain(key(kind, name));
    expect(keys).toContain(key('leave', 'leaveNeha'));
    expect(keys).toContain(key('project', 'projRiya'));
    // Vikram, the other Admin, gets Meera's.
    const vikram = keysOf(await requests.listFor(p.vikram));
    for (const [kind, name] of own) expect(vikram).toContain(key(kind, name));
  });

  it("gives a PM their people's report edits and every project request but their own, newest first", async () => {
    const page = await requests.listFor(p.riya);
    expect(page.kinds).toEqual(['edit', 'project']);
    expect(keysOf(page)).toEqual([
      key('edit', 'editHarsh'),
      key('project', 'projMeera'),
      key('project', 'projDeepak'),
    ]);
    expect(page.recent).toEqual([]);
    // A PM has no Handled view: the address can't switch them to it.
    expect((await requests.listFor(p.riya, { view: 'handled' })).view).toBe('waiting');
    // Pooja's edit was sent at 9:48, Riya's project request at 9:00.
    expect(keysOf(await requests.listFor(p.arjun))).toEqual([
      key('edit', 'editPooja'),
      key('project', 'projRiya'),
      key('project', 'projMeera'),
      key('project', 'projDeepak'),
    ]);
  });

  it('gives employees and deactivated people nothing', async () => {
    for (const viewer of [p.harsh, { ...p.meera, status: 'deactivated' }]) {
      const page = await requests.listFor(viewer);
      expect([page.kinds, page.items, page.waitingTotal]).toEqual([[], [], 0]);
    }
  });

  it("filters by type, and falls back to All for a type that isn't the viewer's", async () => {
    const leave = await requests.listFor(p.neha, { type: 'leave' });
    expect(leave.kind).toBe('leave');
    expect(leave.items.every((item) => item.kind === 'leave')).toBe(true);
    expect(leave.counts).toEqual({ leave: 3, wfh: 1, correction: 3 });
    const edits = await requests.listFor(p.neha, { type: 'edits' });
    expect(edits.kind).toBeNull();
    expect(edits.items).toHaveLength(7);
  });

  it('gives the RequestItem shape with the person, day and Seen keys', async () => {
    const page = await requests.listFor(p.neha, { type: 'leave' });
    expect(page.items[0]).toMatchObject({
      kind: 'leave',
      id: ids.leaveHarsh,
      key: key('leave', 'leaveHarsh'),
      status: 'waiting',
      day: '2026-12-24',
      person: { id: p.harsh.id, name: 'Harsh Vardhan', initials: 'HV', role: 'employee' },
      decidedBy: null,
      decidedAt: null,
    });
    expect(page.items[0].createdAt).toEqual(at('2026-12-22', '18:20'));
    expect(page.seen).toEqual({
      ready: true,
      byKey: Object.fromEntries(page.items.map((item) => [item.key, { mine: false, others: [] }])),
    });
    expect([page.today, page.tz]).toEqual([TODAY, 'Asia/Kolkata']);
  });

  it('gives at most 100 waiting leave requests [Q32]', async () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({
      userId: p.deepak.id,
      fromDate: `2027-0${1 + Math.floor(i / 28)}-${String(1 + (i % 28)).padStart(2, '0')}`,
      toDate: `2027-0${1 + Math.floor(i / 28)}-${String(1 + (i % 28)).padStart(2, '0')}`,
      leaveType: 'casual',
    }));
    await db('leaveRequests').where({ userId: p.harsh.id }).del();
    await db('leaveRequests').insert(rows);
    const page = await requests.listFor(p.neha, { type: 'leave' });
    expect(page.counts.leave).toBe(100);
    expect(page.items).toHaveLength(100);
    // Soonest first: the last 3 of the 101 (by day) and Pooja's are... Rahul's leave comes first.
    expect(page.items[0].id).toBe(ids.leaveRahul);
  });
});

describe('waitingTotal is the badge [Q41]', () => {
  it('equals getNavBadges(user).requests for every role', async () => {
    for (const viewer of [p.neha, p.anjali, p.meera, p.vikram, p.riya, p.arjun, p.harsh]) {
      const page = await requests.listFor(viewer);
      const badges = await dashboard.getNavBadges(viewer);
      expect(page.waitingTotal, viewer.name).toBe(badges.requests);
    }
  });
});

describe('Handled, the last 30 days [Q33]', () => {
  const SINCE = at('2026-11-23', '00:00');
  const JUST_BEFORE = at('2026-11-22', '23:59');

  beforeEach(async () => {
    await clearRequests();
    const decided = (when, by = p.anjali) => ({
      status: 'approved',
      decidedBy: by.id,
      decidedAt: when,
    });
    const handled = (when, status = 'approved', by = p.anjali) => ({
      status,
      handledBy: by.id,
      handledAt: when,
    });
    ids = {
      leaveIn: await addLeave(p.harsh, '2026-11-30', decided(SINCE)),
      leaveOut: await addLeave(p.harsh, '2026-11-27', decided(JUST_BEFORE)),
      leaveDeclined: await addLeave(p.rahul, '2027-01-01', {
        status: 'declined',
        decidedBy: p.neha.id,
        decidedAt: at('2026-12-22', '11:35'),
        reply: 'Year-end release',
      }),
      leaveCancelled: await addLeave(p.pooja, '2026-12-14', {
        status: 'cancelled',
        decidedBy: p.pooja.id,
        decidedAt: at('2026-12-11', '10:30'),
      }),
      leaveOwn: await addLeave(p.neha, '2026-12-14', decided(at('2026-12-11', '09:00'), p.meera)),
      leaveWaiting: await addLeave(p.harsh, '2026-12-24'),
      wfhExpired: await addWfh(p.harsh, '2026-12-09'),
      wfhExpiredEdge: await addWfh(p.rahul, '2026-11-23'),
      wfhExpiredOut: await addWfh(p.rahul, '2026-11-22'),
      wfhDeclined: await addWfh(
        p.deepak,
        '2026-12-21',
        handled(at('2026-12-18', '16:20'), 'declined'),
      ),
      corrIn: await addCorrection(
        p.deepak,
        '2026-12-08',
        handled(at('2026-12-08', '12:40'), 'rejected', p.neha),
      ),
      corrOut: await addCorrection(p.deepak, '2026-11-20', handled(JUST_BEFORE)),
      editIn: await addEdit(
        p.harsh,
        '2026-12-15',
        handled(at('2026-12-16', '10:00'), 'approved', p.riya),
      ),
      editOut: await addEdit(p.harsh, '2026-11-20', handled(JUST_BEFORE, 'approved', p.riya)),
      projIn: await addProject(p.deepak, handled(at('2026-12-17', '10:00'), 'approved', p.meera)),
      projOut: await addProject(p.deepak, handled(JUST_BEFORE, 'declined', p.meera)),
    };
  });

  it("gives HR's attendance requests decided since 00:00 on today minus 30, newest first", async () => {
    const page = await requests.listFor(p.neha, { view: 'handled' });
    expect(page.view).toBe('handled');
    expect(page.items.map((item) => [item.key, item.status])).toEqual([
      [key('leave', 'leaveDeclined'), 'declined'],
      [key('wfh', 'wfhDeclined'), 'declined'],
      [key('leave', 'leaveCancelled'), 'cancelled'],
      [key('wfh', 'wfhExpired'), 'expired'],
      [key('correction', 'corrIn'), 'declined'],
      [key('wfh', 'wfhExpiredEdge'), 'expired'],
      [key('leave', 'leaveIn'), 'approved'],
    ]);
    expect(page.counts).toEqual({ leave: 3, wfh: 3, correction: 1 });
    expect(page.seen).toEqual({ ready: false, byKey: {} });
    expect(page.recent).toEqual([]);
    // Waiting stays the badge's number in the Handled view.
    expect(page.waitingTotal).toBe(1);
  });

  it('dates an expired WFH request from the start of the day after its last day', async () => {
    const page = await requests.listFor(p.neha, { view: 'handled', type: 'wfh' });
    const expired = page.items.find((item) => item.id === ids.wfhExpired);
    expect(expired).toMatchObject({ status: 'expired', decidedBy: null });
    expect(expired.decidedAt).toEqual(at('2026-12-10', '00:00'));
  });

  it('gives an Admin all five kinds handled, an approved project as created, never their own', async () => {
    const page = await requests.listFor(p.meera, { view: 'handled' });
    const keys = keysOf(page);
    expect(keys).toEqual(
      expect.arrayContaining([
        key('edit', 'editIn'),
        key('project', 'projIn'),
        key('leave', 'leaveOwn'),
      ]),
    );
    for (const out of ['leaveOut', 'corrOut', 'editOut', 'projOut', 'wfhExpiredOut']) {
      expect(keys.join(' '), out).not.toMatch(new RegExp(`-${ids[out]}( |$)`));
    }
    expect(page.items.find((item) => item.kind === 'project')).toMatchObject({
      status: 'created',
      decidedBy: { id: p.meera.id, name: 'Meera Pillai' },
    });
  });

  it('shows the five newest handled beside Waiting', async () => {
    const page = await requests.listFor(p.neha);
    expect(page.recent.map((item) => item.key)).toEqual([
      key('leave', 'leaveDeclined'),
      key('wfh', 'wfhDeclined'),
      key('leave', 'leaveCancelled'),
      key('wfh', 'wfhExpired'),
      key('correction', 'corrIn'),
    ]);
    expect(keysOf(page)).toEqual([key('leave', 'leaveWaiting')]);
  });
});
