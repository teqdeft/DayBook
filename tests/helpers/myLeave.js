// My leave's test set (CONTRACT 33, Tests): Harsh Vardhan's leave in 2026 and 2025 as the mock
// draws it (scratch/design-1.16/requests/mock.html, HARSH_2026 and HARSH_2025), on the demo day
// Wed, 23 Dec 2026, with office hours 9:30 to 6:30 (a half day is 4h 30m). Each row says who
// decided or marked it by key ('neha', 'anjali', 'harsh'); `repoRows` gives the rows as
// leaveAskPersonRepo.js reads them, and the service test inserts the same rows.

/** Wed, 23 Dec 2026, 11:00 AM in India. */
export const NOW = '2026-12-23T05:30:00Z';
export const TODAY = '2026-12-23';
export const SETTINGS = {
  timezone: 'Asia/Kolkata',
  workingDays: [1, 2, 3, 4, 5],
  officeStart: '09:30',
  officeEnd: '18:30',
  lateAfter: '09:30',
};
export const NAMES = { neha: 'Neha Gupta', anjali: 'Anjali Bose', harsh: 'Harsh Vardhan' };

/** A moment in India ('2026-12-22', '18:20'). */
export const at = (date, clock) => new Date(`${date}T${clock}:00+05:30`);

const full = (fromDate, toDate = fromDate) => ({
  fromDate,
  toDate,
  part: 'full',
  fromTime: null,
  toTime: null,
});
const half = (date, part) => ({ ...full(date), part });
const hours = (date, fromTime, toTime) => ({ ...full(date), part: 'hours', fromTime, toTime });

/** The leave entries (id, days, type, pay, who marked it and when). */
export const ENTRIES = [
  // 2026
  {
    id: 10,
    ...full('2026-10-12', '2026-10-14'),
    leaveType: 'casual',
    paid: true,
    by: 'neha',
    at: at('2026-09-30', '10:20'),
  },
  {
    id: 16,
    ...full('2026-12-11'),
    leaveType: 'sick',
    paid: true,
    by: 'neha',
    at: at('2026-12-11', '09:30'),
  },
  {
    id: 17,
    ...hours('2026-12-16', '09:30', '11:30'),
    leaveType: 'casual',
    paid: true,
    by: 'neha',
    at: at('2026-12-15', '16:10'),
  },
  {
    id: 19,
    ...full('2027-01-04', '2027-01-05'),
    leaveType: 'casual',
    paid: true,
    by: 'anjali',
    at: at('2026-12-11', '18:02'),
  },
  {
    id: 20,
    ...half('2026-12-31', 'first_half'),
    leaveType: 'casual',
    paid: false,
    by: 'neha',
    at: at('2026-12-15', '09:40'),
  },
  // 2025
  {
    id: 1,
    ...full('2025-02-03', '2025-02-04'),
    leaveType: 'casual',
    paid: true,
    by: 'neha',
    at: at('2025-01-21', '10:00'),
  },
  {
    id: 3,
    ...hours('2025-03-12', '13:00', '16:00'),
    leaveType: 'other',
    paid: true,
    by: 'neha',
    at: at('2025-03-10', '11:20'),
  },
  {
    id: 5,
    ...full('2025-06-02', '2025-06-06'),
    leaveType: 'casual',
    paid: true,
    by: 'neha',
    at: at('2025-05-13', '16:10'),
  },
  {
    id: 9,
    ...full('2025-10-14'),
    leaveType: 'sick',
    paid: true,
    by: 'neha',
    at: at('2025-10-14', '10:05'),
  },
  {
    id: 12,
    ...full('2025-12-22', '2025-12-24'),
    leaveType: 'casual',
    paid: true,
    by: 'neha',
    at: at('2025-12-01', '15:30'),
  },
];

/** The requests (id, asked days, type, reason, status, decision, the entry they point at). */
export const REQUESTS = [
  // 2026
  {
    id: 41,
    ...hours('2026-12-24', '14:00', '16:00'),
    leaveType: 'casual',
    reason: 'Bank visit to sign my home loan papers.',
    status: 'waiting',
    sent: at('2026-12-22', '18:20'),
  },
  {
    id: 38,
    ...full('2026-12-31'),
    leaveType: 'casual',
    reason: 'A year end trip with my parents.',
    status: 'approved',
    by: 'neha',
    decided: at('2026-12-15', '09:40'),
    entryId: 20,
    sent: at('2026-12-14', '11:05'),
  },
  {
    id: 36,
    ...full('2027-01-04', '2027-01-05'),
    leaveType: 'casual',
    reason: "My cousin's wedding in Jaipur.",
    status: 'approved',
    by: 'anjali',
    decided: at('2026-12-11', '18:02'),
    entryId: 19,
    sent: at('2026-12-11', '16:30'),
  },
  {
    id: 39,
    ...full('2027-01-01'),
    leaveType: 'casual',
    reason: 'A family function in Nagpur.',
    status: 'declined',
    by: 'neha',
    decided: at('2026-12-22', '11:35'),
    reply:
      'The app goes to the store that day and we need you on call. Could you take the Monday after?',
    sent: at('2026-12-18', '10:15'),
  },
  {
    id: 35,
    ...full('2026-12-11'),
    leaveType: 'sick',
    reason: 'Fever since last night.',
    status: 'approved',
    by: 'neha',
    decided: at('2026-12-11', '09:30'),
    entryId: 16,
    sent: at('2026-12-11', '08:52'),
  },
  {
    id: 31,
    ...full('2026-11-27'),
    leaveType: 'casual',
    reason: 'Moving to a new flat.',
    status: 'cancelled',
    by: 'harsh',
    decided: at('2026-11-23', '10:30'),
    sent: at('2026-11-16', '10:02'),
  },
  {
    id: 29,
    ...full('2026-11-06'),
    leaveType: 'casual',
    reason: 'A festival at home in Indore.',
    status: 'approved',
    by: 'neha',
    decided: at('2026-11-03', '14:15'),
    entryId: null,
    sent: at('2026-11-02', '09:20'),
  },
  {
    id: 22,
    ...full('2026-10-12', '2026-10-14'),
    leaveType: 'casual',
    reason: "A trip home for my sister's engagement.",
    status: 'approved',
    by: 'neha',
    decided: at('2026-09-30', '10:20'),
    entryId: 10,
    sent: at('2026-09-29', '17:45'),
  },
  // 2025
  {
    id: 14,
    ...full('2025-12-22', '2025-12-24'),
    leaveType: 'casual',
    reason: 'Home for the holidays.',
    status: 'approved',
    by: 'neha',
    decided: at('2025-12-01', '15:30'),
    entryId: 12,
    sent: at('2025-12-01', '10:10'),
  },
  {
    id: 11,
    ...full('2025-08-18'),
    leaveType: 'casual',
    reason: 'A long weekend with friends.',
    status: 'declined',
    by: 'anjali',
    decided: at('2025-08-05', '11:00'),
    reply: 'We have the client launch that week. Please pick another day.',
    sent: at('2025-08-04', '09:40'),
  },
  {
    id: 8,
    ...full('2025-06-02', '2025-06-06'),
    leaveType: 'casual',
    reason: 'A family trip to Shimla.',
    status: 'approved',
    by: 'neha',
    decided: at('2025-05-13', '16:10'),
    entryId: 5,
    sent: at('2025-05-13', '12:30'),
  },
  {
    id: 6,
    ...hours('2025-03-12', '13:00', '16:00'),
    leaveType: 'other',
    reason: 'My passport appointment.',
    status: 'approved',
    by: 'neha',
    decided: at('2025-03-10', '11:20'),
    entryId: 3,
    sent: at('2025-03-10', '09:55'),
  },
  {
    id: 3,
    ...full('2025-02-03', '2025-02-04'),
    leaveType: 'casual',
    reason: 'Moving house.',
    status: 'approved',
    by: 'neha',
    decided: at('2025-01-21', '10:00'),
    entryId: 1,
    sent: at('2025-01-20', '18:05'),
  },
];

const daysOf = ({ fromDate, toDate, part, fromTime, toTime }) => ({
  fromDate,
  toDate,
  part,
  fromTime,
  toTime,
});

/** An entry as listEntriesOf gives it. */
export function entryRow(entry, names = NAMES) {
  const { id, leaveType, paid } = entry;
  return {
    id,
    ...daysOf(entry),
    leaveType,
    paid,
    createdAt: entry.at,
    createdBy: entry.by,
    createdByName: names[entry.by] ?? null,
  };
}

/** A request as listRequestsOf gives it (requestRowOf, with the linked entry's type and pay). */
export function requestRow(request, entries = ENTRIES, names = NAMES) {
  const entry = entries.find((item) => item.id === request.entryId) ?? null;
  return {
    id: request.id,
    userId: 7,
    ...daysOf(request),
    leaveType: request.leaveType,
    reason: request.reason ?? null,
    status: request.status,
    decidedBy: request.by ?? null,
    decidedAt: request.decided ?? null,
    reply: request.reply ?? null,
    leaveEntryId: entry ? entry.id : null,
    createdAt: request.sent,
    userName: names.harsh,
    deciderName: request.by ? names[request.by] : null,
    entryId: entry ? entry.id : undefined,
    entryFromDate: entry?.fromDate,
    entryToDate: entry?.toDate,
    entryPart: entry?.part,
    entryFromTime: entry?.fromTime ?? null,
    entryToTime: entry?.toTime ?? null,
    entryLeaveType: entry?.leaveType,
    entryPaid: entry?.paid,
  };
}

/** Both lists as the repo reads them, for mergeLeave. */
export function repoRows({ requests = REQUESTS, entries = ENTRIES } = {}) {
  return {
    requests: requests.map((request) => requestRow(request, entries)),
    entries: entries.map((entry) => entryRow(entry)),
  };
}
