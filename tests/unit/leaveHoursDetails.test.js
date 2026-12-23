// The person page's change details for leave by hours (CONTRACT 32: "Casual, paid, 9:30 AM to
// 11:30 AM", U+00A0 before AM and PM on screen), from a leave entry and from an audit snapshot
// that stores the carrier half with both times. Pure.
import { describe, expect, it } from 'vitest';
import { changeView, leaveEntryChange } from '@/modules/attendance/personChanges';

const NBSP = '\u00a0';
const TODAY = '2026-12-23';
const ENTRY = {
  id: 4,
  userId: 7,
  fromDate: '2026-12-16',
  toDate: '2026-12-16',
  paid: true,
  leaveType: 'casual',
  note: 'Bank visit',
  createdBy: 2,
  createdByName: 'Neha Kapoor',
  createdAt: new Date('2026-12-15T10:40:00Z'),
};

describe('leave by hours in the person page changes', () => {
  it('writes the times of an entry read with its hours part', () => {
    const change = leaveEntryChange(
      { ...ENTRY, part: 'hours', fromTime: '09:30', toTime: '11:30' },
      { own: true, today: TODAY },
    );
    expect(change.details).toEqual([`Casual, paid, 9:30${NBSP}AM to 11:30${NBSP}AM`]);
    expect(change.note).toBeNull(); // the person never sees HR's note
  });

  it('reads an audit snapshot: the carrier half with both times is hours', () => {
    const after = { ...ENTRY, part: 'second_half', fromTime: '14:00:00', toTime: '16:00:00' };
    const view = changeView(
      { id: 9, actorId: 2, action: 'leave.create', entityType: 'leave', entityId: 4, after },
      {
        actors: new Map([[2, { id: 2, name: 'Neha Kapoor' }]]),
        rowDates: new Map(),
        tz: 'Asia/Kolkata',
        own: false,
        today: TODAY,
      },
    );
    expect(view.details).toEqual([`Casual, paid, 2:00${NBSP}PM to 4:00${NBSP}PM`]);
    expect(view.note).toBe('Bank visit');
  });

  it('keeps the halves and full days as they were', () => {
    const half = leaveEntryChange(
      { ...ENTRY, part: 'first_half', paid: false },
      { own: false, today: TODAY },
    );
    expect(half.details).toEqual(['Casual, unpaid, first half']);
    const range = leaveEntryChange(
      { ...ENTRY, toDate: '2026-12-17', part: 'full', fromTime: null, toTime: null },
      { own: false, today: TODAY },
    );
    expect(range.details).toEqual(['Casual, paid, full day']);
  });
});
