// Today's leave request words (CONTRACT 30, L13 and Screens): every approver-dependent sentence
// for 'hr', 'admin' and 'other-admin', the check-in card's asked-today line for the three parts,
// and the person's lines under "Taking leave?" (waiting with Cancel, approved, declined with the
// decider's reply), the 3-day window, cancelled never shown, an approved line hidden without an
// entry or when "Leave coming up" or the day notice already says its days, and the aria-labels.
// Leave by hours (CONTRACT 32): who the Ask preview names ("To change it, ask HR."), the asked
// today line for hours at the start of the shift and in the middle, and a waiting hours line.
import { describe, expect, it } from 'vitest';
import { askWords, askedTodayText, leaveAskLines } from '@/app/(app)/today/leaveAskOptions';

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-10'; // Thu
// 10:00 in Kolkata on a company date.
const at = (date, clock = '10:00') => new Date(`${date}T${clock}:00+05:30`);

let nextId = 1;
function request(fields) {
  nextId += 1;
  return {
    id: nextId,
    fromDate: '2026-12-14',
    toDate: '2026-12-14',
    part: 'full',
    leaveType: 'casual',
    reason: null,
    status: 'waiting',
    createdAt: at('2026-12-09'),
    decidedAt: null,
    decidedBy: null,
    reply: null,
    entry: null,
    ...fields,
  };
}

/** A clock as the screens write it: U+00A0 before AM and PM (CONTRACT 32, H41). */
const nb = (text) => text.replace(/ (AM|PM)/g, '\u00a0$1');

const lines = (requests, ctx = {}) =>
  leaveAskLines(requests, { today: TODAY, tz: TZ, approver: 'hr', ...ctx });

describe('askWords: who decides, in every sentence', () => {
  it('names HR for an employee whose approvers are HR people', () => {
    expect(askWords('hr')).toEqual({
      who: 'HR',
      ask: 'Ask HR',
      askLabel: 'Ask HR for leave',
      waiting: 'Waiting for HR',
      description: 'HR approves or declines it. You get a notification either way.',
      help: 'Only HR and Admins see this.',
      sentTitle: 'Request sent to HR',
      sentBody: "You'll get a notification when they decide.",
      nobody: "HR won't need to decide on it.",
      told: 'HR will be told.',
      tell: 'Tell HR',
      sickTitle: 'HR has been told',
      sickBody: "Get well soon. You'll get a notification when they decide.",
    });
  });

  it('names an Admin for an HR person (or an employee with no HR)', () => {
    const words = askWords('admin');
    expect(words.who).toBe('an Admin');
    expect(words.ask).toBe('Ask an Admin');
    expect(words.askLabel).toBe('Ask an Admin for leave');
    expect(words.waiting).toBe('Waiting for an Admin');
    expect(words.description).toBe(
      'An Admin approves or declines it. You get a notification either way.',
    );
    expect(words.help).toBe('Only HR and Admins see this.');
    expect(words.sentTitle).toBe('Request sent');
    expect(words.nobody).toBe('No one will need to decide on it.');
    expect(words.told).toBe('An Admin will be told.');
    expect(words.tell).toBe('Send');
    expect(words.sickTitle).toBe('Request sent');
  });

  it("names another Admin for an Admin's own request, and HR never sees it", () => {
    const words = askWords('other-admin');
    expect(words.who).toBe('another Admin');
    expect(words.ask).toBe('Ask another Admin');
    expect(words.askLabel).toBe('Ask another Admin for leave');
    expect(words.waiting).toBe('Waiting for another Admin');
    expect(words.description).toBe(
      'Another Admin approves or declines it. You get a notification either way.',
    );
    expect(words.help).toBe('Only other Admins see this.');
    expect(words.sentTitle).toBe('Request sent');
    expect(words.nobody).toBe('No one will need to decide on it.');
    expect(words.told).toBe('Another Admin will be told.');
    expect(words.tell).toBe('Send');
    expect(words.sickTitle).toBe('Request sent');
  });
});

describe('askedTodayText: the check-in card line, by part', () => {
  it('words the full day and both halves with the split', () => {
    expect(askedTodayText('full', '2:00')).toBe(
      "You asked for leave today. Check in only if you're working.",
    );
    expect(askedTodayText('first_half', '2:00')).toBe(
      'You asked for the first half of today off, until 2:00. Check in when you start.',
    );
    expect(askedTodayText('second_half', '1:30')).toBe(
      'You asked for the second half of today off, from 1:30. Check in for the morning.',
    );
  });

  it('words hours at the start of the shift and any other hours (CONTRACT 32)', () => {
    const start = { fromTime: '09:30', toTime: '11:30', startsShift: true };
    expect(askedTodayText('hours', '2:00', start)).toBe(
      nb('You asked for today off until 11:30 AM. Check in when you start.'),
    );
    const middle = { fromTime: '14:00', toTime: '16:00', startsShift: false };
    expect(askedTodayText('hours', '2:00', middle)).toBe(
      nb('You asked for 2:00 PM to 4:00 PM off today. Check in as usual.'),
    );
    // The no-break space joins each clock to its AM or PM, so a line never breaks between them.
    expect(askedTodayText('hours', '2:00', middle)).toContain('2:00\u00a0PM to 4:00\u00a0PM');
  });
});

describe('leaveAskLines: the lines under "Taking leave?"', () => {
  it('words a waiting request with its Cancel label, by approver', () => {
    const waiting = request({ fromDate: '2026-11-23', toDate: '2026-11-25' });
    expect(lines([waiting])).toEqual([
      {
        id: waiting.id,
        status: 'waiting',
        days: 'Mon, 23 – Wed, 25 Nov',
        text: 'Waiting for HR: Leave on Mon, 23 – Wed, 25 Nov.',
        cancelLabel: 'Cancel your leave request for Mon, 23 – Wed, 25 Nov',
      },
    ]);
    expect(lines([waiting], { approver: 'admin' })[0].text).toBe(
      'Waiting for an Admin: Leave on Mon, 23 – Wed, 25 Nov.',
    );
    expect(lines([waiting], { approver: 'other-admin' })[0].text).toBe(
      'Waiting for another Admin: Leave on Mon, 23 – Wed, 25 Nov.',
    );
  });

  it('ends a half day with its part before the full stop', () => {
    const half = request({ fromDate: '2026-11-20', toDate: '2026-11-20', part: 'first_half' });
    const [line] = lines([half]);
    expect(line.text).toBe('Waiting for HR: Leave on Fri, 20 Nov, first half.');
    expect(line.cancelLabel).toBe('Cancel your leave request for Fri, 20 Nov, first half');
  });

  it("words an approved request with its entry's days and no button", () => {
    const approved = request({
      status: 'approved',
      fromDate: '2026-12-21',
      toDate: '2026-12-23',
      decidedAt: at('2026-12-10', '09:00'),
      decidedBy: { id: 3, name: 'Neha Gupta' },
      entry: { id: 40, fromDate: '2026-12-21', toDate: '2026-12-22', part: 'full' },
    });
    expect(lines([approved])).toEqual([
      {
        id: approved.id,
        status: 'approved',
        days: 'Mon, 21 – Tue, 22 Dec',
        text: 'Leave approved for Mon, 21 – Tue, 22 Dec.',
        cancelLabel: null,
      },
    ]);
  });

  it("words a declined request with the decider's reply in curly quotes", () => {
    const declined = request({
      status: 'declined',
      fromDate: '2026-11-23',
      toDate: '2026-11-23',
      decidedAt: at('2026-12-09', '11:35'),
      decidedBy: { id: 3, name: 'Neha Gupta' },
      reply: 'We need you on the release day.',
    });
    const quiet = request({
      status: 'declined',
      fromDate: '2026-12-18',
      toDate: '2026-12-18',
      part: 'second_half',
      decidedAt: at('2026-12-09', '10:00'),
      decidedBy: { id: 3, name: 'Neha Gupta' },
    });
    expect(lines([declined, quiet]).map((line) => [line.text, line.cancelLabel])).toEqual([
      ['Leave declined for Mon, 23 Nov. Neha Gupta said: “We need you on the release day.”', null],
      ['Leave declined for Fri, 18 Dec, second half.', null],
    ]);
  });

  it('shows decisions from today and the 2 days before only (company dates)', () => {
    const decided = (date, clock) =>
      request({
        status: 'declined',
        decidedAt: at(date, clock),
        decidedBy: { id: 3, name: 'Neha Gupta' },
      });
    const kept = decided('2026-12-08', '00:05'); // Tue, just after midnight in Kolkata
    const gone = decided('2026-12-07', '23:55'); // Mon, just before midnight in Kolkata
    expect(lines([kept, gone]).map((line) => line.id)).toEqual([kept.id]);
  });

  it('never shows a cancelled request, nor an approved one whose entry was deleted', () => {
    const cancelled = request({ status: 'cancelled', decidedAt: at(TODAY) });
    const noEntry = request({ status: 'approved', decidedAt: at(TODAY), entry: null });
    expect(lines([cancelled, noEntry])).toEqual([]);
  });

  it('leaves out an approved line that "Leave coming up" or the day notice already says', () => {
    const entry = { id: 41, fromDate: '2026-12-14', toDate: '2026-12-15', part: 'full' };
    const upcoming = request({ status: 'approved', decidedAt: at(TODAY), entry });
    const today = request({
      status: 'approved',
      decidedAt: at(TODAY),
      entry: { id: 42, fromDate: TODAY, toDate: TODAY, part: 'second_half' },
    });
    const later = request({
      status: 'approved',
      decidedAt: at(TODAY),
      entry: { id: 43, fromDate: '2026-12-21', toDate: '2026-12-21', part: 'full' },
    });
    const upcomingLeave = { fromDate: '2026-12-14', toDate: '2026-12-15', part: 'full' };
    expect(lines([upcoming, today, later], { upcomingLeave }).map((line) => line.id)).toEqual([
      later.id,
    ]);
    // A different part is not the same leave: the line stays.
    const other = { ...upcomingLeave, part: 'first_half' };
    expect(lines([upcoming], { upcomingLeave: other }).map((line) => line.id)).toEqual([
      upcoming.id,
    ]);
  });

  it('orders waiting (soonest first), approved, then declined (newest first), at most 10', () => {
    const later = request({ fromDate: '2026-12-21', toDate: '2026-12-21' });
    const sooner = request({ fromDate: '2026-12-14', toDate: '2026-12-14' });
    const approved = request({
      status: 'approved',
      decidedAt: at('2026-12-09'),
      entry: { id: 44, fromDate: '2026-12-28', toDate: '2026-12-28', part: 'full' },
    });
    const oldDecline = request({ status: 'declined', decidedAt: at('2026-12-08') });
    const newDecline = request({ status: 'declined', decidedAt: at('2026-12-10', '09:00') });
    const order = lines([oldDecline, later, approved, newDecline, sooner]).map((line) => line.id);
    expect(order).toEqual([sooner.id, later.id, approved.id, newDecline.id, oldDecline.id]);

    const many = Array.from({ length: 12 }, (_, step) =>
      request({ fromDate: `2026-12-${String(11 + step).padStart(2, '0')}` }),
    );
    many.forEach((item) => {
      item.toDate = item.fromDate;
    });
    expect(lines(many)).toHaveLength(10);
  });
});

describe('leaveAskLines with leave by hours (CONTRACT 32)', () => {
  it('words a waiting hours request, and the times HR approved', () => {
    const hours = { part: 'hours', fromTime: '09:30', toTime: '11:30' };
    const waiting = request({ fromDate: '2026-12-23', toDate: '2026-12-23', ...hours });
    expect(lines([waiting])[0]).toMatchObject({
      days: nb('Wed, 23 Dec, 9:30 AM to 11:30 AM'),
      text: nb('Waiting for HR: Leave on Wed, 23 Dec, 9:30 AM to 11:30 AM.'),
      cancelLabel: nb('Cancel your leave request for Wed, 23 Dec, 9:30 AM to 11:30 AM'),
    });
    const entry = { fromDate: '2027-01-01', toDate: '2027-01-01', part: 'hours' };
    const approved = request({
      fromDate: '2027-01-01',
      toDate: '2027-01-01',
      ...hours,
      status: 'approved',
      decidedAt: at(TODAY),
      entry: { ...entry, fromTime: '14:00', toTime: '16:00' },
    });
    expect(lines([approved])[0].text).toBe(
      nb('Leave approved for Fri, 1 Jan 2027, 2:00 PM to 4:00 PM.'),
    );
  });
});
