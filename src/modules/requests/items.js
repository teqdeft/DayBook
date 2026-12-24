// One shape for the five kinds of request (CONTRACT 33, Modules, RequestItem): each kind's 1.15
// item, as its own service reads it, becomes { kind, id, key, person, createdAt, day, status,
// decidedAt, decidedBy, detail }, with one word per status ('waiting' for every kind's pending,
// 'declined' for a correction's 'rejected', 'created' for an approved project request). Pure.
import { addDays, localToUtc, workDate } from '@/lib/time';
import { initials } from '@/lib/text';

/** The person who asked, the same fields for every kind; reportsToId is filled for edits only. */
function personOf(user) {
  const name = user?.name ?? 'Former teammate';
  return {
    id: Number(user?.id),
    name,
    initials: user?.initials ?? initials(name),
    designation: user?.designation ?? '',
    avatarUrl: user?.avatarUrl ?? null,
    role: user?.role ?? null,
    status: user?.status ?? null,
    reportsToId: null,
  };
}

/** `{ id, name }` of whoever decided, or null. */
const deciderOf = (decider) =>
  decider?.id ? { id: Number(decider.id), name: decider.name ?? null } : null;

/** The stored status words to one word (pending is 'waiting' for every kind). */
const STATUS_WORDS = Object.freeze({
  pending: 'waiting',
  waiting: 'waiting',
  approved: 'approved',
  declined: 'declined',
  rejected: 'declined',
  cancelled: 'cancelled',
});

/**
 * Q32: the day a request is about, 'YYYY-MM-DD': leave and WFH their first day, a correction its
 * work date, an edit its report day, a project the company day it was sent.
 * @param {{ kind: string, createdAt: Date, detail: object }} item
 * @param {string} tz the company's zone
 * @returns {string}
 */
export function dayOf(item, tz) {
  if (item.kind === 'leave' || item.kind === 'wfh') return item.detail.fromDate;
  if (item.kind === 'correction' || item.kind === 'edit') return item.detail.workDate;
  return workDate(tz, item.createdAt);
}

/** The common fields; `day` from dayOf. */
function itemOf(kind, detail, { user, status, decidedAt, decidedBy }, tz) {
  const item = {
    kind,
    id: Number(detail.id),
    key: `${kind}-${Number(detail.id)}`,
    person: personOf(user),
    createdAt: detail.createdAt,
    status: STATUS_WORDS[status] ?? status,
    decidedAt: decidedAt ?? null,
    decidedBy: deciderOf(decidedBy),
    detail,
  };
  return { ...item, day: dayOf(item, tz) };
}

/** A leave request (toLeaveRequest with its user). */
export function leaveItem(detail, tz) {
  const { user, status, decidedAt, decidedBy } = detail;
  return itemOf('leave', detail, { user, status, decidedAt, decidedBy }, tz);
}

/**
 * A work-from-home request (toRequest). A pending one whose last day is before `today` nobody
 * decided in time: 'expired', at the start of the day after its last day (company time).
 */
export function wfhItem(detail, { tz, today }) {
  const parts = { user: detail.user, decidedAt: detail.handledAt, decidedBy: detail.handledBy };
  if (detail.status === 'pending' && detail.toDate < today) {
    const at = localToUtc(addDays(detail.toDate, 1), '00:00', tz).toDate();
    return itemOf(
      'wfh',
      detail,
      { ...parts, status: 'expired', decidedAt: at, decidedBy: null },
      tz,
    );
  }
  return itemOf('wfh', detail, { ...parts, status: detail.status }, tz);
}

/** An attendance correction (a listCorrections item); `names` gives the handler's name by id. */
export function correctionItem(detail, tz, names = new Map()) {
  const handler = detail.handledBy
    ? { id: detail.handledBy, name: names.get(Number(detail.handledBy)) ?? null }
    : null;
  const parts = { user: detail.user, decidedAt: detail.handledAt, decidedBy: handler };
  return itemOf('correction', detail, { ...parts, status: detail.status }, tz);
}

/** A report edit request (editRequestView); reportsToId = the requester's manager now. */
export function editItem(detail, tz, reportsToId = null) {
  const parts = {
    user: detail.requester,
    decidedAt: detail.handledAt,
    decidedBy: detail.handledBy,
  };
  const item = itemOf('edit', detail, { ...parts, status: detail.status }, tz);
  return { ...item, person: { ...item.person, reportsToId: reportsToId ?? null } };
}

/** A project request (toRequest of projects); approved reads 'created'. */
export function projectItem(detail, tz) {
  const status = detail.status === 'approved' ? 'created' : detail.status;
  const parts = {
    user: detail.requester,
    decidedAt: detail.handledAt,
    decidedBy: detail.handledBy,
  };
  return itemOf('project', detail, { ...parts, status }, tz);
}
