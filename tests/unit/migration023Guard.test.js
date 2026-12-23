// Deploy before migrate for leave by hours (CONTRACT 32, Between versions): migration023.js tells
// a missing time column (errno 1054 naming from_time or to_time, also with a table alias) from
// every other error; a read runs once more without the times and warns once per process; an hours
// write answers UPDATE_NEEDED with the sentence while another write goes on without the columns;
// nothing is cached; and inside 018's guard (which takes every 1054 as its own) the 023 error never
// reads as 018 missing. Also timeColumns, withHoursPart and withoutTimes.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';
import { guard018Read, guard018Write } from '@/modules/attendance/migration018';
import {
  isMissing023,
  read023,
  resetMigration023WarningForTests,
  timeColumns,
  withHoursPart,
  withoutTimes,
  write023,
} from '@/modules/attendance/migration023';

const SENTENCE = 'This needs the latest database update. Ask an Admin.';
const WARNING = 'The 1.15 database update for leave by hours is missing (run the migrate line)';
const WARNING_018 = /The 1\.10 database update is missing/;

/** A driver error as mysql2 makes it (knex keeps the server's text in sqlMessage). */
function dbError(errno, sqlMessage, message = sqlMessage) {
  return Object.assign(new Error(message), { errno, sqlMessage });
}

const noColumn = (name) => dbError(1054, `Unknown column '${name}' in 'field list'`);

/** run(withTimes): fails with `error` when asked for the times, else answers `answer`. */
function withoutTimesOnly(error, answer) {
  const calls = [];
  const run = async (withTimes) => {
    calls.push(withTimes);
    if (withTimes) throw error;
    return answer;
  };
  return { run, calls };
}

let warn;

beforeAll(() => {
  warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
});

afterAll(() => warn.mockRestore());

beforeEach(() => {
  resetMigration023WarningForTests();
  warn.mockClear();
});

describe('isMissing023', () => {
  it('is true for 1054 naming from_time or to_time, also with a table alias', () => {
    expect(isMissing023(noColumn('from_time'))).toBe(true);
    expect(isMissing023(noColumn('e.to_time'))).toBe(true);
    expect(isMissing023(noColumn('l.from_time'))).toBe(true);
    // The server's own text wins over knex's longer message.
    expect(
      isMissing023(dbError(1054, "Unknown column 'to_time' in 'field list'", 'select …')),
    ).toBe(true);
  });

  it('is false for 1054 naming another column, for 1146, and for anything else', () => {
    expect(isMissing023(noColumn('allowance_break_minutes'))).toBe(false);
    expect(isMissing023(noColumn('from_timeline'))).toBe(false);
    expect(isMissing023(dbError(1146, "Table 'daybook.leave_entries' doesn't exist"))).toBe(false);
    expect(isMissing023(dbError(1060, "Duplicate column name 'from_time'"))).toBe(false);
    expect(isMissing023(new Error('from_time'))).toBe(false);
    expect(isMissing023(null)).toBe(false);
  });
});

describe('read023', () => {
  it('reads with the times when they are there, and warns nothing', async () => {
    expect(await read023(async (withTimes) => ({ withTimes }))).toEqual({ withTimes: true });
    expect(warn).not.toHaveBeenCalled();
  });

  it('retries once without the times and warns once per process', async () => {
    const first = withoutTimesOnly(noColumn('l.from_time'), ['row']);
    expect(await read023(first.run)).toEqual(['row']);
    expect(first.calls).toEqual([true, false]);
    const second = withoutTimesOnly(noColumn('to_time'), []);
    expect(await read023(second.run)).toEqual([]);
    expect(warn.mock.calls).toEqual([[WARNING]]);
  });

  it('caches nothing: once the columns are there the same read asks for them again', async () => {
    let migrated = false;
    const run = async (withTimes) => {
      if (withTimes && !migrated) throw noColumn('from_time');
      return withTimes;
    };
    expect(await read023(run)).toBe(false);
    migrated = true;
    expect(await read023(run)).toBe(true);
  });

  it('passes every other error through', async () => {
    const other = dbError(1146, "Table 'daybook.leave_entries' doesn't exist");
    await expect(read023(() => Promise.reject(other))).rejects.toBe(other);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('write023', () => {
  it('an hours write before 023 answers UPDATE_NEEDED (503) with the sentence', async () => {
    const { run, calls } = withoutTimesOnly(noColumn('from_time'), 1);
    await expect(write023(run, { hours: true })).rejects.toMatchObject({
      code: 'UPDATE_NEEDED',
      status: 503,
      message: SENTENCE,
    });
    expect(calls).toEqual([true]);
  });

  it('a full day or a half goes on without the columns, with one warning', async () => {
    const { run, calls } = withoutTimesOnly(noColumn('to_time'), [7]);
    expect(await write023(run, { hours: false })).toEqual([7]);
    expect(calls).toEqual([true, false]);
    expect(warn.mock.calls).toEqual([[WARNING]]);
  });

  it('passes every other error through', async () => {
    const other = dbError(1062, 'Duplicate entry');
    await expect(write023(() => Promise.reject(other), { hours: true })).rejects.toBe(other);
  });
});

describe("inside 018's guard", () => {
  it("the 023 error never reads as 018 missing: 018's fallback and warning stay unused", async () => {
    const { run } = withoutTimesOnly(noColumn('l.from_time'), ['entries']);
    const fallback = vi.fn(() => null);
    expect(await guard018Read('calendar', () => read023(run), fallback)).toEqual(['entries']);
    expect(fallback).not.toHaveBeenCalled();
    expect(warn.mock.calls.map(([text]) => text)).toEqual([WARNING]);
    expect(warn.mock.calls.some(([text]) => WARNING_018.test(String(text)))).toBe(false);
  });

  it("an hours write answers 023's UPDATE_NEEDED, not a 1054 for 018", async () => {
    const { run } = withoutTimesOnly(noColumn('from_time'), 1);
    await expect(
      guard018Write('calendar', () => write023(run, { hours: true })),
    ).rejects.toMatchObject({ code: 'UPDATE_NEEDED', message: SENTENCE });
    expect(warn.mock.calls.some(([text]) => WARNING_018.test(String(text)))).toBe(false);
  });

  it("a missing leave_entries (1146) still reaches 018's fallback", async () => {
    const gone = dbError(1146, "Table 'daybook.leave_entries' doesn't exist");
    const fallback = vi.fn(() => null);
    expect(
      await guard018Read('calendar', () => read023(() => Promise.reject(gone)), fallback),
    ).toBe(null);
    expect(fallback).toHaveBeenCalledTimes(1);
  });
});

describe('the column helpers', () => {
  it('timeColumns names both columns, with an alias and a prefix', () => {
    expect(timeColumns()).toEqual(['from_time as fromTime', 'to_time as toTime']);
    expect(timeColumns('l')).toEqual(['l.from_time as fromTime', 'l.to_time as toTime']);
    expect(timeColumns('e', 'entry')).toEqual([
      'e.from_time as entryFromTime',
      'e.to_time as entryToTime',
    ]);
  });

  it('withHoursPart reads a stored row as the API part (H10); withoutTimes drops the times', () => {
    const stored = { id: 1, fromDate: '2026-12-14', toDate: '2026-12-14', part: 'first_half' };
    expect(withHoursPart({ ...stored, fromTime: '09:30:00', toTime: '11:30:00' })).toMatchObject({
      id: 1,
      part: 'hours',
      fromTime: '09:30',
      toTime: '11:30',
    });
    expect(withHoursPart(stored)).toMatchObject({
      part: 'first_half',
      fromTime: null,
      toTime: null,
    });
    expect(withHoursPart(null)).toBeNull();
    const record = { userId: 2, part: 'first_half', fromTime: '09:30', toTime: '11:30' };
    expect(withoutTimes(record)).toEqual({ userId: 2, part: 'first_half' });
    expect(record.fromTime).toBe('09:30');
  });
});
