// The Requests page's words (CONTRACT 33, Words, Requests): each kind's card title, kind tag and
// tone (Project request, no longer "New project"), the day tags, the correction's detail, the
// sent foot with "Seen by" one, two and four names, New only when Seen is ready and the viewer has
// no row [Q24], the card ids [Q35], the handled rows and pills (Expired, Created) [Q33] and the
// empty words per view and type, the PM's 1.15 words [Q37].
import { describe, expect, it } from 'vitest';
import {
  dayTagOf,
  emptyWords,
  firstNameOf,
  handledRowView,
  namesText,
  requestCardView,
  requestCount,
} from '@/app/(app)/requests/requestCards';

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-23';
const NBSP = '\u00a0';
/** A time on a company day ('2026-12-23', '09:48') as a Date. */
const at = (day, clock) => new Date(`${day}T${clock}:00+05:30`);

const HARSH = { id: 11, name: 'Harsh Vardhan', designation: 'Mobile developer', role: 'employee' };
const DEEPAK = { id: 12, name: 'Deepak Joshi', designation: 'SEO executive', role: 'employee' };
const ANKIT = { id: 13, name: 'Ankit Rana', designation: 'SEO executive', role: 'employee' };
const PRIYA = { id: 14, name: 'Priya Sharma', designation: 'SEO executive', role: 'employee' };
const NEHA = { id: 2, name: 'Neha Gupta' };
const OFF = { ready: false, byKey: {} };

function item(kind, id, detail, extra = {}) {
  return {
    kind,
    id,
    key: `${kind}-${id}`,
    person: HARSH,
    createdAt: at('2026-12-22', '18:20'),
    status: 'waiting',
    decidedAt: null,
    decidedBy: null,
    detail,
    ...extra,
  };
}

const LEAVE = item('leave', 41, {
  fromDate: '2026-12-24',
  toDate: '2026-12-24',
  part: 'hours',
  fromTime: '14:00',
  toTime: '16:00',
  leaveType: 'casual',
  reason: 'Bank visit to sign my home loan papers.',
});
const WFH = item(
  'wfh',
  12,
  {
    fromDate: '2026-12-29',
    toDate: '2026-12-30',
    reason: 'A plumber is fixing the kitchen at home, so I will work from there.',
  },
  { createdAt: at(TODAY, '10:38') },
);
const CORRECTION = item(
  'correction',
  56,
  {
    type: 'check_out',
    workDate: '2026-12-22',
    reason: 'Forgot to check out yesterday',
    summary: 'Says they left at 6:40 PM on Tue, 22 Dec.',
  },
  { person: DEEPAK, createdAt: at(TODAY, '09:12') },
);
const EDIT = item(
  'edit',
  9,
  { workDate: '2026-12-18', reason: 'Forgot to add 1 hour on acme-seo keyword research.' },
  { person: ANKIT, createdAt: at(TODAY, '10:12') },
);
const PROJECT = item(
  'project',
  5,
  { name: 'acme-blog', note: 'Client wants monthly blog posts, starting this week.' },
  { person: PRIYA, createdAt: at('2026-12-22', '17:20') },
);

const view = (request, seen = OFF) => requestCardView(request, { tz: TZ, today: TODAY, seen });

describe('requestCardView: titles, tags and tones per kind', () => {
  it('leave: "Asked for casual leave on …" with its hours, a pink Leave tag', () => {
    const card = view(LEAVE);
    expect(card.title).toBe(
      `Asked for casual leave on Thu, 24 Dec, 2:00${NBSP}PM to 4:00${NBSP}PM`,
    );
    expect(card.tag).toEqual({ label: 'Leave', tone: 'pink' });
    expect(card.reason).toBe('Bank visit to sign my home loan papers.');
    expect(card.detail).toBeNull();
    expect(card.sent).toBe('Sent yesterday at 6:20 PM');
  });

  it('leave: a half day, other days and the year rule', () => {
    const half = item('leave', 7, {
      fromDate: '2026-12-31',
      toDate: '2026-12-31',
      part: 'first_half',
      leaveType: 'sick',
    });
    expect(view(half).title).toBe('Asked for sick leave on Thu, 31 Dec, first half');
    const crossing = item('leave', 40, {
      fromDate: '2026-12-31',
      toDate: '2027-01-01',
      part: 'full',
      leaveType: 'casual',
    });
    expect(view(crossing).title).toBe(
      'Asked for casual leave on Thu, 31 Dec 2026 – Fri, 1 Jan 2027',
    );
    expect(view(half).reason).toBeNull();
  });

  it('work from home: "Asked to work from home on Tue, 29 – Wed, 30 Dec", violet', () => {
    const card = view(WFH);
    expect(card.title).toBe('Asked to work from home on Tue, 29 – Wed, 30 Dec');
    expect(card.tag).toEqual({ label: 'Work from home', tone: 'violet' });
    expect(card.sent).toBe('Sent today at 10:38');
  });

  it('corrections: the three titles, the 1.15 detail sentence, orange', () => {
    const card = view(CORRECTION);
    expect(card.title).toBe('Asked to fix the check-out for Tue, 22 Dec');
    expect(card.detail).toBe('Says they left at 6:40 PM on Tue, 22 Dec.');
    expect(card.tag).toEqual({ label: 'Correction', tone: 'orange' });
    const checkIn = item('correction', 57, { type: 'check_in', workDate: '2026-12-23' });
    expect(view(checkIn).title).toBe('Asked to fix the check-in for Wed, 23 Dec');
    const missed = item('correction', 58, { type: 'missing_day', workDate: '2026-12-21' });
    expect(view(missed).title).toBe('Asked to add a missed day for Mon, 21 Dec');
    const lastYear = item('correction', 59, { type: 'check_out', workDate: '2025-12-31' });
    expect(view(lastYear).title).toBe('Asked to fix the check-out for Wed, 31 Dec 2025');
  });

  it('report edits and projects keep their 1.15 titles; the project tag is Project request', () => {
    expect(view(EDIT).title).toBe('Wants to edit the report for Fri, 18 Dec');
    expect(view(EDIT).tag).toEqual({ label: 'Report edit', tone: 'primary' });
    expect(view(PROJECT).title).toBe('Asked to add a project: acme-blog');
    expect(view(PROJECT).tag).toEqual({ label: 'Project request', tone: 'teal' });
    expect(view(PROJECT).reason).toBe('Client wants monthly blog posts, starting this week.');
    expect(view(PROJECT).sent).toBe('Sent yesterday at 5:20 PM');
  });

  it('gives each card its ids [Q35]', () => {
    const card = view(LEAVE);
    expect(card).toMatchObject({
      id: 'request-leave-41',
      titleId: 'request-leave-41-title',
      key: 'leave-41',
    });
    expect(view(CORRECTION).id).toBe('request-correction-56');
    expect(view(PROJECT).titleId).toBe('request-project-5-title');
  });

  it('sends a sent day of another year with its year', () => {
    const old = { ...EDIT, createdAt: at('2025-12-14', '11:05') };
    expect(view(old).sent).toBe('Sent Sun, 14 Dec 2025 at 11:05');
  });
});

describe('day tags', () => {
  const leaveOn = (fromDate, toDate) => item('leave', 1, { fromDate, toDate });
  it('leave: Today (blue) when it covers today, Past (neutral) when over, else none', () => {
    expect(dayTagOf(leaveOn('2026-12-22', '2026-12-24'), TODAY)).toEqual({
      label: 'Today',
      tone: 'blue',
    });
    expect(dayTagOf(leaveOn('2026-12-21', '2026-12-22'), TODAY)).toEqual({
      label: 'Past',
      tone: 'neutral',
    });
    expect(dayTagOf(leaveOn('2026-12-24', '2026-12-24'), TODAY)).toBeNull();
  });

  it('work from home: Today only; the other kinds none', () => {
    const today = item('wfh', 2, { fromDate: TODAY, toDate: '2026-12-24' });
    expect(dayTagOf(today, TODAY)).toEqual({ label: 'Today', tone: 'blue' });
    expect(dayTagOf(WFH, TODAY)).toBeNull();
    expect(dayTagOf(item('wfh', 3, { fromDate: '2026-12-20', toDate: '2026-12-21' }), TODAY)).toBe(
      null,
    );
    expect(dayTagOf(CORRECTION, TODAY)).toBeNull();
    expect(view(CORRECTION).dayTag).toBeNull();
  });
});

describe('New and Seen by [Q24]', () => {
  const seenWith = (entry) => ({ ready: true, byKey: { 'leave-41': entry } });

  it('shows New only when Seen is ready and the viewer has no row', () => {
    expect(view(LEAVE, OFF).isNew).toBe(false);
    expect(view(LEAVE, { ready: true, byKey: {} }).isNew).toBe(true);
    expect(view(LEAVE, seenWith({ mine: false, others: ['Neha'] })).isNew).toBe(true);
    expect(view(LEAVE, seenWith({ mine: true, others: [] })).isNew).toBe(false);
  });

  it('names one, two and four others, earliest first', () => {
    expect(view(LEAVE, seenWith({ mine: true, others: ['Neha'] })).seenBy).toBe('Seen by Neha');
    expect(view(LEAVE, seenWith({ mine: false, others: ['Neha', 'Anjali'] })).seenBy).toBe(
      'Seen by Neha and Anjali',
    );
    expect(
      view(LEAVE, seenWith({ mine: true, others: ['Neha', 'Anjali', 'Meera', 'Ravi'] })).seenBy,
    ).toBe('Seen by Neha, Anjali and 2 more');
  });

  it('says nothing about Seen before 024 or without others', () => {
    const off = { ready: false, byKey: { 'leave-41': { mine: false, others: ['Neha'] } } };
    expect(view(LEAVE, off)).toMatchObject({ seenBy: null, isNew: false });
    expect(view(LEAVE, seenWith({ mine: true, others: [] })).seenBy).toBeNull();
  });

  it('namesText and firstNameOf', () => {
    expect(namesText(['Neha', 'Anjali', 'Meera'])).toBe('Neha, Anjali and 1 more');
    expect(namesText([])).toBe('');
    expect(firstNameOf('Neha Gupta')).toBe('Neha');
    expect(firstNameOf('  Meera  Pillai ')).toBe('Meera');
  });
});

describe('handledRowView [Q33]', () => {
  const ctx = { tz: TZ, today: TODAY, viewerId: 3 };
  const handled = (kind, detail, extra) => item(kind, 1, detail, extra);

  it('leave: the entry days when approved, the asked days otherwise', () => {
    const approved = handled(
      'leave',
      {
        fromDate: '2026-12-31',
        toDate: '2026-12-31',
        part: 'full',
        entry: { fromDate: '2026-12-31', toDate: '2026-12-31', part: 'first_half' },
      },
      { status: 'approved', decidedBy: NEHA, decidedAt: at('2026-12-15', '09:40') },
    );
    expect(handledRowView(approved, ctx)).toEqual({
      text: 'Harsh Vardhan, leave for Thu, 31 Dec, first half',
      line: 'Approved by Neha, Tue, 15 Dec at 9:40',
      pill: { status: 'approved', label: 'Approved' },
    });
    const declined = handled(
      'leave',
      { fromDate: '2027-01-01', toDate: '2027-01-01', part: 'full' },
      { status: 'declined', decidedBy: NEHA, decidedAt: at('2026-12-22', '11:35') },
    );
    expect(handledRowView(declined, ctx)).toEqual({
      text: 'Harsh Vardhan, leave for Fri, 1 Jan 2027',
      line: 'Declined by Neha, yesterday at 11:35',
      pill: { status: 'declined', label: 'Declined' },
    });
  });

  it('cancelled by the person; "you" for the viewer; afternoon times keep PM', () => {
    const meena = { id: 20, name: 'Meena Das' };
    const cancelled = handled(
      'leave',
      { fromDate: '2026-12-14', toDate: '2026-12-14', part: 'full' },
      { person: meena, status: 'cancelled', decidedAt: at('2026-12-11', '10:30') },
    );
    expect(handledRowView(cancelled, ctx)).toMatchObject({
      text: 'Meena Das, leave for Mon, 14 Dec',
      line: 'Cancelled by Meena, Fri, 11 Dec at 10:30',
      pill: { status: 'cancelled', label: 'Cancelled' },
    });
    const wfh = handled(
      'wfh',
      { fromDate: '2026-12-21', toDate: '2026-12-21' },
      {
        person: { id: 21, name: 'Simran Kaur' },
        status: 'approved',
        decidedBy: { id: 3, name: 'Anjali Bose' },
        decidedAt: at('2026-12-18', '16:20'),
      },
    );
    expect(handledRowView(wfh, ctx)).toMatchObject({
      text: 'Simran Kaur, work from home for Mon, 21 Dec',
      line: 'Approved by you, Fri, 18 Dec at 4:20 PM',
    });
  });

  it('expired work from home: "Not decided in time" with the Expired pill', () => {
    const expired = handled(
      'wfh',
      { fromDate: '2026-12-09', toDate: '2026-12-09' },
      { person: { id: 22, name: 'Karan Mehta' }, status: 'expired', decidedAt: at(TODAY, '00:00') },
    );
    expect(handledRowView(expired, ctx)).toEqual({
      text: 'Karan Mehta, work from home for Wed, 9 Dec',
      line: 'Not decided in time',
      pill: { status: 'expired', label: 'Expired' },
    });
  });

  it('corrections, report edits and projects (Created)', () => {
    const correction = handled(
      'correction',
      { type: 'check_in', workDate: '2026-12-08' },
      {
        person: { id: 23, name: 'Arjun Nair' },
        status: 'declined',
        decidedBy: { id: 3, name: 'Anjali Bose' },
        decidedAt: at('2026-12-08', '12:40'),
      },
    );
    expect(handledRowView(correction, ctx)).toMatchObject({
      text: 'Arjun Nair, check-in for Tue, 8 Dec',
      line: 'Declined by you, Tue, 8 Dec at 12:40 PM',
    });
    const missed = handled(
      'correction',
      { type: 'missing_day', workDate: '2026-12-21' },
      {
        status: 'approved',
      },
    );
    expect(handledRowView(missed, ctx).text).toBe('Harsh Vardhan, missed day for Mon, 21 Dec');
    expect(handledRowView(missed, ctx).line).toBe('Approved');
    const edit = handled('edit', { workDate: '2026-12-15' }, { person: ANKIT, status: 'approved' });
    expect(handledRowView(edit, ctx).text).toBe('Ankit Rana, report for 15 Dec');
    const project = handled(
      'project',
      { name: 'acme-app', projectName: 'acme-app' },
      {
        person: { id: 24, name: 'Rohit Verma' },
        status: 'created',
        decidedBy: { id: 5, name: 'Meera Pillai' },
        decidedAt: at(TODAY, '10:05'),
      },
    );
    expect(handledRowView(project, ctx)).toEqual({
      text: 'Rohit Verma, project acme-app',
      line: 'Created by Meera, today at 10:05',
      pill: { status: 'created', label: 'Created' },
    });
  });

  it('requestCount', () => {
    expect(requestCount(1)).toBe('1 request');
    expect(requestCount(12)).toBe('12 requests');
  });
});

describe('emptyWords [Q32, Q37]', () => {
  it('Waiting for HR and Admins, per type', () => {
    expect(emptyWords({ view: 'waiting', kind: null, role: 'hr' })).toEqual({
      title: 'You are all caught up',
      body: 'Requests from your team show up here.',
    });
    expect(emptyWords({ view: 'waiting', kind: 'leave', role: 'hr' })).toEqual({
      title: 'No leave requests waiting',
      body: 'Leave requests from your team show up here.',
    });
    expect(emptyWords({ view: 'waiting', kind: 'wfh', role: 'admin' })).toEqual({
      title: 'No work from home requests waiting',
      body: 'Work from home requests from your team show up here.',
    });
    expect(emptyWords({ view: 'waiting', kind: 'correction', role: 'admin' })).toEqual({
      title: 'No corrections waiting',
      body: 'Attendance corrections from your team show up here.',
    });
  });

  it("report edits and new projects keep 1.15's words; the PM's All too", () => {
    expect(emptyWords({ view: 'waiting', kind: 'edit', role: 'admin' })).toEqual({
      title: 'No report edits waiting',
      body: 'Edit requests from your team show up here.',
    });
    expect(emptyWords({ view: 'waiting', kind: 'project', role: 'pm' })).toEqual({
      title: 'No new project requests',
      body: 'When someone asks for a missing project, it shows up here.',
    });
    expect(emptyWords({ view: 'waiting', kind: null, role: 'pm' })).toEqual({
      title: 'You are all caught up',
      body: 'Report edits and new project requests show up here.',
    });
  });

  it('Handled: one sentence per type', () => {
    const handled = (kind) => emptyWords({ view: 'handled', kind, role: 'hr' });
    expect(handled(null)).toEqual({ title: 'Nothing handled in the last 30 days.', body: null });
    expect(handled('leave').title).toBe('No leave requests handled in the last 30 days.');
    expect(handled('wfh').title).toBe('No work from home requests handled in the last 30 days.');
    expect(handled('correction').title).toBe('No corrections handled in the last 30 days.');
    expect(handled('edit').title).toBe('No report edits handled in the last 30 days.');
    expect(handled('project').title).toBe('No project requests handled in the last 30 days.');
  });
});
