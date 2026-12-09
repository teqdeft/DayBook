// Deploy before migrate for 1.14 (CONTRACT 29, "Deploy before migrate"): migration021.js tells a
// missing 021 column (errno 1054 naming `work_status`) from every other error, reads answer their
// fallback, writes answer UPDATE_NEEDED with the 1.12 sentence, one warning per process, nothing is
// cached; and inside the 015 and 019 guards (map.md T1) a missing 021 column never reaches their
// fallbacks, while their own errors pass through it untouched.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';
import { guard019Read } from '@/modules/projectFiles/migration019';
import { guardPlanRead } from '@/modules/projectPlan/migrationGuard';
import {
  guard021Read,
  guard021Write,
  isMissing021,
  resetMigration021WarningForTests,
  UPDATE_NEEDED_MESSAGE,
  updateNeededError,
} from '@/modules/projectTasks/migration021';

const SENTENCE = 'This needs the latest database update. Ask an Admin.';
const WARNING = 'The 1.14 database update is missing (run the migrate line); work status is off';

/** A driver error as mysql2 makes it (knex keeps the server's text in sqlMessage). */
function dbError(errno, sqlMessage, message = sqlMessage) {
  return Object.assign(new Error(message), { errno, sqlMessage });
}

const unknown = (column, where = 'field list') =>
  dbError(1054, `Unknown column '${column}' in '${where}'`);
const fails = (error) => () => Promise.reject(error);

let warn;

beforeAll(() => {
  warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
});

afterAll(() => warn.mockRestore());

beforeEach(() => {
  resetMigration021WarningForTests();
  warn.mockClear();
});

describe('isMissing021', () => {
  it('is true for a 1054 that names one of the three 021 columns', () => {
    expect(isMissing021(unknown('work_status'))).toBe(true);
    expect(isMissing021(unknown('pt.work_status'))).toBe(true);
    expect(isMissing021(unknown('pt.work_status_at', 'order clause'))).toBe(true);
    expect(isMissing021(unknown('work_status_by', 'where clause'))).toBe(true);
    // No sqlMessage (an error made by hand): the message is read.
    const bare = Object.assign(new Error("Unknown column 'work_status'"), { errno: 1054 });
    expect(isMissing021(bare)).toBe(true);
  });

  it("is false for 015's and 019's missing columns and tables, and for other errors", () => {
    expect(isMissing021(unknown('phase'))).toBe(false);
    expect(isMissing021(unknown('pt.due_date'))).toBe(false);
    expect(isMissing021(unknown('visibility'))).toBe(false);
    expect(isMissing021(dbError(1146, "Table 'daybook.project_files' doesn't exist"))).toBe(false);
    expect(isMissing021(dbError(1146, "Table 'work_status' doesn't exist"))).toBe(false);
    expect(isMissing021(dbError(1062, "Duplicate entry 'work_status' for key"))).toBe(false);
    expect(isMissing021({ errno: 1054 })).toBe(false);
    expect(isMissing021(null)).toBe(false);
    expect(isMissing021(undefined)).toBe(false);
  });

  it("reads the server's message first: a statement naming work_status while phase is missing", () => {
    const error = dbError(
      1054,
      "Unknown column 'pt.phase' in 'field list'",
      "select `pt`.`work_status`, `pt`.`phase` from `project_tasks` as `pt` - Unknown column 'pt.phase' in 'field list'",
    );
    expect(isMissing021(error)).toBe(false);
  });
});

describe('guard021Read and guard021Write', () => {
  it('reads answer their fallback before 021, with one warning per process', async () => {
    expect(await guard021Read(fails(unknown('pt.work_status')), () => new Map())).toEqual(
      new Map(),
    );
    expect(await guard021Read(fails(unknown('work_status_by')), () => null)).toBeNull();
    expect(warn.mock.calls).toEqual([[WARNING]]);
  });

  it('writes answer UPDATE_NEEDED (503) with the 1.12 sentence, and share the one warning', async () => {
    await expect(guard021Write(fails(unknown('work_status')))).rejects.toMatchObject({
      code: 'UPDATE_NEEDED',
      status: 503,
      message: SENTENCE,
    });
    await expect(guard021Read(fails(unknown('work_status_at')), () => 0)).resolves.toBe(0);
    await expect(guard021Write(fails(unknown('work_status_at')))).rejects.toMatchObject({
      code: 'UPDATE_NEEDED',
    });
    expect(warn.mock.calls).toEqual([[WARNING]]);
    expect(UPDATE_NEEDED_MESSAGE).toBe(SENTENCE);
    expect(updateNeededError()).toMatchObject({ code: 'UPDATE_NEEDED', status: 503 });
  });

  it('lets every other error through and answers what the read or write answers', async () => {
    const other = dbError(1062, 'Duplicate entry');
    const phase = unknown('phase');
    await expect(guard021Read(fails(other), () => [])).rejects.toBe(other);
    await expect(guard021Read(fails(phase), () => [])).rejects.toBe(phase);
    await expect(guard021Write(fails(other))).rejects.toBe(other);
    await expect(guard021Write(fails(phase))).rejects.toBe(phase);
    expect(
      await guard021Read(
        async () => [7],
        () => [],
      ),
    ).toEqual([7]);
    expect(await guard021Write(async () => 'saved')).toBe('saved');
    expect(warn).not.toHaveBeenCalled();
  });

  it('caches nothing: a read that works after a missing one answers its rows', async () => {
    expect(await guard021Read(fails(unknown('work_status')), () => 'never set')).toBe('never set');
    expect(
      await guard021Read(
        async () => 'in_progress',
        () => 'never set',
      ),
    ).toBe('in_progress');
    expect(await guard021Write(async () => 1)).toBe(1);
  });
});

describe('inside the 015 and 019 guards (map.md T1)', () => {
  const outer015 = (read) => guardPlanRead(read, () => 'the 015 fallback');
  const outer019 = (read) => guard019Read('files', read, () => 'the 019 fallback');

  it('a missing 021 column answers the 021 fallback, never the outer one', async () => {
    const inner = () => guard021Read(fails(unknown('pt.work_status')), () => 'never set');
    expect(await outer015(inner)).toBe('never set');
    expect(await outer019(inner)).toBe('never set');
    expect(await outer015(() => outer019(inner))).toBe('never set');
    expect(warn.mock.calls).toEqual([[WARNING]]);
  });

  it("015's and 019's own errors pass through the 021 guard to theirs", async () => {
    const phase = () => guard021Read(fails(unknown('pt.phase')), () => 'never set');
    const table = () =>
      guard021Read(fails(dbError(1146, "Table 'project_files' doesn't exist")), () => 'never set');
    expect(await outer015(phase)).toBe('the 015 fallback');
    expect(await outer019(table)).toBe('the 019 fallback');
    expect(warn.mock.calls.flat()).not.toContain(WARNING);
  });

  it('a write before 021 is UPDATE_NEEDED even inside an outer read guard', async () => {
    const write = () => guard021Write(fails(unknown('work_status')));
    await expect(outer015(write)).rejects.toMatchObject({ code: 'UPDATE_NEEDED', status: 503 });
  });
});
