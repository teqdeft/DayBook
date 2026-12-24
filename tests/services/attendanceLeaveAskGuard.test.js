// Deploy before migrate (CONTRACT 30, Deploy before migrate): with migration 022 rolled down every
// leave-request route answers 503 UPDATE_NEEDED with the sentence (never a 500), the reads answer
// null, 0 or empty, the other badges stay, the check-in reminder still runs, and the 022 guard
// warns once.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { localToUtc, setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { resetMigration022WarningForTests } from '@/modules/attendance/migration022';
import { resetMigration023WarningForTests } from '@/modules/attendance/migration023';
import { dashboard } from '@/modules/dashboard';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';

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
const approveRoute = await import('@/app/api/leave-requests/[id]/approve/route.js');
const declineRoute = await import('@/app/api/leave-requests/[id]/decline/route.js');
const cancelRoute = await import('@/app/api/leave-requests/[id]/cancel/route.js');

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-10'; // Thursday
const MON = '2026-12-14';
const EXPIRES = new Date('2027-01-26T04:00:00Z');
const SENTENCE = 'This needs the latest database update. Ask an Admin.';

let neha;
let simran;
let karan;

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

beforeAll(async () => {
  await resetDatabase();
  await setSettings({
    timezone: TZ,
    working_days: [1, 2, 3, 4, 5],
    office_start: '09:30',
    office_end: '18:30',
    late_after: '09:30',
    checkin_reminder_minutes: 30,
  });
  await db('users').update({ status: 'deactivated' });
  neha = await createUser({ name: 'Neha Kapoor', role: 'hr', tracksAttendance: false });
  simran = await createUser({ name: 'Simran Kaur' });
  karan = await createUser({ name: 'Karan Mehta' });
  await db('wfhRequests').insert({
    userId: karan.id,
    fromDate: TODAY,
    toDate: TODAY,
    status: 'pending',
    reason: 'Plumber visit',
  });
  attendance.clearCompanyDayCache();
  // 10:00 AM: Simran is due a check-in reminder; Karan waits for HR about working from home.
  setNowForTests(localToUtc(TODAY, '10:00', TZ).toISOString());
  resetMigration022WarningForTests();
  await rollBackTo(db, '022_leave_requests.js');
});

afterAll(async () => {
  await db.migrate.latest();
  setNowForTests(null);
});

describe('with migration 022 rolled down', () => {
  it('every route answers 503 UPDATE_NEEDED with the sentence', async () => {
    resetRateLimitsForTests();
    const id = { params: { id: '1' } };
    const days = { fromDate: MON, part: 'full', paid: true, leaveType: 'casual' };
    const calls = [
      [askRoute.GET, '/api/leave-requests', { as: neha }],
      [
        askRoute.POST,
        '/api/leave-requests',
        { method: 'POST', as: simran, body: { fromDate: MON, leaveType: 'casual' } },
      ],
      [mineRoute.GET, '/api/leave-requests/mine', { as: simran }],
      [previewRoute.GET, `/api/leave-requests/preview?fromDate=${MON}`, { as: simran }],
      [sickRoute.POST, '/api/leave-requests/sick-today', { method: 'POST', as: simran, body: {} }],
      [
        approveRoute.POST,
        '/api/leave-requests/1/approve',
        { method: 'POST', as: neha, body: days, ...id },
      ],
      [
        declineRoute.POST,
        '/api/leave-requests/1/decline',
        { method: 'POST', as: neha, body: {}, ...id },
      ],
      [
        cancelRoute.POST,
        '/api/leave-requests/1/cancel',
        { method: 'POST', as: simran, body: {}, ...id },
      ],
    ];
    for (const [handler, path, options] of calls) {
      const response = await call(handler, path, options);
      expect(response.status, path).toBe(503);
      expect((await response.json()).error, path).toMatchObject({
        code: 'UPDATE_NEEDED',
        message: SENTENCE,
      });
    }
  });

  it('the reads answer null, 0 or empty; the badges, Mark leave and the reminder still work; one warning', async () => {
    // 022 down means 023 (CONTRACT 32) down too: its guard warns once on the leave reads.
    resetMigration022WarningForTests();
    resetMigration023WarningForTests();
    const warn = vi.spyOn(logger, 'warn');
    expect(await attendance.listMyLeaveRequests({ user: simran })).toBeNull();
    expect(await attendance.listLeaveRequests({ viewer: neha })).toBeNull();
    expect(await attendance.countWaitingLeave({ viewer: neha })).toBe(0);
    expect(await attendance.listWaitingLeave({ date: TODAY })).toEqual([]);
    expect([...(await attendance.waitingAskUserIds(TODAY))]).toEqual([Number(karan.id)]);
    expect(await attendance.leaveApproverOf(simran)).toBe('hr');
    // The Requests badge (CONTRACT 33) keeps the WFH request.
    expect(await dashboard.getNavBadges(neha)).toMatchObject({ requests: 1 });
    // The reminder: Simran is told, Karan (pending WFH) is not.
    expect(await attendance.sendCheckinReminders(TODAY)).toEqual({ reminded: 1 });
    const reminded = await db('attendanceReminders').select('userId');
    expect(reminded.map((row) => Number(row.userId))).toEqual([Number(simran.id)]);
    const entry = await attendance.createLeave({
      actor: neha,
      userId: simran.id,
      fromDate: MON,
      part: 'full',
    });
    expect(entry).toMatchObject({ fromDate: MON, toDate: MON });
    const warnings = warn.mock.calls.filter(([message]) => /1\.15 database update/.test(message));
    expect(warnings.map(([message]) => /leave by hours/.test(message)).sort()).toEqual([
      false,
      true,
    ]);
    vi.restoreAllMocks();
  });
});
