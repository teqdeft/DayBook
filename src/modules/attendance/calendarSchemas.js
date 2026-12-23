// zod schemas for the holiday and leave endpoints (CONTRACT 25, items 6 and 9). Messages are
// written for people and every string has a length check (MySQL 8.4 rejects over-long strings that
// local MariaDB would cut). The rules that need today or the database (the holiday date window,
// 60 holidays a year, the days of a leave, the person) are checked by the services. Leave by hours
// (CONTRACT 32, API): two optional times; H1 to H7 need the person's shift, so the services check
// them (leaveHoursWrite.js); here only their shape and, on create, that hours have both (H6). The
// create schema is a plain shape plus one shared refine, because zod 4 throws on .omit() and
// .partial() of a refined object and leaveAskSchemas.js omits userId from the shape.
import { z } from 'zod';
import { LEAVE_PARTS, LEAVE_TYPES } from './calendar';
import { PART_MESSAGE } from './leaveHours';
import { dateString } from './schemas';

export const HOLIDAY_NAME_MESSAGE = 'Name the holiday (2 to 80 characters).';
export const NOTE_MAX = 300;
export const REASON_MAX = 500;

const ID_RE = /^\d{1,15}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** '' and null read as left out (query strings and cleared form fields). */
const blankToUndefined = (schema) =>
  z.preprocess((value) => (value === '' || value === null ? undefined : value), schema);

const idValue = (message) =>
  z.coerce.number({ error: message }).int(message).positive(message).max(1e15, message);

const holidayName = z
  .string({ error: HOLIDAY_NAME_MESSAGE })
  .trim()
  .min(2, HOLIDAY_NAME_MESSAGE)
  .max(80, HOLIDAY_NAME_MESSAGE);

const part = z.enum(LEAVE_PARTS, { error: PART_MESSAGE });
/** A time of leave by hours, 'HH:mm' (H2: the steps are the services' check). */
export const clock = z
  .string({ error: 'Pick a time on the hour or half hour.' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'Pick a time on the hour or half hour.' });
const leaveType = z.enum(LEAVE_TYPES, { error: 'Pick casual, sick or other.' });
const paid = z.boolean({ error: 'Pick paid or unpaid.' });

/** The leave note: trimmed, at most 300 characters, '' and null clear it. */
const note = z
  .string({ error: 'The note must be text.' })
  .trim()
  .max(NOTE_MAX, `Keep the note to ${NOTE_MAX} characters or fewer.`)
  .nullable()
  .transform((value) => (value ? value : null));

/** The reason of a leave change or delete: 2 to 500 characters. */
const reason = z
  .string({ error: 'Add a reason.' })
  .trim()
  .min(2, 'Add a reason.')
  .max(REASON_MAX, `Keep it to ${REASON_MAX} characters or fewer.`);

const limit = z.coerce
  .number({ error: 'The limit must be a number.' })
  .int('The limit must be a whole number.')
  .min(1, 'The limit must be at least 1.')
  .max(100, 'The limit can be at most 100.')
  .default(50);

const offset = z.coerce
  .number({ error: 'The offset must be a number.' })
  .int('The offset must be a whole number.')
  .min(0, 'The offset cannot be negative.')
  .default(0);

/**
 * The numeric :id of a holiday or leave route, or null when it isn't plain digits (the routes
 * answer 404, so ids can't be probed with odd values).
 * @param {Record<string, string>} params
 * @returns {number | null}
 */
export function calendarIdOf(params) {
  const value = String(params?.id ?? '');
  return ID_RE.test(value) && Number(value) > 0 ? Number(value) : null;
}

// ---------- holidays (item 6) ----------

/** GET /api/holidays?year= (a year outside last year to next year reads as the nearest one). */
export const holidayListQuerySchema = z.object({
  year: blankToUndefined(
    z.coerce
      .number({ error: 'Pick a year like 2026.' })
      .int('Pick a year like 2026.')
      .min(2000, 'Pick a year like 2026.')
      .max(2100, 'Pick a year like 2026.')
      .optional(),
  ),
});

/** POST /api/holidays */
export const holidayCreateSchema = z.object({
  date: dateString('Pick a date.'),
  name: holidayName,
});

/** PATCH /api/holidays/:id: the date, the name or both. */
export const holidayUpdateSchema = z
  .object({
    date: dateString('Pick a date.').optional(),
    name: holidayName.optional(),
  })
  .refine((value) => value.date !== undefined || value.name !== undefined, {
    message: 'Change the date or the name.',
    path: ['date'],
  });

// ---------- leave (item 9) ----------

/** GET /api/leave?month=&from=&to=&userId=&limit=&offset= */
export const leaveListQuerySchema = z.object({
  month: blankToUndefined(
    z
      .string({ error: 'Use a month like 2026-11.' })
      .regex(MONTH_RE, 'Use a month like 2026-11.')
      .optional(),
  ),
  from: blankToUndefined(dateString('Pick a date like 2026-11-01.').optional()),
  to: blankToUndefined(dateString('Pick a date like 2026-11-30.').optional()),
  userId: blankToUndefined(idValue('That id is not valid.').optional()),
  limit,
  offset,
});

/**
 * H6: part 'hours' needs both times ("Pick when the leave starts." on fromTime, "Pick when the
 * leave ends." on toTime). Shared by every create, approve and ask body (superRefine).
 * @param {{ part?: string, fromTime?: string | null, toTime?: string | null }} value
 * @param {import('zod').RefinementCtx} ctx
 */
export function hoursRefine(value, ctx) {
  if (value?.part !== 'hours') return;
  if (!value.fromTime) {
    ctx.addIssue({ code: 'custom', path: ['fromTime'], message: 'Pick when the leave starts.' });
  }
  if (!value.toTime) {
    ctx.addIssue({ code: 'custom', path: ['toTime'], message: 'Pick when the leave ends.' });
  }
}

/** POST /api/leave as a plain shape (part, pay and type default to a full, paid, casual day). */
export const leaveCreateShape = z.object({
  userId: idValue('Pick a person.'),
  fromDate: dateString('Pick the first day.'),
  toDate: blankToUndefined(dateString('Pick the last day.').optional()),
  part: part.default('full'),
  fromTime: clock.nullish(),
  toTime: clock.nullish(),
  paid: paid.default(true),
  leaveType: leaveType.default('casual'),
  note: note.optional().transform((value) => value ?? null),
});

/** POST /api/leave: the shape and H6. */
export const leaveCreateSchema = leaveCreateShape.superRefine(hoursRefine);

/**
 * PATCH /api/leave/:id: what changes (left out = unchanged; a blank note clears it) and why. A
 * plain shape: the service runs H6 after merging the body with the stored entry.
 */
export const leaveUpdateSchema = z.object({
  fromDate: blankToUndefined(dateString('Pick the first day.').optional()),
  toDate: blankToUndefined(dateString('Pick the last day.').optional()),
  part: part.optional(),
  fromTime: clock.nullish(),
  toTime: clock.nullish(),
  paid: paid.optional(),
  leaveType: leaveType.optional(),
  note: note.optional(),
  reason,
});

/** DELETE /api/leave/:id (a body on DELETE, as push/subscriptions) */
export const leaveDeleteSchema = z.object({ reason });

/**
 * GET /api/leave/preview?userId=&fromDate=&toDate=&part=&fromTime=&toTime=&excludeId= (no H6:
 * hours without both times answer `hours: null`, CONTRACT 32 H42).
 */
export const leavePreviewQuerySchema = z.object({
  userId: idValue('Pick a person.'),
  fromDate: dateString('Pick the first day.'),
  toDate: blankToUndefined(dateString('Pick the last day.').optional()),
  part: blankToUndefined(part.optional()).transform((value) => value ?? 'full'),
  fromTime: blankToUndefined(clock.optional()),
  toTime: blankToUndefined(clock.optional()),
  excludeId: blankToUndefined(idValue('That id is not valid.').optional()),
});
