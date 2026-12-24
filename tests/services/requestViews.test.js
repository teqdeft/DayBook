// Seen (CONTRACT 33, Q21 to Q28, Q46): a view is stored only for a waiting request the viewer may
// decide now (HR an employee's leave, never an Admin's or their own; a PM their person's report
// edit, never leave); a decided request stores nothing; the first time stays. Seen by keeps only
// the people who may still decide it (Q24); the person's Seen only their approvers now (Q25).
// Before 024 nothing throws and Seen is off (Q27). The POST route: 413, 429, 400, 200, the same
// answer for an id out of scope, and no audit row (Q28).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { setNowForTests } from '@/lib/time';
import { requests } from '@/modules/requests';
import { resetMigration024WarningForTests } from '@/modules/requests/migration024';
import { resetDatabase } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';
import {
  NOW,
  TODAY,
  addCorrection,
  addEdit,
  addLeave,
  at,
  clearRequests,
  makePeople,
  storedViews,
} from './requestsKit.js';

const jar = new Map();
let sessionUser = null;
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name, value) => jar.set(name, value),
    delete: ({ name }) => jar.delete(name),
  }),
  headers: async () => new Headers(),
}));
vi.mock('@/modules/auth', () => ({ auth: { resolveSession: async () => sessionUser } }));

const { encodeSessionCookie } = await import('@/lib/session');
const { env } = await import('@/lib/env');
const { resetRateLimitsForTests } = await import('@/lib/route');
const { POST } = await import('@/app/api/request-views/route.js');

const EXPIRES = new Date('2027-01-26T04:00:00Z');
let p;

/** POSTs `body` (a string is sent as it is) as `as`. */
async function post(body, as) {
  sessionUser = as && { ...as, sessionExpiresAt: EXPIRES };
  jar.set(env.SESSION_COOKIE_NAME, encodeSessionCookie('tok', EXPIRES));
  const request = new Request('http://localhost:3000/api/request-views', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: env.appOrigin },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const response = await POST(request, { params: Promise.resolve({}) });
  return { status: response.status, ...(await response.json()) };
}

const view = (viewer, items) => requests.recordViews({ viewer, items });

beforeAll(async () => {
  await resetDatabase();
  p = await makePeople();
});

afterAll(async () => {
  await db.migrate.latest();
});

beforeEach(async () => {
  setNowForTests(NOW);
  resetRateLimitsForTests();
  await clearRequests();
});

describe('recordViews: who may store a view [Q22, Q23, Q46]', () => {
  it("stores HR's view of an employee's leave, not of an Admin's or their own", async () => {
    const harsh = await addLeave(p.harsh, '2026-12-24');
    const meera = await addLeave(p.meera, '2026-12-28');
    const own = await addLeave(p.neha, '2026-12-29');
    const items = [harsh, meera, own].map((id) => ({ kind: 'leave', id }));
    expect(await view(p.neha, items)).toEqual({ stored: 1 });
    expect(await storedViews()).toEqual([['leave', harsh, p.neha.id]]);
    // An Admin may store the Admin colleague's: Vikram decides Meera's leave.
    expect(await view(p.vikram, items)).toEqual({ stored: 3 });
  });

  it("stores a PM's view of their person's report edit, never a leave or another PM's person", async () => {
    const harshEdit = await addEdit(p.harsh, '2026-12-18');
    const poojaEdit = await addEdit(p.pooja, '2026-12-18');
    const leave = await addLeave(p.harsh, '2026-12-24');
    const result = await view(p.riya, [
      { kind: 'edit', id: harshEdit },
      { kind: 'edit', id: poojaEdit },
      { kind: 'leave', id: leave },
    ]);
    expect(result).toEqual({ stored: 1 });
    expect(await storedViews()).toEqual([['edit', harshEdit, p.riya.id]]);
  });

  it('stores nothing for a decided or cancelled request, or one that does not exist', async () => {
    const approved = await addLeave(p.harsh, '2026-12-24', {
      status: 'approved',
      decidedBy: p.anjali.id,
      decidedAt: at(TODAY, '09:00'),
    });
    const cancelled = await addLeave(p.rahul, '2026-12-24', { status: 'cancelled' });
    const fixed = await addCorrection(p.deepak, '2026-12-22', { status: 'approved' });
    const result = await view(p.neha, [
      { kind: 'leave', id: approved },
      { kind: 'leave', id: cancelled },
      { kind: 'correction', id: fixed },
      { kind: 'leave', id: 999_999 },
    ]);
    expect(result).toEqual({ stored: 0 });
    expect(await storedViews()).toEqual([]);
  });

  it('keeps the first time: a second view changes nothing [Q23]', async () => {
    const leave = await addLeave(p.harsh, '2026-12-24');
    await view(p.neha, [{ kind: 'leave', id: leave }]);
    setNowForTests('2026-12-23T07:00:00Z');
    expect(await view(p.neha, [{ kind: 'leave', id: leave }])).toEqual({ stored: 1 });
    const rows = await db('requestViews').select('seenAt');
    expect(rows).toEqual([{ seenAt: new Date(NOW) }]);
  });

  it('stores the same id twice in one call once', async () => {
    const leave = await addLeave(p.harsh, '2026-12-24');
    const twice = [
      { kind: 'leave', id: leave },
      { kind: 'leave', id: leave },
    ];
    expect(await view(p.neha, twice)).toEqual({ stored: 1 });
    expect(await storedViews()).toEqual([['leave', leave, p.neha.id]]);
  });
});

describe('Seen by for handlers [Q24]', () => {
  const seenOn = async (viewer, type, key) =>
    (await requests.listFor(viewer, { type })).seen.byKey[key];

  it("shows New until the viewer's own view, and the others' first names, earliest first", async () => {
    const leave = await addLeave(p.harsh, '2026-12-24');
    const key = `leave-${leave}`;
    expect(await seenOn(p.anjali, 'leave', key)).toEqual({ mine: false, others: [] });
    await view(p.neha, [{ kind: 'leave', id: leave }]);
    setNowForTests('2026-12-23T05:40:00Z');
    await view(p.meera, [{ kind: 'leave', id: leave }]);
    expect(await seenOn(p.anjali, 'leave', key)).toEqual({
      mine: false,
      others: ['Neha', 'Meera'],
    });
    await view(p.anjali, [{ kind: 'leave', id: leave }]);
    expect(await seenOn(p.anjali, 'leave', key)).toEqual({
      mine: true,
      others: ['Neha', 'Meera'],
    });
  });

  it('drops a viewer who became an employee or was deactivated', async () => {
    const leave = await addLeave(p.harsh, '2026-12-24');
    await view(p.neha, [{ kind: 'leave', id: leave }]);
    await view(p.meera, [{ kind: 'leave', id: leave }]);
    await db('users').where({ id: p.neha.id }).update({ role: 'employee' });
    await db('users').where({ id: p.meera.id }).update({ status: 'deactivated' });
    try {
      expect(await seenOn(p.anjali, 'leave', `leave-${leave}`)).toEqual({
        mine: false,
        others: [],
      });
    } finally {
      await db('users').where({ id: p.neha.id }).update({ role: 'hr' });
      await db('users').where({ id: p.meera.id }).update({ status: 'active' });
    }
  });

  it("drops an HR colleague's view of an Admin's request", async () => {
    const leave = await addLeave(p.meera, '2026-12-28');
    // Stored while Meera was still in HR, say: written here directly.
    await db('requestViews').insert({
      requestType: 'leave',
      requestId: leave,
      viewerId: p.neha.id,
      seenAt: new Date(NOW),
    });
    expect(await seenOn(p.vikram, 'leave', `leave-${leave}`)).toEqual({ mine: false, others: [] });
  });

  it('drops a PM who no longer manages the person', async () => {
    const edit = await addEdit(p.harsh, '2026-12-18');
    await view(p.riya, [{ kind: 'edit', id: edit }]);
    expect(await seenOn(p.meera, 'edits', `edit-${edit}`)).toEqual({
      mine: false,
      others: ['Riya'],
    });
    await db('users').where({ id: p.harsh.id }).update({ reportsToId: p.arjun.id });
    try {
      expect(await seenOn(p.meera, 'edits', `edit-${edit}`)).toEqual({ mine: false, others: [] });
    } finally {
      await db('users').where({ id: p.harsh.id }).update({ reportsToId: p.riya.id });
    }
  });
});

describe("the person's Seen [Q25]", () => {
  it("counts the earliest view of an approver now, never an HR colleague's of an HR person's", async () => {
    const harsh = await addLeave(p.harsh, '2026-12-24');
    const nehaOwn = await addLeave(p.neha, '2026-12-29');
    await view(p.anjali, [
      { kind: 'leave', id: harsh },
      { kind: 'leave', id: nehaOwn },
    ]);
    setNowForTests('2026-12-23T06:00:00Z');
    await view(p.meera, [
      { kind: 'leave', id: harsh },
      { kind: 'leave', id: nehaOwn },
    ]);
    // Harsh's approvers are HR and the Admins; Neha's (HR) are the Admins only.
    const harshSeen = await requests.seenForPerson({
      approverIds: [p.neha.id, p.anjali.id, p.meera.id, p.vikram.id],
      ids: [harsh],
    });
    expect(harshSeen).toEqual({ ready: true, byId: { [harsh]: { seenAt: new Date(NOW) } } });
    const nehaSeen = await requests.seenForPerson({
      approverIds: [p.meera.id, p.vikram.id],
      ids: [nehaOwn],
    });
    expect(nehaSeen).toEqual({
      ready: true,
      byId: { [nehaOwn]: { seenAt: new Date('2026-12-23T06:00:00Z') } },
    });
  });

  it('skips an approver who is no longer active, and answers no ids without a query', async () => {
    const leave = await addLeave(p.harsh, '2026-12-24');
    await view(p.anjali, [{ kind: 'leave', id: leave }]);
    await db('users').where({ id: p.anjali.id }).update({ status: 'deactivated' });
    try {
      expect(
        await requests.seenForPerson({ approverIds: [p.anjali.id, p.neha.id], ids: [leave] }),
      ).toEqual({ ready: true, byId: {} });
    } finally {
      await db('users').where({ id: p.anjali.id }).update({ status: 'active' });
    }
    expect(await requests.seenForPerson({ approverIds: [p.neha.id], ids: [] })).toEqual({
      ready: true,
      byId: {},
    });
  });
});

describe('before migration 024 [Q27]', () => {
  let warn;

  beforeAll(async () => {
    await rollBackTo(db, '024_request_views.js');
  });

  afterAll(async () => {
    await db.migrate.latest();
    warn?.mockRestore();
  });

  beforeEach(() => {
    resetMigration024WarningForTests();
    warn?.mockRestore();
    warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
  });

  it('stores nothing, throws nothing and answers Seen off', async () => {
    const leave = await db('leaveRequests').insert({
      userId: p.harsh.id,
      fromDate: '2026-12-24',
      toDate: '2026-12-24',
      leaveType: 'casual',
    });
    const id = leave[0];
    expect(await view(p.neha, [{ kind: 'leave', id }])).toEqual({ stored: 0 });
    const page = await requests.listFor(p.neha);
    expect(page.items.map((item) => item.key)).toEqual([`leave-${id}`]);
    expect(page.seen).toEqual({ ready: false, byKey: {} });
    expect(await requests.seenForPerson({ approverIds: [p.neha.id], ids: [id] })).toEqual({
      ready: false,
      byId: {},
    });
    expect(await post({ items: [{ kind: 'leave', id }] }, p.neha)).toEqual({
      status: 200,
      data: { ok: true },
    });
    expect(warn).toHaveBeenCalledTimes(1);
    await db('leaveRequests').where({ id }).del();
  });
});

describe('POST /api/request-views', () => {
  it('answers 200 and stores the view', async () => {
    const leave = await addLeave(p.harsh, '2026-12-24');
    expect(await post({ items: [{ kind: 'leave', id: leave }] }, p.neha)).toEqual({
      status: 200,
      data: { ok: true },
    });
    expect(await storedViews()).toEqual([['leave', leave, p.neha.id]]);
  });

  it('gives the same answer for an id out of scope or unknown, and stores nothing', async () => {
    const meera = await addLeave(p.meera, '2026-12-28');
    for (const id of [meera, 987_654]) {
      expect(await post({ items: [{ kind: 'leave', id }] }, p.neha)).toEqual({
        status: 200,
        data: { ok: true },
      });
    }
    expect(await post({ items: [{ kind: 'edit', id: 1 }] }, p.harsh)).toEqual({
      status: 200,
      data: { ok: true },
    });
    expect(await storedViews()).toEqual([]);
  });

  it('refuses 21 items, an unknown kind and no items with 400 naming items', async () => {
    const many = Array.from({ length: 21 }, (_, i) => ({ kind: 'leave', id: i + 1 }));
    for (const body of [{ items: many }, { items: [{ kind: 'holiday', id: 1 }] }, {}]) {
      const answer = await post(body, p.neha);
      expect(answer.status).toBe(400);
      expect(answer.error.code).toBe('VALIDATION_FAILED');
      expect(Object.keys(answer.error.fields)).toEqual(['items']);
    }
    const answer = await post({ items: many }, p.neha);
    expect(answer.error.fields.items).toBe('Send at most 20 requests.');
  });

  it('refuses a body over 1 KB with 413 before reading it', async () => {
    const body = JSON.stringify({ items: [{ kind: 'leave', id: 1 }], pad: 'x'.repeat(1100) });
    const answer = await post(body, p.neha);
    expect(answer.status).toBe(413);
    expect(answer.error).toMatchObject({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'That request is too large.',
    });
  });

  it('refuses a body that is not JSON with 400', async () => {
    const answer = await post('{ not json', p.neha);
    expect(answer.status).toBe(400);
    expect(answer.error.code).toBe('BAD_REQUEST');
  });

  it('allows 30 a minute for one person, then 429; another person still gets in', async () => {
    const leave = await addLeave(p.harsh, '2026-12-24');
    const body = { items: [{ kind: 'leave', id: leave }] };
    for (let i = 0; i < 30; i += 1) expect((await post(body, p.neha)).status).toBe(200);
    const limited = await post(body, p.neha);
    expect(limited.status).toBe(429);
    expect(limited.error.code).toBe('RATE_LIMITED');
    expect((await post(body, p.anjali)).status).toBe(200);
  });

  it('stores nothing for a deactivated viewer', async () => {
    const leave = await addLeave(p.harsh, '2026-12-24');
    const items = [{ kind: 'leave', id: leave }];
    expect(await view({ ...p.neha, status: 'deactivated' }, items)).toEqual({ stored: 0 });
    expect(await storedViews()).toEqual([]);
  });

  it('needs a signed-in person', async () => {
    const answer = await post({ items: [{ kind: 'leave', id: 1 }] }, null);
    expect(answer.status).toBe(401);
  });

  it('writes no audit row, bell or Slack message for a view [Q28]', async () => {
    const leave = await addLeave(p.harsh, '2026-12-24');
    const counts = async () => ({
      audit: (await db('auditLogs').count({ n: '*' }).first()).n,
      bells: (await db('notifications').count({ n: '*' }).first()).n,
      slack: (await db('slackOutbox').count({ n: '*' }).first()).n,
    });
    const before = await counts();
    await post({ items: [{ kind: 'leave', id: leave }] }, p.neha);
    expect(await storedViews()).toHaveLength(1);
    expect(await counts()).toEqual(before);
  });
});
