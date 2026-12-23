// Deploy before migrate for 1.15 (CONTRACT 30, "Deploy before migrate"): migration022.js tells a
// missing leave_requests table (errno 1146 naming `leave_requests`) from every other error, reads
// answer their fallback, writes answer UPDATE_NEEDED with the 1.12 sentence, one warning per
// process with the 1.15 words, nothing is cached; and with 018's guard (which takes every 1146 as
// its own) the 022 guard sits inside, so a missing leave_requests never reaches 018's fallback
// while a missing leave_entries passes through to it untouched.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';
import { guard018Read, guard018Write } from '@/modules/attendance/migration018';
import {
  guard022Read,
  guard022Write,
  isMissing022,
  resetMigration022WarningForTests,
  UPDATE_NEEDED_MESSAGE,
  updateNeededError,
} from '@/modules/attendance/migration022';

const SENTENCE = 'This needs the latest database update. Ask an Admin.';
const WARNING =
  'The 1.15 database update is missing (run the migrate line); leave requests are off';

/** A driver error as mysql2 makes it (knex keeps the server's text in sqlMessage). */
function dbError(errno, sqlMessage, message = sqlMessage) {
  return Object.assign(new Error(message), { errno, sqlMessage });
}

const noTable = (table) => dbError(1146, `Table 'daybook.${table}' doesn't exist`);
const fails = (error) => () => Promise.reject(error);

let warn;

beforeAll(() => {
  warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
});

afterAll(() => warn.mockRestore());

beforeEach(() => {
  resetMigration022WarningForTests();
  warn.mockClear();
});

describe('isMissing022', () => {
  it('is true for a 1146 that names leave_requests', () => {
    expect(isMissing022(noTable('leave_requests'))).toBe(true);
    expect(isMissing022(dbError(1146, "Table 'daybook_test_7.leave_requests' doesn't exist"))).toBe(
      true,
    );
    // No sqlMessage (an error made by hand): the message is read.
    const bare = Object.assign(new Error("Table 'leave_requests' doesn't exist"), { errno: 1146 });
    expect(isMissing022(bare)).toBe(true);
  });

  it("is false for 018's leave_entries (1146), for a 1054 and for other errors", () => {
    expect(isMissing022(noTable('leave_entries'))).toBe(false);
    expect(isMissing022(noTable('holidays'))).toBe(false);
    expect(
      isMissing022(dbError(1054, "Unknown column 'leave_requests.status' in 'field list'")),
    ).toBe(false);
    expect(isMissing022(dbError(1062, "Duplicate entry 'leave_requests' for key"))).toBe(false);
    expect(isMissing022({ errno: 1146 })).toBe(false);
    expect(isMissing022(null)).toBe(false);
    expect(isMissing022(undefined)).toBe(false);
  });

  it("reads the server's message first: a join naming leave_requests while leave_entries is missing", () => {
    const error = dbError(
      1146,
      "Table 'daybook.leave_entries' doesn't exist",
      "select `lr`.`id` from `leave_requests` as `lr` left join `leave_entries` as `le` - Table 'daybook.leave_entries' doesn't exist",
    );
    expect(isMissing022(error)).toBe(false);
  });
});

describe('guard022Read and guard022Write', () => {
  it('reads answer their fallback before 022, with one warning per process', async () => {
    expect(await guard022Read(fails(noTable('leave_requests')), () => [])).toEqual([]);
    expect(await guard022Read(fails(noTable('leave_requests')), () => null)).toBeNull();
    expect(warn.mock.calls).toEqual([[WARNING]]);
  });

  it('a fallback may be the value itself (Mark leave answers 0, a list [])', async () => {
    expect(await guard022Read(fails(noTable('leave_requests')), 0)).toBe(0);
    expect(await guard022Read(fails(noTable('leave_requests')), [])).toEqual([]);
    expect(await guard022Read(fails(noTable('leave_requests')), null)).toBeNull();
  });

  it('writes answer UPDATE_NEEDED (503) with the sentence, and share the one warning', async () => {
    await expect(guard022Write(fails(noTable('leave_requests')))).rejects.toMatchObject({
      code: 'UPDATE_NEEDED',
      status: 503,
      message: SENTENCE,
    });
    await expect(guard022Read(fails(noTable('leave_requests')), () => 0)).resolves.toBe(0);
    await expect(guard022Write(fails(noTable('leave_requests')))).rejects.toMatchObject({
      code: 'UPDATE_NEEDED',
    });
    expect(warn.mock.calls).toEqual([[WARNING]]);
    expect(UPDATE_NEEDED_MESSAGE).toBe(SENTENCE);
    expect(updateNeededError()).toMatchObject({
      code: 'UPDATE_NEEDED',
      status: 503,
      message: SENTENCE,
    });
  });

  it('lets every other error through and answers what the read or write answers', async () => {
    const other = dbError(1062, 'Duplicate entry');
    const entries = noTable('leave_entries');
    await expect(guard022Read(fails(other), () => [])).rejects.toBe(other);
    await expect(guard022Read(fails(entries), () => [])).rejects.toBe(entries);
    await expect(guard022Write(fails(other))).rejects.toBe(other);
    await expect(guard022Write(fails(entries))).rejects.toBe(entries);
    expect(await guard022Read(async () => [7], [])).toEqual([7]);
    expect(await guard022Write(async () => 'saved')).toBe('saved');
    expect(warn).not.toHaveBeenCalled();
  });

  it('caches nothing: a read that works after a missing one answers its rows', async () => {
    expect(await guard022Read(fails(noTable('leave_requests')), () => 'no requests')).toBe(
      'no requests',
    );
    expect(
      await guard022Read(
        async () => 'waiting',
        () => 'no requests',
      ),
    ).toBe('waiting');
    expect(await guard022Write(async () => 1)).toBe(1);
  });
});

describe("with 018's guard (it takes every 1146 as its own)", () => {
  const outer018 = (read) => guard018Read('calendar', read, () => 'the 018 fallback');
  const warnings = () => warn.mock.calls.map(([text]) => text);

  it('a missing leave_requests answers the 022 fallback, never the 018 one', async () => {
    const inner = () => guard022Read(fails(noTable('leave_requests')), () => 'no requests');
    expect(await outer018(inner)).toBe('no requests');
    expect(warnings()).toEqual([WARNING]);
  });

  it("018's own missing leave_entries passes through the 022 guard to 018's", async () => {
    const inner = () => guard022Read(fails(noTable('leave_entries')), () => 'no requests');
    expect(await outer018(inner)).toBe('the 018 fallback');
    expect(warnings()).not.toContain(WARNING);
  });

  it('a write before 022 is UPDATE_NEEDED inside guard018Write, with the 1.15 warning only', async () => {
    const write = () =>
      guard018Write('calendar', () => guard022Write(fails(noTable('leave_requests'))));
    await expect(write()).rejects.toMatchObject({
      code: 'UPDATE_NEEDED',
      status: 503,
      message: SENTENCE,
    });
    expect(warnings()).toEqual([WARNING]);
  });
});
