// zod schemas of the leave request routes (CONTRACT 30, API). Every string has a length check
// (MySQL 8.4 strict refuses an over-long string that local MariaDB would cut). The rules that need
// today or the database (today or later, a year ahead, the working days, overlaps) are the
// services' (leaveAskRules.js checkAskDays and the rest). Leave by hours (CONTRACT 32, API): the
// two times of calendarSchemas.js, H6 through its shared hoursRefine; the rest needs the shift
// (leaveHoursWrite.js). Every schema here builds on plain shapes, so none .omit()s a refined one.
import { z } from 'zod';
import { LEAVE_PARTS, LEAVE_TYPES } from './calendar';
import { clock, hoursRefine, leaveCreateShape } from './calendarSchemas';
import { PART_MESSAGE } from './leaveHours';
import { dateString } from './schemas';

/** '' and null read as left out (query strings and cleared form fields). */
const blank = (schema) =>
  z.preprocess((value) => (value === '' || value === null ? undefined : value), schema);

/** Optional text: trimmed, at most `max` characters, blank and null become null. */
const optionalText = (max, message) =>
  z
    .string({ error: 'This must be text.' })
    .trim()
    .max(max, message)
    .nullable()
    .optional()
    .transform((value) => value || null);

const part = z.enum(LEAVE_PARTS, { error: PART_MESSAGE });

/** POST /api/leave-requests (H6 through hoursRefine). */
export const leaveAskSchema = z
  .object({
    fromDate: dateString('Pick the first day.'),
    toDate: blank(dateString('Pick the last day.').optional()),
    part: part.default('full'),
    fromTime: clock.nullish(),
    toTime: clock.nullish(),
    leaveType: z.enum(LEAVE_TYPES, { error: 'Pick casual, sick or other.' }),
    reason: optionalText(500, 'Keep the reason to 500 characters or fewer.'),
  })
  .superRefine(hoursRefine);

/** POST /api/leave-requests/sick-today */
export const sickTodaySchema = z
  .object({ note: optionalText(500, 'Keep the note to 500 characters or fewer.') })
  .default({});

/** GET /api/leave-requests/preview (no H6: hours without both times answer `hours: null`) */
export const leaveAskPreviewSchema = z.object({
  fromDate: dateString('Pick the first day.'),
  toDate: blank(dateString('Pick the last day.').optional()),
  part: blank(part.optional()).transform((value) => value ?? 'full'),
  fromTime: blank(clock.optional()),
  toTime: blank(clock.optional()),
});

/** POST /api/leave-requests/:id/approve: Mark leave's fields without the person, and H6 */
export const leaveAskApproveSchema = leaveCreateShape
  .omit({ userId: true })
  .superRefine(hoursRefine);

/** POST /api/leave-requests/:id/decline */
export const leaveAskDeclineSchema = z
  .object({ reply: optionalText(300, 'Keep the reply to 300 characters or fewer.') })
  .default({});

/** POST /api/leave-requests/:id/cancel (no fields) */
export const leaveAskActionSchema = z.object({}).default({});

/** GET /api/leave-requests (calendarSchemas' and schemas' limit and offset aren't exported) */
const listLimit = z.coerce
  .number({ error: 'Pick a number from 1 to 30.' })
  .int({ error: 'Pick a number from 1 to 30.' })
  .min(1, { error: 'Pick a number from 1 to 30.' })
  .max(30, { error: 'Pick a number from 1 to 30.' })
  .default(30);
export const leaveAskListSchema = z.object({ limit: listLimit });
