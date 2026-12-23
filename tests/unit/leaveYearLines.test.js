// The year on the lines beside the leave days (CONTRACT 30 Copy, the CONTRACT 29 rule; a review
// fix after O last): HR's Leave requests card writes a tile's "Sent …" line and a handled row's
// "… on …" with the year when that day isn't in the company's current year (a waiting request
// never expires, so in January HR can see one sent in December), and "Next holiday" on Today and
// on the Leave and holidays card gains its year as the leave line beside it does. "Today" and
// "yesterday" stay words, this year's days read as before, and the WFH card (CONTRACT 17, whose
// days carry no year) keeps its words.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { leaveRequestsCard } from '@/app/(app)/attendance/leaveRequestsCard';
import { handledLine, sentLabel, wfhCard } from '@/app/(app)/attendance/wfhCard';
import { comingUpLines } from '@/app/(app)/today/todayDay';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/attendance',
  useSearchParams: () => new URLSearchParams(),
}));

const { default: LeaveCard } = await import('@/app/(app)/attendance/LeaveCard.jsx');

const TZ = 'Asia/Kolkata';
const NEW_YEAR = '2027-01-04'; // Monday 4 January 2027
const VIEWER = { id: 3, role: 'hr' };
const POOJA = { id: 11, name: 'Pooja Nair', initials: 'PN', role: 'employee', status: 'active' };
const HARSH = { id: 12, name: 'Harsh Vardhan', initials: 'HV', role: 'employee', status: 'active' };

function request(fields) {
  return {
    user: POOJA,
    fromDate: '2027-01-11',
    toDate: '2027-01-11',
    part: 'full',
    leaveType: 'casual',
    reason: null,
    reply: null,
    decidedBy: null,
    decidedAt: null,
    ...fields,
  };
}

const card = (items, today = NEW_YEAR) =>
  leaveRequestsCard({ items, total: items.length, waiting: 1 }, { viewer: VIEWER, tz: TZ, today });
const text = (markup) => markup.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '|');

describe("HR's Leave requests card in the new year", () => {
  it("gives last year's Sent day its year; this year's days and today stay as they were", () => {
    const tiles = card([
      request({ id: 1, status: 'waiting', createdAt: new Date('2026-12-15T04:42:00Z') }),
      request({
        id: 2,
        status: 'waiting',
        user: HARSH,
        createdAt: new Date('2027-01-02T11:50:00Z'),
      }),
      request({
        id: 3,
        status: 'waiting',
        fromDate: '2027-01-12',
        toDate: '2027-01-12',
        createdAt: new Date('2027-01-04T05:00:00Z'),
      }),
    ]).pending;
    expect(tiles.map((tile) => [tile.days, tile.sent])).toEqual([
      ['Mon, 11 Jan', 'Sent Tue, 15 Dec 2026 at 10:12'],
      ['Mon, 11 Jan', 'Sent Sat, 2 Jan at 5:20 PM'],
      ['Tue, 12 Jan', 'Sent today at 10:30'],
    ]);
  });

  it("gives last year's decided day its year on a handled row", () => {
    const handled = card([
      request({
        id: 4,
        status: 'declined',
        fromDate: '2027-01-12',
        toDate: '2027-01-12',
        decidedBy: { id: VIEWER.id, name: 'Neha Kapoor' },
        decidedAt: new Date('2026-12-30T06:00:00Z'),
        reply: 'Team offsite that day',
      }),
      request({
        id: 5,
        status: 'cancelled',
        user: HARSH,
        decidedBy: HARSH,
        decidedAt: new Date('2026-12-29T09:00:00Z'),
      }),
      request({
        id: 6,
        status: 'approved',
        decidedBy: { id: 7, name: 'Meera Iyer' },
        decidedAt: new Date('2027-01-01T05:00:00Z'),
        entry: { id: 30, fromDate: '2027-01-11', toDate: '2027-01-11', part: 'full' },
      }),
    ]).handled;
    expect(handled.map((row) => [row.days, row.line])).toEqual([
      ['Mon, 11 Jan', 'Approved by Meera Iyer on Fri, 1 Jan'],
      ['Tue, 12 Jan', 'Declined by you on Wed, 30 Dec 2026: Team offsite that day'],
      ['Mon, 11 Jan', 'They cancelled it on Tue, 29 Dec 2026'],
    ]);
  });

  it('says yesterday across the year end, and today on the day', () => {
    const lines = card(
      [
        request({ id: 7, status: 'waiting', createdAt: new Date('2026-12-31T05:00:00Z') }),
        request({
          id: 8,
          status: 'declined',
          decidedBy: { id: 7, name: 'Meera Iyer' },
          decidedAt: new Date('2026-12-31T06:00:00Z'),
        }),
      ],
      '2027-01-01',
    );
    expect(lines.pending[0].sent).toBe('Sent yesterday at 10:30');
    expect(lines.handled[0].line).toBe('Declined by Meera Iyer yesterday');
  });

  it("a past year's request on last year's card reads its year too", () => {
    const old = card(
      [request({ id: 9, status: 'waiting', createdAt: new Date('2025-12-15T04:42:00Z') })],
      '2026-01-05',
    );
    expect(old.pending[0].sent).toBe('Sent Mon, 15 Dec 2025 at 10:12');
  });
});

describe('the WFH card keeps its words (CONTRACT 17)', () => {
  it('writes no year, as before', () => {
    const createdAt = new Date('2026-12-15T04:42:00Z');
    expect(sentLabel(createdAt, TZ, NEW_YEAR)).toBe('Sent Tue, 15 Dec at 10:12');
    const declined = {
      status: 'declined',
      user: POOJA,
      handledBy: { id: VIEWER.id, name: 'Neha Kapoor' },
      handledAt: new Date('2026-12-30T06:00:00Z'),
      declineReason: null,
    };
    expect(handledLine(declined, { viewerId: VIEWER.id, tz: TZ, today: NEW_YEAR })).toBe(
      'Declined by you on Wed, 30 Dec',
    );
    const list = {
      items: [
        {
          id: 1,
          user: POOJA,
          status: 'pending',
          fromDate: '2027-01-11',
          toDate: '2027-01-11',
          days: 'Mon, 11 Jan',
          reason: null,
          createdAt,
        },
      ],
      total: 1,
    };
    const wfh = wfhCard(list, 1, { viewer: VIEWER, tz: TZ, today: NEW_YEAR });
    expect(wfh.pending[0].sent).toBe('Sent Tue, 15 Dec at 10:12');
  });
});

describe('Next holiday gains its year beside the leave line', () => {
  const TODAY = '2026-12-21'; // Monday 21 December 2026
  const newYear = { date: '2027-01-01', name: 'New Year' };
  const leave = {
    fromDate: '2027-01-04',
    toDate: '2027-01-04',
    part: 'full',
    partLabel: 'Full day',
  };

  it("on Today's coming up lines", () => {
    expect(comingUpLines({ upcoming: { holiday: newYear, leave }, today: TODAY })).toEqual([
      'Next holiday: New Year, Fri, 1 Jan 2027.',
      'Leave coming up: Mon, 4 Jan 2027.',
    ]);
    const christmas = { date: '2026-12-25', name: 'Christmas' };
    expect(comingUpLines({ upcoming: { holiday: christmas, leave: null }, today: TODAY })).toEqual([
      'Next holiday: Christmas, Fri, 25 Dec.',
    ]);
    expect(comingUpLines({ upcoming: { holiday: newYear, leave: null } })).toEqual([
      'Next holiday: New Year, Fri, 1 Jan.',
    ]);
  });

  it('on the Leave and holidays card', () => {
    const data = {
      date: TODAY,
      today: TODAY,
      isToday: true,
      title: 'On leave today',
      items: [],
      upcoming: [{ user: POOJA, ...leave }],
      nextHoliday: newYear,
      canCorrect: true,
      available: true,
    };
    const shown = text(renderToStaticMarkup(createElement(LeaveCard, { data })));
    expect(shown).toContain('|Pooja Nair, Mon, 4 Jan 2027|');
    expect(shown).toContain('|Next holiday: New Year, Fri, 1 Jan 2027|');
    const christmas = { ...data, nextHoliday: { date: '2026-12-25', name: 'Christmas' } };
    expect(text(renderToStaticMarkup(createElement(LeaveCard, { data: christmas })))).toContain(
      '|Next holiday: Christmas, Fri, 25 Dec|',
    );
  });
});
