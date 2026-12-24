// What's new (CONTRACT 31, W1): each version's slides, newest last. A version with no slides isn't
// listed. `since` is the day the version went out (company zone): people whose account is from
// that day or later never see its slides (W3). `show` names a rule of src/modules/whatsNew/rules.js
// (W2); slides are seen in the order they are listed here. Words with an approver
// (`{ hr, admin, 'other-admin' }`) follow attendance.leaveApproverOf; `{ edits, attendance }`
// pictures follow what the person handles (CONTRACT 33, the `handles` fact); `{ pm, admin }`
// pictures follow the role. A slide with `retiredIn` stops showing from that version on, once a
// later version made it untrue (it still shows in an older version's own deck). Pictures live in
// public/whats-new/<version>/ (840 by 480 WebP, W8), fixed pictures of the 1.15 prototype's and
// the 1.16 mock's demo people, never a real person's data. Client-safe: no imports.

const approverLines = (first, second) =>
  Object.freeze({
    hr: Object.freeze([first.hr ?? first, second.hr ?? second]),
    admin: Object.freeze([first.admin ?? first, second.admin ?? second]),
    'other-admin': Object.freeze([first['other-admin'] ?? first, second['other-admin'] ?? second]),
  });

const PLAIN_ASK_ALT = 'Leave request fields: first and last day, then full day, a half or hours.';

const SLIDES_115 = [
  {
    id: 'daily-reports',
    show: 'teamView',
    title: 'New page: Daily reports',
    lines: [
      'Every report sent for a day, on one page. Find it in the sidebar.',
      'Blocked tasks show first, under Tasks to watch.',
    ],
    picture: { pm: 'daily-reports-pm.webp', admin: 'daily-reports-admin.webp' },
    alt: 'The Daily reports page, with Tasks to watch at the top.',
  },
  {
    id: 'reports-filters',
    show: 'pm',
    title: 'By project, or blocked only',
    lines: [
      "Group the day's reports by person or by project.",
      'My projects and Blocked only show just what needs you.',
    ],
    picture: 'reports-filters.webp',
    alt: 'Daily reports with By project and Blocked only on: every task shown is blocked.',
  },
  {
    id: 'not-in-yet',
    show: 'teamViewUntracked',
    title: "See whose report isn't in",
    lines: [
      "Not in yet lists who checked in but hasn't sent a report.",
      'Drafts are marked, so you know who is nearly done.',
    ],
    picture: 'not-in-yet.webp',
    alt: 'The Not in yet card: one draft, and reports due at 6:30 PM.',
  },
  {
    id: 'leave-requests',
    show: 'correctsAttendance',
    title: 'Leave requests come to Attendance',
    lines: [
      'People now ask for leave from Today, or tap Sick today.',
      'Approve or decline each request on Attendance.',
    ],
    picture: 'leave-requests.webp',
    alt: 'A leave request on Attendance: Vishal Saini, sick leave today, with Decline and Approve.',
    // CONTRACT 33: leave requests wait on Requests from 1.16, so a deck with 1.15 leaves it out.
    retiredIn: '1.16',
  },
  {
    id: 'approve-leave',
    show: 'hr',
    title: 'Approve, change or decline',
    lines: [
      'Approve fills in the leave. Change the days, hours or type, pick paid or unpaid.',
      'A decline can carry a short reply they see.',
    ],
    picture: 'approve-leave.webp',
    alt: 'The Approve leave window, with their reason, the person and the days.',
  },
  {
    id: 'manager-bells',
    show: 'projectManage',
    title: 'New bells for blocked and late tasks',
    lines: [
      'Get a bell at once when a task on your projects is marked Blocked.',
      'Each working morning, a bell lists your tasks due or late.',
    ],
    picture: 'manager-bells.webp',
    alt: 'The bell: Simran Kaur says a task is blocked, and a task is due today.',
  },
  {
    id: 'ask-leave',
    show: 'asksLeave',
    title: 'Ask for leave on Today',
    lines: approverLines(
      {
        hr: 'Send HR a leave request from the bottom of Today.',
        admin: 'Send an Admin a leave request from the bottom of Today.',
        'other-admin': 'Send another Admin a leave request from the bottom of Today.',
      },
      "Ask for days, half a day or a few hours. You'll hear when they decide.",
    ),
    picture: {
      hr: 'ask-leave.webp',
      admin: 'ask-leave-plain.webp',
      'other-admin': 'ask-leave-plain.webp',
    },
    alt: {
      hr: 'The Ask for leave window: first and last day, then full day, a half or hours, here 9:30 AM to 11:30 AM.',
      admin: PLAIN_ASK_ALT,
      'other-admin': PLAIN_ASK_ALT,
    },
  },
  {
    id: 'sick-today',
    show: 'asksLeave',
    title: 'Sick today? Say so from Today',
    lines: approverLines('Tap Sick today on the check-in card before you check in.', {
      hr: 'HR is told at once. Add a note if you like.',
      admin: 'An Admin is told at once. Add a note if you like.',
      'other-admin': 'Another Admin is told at once. Add a note if you like.',
    }),
    picture: 'sick-today.webp',
    alt: 'The check-in card, with Not feeling well? Sick today under the Check in button.',
  },
  {
    id: 'missed-report',
    show: 'reports',
    title: 'A nudge for a missed report',
    lines: [
      "If yesterday's report isn't in, Today says so at the top.",
      'Tap Write it now to send it before it locks.',
    ],
    picture: 'missed-report.webp',
    alt: "A notice at the top of Today: your report for Wed, 9 Dec isn't in, with Write it now.",
  },
  {
    id: 'due-today',
    show: 'employee',
    title: 'Late tasks come first',
    lines: [
      'Each working morning, one bell lists your tasks that are late or due today.',
      "Today's Priority tasks card lists them first.",
    ],
    picture: 'due-today.webp',
    alt: 'The bell: 1 task overdue, 1 due today.',
  },
];

const STEPS_ALT_PLAIN = 'A leave request with its steps: sent, then declined, with the reply.';

// CONTRACT 33, What's new 1.16: My leave, one Requests page, New and Seen by.
const SLIDES_116 = [
  {
    id: 'leave-page',
    show: 'asksLeave',
    title: 'New page: My leave',
    lines: approverLines(
      'All your leave in one place: every request you sent, and leave marked for you.',
      {
        hr: 'See when HR has seen a request. Ask for leave there too, or from Today.',
        admin: 'See when an Admin has seen a request. Ask for leave there too, or from Today.',
        'other-admin':
          'See when another Admin has seen a request. Ask for leave there too, or from Today.',
      },
    ),
    picture: 'leave-page.webp',
    alt: 'My leave: leave taken this year, coming up and waiting, then your leave with each step.',
  },
  {
    id: 'leave-steps',
    show: 'asksLeave',
    title: 'Every request, step by step',
    lines: [
      'Sent, seen, then approved or declined, with their reply and the days they approved.',
      'Bells about your leave now open it on this page.',
    ],
    picture: {
      hr: 'leave-steps.webp',
      admin: 'leave-steps-plain.webp',
      'other-admin': 'leave-steps-plain.webp',
    },
    alt: {
      hr: 'A leave request with its steps: sent, seen by HR, then waiting, with a Cancel button.',
      admin: STEPS_ALT_PLAIN,
      'other-admin': STEPS_ALT_PLAIN,
    },
  },
  {
    id: 'requests-hr',
    show: 'hr',
    title: 'Requests have their own page',
    lines: [
      'Leave, work from home and corrections now wait on Requests, in the sidebar.',
      'Attendance keeps one line that takes you there. The badge moved too.',
    ],
    picture: 'requests-hr.webp',
    alt: 'The Requests page: leave, work from home and correction requests, each with Decline and Approve.',
  },
  {
    id: 'requests-admin',
    show: 'admin',
    title: 'Every request on one page',
    lines: [
      'Leave, work from home, corrections, report edits and new projects, on Requests.',
      "One badge on Requests, and Overview's Pending requests counts all five.",
    ],
    picture: 'requests-admin.webp',
    alt: 'The Requests page for an Admin, with all five kinds of request.',
  },
  {
    id: 'decide-same',
    show: 'hr',
    title: 'Decide as before',
    lines: [
      'The same forms: change the days, hours or type when you approve leave.',
      'Corrections now say Declined, like every other request.',
    ],
    picture: 'decide-same.webp',
    alt: 'The Approve leave window: their reason, the person, and the first and last day.',
  },
  {
    id: 'seen-by',
    show: 'handlesRequests',
    title: 'New and Seen by',
    lines: [
      "A New tag marks a request you haven't looked at yet.",
      "A card says who else has seen it, so two people don't pick up the same one.",
    ],
    picture: { edits: 'seen-by-edits.webp', attendance: 'seen-by-attendance.webp' },
    alt: {
      edits: 'A report edit card with a New tag and the words Seen by Meera.',
      attendance: 'A leave request card with a New tag and the words Seen by Neha.',
    },
  },
];

/** Freezes a slide and every object and array inside it. */
function freezeDeep(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const inner of Object.values(value)) freezeDeep(inner);
    Object.freeze(value);
  }
  return value;
}

/**
 * Every version with slides, oldest first (newest last).
 * @type {ReadonlyArray<{ version: string, since: string, slides: ReadonlyArray<{ id: string,
 *   show: string, title: string, lines: readonly string[] | Readonly<Record<string, readonly
 *   string[]>>, picture: string | Readonly<Record<string, string>>,
 *   alt: string | Readonly<Record<string, string>>, retiredIn?: string }> }>}
 */
export const WHATS_NEW = freezeDeep([
  { version: '1.15', since: '2026-12-22', slides: SLIDES_115 },
  // `since` is the 1.16 release day: requests sent from then on can read "Not seen yet" (Q26).
  { version: '1.16', since: '2026-12-24', slides: SLIDES_116 },
]);
