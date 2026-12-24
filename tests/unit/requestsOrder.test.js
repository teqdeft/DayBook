// The order of the Requests lists (CONTRACT 33, Q32, Q33): dayOf per kind (leave and WFH their
// first day, a correction its work date, an edit its report day, a project the company day it was
// sent); HR and Admins soonest day first, ties oldest sent first, as the mock's Anjali and Meera
// screens; the PM keeps 1.15's newest sent first (edits before projects on a tie); Handled newest
// decided first. Also the RequestItem shapes of items.js (status words, expired WFH).
import { describe, expect, it } from 'vitest';
import { localToUtc } from '@/lib/time';
import {
  correctionItem,
  editItem,
  leaveItem,
  projectItem,
  wfhItem,
} from '@/modules/requests/items';
import { dayOf, orderHandled, orderWaiting } from '@/modules/requests/order';

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-23';
const at = (date, clock) => localToUtc(date, clock, TZ).toDate();
const person = (id, name, role = 'employee') => ({ id, name, role, status: 'active' });

const PEOPLE = {
  harsh: person(11, 'Harsh Vardhan'),
  rahul: person(12, 'Rahul Menon'),
  pooja: person(13, 'Pooja Iyer'),
  deepak: person(14, 'Deepak Joshi'),
  rohit: person(15, 'Rohit Verma'),
  ankit: person(16, 'Ankit Rana'),
  vishal: person(17, 'Vishal Saini'),
  priya: person(18, 'Priya Sharma'),
};

/** The mock's waiting cards (mock.html CARDS), as each kind's 1.15 item. */
const CARDS = {
  wfhHarsh: wfhItem(
    {
      id: 12,
      user: PEOPLE.harsh,
      fromDate: '2026-12-29',
      toDate: '2026-12-30',
      status: 'pending',
      createdAt: at(TODAY, '10:38'),
    },
    { tz: TZ, today: TODAY },
  ),
  corrRohit: correctionItem(
    {
      id: 57,
      user: PEOPLE.rohit,
      workDate: '2026-12-23',
      status: 'pending',
      createdAt: at(TODAY, '10:15'),
    },
    TZ,
  ),
  corrDeepak: correctionItem(
    {
      id: 56,
      user: PEOPLE.deepak,
      workDate: '2026-12-22',
      status: 'pending',
      createdAt: at(TODAY, '09:12'),
    },
    TZ,
  ),
  leaveRahul: leaveItem(
    {
      id: 42,
      user: PEOPLE.rahul,
      fromDate: '2026-12-24',
      toDate: '2026-12-24',
      status: 'waiting',
      createdAt: at('2026-12-22', '19:05'),
    },
    TZ,
  ),
  leaveHarsh: leaveItem(
    {
      id: 41,
      user: PEOPLE.harsh,
      fromDate: '2026-12-24',
      toDate: '2026-12-24',
      status: 'waiting',
      createdAt: at('2026-12-22', '18:20'),
    },
    TZ,
  ),
  leavePooja: leaveItem(
    {
      id: 40,
      user: PEOPLE.pooja,
      fromDate: '2026-12-31',
      toDate: '2027-01-01',
      status: 'waiting',
      createdAt: at('2026-12-22', '17:20'),
    },
    TZ,
  ),
  editAnkit: editItem(
    {
      id: 9,
      requester: PEOPLE.ankit,
      workDate: '2026-12-18',
      status: 'pending',
      createdAt: at(TODAY, '10:12'),
    },
    TZ,
    30,
  ),
  editVishal: editItem(
    {
      id: 8,
      requester: PEOPLE.vishal,
      workDate: '2026-12-18',
      status: 'pending',
      createdAt: at(TODAY, '09:48'),
    },
    TZ,
  ),
  projPriya: projectItem(
    {
      id: 5,
      name: 'acme-blog',
      requester: PEOPLE.priya,
      status: 'pending',
      createdAt: at('2026-12-22', '17:20'),
    },
    TZ,
  ),
};

const keysOf = (items) =>
  items.map((item) => Object.keys(CARDS).find((key) => CARDS[key] === item));
const shuffled = (keys) => [...keys].reverse().map((key) => CARDS[key]);

describe('dayOf [Q32]', () => {
  it('reads each kind its own day', () => {
    expect(dayOf(CARDS.leavePooja, TZ)).toBe('2026-12-31');
    expect(dayOf(CARDS.wfhHarsh, TZ)).toBe('2026-12-29');
    expect(dayOf(CARDS.corrDeepak, TZ)).toBe('2026-12-22');
    expect(dayOf(CARDS.editAnkit, TZ)).toBe('2026-12-18');
    expect(dayOf(CARDS.projPriya, TZ)).toBe('2026-12-22');
  });

  it("takes a project's day in the company zone: 11:30 PM there is still that day", () => {
    const late = projectItem(
      { id: 6, requester: PEOPLE.priya, status: 'pending', createdAt: at('2026-12-22', '23:30') },
      TZ,
    );
    expect(late.createdAt.toISOString()).toBe('2026-12-22T18:00:00.000Z');
    expect(dayOf(late, TZ)).toBe('2026-12-22');
    expect(late.day).toBe('2026-12-22');
  });

  it('puts the day on every item', () => {
    expect(Object.values(CARDS).map((item) => item.day)).toEqual(
      Object.values(CARDS).map((item) => dayOf(item, TZ)),
    );
  });
});

describe('orderWaiting [Q32]', () => {
  const HR_KEYS = ['corrDeepak', 'corrRohit', 'leaveHarsh', 'leaveRahul', 'wfhHarsh', 'leavePooja'];
  const ADMIN_KEYS = ['editVishal', 'editAnkit', 'projPriya', ...HR_KEYS];

  it("gives Anjali's order (HR): soonest day first, ties oldest sent first", () => {
    expect(keysOf(orderWaiting(shuffled(HR_KEYS), { role: 'hr', tz: TZ }))).toEqual(HR_KEYS);
  });

  it("gives Meera's order (Admin): all five kinds by their day", () => {
    expect(keysOf(orderWaiting(shuffled(ADMIN_KEYS), { role: 'admin', tz: TZ }))).toEqual(
      ADMIN_KEYS,
    );
  });

  it("keeps the PM's 1.15 order: newest sent first", () => {
    const pm = ['editVishal', 'projPriya', 'editAnkit'].map((key) => CARDS[key]);
    expect(keysOf(orderWaiting(pm, { role: 'pm', tz: TZ }))).toEqual([
      'editAnkit',
      'editVishal',
      'projPriya',
    ]);
  });

  it('puts an edit before a project sent at the same moment for the PM (1.15)', () => {
    const sameTime = { ...CARDS.projPriya, createdAt: CARDS.editVishal.createdAt };
    const order = orderWaiting([sameTime, CARDS.editVishal], { role: 'pm', tz: TZ });
    expect(order.map((item) => item.kind)).toEqual(['edit', 'project']);
  });

  it('answers a new array and leaves its input as it was', () => {
    const input = shuffled(HR_KEYS);
    const copy = [...input];
    expect(orderWaiting(input, { role: 'hr', tz: TZ })).not.toBe(input);
    expect(input).toEqual(copy);
  });
});

describe('orderHandled [Q33]', () => {
  it('puts the newest decided first', () => {
    const decided = (item, date, clock) => ({ ...item, decidedAt: at(date, clock) });
    const items = [
      decided(CARDS.leaveHarsh, '2026-12-15', '09:40'),
      decided(CARDS.corrDeepak, '2026-12-22', '11:35'),
      decided(CARDS.wfhHarsh, '2026-12-18', '16:20'),
    ];
    expect(orderHandled(items).map((item) => item.key)).toEqual([
      'correction-56',
      'wfh-12',
      'leave-41',
    ]);
  });
});

describe('RequestItem shapes (items.js)', () => {
  it('gives every kind one key, one status word and the same person fields', () => {
    expect(CARDS.leaveHarsh).toMatchObject({
      kind: 'leave',
      id: 41,
      key: 'leave-41',
      status: 'waiting',
    });
    expect(CARDS.wfhHarsh).toMatchObject({ key: 'wfh-12', status: 'waiting', decidedBy: null });
    expect(CARDS.corrRohit).toMatchObject({ key: 'correction-57', status: 'waiting' });
    expect(CARDS.editAnkit.person).toEqual({
      id: 16,
      name: 'Ankit Rana',
      initials: 'AR',
      designation: '',
      avatarUrl: null,
      role: 'employee',
      status: 'active',
      reportsToId: 30,
    });
    expect(CARDS.leaveHarsh.person.reportsToId).toBeNull();
    expect(CARDS.projPriya).toMatchObject({ key: 'project-5', status: 'waiting' });
  });

  it("reads a correction's rejected as declined, with the handler's name", () => {
    const item = correctionItem(
      {
        id: 3,
        user: PEOPLE.deepak,
        workDate: '2026-12-22',
        status: 'rejected',
        handledBy: 21,
        handledAt: at(TODAY, '11:35'),
        createdAt: at(TODAY, '09:00'),
      },
      TZ,
      new Map([[21, 'Neha Gupta']]),
    );
    expect(item).toMatchObject({ status: 'declined', decidedBy: { id: 21, name: 'Neha Gupta' } });
  });

  it('reads an approved project request as created, with who created it', () => {
    const item = projectItem(
      {
        id: 4,
        requester: PEOPLE.rohit,
        status: 'approved',
        handledBy: { id: 22, name: 'Meera Pillai' },
        handledAt: at(TODAY, '10:00'),
        createdAt: at(TODAY, '09:00'),
      },
      TZ,
    );
    expect(item).toMatchObject({ status: 'created', decidedBy: { id: 22, name: 'Meera Pillai' } });
  });

  it('reads a pending WFH request whose last day is over as expired, from the next morning', () => {
    const item = wfhItem(
      {
        id: 7,
        user: PEOPLE.harsh,
        fromDate: '2026-12-09',
        toDate: '2026-12-09',
        status: 'pending',
        createdAt: at('2026-12-08', '10:00'),
      },
      { tz: TZ, today: TODAY },
    );
    expect(item).toMatchObject({ status: 'expired', decidedBy: null });
    expect(item.decidedAt).toEqual(at('2026-12-10', '00:00'));
    // Its last day today: still waiting.
    const today = wfhItem({ ...item.detail, toDate: TODAY }, { tz: TZ, today: TODAY });
    expect(today.status).toBe('waiting');
  });

  it('reads a cancelled WFH request with the person who cancelled it as stored', () => {
    const item = wfhItem(
      {
        id: 8,
        user: PEOPLE.harsh,
        fromDate: '2026-12-29',
        toDate: '2026-12-29',
        status: 'cancelled',
        handledBy: { id: 11, name: 'Harsh Vardhan' },
        handledAt: at(TODAY, '09:00'),
        createdAt: at(TODAY, '08:00'),
      },
      { tz: TZ, today: TODAY },
    );
    expect(item).toMatchObject({
      status: 'cancelled',
      decidedBy: { id: 11, name: 'Harsh Vardhan' },
    });
  });

  it('names a deleted requester "Former teammate"', () => {
    const item = correctionItem(
      {
        id: 9,
        user: { id: 99 },
        workDate: TODAY,
        status: 'pending',
        createdAt: at(TODAY, '09:00'),
      },
      TZ,
    );
    expect(item.person).toMatchObject({ id: 99, name: 'Former teammate', initials: 'FT' });
  });
});
