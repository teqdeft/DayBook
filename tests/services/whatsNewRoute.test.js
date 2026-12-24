// GET /api/whats-new and POST /api/whats-new/seen (CONTRACT 31, API): signed out is 401; the real
// GET answer parses with whatsNewShape; POST saves the higher version and names `version` when it
// refuses one; each route allows 30 requests a minute per person; a body over 1 KB is 413 before it
// is read; a body that isn't JSON is 400; POST needs the app's own Origin.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { preferences } from '@/modules/preferences';
import { whatsNewShape } from '@/modules/whatsNew/schemas';
import { createUser, resetDatabase } from '../helpers/db.js';

const jar = new Map();
const store = {
  get: (name) => (jar.has(name) ? { name, value: jar.get(name).value } : undefined),
  set: (name, value, options) => jar.set(name, { value, options }),
  delete: ({ name }) => jar.delete(name),
};
let sessionUser = null;

vi.mock('next/headers', () => ({ cookies: async () => store, headers: async () => new Headers() }));
vi.mock('@/modules/auth', () => ({ auth: { resolveSession: async () => sessionUser } }));

const { encodeSessionCookie } = await import('@/lib/session');
const { env } = await import('@/lib/env');
const { resetRateLimitsForTests } = await import('@/lib/route');
const { GET } = await import('@/app/api/whats-new/route.js');
const { POST } = await import('@/app/api/whats-new/seen/route.js');

const T0 = '2026-12-22T06:00:00Z'; // Tuesday 22 December, 11:30 in Kolkata
const EXPIRES = new Date('2027-01-22T04:00:00Z');
const MESSAGE = "That isn't a Daybook version.";
let simran;
let riya;

function signInAs(user) {
  jar.clear();
  sessionUser = user && { ...user, sessionExpiresAt: EXPIRES };
  if (user) jar.set(env.SESSION_COOKIE_NAME, { value: encodeSessionCookie('tok', EXPIRES) });
}

async function get() {
  const request = new Request('http://localhost:3000/api/whats-new', { method: 'GET' });
  const response = await GET(request, { params: Promise.resolve({}) });
  return { status: response.status, ...(await response.json()) };
}

/** POSTs `body` as JSON (a string is sent as it is). */
async function post(body, { origin = env.appOrigin } = {}) {
  const init = { method: 'POST', headers: { 'Content-Type': 'application/json' } };
  if (origin) init.headers.Origin = origin;
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
  const request = new Request('http://localhost:3000/api/whats-new/seen', init);
  const response = await POST(request, { params: Promise.resolve({}) });
  return { status: response.status, ...(await response.json()) };
}

beforeAll(async () => {
  await resetDatabase();
  const createdAt = new Date('2025-03-01T04:30:00Z');
  simran = await createUser({ name: 'Simran Kaur', createdAt });
  riya = await createUser({ name: 'Riya Kapoor', role: 'pm', tracksAttendance: false, createdAt });
  await createUser({ name: 'Neha Gupta', role: 'hr', department: 'HR', createdAt });
});

beforeEach(async () => {
  setNowForTests(T0);
  resetRateLimitsForTests();
  await db('userPreferences').delete();
  signInAs(simran);
});

describe('GET /api/whats-new and POST /api/whats-new/seen', () => {
  it('needs a signed-in person', async () => {
    signInAs(null);
    for (const answer of [await get(), await post({ version: '1.15' })]) {
      expect(answer.status).toBe(401);
      expect(answer.error.code).toBe('UNAUTHENTICATED');
    }
    expect(await db('userPreferences').count({ n: '*' }).first()).toEqual({ n: 0 });
  });

  it("answers the person's own deck in the shape old and new tabs read", async () => {
    const answer = await get();
    expect(answer.status).toBe(200);
    expect(whatsNewShape.parse(answer.data)).toEqual(answer.data);
    expect(answer.data).toMatchObject({
      version: '1.16',
      title: "What's new in your last 2 updates",
      unseen: true,
    });
    expect(answer.data.slides.map((slide) => slide.id)).toEqual([
      'leave-page',
      'leave-steps',
      'ask-leave',
      'sick-today',
      'missed-report',
      'due-today',
    ]);

    signInAs(riya);
    const pm = (await get()).data;
    expect(whatsNewShape.parse(pm)).toEqual(pm);
    expect(pm.slides.map((slide) => slide.id).slice(0, 2)).toEqual(['seen-by', 'daily-reports']);
    expect(pm.slides[0].picture.src).toBe('/whats-new/1.16/seen-by-edits.webp');
    expect(JSON.stringify(pm)).not.toMatch(/leave/i);
  });

  it('saves seen, and the next GET says so', async () => {
    expect(await post({ version: '1.15' })).toEqual({ status: 200, data: { seen: '1.15' } });
    expect((await preferences.getFor(simran.id)).whatsNewSeen).toBe('1.15');
    // 1.16 is still unseen: its own deck.
    expect((await get()).data).toMatchObject({
      version: '1.16',
      title: "What's new in Daybook 1.16",
      unseen: true,
    });
    expect(await post({ version: '1.16' })).toEqual({ status: 200, data: { seen: '1.16' } });
    const after = (await get()).data;
    expect(after.unseen).toBe(false);
    expect(whatsNewShape.parse(after)).toEqual(after);
    expect((await preferences.getFor(riya.id)).whatsNewSeen).toBe('');
  });

  it('answers 400 naming version', async () => {
    for (const body of [{ version: '1.99' }, { version: '' }, {}, { version: 1.15 }, '"x"']) {
      const answer = await post(body);
      expect(answer.status).toBe(400);
      expect(answer.error).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: MESSAGE,
        fields: { version: MESSAGE },
      });
    }
    const extra = await post({ version: '1.15', seen: '1.15' });
    expect(extra.status).toBe(400);
    expect(extra.error.code).toBe('VALIDATION_FAILED');
    const notJson = await post('{version');
    expect(notJson.status).toBe(400);
    expect(notJson.error.code).toBe('BAD_REQUEST');
    expect((await preferences.getFor(simran.id)).whatsNewSeen).toBe('');
  });

  it('refuses a body over 1 KB before reading it', async () => {
    const answer = await post({ version: '1.15', pad: 'x'.repeat(2000) });
    expect(answer.status).toBe(413);
    expect(answer.error).toEqual({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'That request is too large.',
    });
    expect((await preferences.getFor(simran.id)).whatsNewSeen).toBe('');
    const fits = JSON.stringify({ version: '1.15' }, null, 2).padEnd(1000, ' ');
    expect((await post(fits)).status).toBe(200);
  });

  it('needs the app’s own Origin to save', async () => {
    const answer = await post({ version: '1.15' }, { origin: 'https://elsewhere.example' });
    expect(answer.status).toBe(403);
    expect((await preferences.getFor(simran.id)).whatsNewSeen).toBe('');
  });

  it('allows 30 requests a minute per person on each route', async () => {
    for (let i = 0; i < 30; i += 1) {
      expect((await get()).status).toBe(200);
      expect((await post({ version: '1.15' })).status).toBe(200);
    }
    const stuck = await get();
    expect(stuck.status).toBe(429);
    expect(stuck.error.code).toBe('RATE_LIMITED');
    expect((await post({ version: '1.15' })).status).toBe(429);
    expect((await post('x'.repeat(5000))).status).toBe(429);

    // Someone else is fine; a minute later Simran is too.
    signInAs(riya);
    expect((await get()).status).toBe(200);
    signInAs(simran);
    setNowForTests('2026-12-22T06:01:00Z');
    expect((await get()).status).toBe(200);
  });
});
