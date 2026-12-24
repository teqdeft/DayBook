// Shared pieces for the 1.16 Requests service tests (CONTRACT 33, Tests): the people of the mock
// (scratch/design-1.16/requests/mock.html) and one insert per kind of request, written directly
// (the services that send requests have their own tests). The day is Wed, 23 Dec 2026 in India.
import { db } from '@/lib/db';
import { createUser } from '../helpers/db.js';

/** Wed, 23 Dec 2026, 11:00 AM in India. */
export const NOW = '2026-12-23T05:30:00Z';
export const TODAY = '2026-12-23';
export const TZ = 'Asia/Kolkata';

/** A moment in India ('2026-12-22', '18:20'). */
export const at = (date, clock) => new Date(`${date}T${clock}:00+05:30`);

/**
 * The people: two HR people, two Admins, two PMs (who don't check in), and employees who report
 * to the PMs (Harsh and Rahul to Riya, Pooja to Arjun) or to nobody (Deepak).
 */
export async function makePeople() {
  const neha = await createUser({ name: 'Neha Gupta', role: 'hr', department: 'HR' });
  const anjali = await createUser({ name: 'Anjali Bose', role: 'hr', department: 'HR' });
  const meera = await createUser({ name: 'Meera Pillai', role: 'admin' });
  const vikram = await createUser({ name: 'Vikram Rao', role: 'admin' });
  const riya = await createUser({ name: 'Riya Kapoor', role: 'pm', tracksAttendance: false });
  const arjun = await createUser({ name: 'Arjun Nair', role: 'pm', tracksAttendance: false });
  const harsh = await createUser({ name: 'Harsh Vardhan', reportsToId: riya.id });
  const rahul = await createUser({ name: 'Rahul Menon', reportsToId: riya.id });
  const pooja = await createUser({ name: 'Pooja Iyer', reportsToId: arjun.id });
  const deepak = await createUser({ name: 'Deepak Joshi' });
  return { neha, anjali, meera, vikram, riya, arjun, harsh, rahul, pooja, deepak };
}

const insert = async (table, row) => (await db(table).insert(row))[0];

/** A leave request (waiting unless `fields` say otherwise); returns its id. */
export const addLeave = (user, fromDate, fields = {}) =>
  insert('leaveRequests', {
    userId: user.id,
    fromDate,
    toDate: fromDate,
    leaveType: 'casual',
    createdAt: at('2026-12-22', '18:20'),
    ...fields,
  });

/** A work from home request (pending unless `fields` say otherwise); returns its id. */
export const addWfh = (user, fromDate, fields = {}) =>
  insert('wfhRequests', {
    userId: user.id,
    fromDate,
    toDate: fromDate,
    reason: 'A plumber is fixing the kitchen.',
    createdAt: at(TODAY, '10:38'),
    ...fields,
  });

/** An attendance correction (pending unless `fields` say otherwise); returns its id. */
export const addCorrection = (user, workDate, fields = {}) =>
  insert('attendanceCorrections', {
    userId: user.id,
    workDate,
    type: 'check_in',
    requestedTime: at(workDate, '09:35'),
    reason: 'Wrong check-in time',
    createdAt: at(TODAY, '09:12'),
    ...fields,
  });

/** A report edit request (pending unless `fields` say otherwise); returns its id. */
export const addEdit = (user, workDate, fields = {}) =>
  insert('reportEditRequests', {
    workDate,
    requestedBy: user.id,
    reason: 'Forgot to add 1 hour.',
    createdAt: at(TODAY, '09:48'),
    ...fields,
  });

/** A new project request (pending unless `fields` say otherwise); returns its id. */
export const addProject = (user, fields = {}) =>
  insert('projectRequests', {
    requestedBy: user.id,
    name: `acme-${Math.random().toString(36).slice(2, 8)}`,
    note: 'Client wants monthly blog posts.',
    createdAt: at('2026-12-22', '17:20'),
    ...fields,
  });

/** Empties every request table and request_views when it's there (people stay). */
export async function clearRequests() {
  if (await db.schema.hasTable('request_views')) await db('requestViews').del();
  for (const table of [
    'leaveRequests',
    'wfhRequests',
    'attendanceCorrections',
    'reportEditRequests',
    'projectRequests',
  ]) {
    await db(table).del();
  }
}

/** Every stored view, oldest first, as [kind, requestId, viewerId]. */
export const storedViews = async () =>
  (await db('requestViews').orderBy('id').select('requestType', 'requestId', 'viewerId')).map(
    (row) => [row.requestType, Number(row.requestId), Number(row.viewerId)],
  );
