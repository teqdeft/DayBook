// The leave schemas with hours (CONTRACT 32, API): calendarSchemas.js and leaveAskSchemas.js load
// (zod 4 throws at import on .omit() of a refined object, which would take every leave route down),
// and so does every route that imports them; an hours create, approve and ask body without times
// gives the two H6 messages on their fields; times must be 'HH:mm'; the part message names hours;
// leaveUpdateSchema takes a body with only the times (H6 runs after the merge, in the service); the
// previews take part=hours without times; a full day keeps its 1.15 body.
import { describe, expect, it } from 'vitest';
import * as calendarSchemas from '@/modules/attendance/calendarSchemas';
import * as askSchemas from '@/modules/attendance/leaveAskSchemas';

const STARTS = 'Pick when the leave starts.';
const ENDS = 'Pick when the leave ends.';
const STEP = 'Pick a time on the hour or half hour.';
const PART = 'Pick full day, first half, second half or hours.';

/** { field: first message } of a failed parse, or the parsed value. */
function parse(schema, value) {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields = {};
  for (const issue of result.error.issues) {
    const path = issue.path.join('.');
    if (!(path in fields)) fields[path] = issue.message;
  }
  return { fields };
}

const DAY = '2026-12-14';
const create = { userId: 4, fromDate: DAY, part: 'hours' };
const approve = { fromDate: DAY, part: 'hours' };
const ask = { fromDate: DAY, part: 'hours', leaveType: 'casual' };

describe('the schema files load', () => {
  it('both export every schema the routes use', () => {
    for (const name of [
      'leaveCreateSchema',
      'leaveCreateShape',
      'leaveUpdateSchema',
      'leavePreviewQuerySchema',
      'hoursRefine',
      'clock',
    ]) {
      expect(calendarSchemas[name], name).toBeDefined();
    }
    for (const name of [
      'leaveAskSchema',
      'leaveAskPreviewSchema',
      'leaveAskApproveSchema',
      'sickTodaySchema',
      'leaveAskListSchema',
    ]) {
      expect(askSchemas[name], name).toBeDefined();
    }
  });

  it('every route that imports them loads and has its handlers', { timeout: 60_000 }, async () => {
    const routes = {
      'leave/route.js': () => import('@/app/api/leave/route.js'),
      'leave/[id]/route.js': () => import('@/app/api/leave/[id]/route.js'),
      'leave/preview/route.js': () => import('@/app/api/leave/preview/route.js'),
      'leave-requests/route.js': () => import('@/app/api/leave-requests/route.js'),
      'leave-requests/preview/route.js': () => import('@/app/api/leave-requests/preview/route.js'),
      'leave-requests/sick-today/route.js': () =>
        import('@/app/api/leave-requests/sick-today/route.js'),
      'leave-requests/[id]/approve/route.js': () =>
        import('@/app/api/leave-requests/[id]/approve/route.js'),
      'leave-requests/[id]/cancel/route.js': () =>
        import('@/app/api/leave-requests/[id]/cancel/route.js'),
      'leave-requests/[id]/decline/route.js': () =>
        import('@/app/api/leave-requests/[id]/decline/route.js'),
    };
    for (const [name, load] of Object.entries(routes)) {
      const route = await load();
      const handlers = ['GET', 'POST', 'PATCH', 'DELETE'].filter((verb) => route[verb]);
      expect(handlers.length, name).toBeGreaterThan(0);
    }
  });
});

describe('H6 on the bodies', () => {
  it('an hours create, approve and ask body without times gives both messages', () => {
    const both = { fields: { fromTime: STARTS, toTime: ENDS } };
    expect(parse(calendarSchemas.leaveCreateSchema, create)).toEqual(both);
    expect(parse(askSchemas.leaveAskApproveSchema, approve)).toEqual(both);
    expect(parse(askSchemas.leaveAskSchema, ask)).toEqual(both);
    expect(parse(askSchemas.leaveAskSchema, { ...ask, fromTime: '09:30' })).toEqual({
      fields: { toTime: ENDS },
    });
    expect(parse(calendarSchemas.leaveCreateSchema, { ...create, toTime: '11:30' })).toEqual({
      fields: { fromTime: STARTS },
    });
  });

  it('takes hours with both times, and a full day as in 1.15', () => {
    const times = { fromTime: '09:30', toTime: '11:30' };
    expect(parse(calendarSchemas.leaveCreateSchema, { ...create, ...times })).toMatchObject({
      part: 'hours',
      ...times,
      paid: true,
      leaveType: 'casual',
      note: null,
    });
    expect(parse(askSchemas.leaveAskApproveSchema, { ...approve, ...times })).toMatchObject(times);
    expect(parse(askSchemas.leaveAskApproveSchema, approve).fields).not.toHaveProperty('userId');
    expect(parse(askSchemas.leaveAskSchema, { ...ask, ...times })).toMatchObject(times);
    const full = parse(calendarSchemas.leaveCreateSchema, { userId: 4, fromDate: DAY });
    expect(full).toMatchObject({ part: 'full', paid: true });
    expect(full.fromTime ?? null).toBeNull();
  });

  it("times are 'HH:mm' on the clock; the part message names hours", () => {
    for (const bad of ['9:30', '24:00', '09:60', '0930', 'noon', 930]) {
      expect(
        parse(calendarSchemas.leaveCreateSchema, { ...create, fromTime: bad, toTime: '11:30' }),
        String(bad),
      ).toEqual({ fields: { fromTime: STEP } });
    }
    expect(parse(calendarSchemas.leaveCreateSchema, { ...create, part: 'evening' })).toEqual({
      fields: { part: PART },
    });
    expect(parse(askSchemas.leaveAskSchema, { ...ask, part: 'evening' })).toEqual({
      fields: { part: PART },
    });
  });
});

describe('the change and the previews', () => {
  it('leaveUpdateSchema takes a body with only the times (and the reason)', () => {
    const body = { fromTime: '10:00', toTime: '12:00', reason: 'Came in at noon' };
    expect(parse(calendarSchemas.leaveUpdateSchema, body)).toMatchObject(body);
    expect(
      parse(calendarSchemas.leaveUpdateSchema, { part: 'hours', reason: 'Hours' }),
    ).toMatchObject({ part: 'hours' });
    expect(
      parse(calendarSchemas.leaveUpdateSchema, { fromTime: null, toTime: null, reason: 'Full' }),
    ).toMatchObject({ fromTime: null, toTime: null });
  });

  it('the previews take part=hours without times, and with them', () => {
    const query = { userId: '4', fromDate: DAY, part: 'hours' };
    expect(parse(calendarSchemas.leavePreviewQuerySchema, query)).toMatchObject({
      part: 'hours',
    });
    expect(
      parse(calendarSchemas.leavePreviewQuerySchema, { ...query, fromTime: '', toTime: '' }),
    ).toMatchObject({ part: 'hours' });
    expect(
      parse(calendarSchemas.leavePreviewQuerySchema, {
        ...query,
        fromTime: '14:00',
        toTime: '16:00',
      }),
    ).toMatchObject({ fromTime: '14:00', toTime: '16:00' });
    expect(parse(askSchemas.leaveAskPreviewSchema, { fromDate: DAY, part: 'hours' })).toMatchObject(
      { part: 'hours' },
    );
    expect(
      parse(askSchemas.leaveAskPreviewSchema, { fromDate: DAY, part: 'hours', fromTime: '9' }),
    ).toEqual({ fields: { fromTime: STEP } });
  });
});
