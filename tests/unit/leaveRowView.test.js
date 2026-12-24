// My leave's row words (CONTRACT 33, Words "My leave"; Rules Q4 to Q7, Q25, Q26, Q48), on the
// mock's Harsh and Neha rows of the demo day Wed, 23 Dec 2026: the sent step, the Seen step with
// each approver's word (never a name), "Not seen yet" only from the 1.16 day and never without it
// or before 024, the waiting step per approver, approved, declined with the decider's full name,
// cancelled, marked and removed; the Asked line for days, hours and type only, the Also and Part
// of lines; type and pay only on an entry's row; and `whenLabel` today, yesterday, this year and
// another year.
import { describe, expect, it } from 'vitest';
import { leaveRowView, whenLabel } from '@/app/(app)/leave/leaveRowView';

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-23'; // Wed
const NBSP = '\u00a0';
/** A moment at a Kolkata clock on a company date. */
const at = (date, clock) => new Date(`${date}T${clock}:00+05:30`);
const day = (fromDate, toDate = fromDate, part = 'full', times = {}) => ({
  fromDate,
  toDate,
  part,
  fromTime: times.fromTime ?? null,
  toTime: times.toTime ?? null,
});
const NEHA = { first: 'Neha', name: 'Neha Gupta' };
const CTX = { tz: TZ, today: TODAY, approver: 'hr', seen: null, seenReady: true, seenSince: null };

/** A LeaveRow (CONTRACT 33, Modules) with the shape getLeavePage answers. */
function row(fields) {
  return {
    key: 'r1',
    status: 'waiting',
    requestId: 1,
    entryId: null,
    days: day('2026-12-28'),
    asked: { days: day('2026-12-28'), leaveType: 'casual' },
    entry: null,
    difference: null,
    typeChanged: false,
    alsoFor: [],
    partOf: null,
    amount: { days: 1, minutes: 0 },
    reason: null,
    createdAt: at('2026-12-21', '09:30'),
    decidedAt: null,
    decidedBy: null,
    reply: null,
    marked: null,
    group: 'waiting',
    canCancel: true,
    ...fields,
  };
}

const HOURS = day('2026-12-24', '2026-12-24', 'hours', { fromTime: '14:00', toTime: '16:00' });
const HARSH_WAITING = row({
  key: 'r41',
  requestId: 41,
  days: HOURS,
  asked: { days: HOURS, leaveType: 'casual' },
  amount: { days: 0, minutes: 120 },
  reason: 'Bank visit to sign my home loan papers.',
  createdAt: at('2026-12-22', '18:20'),
});

describe('whenLabel', () => {
  it('reads today, yesterday, a day this year and a day of another year', () => {
    expect(whenLabel(at('2026-12-23', '10:12'), TZ, TODAY)).toBe('today at 10:12');
    expect(whenLabel(at('2026-12-22', '18:20'), TZ, TODAY)).toBe('yesterday at 6:20 PM');
    expect(whenLabel(at('2026-12-21', '09:30'), TZ, TODAY)).toBe('Mon, 21 Dec at 9:30');
    // Words' "Mon, 14 Dec 2025" names a Sunday: the Monday after, in the same words.
    expect(whenLabel(at('2025-12-15', '11:05'), TZ, TODAY)).toBe('Mon, 15 Dec 2025 at 11:05');
    expect(whenLabel(at('2026-12-21', '09:30').toISOString(), TZ, TODAY)).toBe(
      'Mon, 21 Dec at 9:30',
    );
  });
});

describe('a waiting row', () => {
  it('has its days, kind, reason, the sent and seen steps, Waiting for HR and Cancel', () => {
    const seen = { seenAt: at('2026-12-23', '10:12') };
    const view = leaveRowView(HARSH_WAITING, { ...CTX, seen });
    expect(view.title).toBe(`Thu, 24 Dec, 2:00${NBSP}PM to 4:00${NBSP}PM`);
    expect(view.kind).toBe('Casual leave · 2h');
    expect(view.reason).toBe('Bank visit to sign my home loan papers.');
    expect(view.steps).toEqual([
      { key: 'sent', text: 'Sent yesterday at 6:20 PM' },
      { key: 'seen', text: 'Seen by HR, today at 10:12' },
    ]);
    expect(view.decision).toEqual({ text: 'Waiting for HR', tone: 'marigold' });
    expect(view.pill).toEqual({ status: 'pending', label: 'Waiting', id: 'leave-r41-status' });
    expect(view.id).toBe('leave-r41');
    expect(view.titleId).toBe('leave-r41-title');
    expect(view.cancelLabel).toBe(`Cancel your leave request for ${view.title}`);
    expect(view.cancelLine).toEqual({ id: 41, days: view.title });
    expect(view.lines).toEqual([]);
    expect(view.reply).toBeNull();
  });

  it('names the approver by role in Seen and Waiting, never by name [Q25, Q48]', () => {
    const seen = { seenAt: at('2026-12-23', '10:12') };
    const words = (approver) => {
      const view = leaveRowView(HARSH_WAITING, { ...CTX, approver, seen });
      return [view.steps[1].text, view.decision.text];
    };
    expect(words('hr')).toEqual(['Seen by HR, today at 10:12', 'Waiting for HR']);
    expect(words('admin')).toEqual(['Seen by an Admin, today at 10:12', 'Waiting for an Admin']);
    expect(words('other-admin')).toEqual([
      'Seen by another Admin, today at 10:12',
      'Waiting for another Admin',
    ]);
    const all = JSON.stringify(leaveRowView(HARSH_WAITING, { ...CTX, seen }));
    expect(all).not.toMatch(/Neha|Anjali|Meera/);
  });

  it('says Not seen yet only for a request sent on or after the 1.16 day [Q25, Q26]', () => {
    const sentToday = row({ createdAt: at('2026-12-23', '09:58') });
    const seenStep = (input, ctx) => leaveRowView(input, { ...CTX, ...ctx }).steps[1] ?? null;
    expect(seenStep(sentToday, { seenSince: '2026-12-23' })).toEqual({
      key: 'seen',
      text: 'Not seen yet',
    });
    expect(seenStep(HARSH_WAITING, { seenSince: '2026-12-23' })).toBeNull();
    expect(seenStep(sentToday, { seenSince: null })).toBeNull();
  });

  it('shows no Seen step at all before 024 (Seen not ready) [Q27]', () => {
    const seen = { seenAt: at('2026-12-23', '10:12') };
    const sentToday = row({ createdAt: at('2026-12-23', '09:58') });
    const ctx = { ...CTX, seenReady: false, seenSince: '2026-12-23' };
    expect(leaveRowView(HARSH_WAITING, { ...ctx, seen }).steps).toHaveLength(1);
    expect(leaveRowView(sentToday, ctx).steps).toHaveLength(1);
  });

  it('has no Cancel when the request may not be cancelled', () => {
    const view = leaveRowView(row({ canCancel: false }), CTX);
    expect(view.cancelLabel).toBeNull();
    expect(view.cancelLine).toBeNull();
  });
});

describe('decided rows', () => {
  const entryOf = (days, paid = true, leaveType = 'casual') => ({ days, leaveType, paid });

  it('approved: the entry days, type, pay and amount, and the Asked line for days [Q6, Q7]', () => {
    const half = day('2026-12-31', '2026-12-31', 'first_half');
    const view = leaveRowView(
      row({
        key: 'r38',
        status: 'approved',
        entryId: 9,
        days: half,
        asked: { days: day('2026-12-31'), leaveType: 'casual' },
        entry: entryOf(half, false),
        difference: 'days',
        amount: { days: 0, minutes: 270 },
        reason: 'A year end trip with my parents.',
        createdAt: at('2026-12-14', '11:05'),
        decidedAt: at('2026-12-15', '09:40'),
        decidedBy: NEHA,
        group: 'coming',
        canCancel: false,
      }),
      CTX,
    );
    expect(view.title).toBe('Thu, 31 Dec, first half');
    expect(view.kind).toBe('Casual leave, unpaid · 4h 30m');
    expect(view.steps).toEqual([{ key: 'sent', text: 'Sent Mon, 14 Dec at 11:05' }]);
    expect(view.decision).toEqual({ text: 'Approved by Neha, Tue, 15 Dec at 9:40', tone: 'green' });
    expect(view.lines).toEqual([
      'You asked for casual leave on Thu, 31 Dec. The days differ from your request.',
    ]);
    expect(view.pill).toMatchObject({ status: 'approved', label: 'Approved' });
    expect(view.cancelLabel).toBeNull();
  });

  it('the Asked line for hours, for a type only, and none when nothing differs [Q7]', () => {
    const approved = (fields) =>
      row({
        status: 'approved',
        entryId: 5,
        entry: entryOf(day('2026-12-11')),
        days: day('2026-12-11'),
        asked: { days: day('2026-12-11'), leaveType: 'casual' },
        decidedBy: NEHA,
        decidedAt: at('2026-12-11', '09:30'),
        ...fields,
      });
    expect(leaveRowView(approved({ difference: 'hours' }), CTX).lines).toEqual([
      'You asked for casual leave on Fri, 11 Dec. The hours differ from your request.',
    ]);
    const typeOnly = approved({
      difference: 'same',
      typeChanged: true,
      asked: { days: day('2026-12-11'), leaveType: 'sick' },
    });
    expect(leaveRowView(typeOnly, CTX).lines).toEqual(['You asked for sick leave on Fri, 11 Dec.']);
    expect(leaveRowView(typeOnly, CTX).kind).toBe('Casual leave, paid · 1 day');
    expect(leaveRowView(approved({ difference: 'same' }), CTX).lines).toEqual([]);
  });

  it('a shared entry: the Also line on its row, the Part of line on the others [Q4]', () => {
    const entryDays = day('2026-08-13', '2026-08-14');
    const first = leaveRowView(
      row({
        key: 'r18',
        status: 'approved',
        days: entryDays,
        asked: { days: day('2026-08-13'), leaveType: 'casual' },
        entry: entryOf(entryDays),
        difference: 'days',
        alsoFor: [day('2026-08-14')],
        amount: { days: 2, minutes: 0 },
        decidedBy: { first: 'Meera', name: 'Meera Pillai' },
        decidedAt: at('2026-07-28', '17:30'),
      }),
      CTX,
    );
    expect(first.lines).toEqual([
      'You asked for casual leave on Thu, 13 Aug. The days differ from your request.',
      'Also answers your request for Fri, 14 Aug.',
    ]);
    const partOf = leaveRowView(
      row({
        key: 'r19',
        status: 'approved',
        entryId: 4,
        days: day('2026-08-14'),
        asked: { days: day('2026-08-14'), leaveType: 'casual' },
        partOf: entryDays,
        amount: null,
        decidedBy: { first: 'Meera', name: 'Meera Pillai' },
        decidedAt: at('2026-07-28', '17:30'),
      }),
      CTX,
    );
    expect(partOf.title).toBe('Fri, 14 Aug');
    expect(partOf.kind).toBe('Casual leave');
    expect(partOf.lines).toEqual(['Approved as part of your leave for Thu, 13 – Fri, 14 Aug.']);
    expect(partOf.decision.text).toBe('Approved by Meera, Tue, 28 Jul at 5:30 PM');
  });

  it('the Also line names two or three requests as "A, B and C" [Q4]', () => {
    const also = (days) =>
      leaveRowView(
        row({ status: 'approved', entry: entryOf(day('2026-12-21')), alsoFor: days }),
        CTX,
      ).lines;
    expect(also([day('2026-12-22'), day('2026-12-23')])).toEqual([
      'Also answers your requests for Tue, 22 Dec and Wed, 23 Dec.',
    ]);
    expect(also([day('2026-12-22'), day('2026-12-23'), day('2026-12-24')])).toEqual([
      'Also answers your requests for Tue, 22 Dec, Wed, 23 Dec and Thu, 24 Dec.',
    ]);
  });

  it('declined: the asked type only, and the reply with the full name [Q6]', () => {
    const view = leaveRowView(
      row({
        key: 'r39',
        status: 'declined',
        days: day('2027-01-01'),
        asked: { days: day('2027-01-01'), leaveType: 'casual' },
        reason: 'A family function in Nagpur.',
        createdAt: at('2026-12-18', '10:15'),
        decidedAt: at('2026-12-22', '11:35'),
        decidedBy: NEHA,
        reply: 'The app goes to the store that day.',
        group: 'earlier',
        canCancel: false,
      }),
      CTX,
    );
    expect(view.title).toBe('Fri, 1 Jan 2027');
    expect(view.kind).toBe('Casual leave · 1 day');
    expect(view.decision).toEqual({
      text: 'Declined by Neha, yesterday at 11:35',
      tone: 'neutral',
    });
    expect(view.reply).toBe('Neha Gupta said: “The app goes to the store that day.”');
    expect(view.pill).toMatchObject({ status: 'declined', label: 'Declined' });
    expect(leaveRowView(row({ status: 'declined', reply: '  ' }), CTX).reply).toBeNull();
  });

  it('cancelled, removed and marked [Q5]', () => {
    const cancelled = leaveRowView(
      row({
        status: 'cancelled',
        decidedAt: at('2026-11-23', '10:30'),
        decidedBy: { first: 'Harsh', name: 'Harsh Vardhan' },
        canCancel: false,
      }),
      CTX,
    );
    expect(cancelled.decision).toEqual({
      text: 'Cancelled by you, Mon, 23 Nov at 10:30',
      tone: 'neutral',
    });
    expect(cancelled.pill.label).toBe('Cancelled');

    const removed = leaveRowView(
      row({
        status: 'removed',
        decidedAt: at('2026-11-03', '14:15'),
        decidedBy: NEHA,
        canCancel: false,
      }),
      CTX,
    );
    expect(removed.kind).toBe('Casual leave · 1 day');
    expect(removed.decision).toEqual({
      text: 'Approved by Neha, Tue, 3 Nov at 2:15 PM',
      tone: 'neutral',
    });
    expect(removed.lines).toEqual(['Approved, then removed.']);
    expect(removed.pill.label).toBe('Removed');

    const morning = day('2026-12-16', '2026-12-16', 'hours', {
      fromTime: '09:30',
      toTime: '11:30',
    });
    const marked = leaveRowView(
      row({
        key: 'e17',
        status: 'marked',
        requestId: null,
        entryId: 17,
        days: morning,
        asked: null,
        entry: entryOf(morning),
        amount: { days: 0, minutes: 120 },
        createdAt: null,
        marked: { first: 'Neha', at: at('2026-12-15', '16:10') },
        canCancel: false,
      }),
      CTX,
    );
    expect(marked.title).toBe(`Wed, 16 Dec, 9:30${NBSP}AM to 11:30${NBSP}AM`);
    expect(marked.kind).toBe('Casual leave, paid · 2h');
    expect(marked.steps).toEqual([]);
    expect(marked.decision).toEqual({
      text: 'Marked by Neha, Tue, 15 Dec at 4:10 PM',
      tone: 'green',
    });
    expect(marked.pill).toEqual({ status: 'approved', label: 'Marked', id: 'leave-e17-status' });
    expect(marked.reason).toBeNull();
    expect(marked.cancelLine).toBeNull();
  });

  it('shows pay only on an entry row: waiting, declined, removed rows have none [Q6]', () => {
    for (const status of ['waiting', 'declined', 'cancelled', 'removed']) {
      expect(leaveRowView(row({ status }), CTX).kind).toBe('Casual leave · 1 day');
    }
    const sick = row({ asked: { days: day('2026-12-28'), leaveType: 'sick' } });
    expect(leaveRowView(sick, CTX).kind).toBe('Sick leave · 1 day');
    const other = row({ asked: { days: day('2026-12-28'), leaveType: 'other' }, amount: null });
    expect(leaveRowView(other, CTX).kind).toBe('Other leave');
  });
});
