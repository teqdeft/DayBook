// What's new (CONTRACT 31, W2 to W5) against the database: each person's deck from seeded people
// (every test sets `createdAt` itself), "seen" hiding the deck (unseen false, the version's own
// slides), a person created on or after `since` getting none, a company without an HR person
// giving the Admin words, migration 022's absence dropping the leave slides, and markSeen keeping
// the higher value, refusing what isn't a version of WHATS_NEW, and the default leaving no key.
// Since CONTRACT 33 (APP_VERSION 1.16) a person who saw nothing gets both versions, 1.16 first,
// without 1.15's retired "Leave requests come to Attendance" slide.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, parseJson } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { preferences } from '@/modules/preferences';
import { users } from '@/modules/users';
import { whatsNew } from '@/modules/whatsNew';
import { createUser, resetDatabase } from '../helpers/db.js';

const T0 = '2026-12-22T06:00:00Z'; // Tuesday 22 December, 11:30 in Kolkata
const OLD = new Date('2025-03-01T04:30:00Z');
const MESSAGE = "That isn't a Daybook version.";
let people;

const ids = (answer) => answer.slides.map((slide) => slide.id);
const session = (user) => ({ ...user, sessionExpiresAt: new Date('2027-01-22T00:00:00Z') });

async function storedRow(user) {
  const row = await db('userPreferences').where({ userId: user.id }).first();
  return row ? parseJson(row.prefs) : null;
}

beforeAll(async () => {
  await resetDatabase();
  const make = (name, overrides) => createUser({ name, createdAt: OLD, ...overrides });
  people = {
    simran: await make('Simran Kaur'),
    kavya: await make('Kavya Reddy', { tracksAttendance: false }),
    neha: await make('Neha Gupta', { role: 'hr', department: 'HR' }),
    riya: await make('Riya Kapoor', { role: 'pm', tracksAttendance: false }),
    arvind: await make('Arvind Rao', { role: 'admin', tracksAttendance: false }),
    meera: await make('Meera Pillai', { role: 'admin', tracksAttendance: true }),
  };
});

beforeEach(async () => {
  setNowForTests(T0);
  await db('userPreferences').delete();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('whatsNew.listFor', () => {
  it('gives each person both unseen versions, 1.16 first, at most 6 slides', async () => {
    const expected = {
      simran: [
        'leave-page',
        'leave-steps',
        'ask-leave',
        'sick-today',
        'missed-report',
        'due-today',
      ],
      kavya: ['due-today'],
      neha: ['leave-page', 'leave-steps', 'requests-hr', 'decide-same', 'seen-by', 'approve-leave'],
      riya: ['seen-by', 'daily-reports', 'reports-filters', 'not-in-yet', 'manager-bells'],
      arvind: ['requests-admin', 'seen-by', 'daily-reports', 'not-in-yet', 'manager-bells'],
      meera: [
        'leave-page',
        'leave-steps',
        'requests-admin',
        'seen-by',
        'daily-reports',
        'manager-bells',
      ],
    };
    for (const [key, deck] of Object.entries(expected)) {
      const answer = await whatsNew.listFor(session(people[key]));
      expect({ key, ids: ids(answer) }).toEqual({ key, ids: deck });
      expect(answer).toMatchObject({
        version: '1.16',
        title: "What's new in your last 2 updates",
        unseen: true,
      });
    }
  });

  it('gives each person their own 1.16 deck once 1.15 is seen (CONTRACT 33)', async () => {
    const expected = {
      simran: ['leave-page', 'leave-steps'],
      kavya: [],
      neha: ['leave-page', 'leave-steps', 'requests-hr', 'decide-same', 'seen-by'],
      riya: ['seen-by'],
      arvind: ['requests-admin', 'seen-by'],
      meera: ['leave-page', 'leave-steps', 'requests-admin', 'seen-by'],
    };
    for (const [key, deck] of Object.entries(expected)) {
      await preferences.update({ user: people[key], values: { whatsNewSeen: '1.15' } });
      const answer = await whatsNew.listFor(session(people[key]));
      expect({ key, ids: ids(answer) }).toEqual({ key, ids: deck });
      expect(answer).toMatchObject({
        version: '1.16',
        title: "What's new in Daybook 1.16",
        unseen: true, // even Kavya, who has no 1.16 slide: the window shows nothing then
      });
    }
    const pictures = async (key) =>
      (await whatsNew.listFor(session(people[key]))).slides.map((slide) => slide.picture.src);
    expect(await pictures('neha')).toContain('/whats-new/1.16/seen-by-attendance.webp');
    expect(await pictures('neha')).toContain('/whats-new/1.16/leave-steps-plain.webp');
    expect(await pictures('simran')).toContain('/whats-new/1.16/leave-steps.webp');
    expect(await pictures('riya')).toEqual(['/whats-new/1.16/seen-by-edits.webp']);
  });

  it('words the leave slides by who decides: HR, an Admin, another Admin', async () => {
    const line = async (user, id, n = 0) =>
      (await whatsNew.listFor(session(user))).slides.find((slide) => slide.id === id).lines[n];
    expect(await line(people.simran, 'ask-leave')).toBe(
      'Send HR a leave request from the bottom of Today.',
    );
    expect(await line(people.simran, 'leave-page', 1)).toBe(
      'See when HR has seen a request. Ask for leave there too, or from Today.',
    );
    expect(await line(people.neha, 'leave-page', 1)).toBe(
      'See when an Admin has seen a request. Ask for leave there too, or from Today.',
    );
    expect(await line(people.meera, 'leave-page', 1)).toBe(
      'See when another Admin has seen a request. Ask for leave there too, or from Today.',
    );
  });

  it('gives the Admin words when the company has no HR person', async () => {
    await db('users').where({ id: people.neha.id }).update({ status: 'inactive' });
    try {
      const answer = await whatsNew.listFor(session(people.simran));
      const ask = answer.slides.find((slide) => slide.id === 'ask-leave');
      expect(ask.lines[0]).toBe('Send an Admin a leave request from the bottom of Today.');
      expect(ask.picture.src).toBe('/whats-new/1.15/ask-leave-plain.webp');
      const sick = answer.slides.find((slide) => slide.id === 'sick-today');
      expect(sick.lines[1]).toBe('An Admin is told at once. Add a note if you like.');
      const page = answer.slides.find((slide) => slide.id === 'leave-page');
      expect(page.lines[1]).toBe(
        'See when an Admin has seen a request. Ask for leave there too, or from Today.',
      );
      const steps = answer.slides.find((slide) => slide.id === 'leave-steps');
      expect(steps.picture.src).toBe('/whats-new/1.16/leave-steps-plain.webp');
    } finally {
      await db('users').where({ id: people.neha.id }).update({ status: 'active' });
    }
  });

  it('hides the deck once seen: unseen false, the version’s own slides for See them', async () => {
    await preferences.update({ user: people.simran, values: { whatsNewSeen: '1.16' } });
    const answer = await whatsNew.listFor(session(people.simran));
    expect(answer).toMatchObject({
      version: '1.16',
      title: "What's new in Daybook 1.16",
      unseen: false,
    });
    expect(ids(answer)).toEqual(['leave-page', 'leave-steps']);
  });

  it('gives a person created on or after `since` no slides of that version', async () => {
    const fresh = await createUser({
      name: 'New Starter',
      createdAt: new Date('2026-12-23T19:00:00Z'), // 24 December, 00:30 in Kolkata
    });
    const answer = await whatsNew.listFor(session(fresh));
    expect(answer).toEqual({
      version: '1.16',
      title: "What's new in Daybook 1.16",
      unseen: false,
      slides: [],
    });
    // The day before (in the company's zone) still counts as before 1.16, not before 1.15.
    const earlier = await createUser({
      name: 'Day Before',
      createdAt: new Date('2026-12-23T18:00:00Z'), // 23 December, 23:30 in Kolkata
    });
    expect(await whatsNew.listFor(session(earlier))).toMatchObject({
      version: '1.16',
      title: "What's new in Daybook 1.16",
      unseen: true,
    });
    const older = await createUser({
      name: 'Before 1.15',
      createdAt: new Date('2026-12-21T18:00:00Z'), // 21 December, 23:30 in Kolkata
    });
    expect((await whatsNew.listFor(session(older))).title).toBe(
      "What's new in your last 2 updates",
    );
  });

  it('counts an unknown creation day as old', async () => {
    const fresh = await createUser({
      name: 'No Date',
      createdAt: new Date('2026-12-24T05:00:00Z'),
    });
    expect((await whatsNew.listFor(session(fresh))).unseen).toBe(false);
    vi.spyOn(users, 'createdAtOf').mockResolvedValue(null);
    const answer = await whatsNew.listFor(session(fresh));
    expect(answer.unseen).toBe(true);
    expect(ids(answer)).toEqual([
      'leave-page',
      'leave-steps',
      'ask-leave',
      'sick-today',
      'missed-report',
      'due-today',
    ]);
  });

  it('drops the leave slides while migration 022 is not in', async () => {
    vi.spyOn(attendance, 'listMyLeaveRequests').mockResolvedValue(null);
    vi.spyOn(attendance, 'listLeaveRequests').mockResolvedValue(null);
    expect(ids(await whatsNew.listFor(session(people.simran)))).toEqual([
      'missed-report',
      'due-today',
    ]);
    // CONTRACT 33: seen-by doesn't wait for 022 (nor for 024).
    expect(ids(await whatsNew.listFor(session(people.neha)))).toEqual(['seen-by', 'missed-report']);
  });

  it('reads no attendance for a deck without a leave slide', async () => {
    const approver = vi.spyOn(attendance, 'leaveApproverOf');
    const mine = vi.spyOn(attendance, 'listMyLeaveRequests');
    const theirs = vi.spyOn(attendance, 'listLeaveRequests');
    await whatsNew.listFor(session(people.riya));
    await whatsNew.listFor(session(people.kavya));
    // The CEO's deck with 1.15: its only leave slide, leave-requests, is retired (CONTRACT 33).
    await whatsNew.listFor(session(people.arvind));
    expect(approver).not.toHaveBeenCalled();
    expect(mine).not.toHaveBeenCalled();
    expect(theirs).not.toHaveBeenCalled();
  });

  it('needs a person', async () => {
    await expect(whatsNew.listFor(null)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });
});

describe('whatsNew.markSeen', () => {
  it('stores the version and never lowers it', async () => {
    const user = session(people.simran);
    expect(await whatsNew.markSeen({ user, version: '1.15' })).toEqual({ seen: '1.15' });
    expect(await storedRow(people.simran)).toEqual({ whatsNewSeen: '1.15' });
    expect((await preferences.getFor(people.simran.id)).whatsNewSeen).toBe('1.15');
    // Again: no change.
    expect(await whatsNew.markSeen({ user, version: '1.15' })).toEqual({ seen: '1.15' });
    // A stored value above (a newer build saved it) is kept.
    await db('userPreferences')
      .where({ userId: people.simran.id })
      .update({ prefs: JSON.stringify({ whatsNewSeen: '1.16' }) });
    expect(await whatsNew.markSeen({ user, version: '1.15' })).toEqual({ seen: '1.16' });
    expect(await storedRow(people.simran)).toEqual({ whatsNewSeen: '1.16' });
    expect(await storedRow(people.kavya)).toBeNull();
    // 1.16 itself (CONTRACT 33) is a version of WHATS_NEW now.
    const kavya = session(people.kavya);
    expect(await whatsNew.markSeen({ user: kavya, version: '1.16' })).toEqual({ seen: '1.16' });
  });

  it("refuses what isn't a version of WHATS_NEW up to APP_VERSION, naming the field", async () => {
    const user = session(people.simran);
    for (const version of ['1.99', '1.17', '9.15', '1.5', '', '1.14', 1.15, null, undefined]) {
      await expect(whatsNew.markSeen({ user, version })).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
        status: 400,
        message: MESSAGE,
        fields: { version: MESSAGE },
      });
    }
    await expect(whatsNew.markSeen({ user, version: '1.15', extra: 1 })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    expect(await storedRow(people.simran)).toBeNull();
  });

  it('leaves no key for the default', async () => {
    await whatsNew.markSeen({ user: session(people.simran), version: '1.15' });
    await preferences.update({ user: people.simran, values: { whatsNewSeen: '' } });
    expect(await storedRow(people.simran)).toEqual({});
    expect((await preferences.getFor(people.simran.id)).whatsNewSeen).toBe('');
  });

  it('needs a person', async () => {
    await expect(whatsNew.markSeen({ user: null, version: '1.15' })).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
  });
});
