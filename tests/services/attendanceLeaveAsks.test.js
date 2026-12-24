// A person asks for leave (CONTRACT 30, item 1, L1 to L6, L9, L10, L12, L13): the rules end to
// end; overlap with an entry and with a waiting request; parallel sends make one row; who is told
// for an employee, an HR person and an Admin (and nobody for the only Admin: CONFLICT); the
// notice's title and empty body; nothing to Slack; the audit without type or reason; Sick
// today's five checks; cancel (own only, never after a decision); the preview; the person's
// lines; listWaitingLeave, waitingAskUserIds and leaveApproverOf; the routes.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';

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
const askRoute = await import('@/app/api/leave-requests/route.js');
const mineRoute = await import('@/app/api/leave-requests/mine/route.js');
const previewRoute = await import('@/app/api/leave-requests/preview/route.js');
const sickRoute = await import('@/app/api/leave-requests/sick-today/route.js');
const cancelRoute = await import('@/app/api/leave-requests/[id]/cancel/route.js');

// Thursday 10 December 2026, 11:30 AM in India.
const NOW = '2026-12-10T06:00:00Z';
const TODAY = '2026-12-10';
const SAT = '2026-12-12';
const MON = '2026-12-14';
const TUE = '2026-12-15';
const WED = '2026-12-16';
const EXPIRES = new Date('2027-01-26T04:00:00Z');
const at = (clock, date = TODAY) => new Date(`${date}T${clock}:00+05:30`);

let neha;
let anjali;
let ceo;
let meera;
let pm;
let simran;
let rahul;
let karan;

async function code(promise) {
  try {
    await promise;
  } catch (error) {
    return { code: error.code, message: error.message, fields: error.fields };
  }
  return { code: 'OK' };
}

const ask = (user, input) =>
  attendance.requestLeave({ user, leaveType: 'casual', fromDate: MON, ...input });

function call(handler, path, { method = 'GET', body, params = {}, as } = {}) {
  sessionUser = as && { ...as, sessionExpiresAt: EXPIRES };
  jar.set(env.SESSION_COOKIE_NAME, encodeSessionCookie('tok', EXPIRES));
  const request = new Request(`http://localhost:3000${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: env.appOrigin },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handler(request, { params: Promise.resolve(params) });
}

const noticesOf = (type) => db('notifications').where({ type }).orderBy('userId');

beforeAll(async () => {
  await resetDatabase();
  await setSettings({
    timezone: 'Asia/Kolkata',
    working_days: [1, 2, 3, 4, 5],
    office_start: '09:30',
    office_end: '18:30',
    late_after: '09:30',
    wfh_requires_approval: true,
    slack_enabled: true,
  });
  await db('users').update({ status: 'deactivated' });
  neha = await createUser({ name: 'Neha Kapoor', role: 'hr', slackUserId: 'UHR1' });
  anjali = await createUser({ name: 'Anjali Rao', role: 'hr' });
  ceo = await createUser({ name: 'Ravi Admin', role: 'admin', tracksAttendance: false });
  meera = await createUser({ name: 'Meera Nair', role: 'admin' });
  pm = await createUser({ name: 'Pat Manager', role: 'pm', tracksAttendance: false });
  simran = await createUser({ name: 'Simran Kaur', slackUserId: 'USIM1' });
  rahul = await createUser({ name: 'Rahul Verma' });
  karan = await createUser({ name: 'Karan Mehta' });
});

beforeEach(async () => {
  setNowForTests(NOW);
  resetRateLimitsForTests();
  attendance.clearCompanyDayCache();
  for (const table of [
    'leaveRequests',
    'notifications',
    'auditLogs',
    'slackOutbox',
    'attendance',
    'holidays',
    'leaveEntries',
    'wfhRequests',
  ]) {
    await db(table).delete();
  }
  await db('users').whereIn('id', [ceo.id]).update({ status: 'active' });
  await db('users')
    .whereIn('id', [simran.id, rahul.id, karan.id])
    .update({ role: 'employee', status: 'active', tracksAttendance: true });
});

afterAll(() => setNowForTests(null));

describe('asking (L1 to L4, L6)', () => {
  it('saves a waiting request, tells HR with the name and dates only, nothing to Slack', async () => {
    const request = await ask(simran, { toDate: TUE, reason: '  Family wedding  ' });
    expect(request).toMatchObject({
      fromDate: MON,
      toDate: TUE,
      part: 'full',
      leaveType: 'casual',
      reason: 'Family wedding',
      status: 'waiting',
      decidedAt: null,
      decidedBy: null,
      reply: null,
      entry: null,
    });
    expect(request.user).toBeUndefined();
    const notices = await noticesOf('leave_request.created');
    expect(notices.map((row) => Number(row.userId))).toEqual([neha.id, anjali.id].map(Number));
    for (const notice of notices) {
      expect(notice).toMatchObject({
        title: 'Simran Kaur asked for leave on Mon, 14 – Tue, 15 Dec',
        body: null,
        link: `/requests?type=leave#request-leave-${request.id}`, // CONTRACT 33, Q43
      });
    }
    expect(await db('slackOutbox').count({ n: '*' }).first()).toEqual({ n: 0 });
    const [audit] = await db('auditLogs').where({ action: 'leave_request.create' });
    expect(audit).toMatchObject({ actorId: simran.id, entityType: 'leave_request' });
    expect(Number(audit.entityId)).toBe(request.id);
    expect(JSON.parse(audit.after)).toEqual({
      fromDate: MON,
      toDate: TUE,
      part: 'full',
      fromTime: null,
      toTime: null,
    });
    expect(`${audit.after}${audit.before}`).not.toMatch(/casual|wedding/i);
  });

  it('checks who asks, the days and the details', async () => {
    const untracked = await createUser({ name: 'Uma Untracked', tracksAttendance: false });
    expect(await code(ask(untracked, {}))).toMatchObject({
      code: 'FORBIDDEN',
      message: 'Only people who check in can ask for this.',
    });
    expect(await code(ask(pm, {}))).toMatchObject({ code: 'FORBIDDEN' });
    expect(await code(ask(simran, { fromDate: '2026-12-09' }))).toMatchObject({
      code: 'VALIDATION_FAILED',
      fields: { fromDate: 'Pick today or a later day.' },
    });
    expect(await code(ask(simran, { fromDate: SAT, toDate: '2026-12-13' }))).toMatchObject({
      code: 'VALIDATION_FAILED',
      fields: { fromDate: 'No working days in these dates.' },
    });
    expect(await code(ask(simran, { leaveType: 'annual' }))).toMatchObject({
      fields: { leaveType: 'Pick casual, sick or other.' },
    });
    expect(await code(ask(simran, { reason: 'x'.repeat(501) }))).toMatchObject({
      fields: { reason: 'Keep the reason to 500 characters or fewer.' },
    });
    expect(await db('leaveRequests').count({ n: '*' }).first()).toEqual({ n: 0 });
  });

  it('refuses days that overlap their leave or a waiting request (any part)', async () => {
    await attendance.createLeave({ actor: neha, userId: simran.id, fromDate: TUE, part: 'full' });
    expect(await code(ask(simran, { toDate: WED }))).toEqual({
      code: 'CONFLICT',
      message: 'You already have leave on Tue, 15 Dec.',
      fields: { fromDate: 'You already have leave on Tue, 15 Dec.' },
    });
    await ask(simran, { fromDate: MON, toDate: MON, part: 'first_half' });
    expect(await code(ask(simran, { fromDate: MON, part: 'second_half' }))).toEqual({
      code: 'REQUEST_ALREADY_PENDING',
      message: 'You already asked for leave on Mon, 14 Dec.',
      fields: { fromDate: 'You already asked for leave on Mon, 14 Dec.' },
    });
    // Someone else's request for the same days never blocks.
    expect((await ask(rahul, { fromDate: MON })).status).toBe('waiting');
  });

  it('five parallel sends make one row', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => code(ask(karan, { toDate: WED }))),
    );
    expect(results.filter((result) => result.code === 'OK')).toHaveLength(1);
    for (const result of results.filter((item) => item.code !== 'OK')) {
      expect(['REQUEST_ALREADY_PENDING', 'CONFLICT']).toContain(result.code);
    }
    expect(await db('leaveRequests').where({ userId: karan.id }).count({ n: '*' }).first()).toEqual(
      {
        n: 1,
      },
    );
    expect(await noticesOf('leave_request.created')).toHaveLength(2);
  });

  it('tells HR about an employee, the Admins about HR, the other Admin about an Admin', async () => {
    await ask(neha, {});
    let told = await noticesOf('leave_request.created');
    expect(told.map((row) => Number(row.userId))).toEqual([ceo.id, meera.id].map(Number));
    await db('notifications').delete();
    await ask(meera, {});
    told = await noticesOf('leave_request.created');
    expect(told.map((row) => Number(row.userId))).toEqual([Number(ceo.id)]);
    expect(await attendance.leaveApproverOf(simran)).toBe('hr');
    expect(await attendance.leaveApproverOf(neha)).toBe('admin');
    expect(await attendance.leaveApproverOf(meera)).toBe('other-admin');
    // The only active Admin has nobody to ask.
    await db('users').where({ id: ceo.id }).update({ status: 'deactivated' });
    expect(await attendance.leaveApproverOf(meera)).toBeNull();
    expect(await code(ask(meera, { fromDate: TUE }))).toMatchObject({
      code: 'CONFLICT',
      message: 'No one else can approve your leave yet.',
    });
  });
});

describe('Sick today (L5)', () => {
  const sick = (user, note) => attendance.sickToday({ user, note });

  it("asks for today, full day, sick, the note as the reason; the server's date wins", async () => {
    const request = await sick(simran, ' Fever ');
    expect(request).toMatchObject({
      fromDate: TODAY,
      toDate: TODAY,
      part: 'full',
      leaveType: 'sick',
      reason: 'Fever',
      status: 'waiting',
    });
    const [notice] = await noticesOf('leave_request.created');
    expect(notice.title).toBe('Simran Kaur asked for leave on Thu, 10 Dec');
    expect(notice.body).toBeNull();
    expect(await code(sick(simran))).toEqual({
      code: 'REQUEST_ALREADY_PENDING',
      message: 'You already asked for leave on Thu, 10 Dec.',
      fields: { fromDate: 'You already asked for leave on Thu, 10 Dec.' },
    });
    // Past midnight the same page asks for the new day.
    setNowForTests('2026-12-10T18:31:00Z');
    expect((await sick(rahul)).fromDate).toBe('2026-12-11');
  });

  it('checks, in order: who, a working day, leave today, a check-in', async () => {
    const untracked = await createUser({ name: 'Ved Untracked', tracksAttendance: false });
    expect(await code(sick(untracked))).toMatchObject({ code: 'FORBIDDEN' });
    setNowForTests('2026-12-12T06:00:00Z');
    expect(await code(sick(simran))).toEqual({
      code: 'VALIDATION_FAILED',
      message: "Today isn't a working day for you.",
      fields: undefined,
    });
    setNowForTests(NOW);
    await attendance.createLeave({
      actor: neha,
      userId: simran.id,
      fromDate: TODAY,
      part: 'second_half',
    });
    expect(await code(sick(simran))).toMatchObject({
      code: 'CONFLICT',
      message: "You're already on leave today.",
    });
    await db('attendance').insert({
      userId: rahul.id,
      workDate: TODAY,
      checkInAt: at('09:20'),
      location: 'office',
      officeVerified: true,
      lateMinutes: 0,
      isWorkingDay: true,
      checkoutStatus: 'open',
      source: 'self',
    });
    expect(await code(sick(rahul, 'x'.repeat(501)))).toMatchObject({
      fields: { note: 'Keep the note to 500 characters or fewer.' },
    });
    expect(await code(sick(rahul))).toMatchObject({
      code: 'CONFLICT',
      message: "You've checked in today. To go home sick, ask for the second half or for hours.",
    });
    expect(await db('leaveRequests').count({ n: '*' }).first()).toEqual({ n: 0 });
  });
});

describe('cancel (L9)', () => {
  it('only their own, only while it waits; nobody is told', async () => {
    const request = await ask(simran, {});
    await db('notifications').delete();
    const gone = { code: 'NOT_FOUND', message: 'That request no longer exists.' };
    expect(
      await code(attendance.cancelLeaveRequest({ user: rahul, id: request.id })),
    ).toMatchObject(gone);
    expect(await code(attendance.cancelLeaveRequest({ user: simran, id: 999999 }))).toMatchObject(
      gone,
    );
    const cancelled = await attendance.cancelLeaveRequest({ user: simran, id: request.id });
    expect(cancelled).toMatchObject({ status: 'cancelled', decidedBy: { id: simran.id } });
    expect(await db('notifications').count({ n: '*' }).first()).toEqual({ n: 0 });
    const audit = await db('auditLogs').where({ action: 'leave_request.cancel' }).first();
    expect(JSON.parse(audit.after)).toEqual({
      fromDate: MON,
      toDate: MON,
      part: 'full',
      fromTime: null,
      toTime: null,
    });
    expect(await code(attendance.cancelLeaveRequest({ user: simran, id: request.id }))).toEqual({
      code: 'REQUEST_ALREADY_HANDLED',
      message: 'This request was already decided or cancelled.',
      fields: undefined,
    });
    const declined = await ask(simran, { fromDate: TUE });
    await attendance.declineLeaveRequest({ actor: neha, id: declined.id });
    expect(
      await code(attendance.cancelLeaveRequest({ user: simran, id: declined.id })),
    ).toMatchObject({ code: 'REQUEST_ALREADY_HANDLED' });
  });
});

describe('the reads (L10, L12, L13)', () => {
  it('previewMyLeave: working days, days not counted, check-in today, the first clash', async () => {
    await db('holidays').insert({ holidayDate: TUE, name: 'Founders Day' });
    expect(
      await attendance.previewMyLeave({ user: simran, fromDate: '2026-12-11', toDate: TUE }),
    ).toEqual({
      workingDays: 2,
      split: '14:00',
      offDays: [
        { date: SAT, why: 'not_working', name: null },
        { date: '2026-12-13', why: 'not_working', name: null },
        { date: TUE, why: 'holiday', name: 'Founders Day' },
      ],
      checkedInToday: false,
      overlap: null,
      shift: { start: '09:30', end: '18:30', own: false },
      hours: null,
    });
    await db('attendance').insert({
      userId: simran.id,
      workDate: TODAY,
      checkInAt: at('09:20'),
      location: 'office',
      officeVerified: true,
      lateMinutes: 0,
      isWorkingDay: true,
      checkoutStatus: 'open',
      source: 'self',
    });
    await ask(simran, { fromDate: WED });
    const half = await attendance.previewMyLeave({
      user: simran,
      fromDate: TODAY,
      toDate: WED,
      part: 'full',
    });
    expect(half).toMatchObject({
      checkedInToday: true,
      overlap: { kind: 'request', firstDay: WED },
    });
    await attendance.createLeave({ actor: neha, userId: simran.id, fromDate: MON, part: 'full' });
    expect(
      (await attendance.previewMyLeave({ user: simran, fromDate: TODAY, toDate: WED })).overlap,
    ).toEqual({ kind: 'leave', firstDay: MON });
    expect(
      await code(
        attendance.previewMyLeave({ user: simran, fromDate: TODAY, toDate: '2027-12-11' }),
      ),
    ).toMatchObject({ fields: { toDate: 'Ask for up to a year at a time.' } });
    expect(await code(attendance.previewMyLeave({ user: pm, fromDate: TODAY }))).toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('listWaitingLeave and waitingAskUserIds: waiting, covering the date, people who can ask now', async () => {
    expect(await attendance.listWaitingLeave({ date: TODAY })).toEqual([]);
    await attendance.sickToday({ user: simran });
    await ask(rahul, { fromDate: TODAY, part: 'second_half' });
    await ask(karan, { fromDate: TODAY, part: 'first_half' });
    await ask(anjali, { fromDate: MON });
    await db('wfhRequests').insert({
      userId: neha.id,
      fromDate: TODAY,
      toDate: TODAY,
      status: 'pending',
      reason: 'Plumber visit',
    });
    const waiting = await attendance.listWaitingLeave({ date: TODAY });
    expect(waiting).toEqual(
      expect.arrayContaining([
        { userId: Number(simran.id), part: 'full', fromTime: null, toTime: null },
        { userId: Number(rahul.id), part: 'second_half', fromTime: null, toTime: null },
        { userId: Number(karan.id), part: 'first_half', fromTime: null, toTime: null },
      ]),
    );
    expect(waiting).toHaveLength(3);
    expect([...(await attendance.waitingAskUserIds(TODAY))].sort((a, b) => a - b)).toEqual(
      [simran.id, karan.id, neha.id].map(Number).sort((a, b) => a - b),
    );
    // A person made a PM, or with tracking switched off, no longer counts.
    await db('users').where({ id: simran.id }).update({ role: 'pm' });
    await db('users').where({ id: karan.id }).update({ tracksAttendance: false });
    expect(await attendance.listWaitingLeave({ date: TODAY })).toEqual([
      { userId: Number(rahul.id), part: 'second_half', fromTime: null, toTime: null },
    ]);
  });

  it('listMyLeaveRequests: waiting first, then decisions of the last 3 days, never cancelled', async () => {
    setNowForTests('2026-12-07T06:00:00Z');
    const old = await ask(simran, { fromDate: '2026-12-21' });
    await attendance.declineLeaveRequest({ actor: neha, id: old.id, reply: 'No' });
    setNowForTests('2026-12-08T06:00:00Z');
    const declined = await ask(simran, { fromDate: '2026-12-22' });
    await attendance.declineLeaveRequest({ actor: neha, id: declined.id });
    const cancelled = await ask(simran, { fromDate: '2026-12-23' });
    await attendance.cancelLeaveRequest({ user: simran, id: cancelled.id });
    setNowForTests(NOW);
    const later = await ask(simran, { fromDate: WED });
    const sooner = await ask(simran, { fromDate: MON });
    const items = await attendance.listMyLeaveRequests({ user: simran });
    expect(items.map((item) => item.id)).toEqual([sooner.id, later.id, declined.id]);
    expect(await attendance.listMyLeaveRequests({ user: pm })).toEqual([]);
  });
});

describe('the routes', () => {
  it('POST, mine, preview, sick today and cancel answer as the contract says', async () => {
    const created = await call(askRoute.POST, '/api/leave-requests', {
      method: 'POST',
      as: simran,
      body: { fromDate: MON, toDate: TUE, leaveType: 'other' },
    });
    expect(created.status).toBe(201);
    const { data } = await created.json();
    expect(data).toMatchObject({ fromDate: MON, toDate: TUE, part: 'full', status: 'waiting' });
    const mine = await (
      await call(mineRoute.GET, '/api/leave-requests/mine', { as: simran })
    ).json();
    expect(mine.data.items.map((item) => item.id)).toEqual([data.id]);
    const preview = await call(
      previewRoute.GET,
      `/api/leave-requests/preview?fromDate=${WED}&toDate=${WED}&part=first_half`,
      { as: simran },
    );
    expect((await preview.json()).data).toMatchObject({ workingDays: 0.5, overlap: null });
    const sickToday = await call(sickRoute.POST, '/api/leave-requests/sick-today', {
      method: 'POST',
      as: rahul,
      body: {},
    });
    expect(sickToday.status).toBe(201);
    const cancel = await call(cancelRoute.POST, `/api/leave-requests/${data.id}/cancel`, {
      method: 'POST',
      as: simran,
      body: {},
      params: { id: String(data.id) },
    });
    expect((await cancel.json()).data.status).toBe('cancelled');
    const bad = await call(cancelRoute.POST, '/api/leave-requests/x1/cancel', {
      method: 'POST',
      as: simran,
      body: {},
      params: { id: 'x1' },
    });
    expect(bad.status).toBe(404);
    expect((await bad.json()).error.message).toBe('That request no longer exists.');
    // A PM has no attendance.self; HR's list needs attendance.correct.
    const forPm = await call(askRoute.POST, '/api/leave-requests', {
      method: 'POST',
      as: pm,
      body: { fromDate: MON, leaveType: 'casual' },
    });
    expect(forPm.status).toBe(403);
    expect((await call(askRoute.GET, '/api/leave-requests', { as: simran })).status).toBe(403);
  });
});
