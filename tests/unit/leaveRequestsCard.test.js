// The "Leave requests" card on Attendance (CONTRACT 30, item 1): waiting tiles (soonest first
// day, then the oldest sent) with the Today and Past tags, the kind and the sent label; the
// viewer's own request with its note and no buttons, for an HR and an Admin viewer; handled rows
// (approved with the entry's days, a decline's reply without quotes, a cancel), "N more after
// these", the Badge number from the list, and askedOn for the Everyone table. Leave by hours
// (CONTRACT 32): the times in a tile's and a handled row's days, Approve's times, and askedOn as
// a Map of person to request (the Everyone table's "Asked for leave, 4:00 PM to 5:00 PM").
import { describe, expect, it } from 'vitest';
import { leaveRequestsCard } from '@/app/(app)/attendance/leaveRequestsCard';

/** A clock as the screens write it: U+00A0 before AM and PM (CONTRACT 32, H41). */
const nb = (text) => text.replace(/ (AM|PM)/g, '\u00a0$1');
const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-10'; // Thu
const at = (date, clock = '10:12') => new Date(`${date}T${clock}:00+05:30`);

const NEHA = { id: 3, role: 'hr', name: 'Neha Gupta' };
const MEERA = { id: 5, role: 'admin', name: 'Meera Pillai' };
const person = (id, name, role = 'employee') => ({
  id,
  name,
  initials: name
    .split(' ')
    .map((part) => part[0])
    .join(''),
  designation: 'Developer',
  role,
  status: 'active',
  avatarUrl: null,
});
const POOJA = person(11, 'Pooja Nair');
const RAHUL = person(12, 'Rahul Verma');
const HARSH = person(13, 'Harsh Jain');

function request(fields) {
  return {
    fromDate: '2026-12-17',
    toDate: '2026-12-18',
    part: 'full',
    leaveType: 'casual',
    reason: null,
    status: 'waiting',
    createdAt: at(TODAY),
    decidedAt: null,
    decidedBy: null,
    reply: null,
    entry: null,
    ...fields,
  };
}

const card = (items, viewer = NEHA, extra = {}) =>
  leaveRequestsCard(
    { items, total: items.length, waiting: 2, ...extra },
    { viewer, tz: TZ, today: TODAY },
  );

describe('leaveRequestsCard', () => {
  it('is left out with nothing waiting and nothing handled, and before migration 022', () => {
    expect(card([])).toBeNull();
    expect(leaveRequestsCard(null, { viewer: NEHA, tz: TZ, today: TODAY })).toBeNull();
  });

  it('shapes a waiting tile: days, kind, reason, sent, and what Approve opens with', () => {
    const pooja = request({
      id: 1,
      user: POOJA,
      reason: "My sister's wedding in Pune.",
      createdAt: at('2026-12-09', '16:05'),
    });
    const { pending, waiting } = card([pooja]);
    expect(waiting).toBe(2);
    expect(pending).toEqual([
      {
        id: 1,
        user: {
          id: 11,
          name: 'Pooja Nair',
          initials: 'PN',
          role: 'employee',
          status: 'active',
          avatarUrl: null,
        },
        days: 'Thu, 17 – Fri, 18 Dec',
        kind: 'Casual leave',
        reason: "My sister's wedding in Pune.",
        sent: 'Sent yesterday at 4:05 PM',
        tag: null,
        own: false,
        ownNote: null,
        request: {
          id: 1,
          user: { id: 11, name: 'Pooja Nair' },
          fromDate: '2026-12-17',
          toDate: '2026-12-18',
          part: 'full',
          fromTime: null,
          toTime: null,
          leaveType: 'casual',
          reason: "My sister's wedding in Pune.",
        },
      },
    ]);
  });

  it('writes the times of an hours request in its tile, and Approve opens with them', () => {
    const hours = request({
      id: 4,
      user: RAHUL,
      fromDate: '2026-12-11',
      toDate: '2026-12-11',
      part: 'hours',
      fromTime: '16:00',
      toTime: '17:00',
    });
    const [tile] = card([hours]).pending;
    expect(tile.days).toBe(nb('Fri, 11 Dec, 4:00 PM to 5:00 PM'));
    // Never broken inside a time (H41).
    expect(tile.days).not.toMatch(/\d (AM|PM)/);
    expect(tile.request).toMatchObject({ part: 'hours', fromTime: '16:00', toTime: '17:00' });
  });

  it('tags a request that covers today (Today) and one whose days are over (Past)', () => {
    const today = request({
      id: 1,
      user: RAHUL,
      fromDate: TODAY,
      toDate: TODAY,
      leaveType: 'sick',
    });
    const past = request({
      id: 2,
      user: POOJA,
      fromDate: '2026-12-07',
      toDate: '2026-12-08',
      part: 'full',
      leaveType: 'other',
    });
    const half = request({
      id: 3,
      user: HARSH,
      fromDate: '2026-12-11',
      toDate: '2026-12-11',
      part: 'second_half',
    });
    const { pending } = card([today, past, half]);
    expect(pending.map((tile) => [tile.days, tile.kind, tile.tag])).toEqual([
      ['Mon, 7 – Tue, 8 Dec', 'Other leave', { label: 'Past', tone: 'neutral' }],
      ['Thu, 10 Dec', 'Sick leave', { label: 'Today', tone: 'blue' }],
      ['Fri, 11 Dec, second half', 'Casual leave', null],
    ]);
  });

  it('orders by first day, then the oldest sent', () => {
    const late = request({ id: 1, user: POOJA, createdAt: at(TODAY, '11:00') });
    const early = request({ id: 2, user: RAHUL, createdAt: at(TODAY, '09:40') });
    const sooner = request({ id: 3, user: HARSH, fromDate: '2026-12-14', toDate: '2026-12-14' });
    expect(card([late, early, sooner]).pending.map((tile) => tile.id)).toEqual([3, 2, 1]);
  });

  it("shows the viewer's own request with its note and no buttons (HR and Admin viewers)", () => {
    const own = request({ id: 7, user: person(NEHA.id, NEHA.name, 'hr') });
    const [hrTile] = card([own]).pending;
    expect([hrTile.own, hrTile.ownNote]).toEqual([
      true,
      'Your own request. Another HR person or an Admin decides.',
    ]);
    const adminOwn = request({ id: 8, user: person(MEERA.id, MEERA.name, 'admin') });
    const [adminTile] = card([adminOwn], MEERA).pending;
    expect([adminTile.own, adminTile.ownNote]).toEqual([
      true,
      'Your own request. Another Admin decides.',
    ]);
  });

  it('words handled rows, newest first: approved (entry days), declined (no quotes), cancelled', () => {
    const approved = request({
      id: 1,
      user: POOJA,
      status: 'approved',
      part: 'full',
      decidedAt: at(TODAY, '09:00'),
      decidedBy: { id: NEHA.id, name: NEHA.name },
      entry: { id: 30, fromDate: '2026-12-17', toDate: '2026-12-17', part: 'second_half' },
    });
    const declined = request({
      id: 2,
      user: HARSH,
      fromDate: '2026-12-11',
      toDate: '2026-12-11',
      status: 'declined',
      decidedAt: at('2026-12-09', '11:35'),
      decidedBy: { id: 4, name: 'Anjali Bose' },
      reply: 'We need you on the release day.',
    });
    const mine = request({
      id: 3,
      user: RAHUL,
      status: 'approved',
      decidedAt: at('2026-12-09', '10:00'),
      decidedBy: { id: NEHA.id, name: NEHA.name },
      entry: null,
    });
    const cancelled = request({
      id: 4,
      user: POOJA,
      status: 'cancelled',
      decidedAt: at(TODAY, '10:30'),
      decidedBy: { id: POOJA.id, name: POOJA.name },
    });
    const { pending, handled } = card([approved, declined, mine, cancelled]);
    expect(pending).toEqual([]);
    expect(handled.map((row) => [row.id, row.days, row.status, row.line])).toEqual([
      [4, 'Thu, 17 – Fri, 18 Dec', 'cancelled', 'They cancelled it today'],
      [1, 'Thu, 17 Dec, second half', 'approved', 'Approved by you today'],
      [
        2,
        'Fri, 11 Dec',
        'declined',
        'Declined by Anjali Bose yesterday: We need you on the release day.',
      ],
      [3, 'Thu, 17 – Fri, 18 Dec', 'approved', 'Approved by you yesterday'],
    ]);
    const byOther = card([approved], MEERA).handled[0].line;
    expect(byOther).toBe('Approved by Neha Gupta today');
  });

  it('counts the rows cut by the limit', () => {
    const items = [request({ id: 1, user: POOJA })];
    expect(card(items, NEHA, { total: 4 }).more).toBe(3);
    expect(card(items).more).toBe(0);
  });

  it('answers who asked for leave on a date (waiting requests only)', () => {
    const pooja = request({ id: 1, user: POOJA, fromDate: '2026-12-09', toDate: '2026-12-11' });
    const rahul = request({
      id: 2,
      user: RAHUL,
      fromDate: TODAY,
      toDate: TODAY,
      part: 'second_half',
    });
    const declined = request({
      id: 3,
      user: HARSH,
      fromDate: TODAY,
      toDate: TODAY,
      status: 'declined',
      decidedAt: at(TODAY),
    });
    const hours = request({
      id: 4,
      user: HARSH,
      fromDate: '2026-12-11',
      toDate: '2026-12-11',
      part: 'hours',
      fromTime: '16:00',
      toTime: '17:00',
    });
    const { askedOn } = card([pooja, rahul, declined, hours]);
    expect([...askedOn(TODAY).keys()].sort()).toEqual([POOJA.id, RAHUL.id]);
    expect([...askedOn('2026-12-09').keys()]).toEqual([POOJA.id]);
    expect(askedOn('2026-12-14').size).toBe(0);
    // A Map of person to request (CONTRACT 32): the Everyone table words the times.
    expect(askedOn(TODAY).get(RAHUL.id)).toMatchObject({ id: 2, part: 'second_half' });
    expect(askedOn('2026-12-11').get(HARSH.id)).toMatchObject({
      part: 'hours',
      fromTime: '16:00',
      toTime: '17:00',
    });
  });
});
