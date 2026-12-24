// Seen writes that reach the database at the same moment (CONTRACT 33, Q21, Q23; review r33): one
// HR person with Requests open in two tabs sends the same 20 views in opposite orders, and four
// handlers send theirs shuffled. Before the fix the multi-row inserts locked the unique key in
// different orders: 30 of 80 calls died with errno 1213 and the POST answered 500. A barrier in
// front of the real insertViews lets each round's first calls go together (as two POSTs arriving
// together would); a retry goes straight through, so a deadlock shows as an extra call. With the
// rows sent in key order no insert deadlocks: exactly one call per writer, every view stored once,
// and every POST answers 200.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/** Each round's first `count` inserts wait for each other; later ones (retries) go at once. */
const gate = vi.hoisted(() => ({ count: 0, waiting: [], calls: 0 }));
vi.mock('@/modules/requests/viewsRepo', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    insertViews: async (rows, trx) => {
      gate.calls += 1;
      if (gate.calls <= gate.count) {
        await new Promise((resolve) => {
          gate.waiting.push(resolve);
          if (gate.waiting.length === gate.count) for (const go of gate.waiting.splice(0)) go();
        });
      }
      return real.insertViews(rows, trx);
    },
  };
});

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

const { db } = await import('@/lib/db');
const { setNowForTests } = await import('@/lib/time');
const { requests } = await import('@/modules/requests');
const { resetDatabase } = await import('../helpers/db.js');
const { NOW, addCorrection, addLeave, clearRequests, makePeople } =
  await import('./requestsKit.js');
const { encodeSessionCookie } = await import('@/lib/session');
const { env } = await import('@/lib/env');
const { resetRateLimitsForTests } = await import('@/lib/route');
const { POST } = await import('@/app/api/request-views/route.js');

const EXPIRES = new Date('2027-01-26T04:00:00Z');
const ROUNDS = 12;
let p;
const items = [];

/** Starts a round: its first `count` inserts go together. */
function openGate(count) {
  gate.count = count;
  gate.calls = 0;
}

/** The same POST as the browser's, as `as` (sessions stay per call: the route reads them late). */
async function post(as, body) {
  resetRateLimitsForTests();
  sessionUser = { ...as, sessionExpiresAt: EXPIRES };
  jar.set(env.SESSION_COOKIE_NAME, encodeSessionCookie('tok', EXPIRES));
  const request = new Request('http://localhost:3000/api/request-views', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: env.appOrigin },
    body: JSON.stringify(body),
  });
  const response = await POST(request, { params: Promise.resolve({}) });
  return response.status;
}

/** A shuffled copy (the same for the same seed). */
function shuffle(list, seed) {
  const out = [...list];
  let s = seed;
  for (let i = out.length - 1; i > 0; i -= 1) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

beforeAll(async () => {
  setNowForTests(NOW);
  await resetDatabase();
  await clearRequests();
  p = await makePeople();
  const people = [p.harsh, p.rahul, p.pooja, p.deepak];
  for (let i = 0; i < 14; i += 1) {
    const id = await addLeave(people[i % 4], `2027-01-${String(4 + i).padStart(2, '0')}`);
    items.push({ kind: 'leave', id: Number(id) });
  }
  for (let i = 0; i < 6; i += 1) {
    const id = await addCorrection(people[i % 4], `2026-12-${String(10 + i).padStart(2, '0')}`);
    items.push({ kind: 'correction', id: Number(id) });
  }
});

afterAll(() => {
  gate.count = 0;
});

describe('Seen writes at the same moment', () => {
  it('one person in two tabs, opposite orders, first views: no deadlock', async () => {
    const answers = [];
    for (let round = 0; round < ROUNDS; round += 1) {
      await db('requestViews').del();
      openGate(2);
      const results = await Promise.all(
        [items, [...items].reverse()].map((list) =>
          requests.recordViews({ viewer: p.neha, items: list }),
        ),
      );
      answers.push({ results, calls: gate.calls });
      expect(await db('requestViews').count({ n: '*' }).first()).toEqual({ n: 20 });
    }
    expect(answers.filter((answer) => answer.calls !== 2)).toEqual([]);
    expect(answers.every(({ results }) => results.every((r) => r.stored === 20))).toBe(true);
  });

  it('four handlers, shuffled, rows kept between rounds: no deadlock', async () => {
    await db('requestViews').del();
    const viewers = [p.neha, p.anjali, p.meera, p.vikram];
    const extra = [];
    for (let round = 0; round < ROUNDS; round += 1) {
      openGate(4);
      await Promise.all(
        viewers.map((viewer, index) =>
          requests.recordViews({ viewer, items: shuffle(items, round * 13 + index * 5 + 1) }),
        ),
      );
      if (gate.calls !== 4) extra.push({ round, calls: gate.calls });
    }
    expect(extra).toEqual([]);
    expect(await db('requestViews').count({ n: '*' }).first()).toEqual({ n: 80 });
  });

  it('the POST answers 200 for both tabs, never a 500', async () => {
    const statuses = [];
    for (let round = 0; round < ROUNDS; round += 1) {
      await db('requestViews').del();
      openGate(2);
      statuses.push(
        ...(await Promise.all([
          post(p.neha, { items }),
          post(p.neha, { items: [...items].reverse() }),
        ])),
      );
    }
    expect(statuses.filter((status) => status !== 200)).toEqual([]);
  });
});
